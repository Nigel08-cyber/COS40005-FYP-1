from app.models import Contribution
from app.rate_limit import limiter
from tests.conftest import register_for_event, setup_event, signup, user_id_of


def with_hours(client, db_session, email="v@example.com", out="2026-11-01T11:30:00"):
    """A volunteer with one verified contribution of 2.5 hours."""
    ngo, _, pid, eid = setup_event(client, db_session, capacity=5)
    v = register_for_event(client, ngo, pid, eid, email)
    r = client.put(f"/events/{eid}/attendance/{user_id_of(client, v)}", headers=ngo,
                   json={"check_in_time": "2026-11-01T09:00:00", "check_out_time": out})
    assert r.status_code == 200, r.text
    return ngo, pid, eid, v


def test_cannot_generate_without_verified_hours(client, db_session):
    v = signup(client, "v@example.com")
    assert client.post("/me/certificates", json={}, headers=v).status_code == 409
    summary = client.get("/me/certificates/summary", headers=v).json()
    assert summary["total_hours"] == 0 and summary["existing"] is None


def test_generate_download_and_verify(client, db_session):
    _, _, _, v = with_hours(client, db_session)
    summary = client.get("/me/certificates/summary", headers=v).json()
    assert summary["total_hours"] == 2.5 and summary["project_count"] == 1 and len(summary["activities"]) == 1
    cert = client.post("/me/certificates", json={}, headers=v)
    assert cert.status_code == 201, cert.text
    body = cert.json()
    assert body["project_id"] is None and body["total_hours"] == 2.5 and body["verification_code"].startswith("TD-")

    pdf = client.get(f"/me/certificates/{body['certificate_id']}/pdf", headers=v)
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf" and pdf.content.startswith(b"%PDF")
    assert client.get(f"/me/certificates/{body['certificate_id']}/pdf?breakdown=false&skills=false&qr=false", headers=v).status_code == 200

    public = client.get(f"/certificates/verify/{body['verification_code'].lower()}")  # no login, any case
    assert public.status_code == 200
    assert set(public.json()) == {"volunteer_name", "total_hours", "project_count", "issued_at", "verification_code"}
    assert public.json()["total_hours"] == 2.5
    assert client.get("/certificates/verify/TD-2026-XXXX-XXXX").status_code == 404
    assert client.get("/me/certificates", headers=v).json()[0]["project_title"] == "All volunteer contributions"
    assert client.get("/me/stats", headers=v).json()["certificates"] == 1


def test_same_hours_keep_the_code_and_changed_hours_issue_a_new_one(client, db_session):
    ngo, _, eid, v = with_hours(client, db_session)
    first = client.post("/me/certificates", json={}, headers=v).json()
    assert client.post("/me/certificates", json={}, headers=v).json()["verification_code"] == first["verification_code"]
    client.put(f"/events/{eid}/attendance/{user_id_of(client, v)}", headers=ngo,
               json={"check_in_time": "2026-11-01T09:00:00", "check_out_time": "2026-11-01T12:00:00"})
    summary = client.get("/me/certificates/summary", headers=v).json()
    assert summary["up_to_date"] is False and summary["existing"]["total_hours"] == 2.5  # as issued
    second = client.post("/me/certificates", json={}, headers=v).json()
    assert second["certificate_id"] == first["certificate_id"] and second["total_hours"] == 3
    assert second["verification_code"] != first["verification_code"]
    assert client.get(f"/certificates/verify/{first['verification_code']}").status_code == 404
    assert client.get(f"/certificates/verify/{second['verification_code']}").json()["total_hours"] == 3


def test_project_certificate_and_only_verified_hours_count(client, db_session):
    ngo, pid, _, v = with_hours(client, db_session)
    c = db_session.query(Contribution).one()
    assert client.patch(f"/contributions/{c.contribution_id}", json={"status": "rejected"}, headers=ngo).status_code == 200
    assert client.post("/me/certificates", json={"project_id": pid}, headers=v).status_code == 409
    client.patch(f"/contributions/{c.contribution_id}", json={"status": "verified"}, headers=ngo)
    cert = client.post("/me/certificates", json={"project_id": pid}, headers=v).json()
    assert cert["project_id"] == pid and cert["project_title"] == "Beach clean"


def test_another_volunteer_cannot_download_it(client, db_session):
    _, _, _, v = with_hours(client, db_session)
    cert = client.post("/me/certificates", json={}, headers=v).json()
    other = signup(client, "other@example.com")
    assert client.get(f"/me/certificates/{cert['certificate_id']}/pdf", headers=other).status_code == 404
    assert client.get(f"/me/certificates/{cert['certificate_id']}/pdf").status_code == 401


def test_chinese_name_renders(client, db_session):
    _, _, _, v = with_hours(client, db_session)
    client.put("/me/profile", json={"full_name": "王小明"}, headers=v)
    cert = client.post("/me/certificates", json={}, headers=v).json()
    assert client.get(f"/me/certificates/{cert['certificate_id']}/pdf", headers=v).content.startswith(b"%PDF")
    assert client.get(f"/certificates/verify/{cert['verification_code']}").json()["volunteer_name"] == "王小明"


def test_public_verify_is_rate_limited(client, db_session):
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [client.get("/certificates/verify/TD-2026-AAAA-AAAA").status_code for _ in range(31)]
        assert codes[:30] == [404] * 30 and codes[30] == 429
    finally:
        limiter.reset()
        limiter.enabled = False
