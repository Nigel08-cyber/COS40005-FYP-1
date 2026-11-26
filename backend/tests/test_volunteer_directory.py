"""GET /volunteers: the directory NGO staff use to find volunteers (coordinator Volunteers page)."""
from app.models import Skill, User, VolunteerSkill
from tests.conftest import login, make_active_ngo, make_ngo_member, make_platform_admin, signup


def _volunteer(client, db, email, name, skills=(), years=None, city=None):
    vh = signup(client, email)
    client.put("/me/profile", json={"full_name": name, "years_experience": years, "city": city}, headers=vh)
    uid = client.get("/auth/me", headers=vh).json()["user_id"]
    for s in skills:
        skill = db.query(Skill).filter_by(skill_name=s).first() or Skill(skill_name=s)
        db.add(skill)
        db.flush()
        db.add(VolunteerSkill(user_id=uid, skill_id=skill.skill_id, proficiency_level=3))
    db.commit()
    return uid


def test_staff_see_every_active_volunteer_without_contact_details(client, db_session):
    ngo_id, _ = make_active_ngo(db_session)
    make_ngo_member(db_session, ngo_id, "coord@example.com", "coordinator")
    _volunteer(client, db_session, "b@example.com", "Ben", skills=("Logistics", "First Aid"), years=2, city="Kuching")
    _volunteer(client, db_session, "a@example.com", "Aisha")
    suspended = _volunteer(client, db_session, "s@example.com", "Sam")
    db_session.get(User, suspended).account_status = "suspended"
    db_session.commit()

    for email in ("coord@example.com", "ngo@example.com"):
        r = client.get("/volunteers", headers=login(client, email))
        assert r.status_code == 200, r.text
        rows = r.json()
        assert [v["full_name"] for v in rows] == ["Aisha", "Ben"]  # sorted, suspended account left out
        ben = rows[1]
        assert ben["skills"] == ["First Aid", "Logistics"] and ben["years_experience"] == 2 and ben["city"] == "Kuching"
        assert "email" not in ben and "phone" not in ben


def test_platform_admin_can_read_it(client, db_session):
    make_platform_admin(db_session)
    _volunteer(client, db_session, "a@example.com", "Aisha")
    r = client.get("/volunteers", headers=login(client, "admin@example.com"))
    assert r.status_code == 200 and len(r.json()) == 1


def test_volunteers_and_signed_out_users_cannot(client, db_session):
    vh = signup(client, "v@example.com")
    assert client.get("/volunteers", headers=vh).status_code == 403
    assert client.get("/volunteers").status_code == 401


def test_removed_staff_lose_access(client, db_session):
    ngo_id, _ = make_active_ngo(db_session)
    member = make_ngo_member(db_session, ngo_id, "coord@example.com", "coordinator")
    headers = login(client, "coord@example.com")
    from app.models import NgoMember
    db_session.get(NgoMember, (ngo_id, member.user_id)).status = "removed"
    db_session.commit()
    assert client.get("/volunteers", headers=headers).status_code == 403
