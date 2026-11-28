import pytest

from app.rate_limit import limiter
from tests.conftest import PASSWORD, signup


@pytest.fixture()
def limited():
    limiter.enabled = True
    limiter.reset()
    yield
    limiter.reset()
    limiter.enabled = False


def test_login_is_limited_to_ten_per_minute(client, limited):
    signup(client, "v@example.com")
    body = {"email": "v@example.com", "password": "wrong-password"}
    assert [client.post("/auth/login", json=body).status_code for _ in range(10)] == [401] * 10
    blocked = client.post("/auth/login", json={"email": "v@example.com", "password": PASSWORD})
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "60"
    assert "Too many attempts" in blocked.json()["detail"]


def test_password_reset_is_limited_separately_from_login(client, limited):
    body = {"email": "nobody@example.com"}
    assert [client.post("/auth/password-reset", json=body).status_code for _ in range(10)] == [202] * 10
    assert client.post("/auth/password-reset", json=body).status_code == 429
    assert client.post("/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}).status_code == 401


def test_other_auth_routes_are_not_limited(client, limited):
    for i in range(12):
        signup(client, f"v{i}@example.com")
