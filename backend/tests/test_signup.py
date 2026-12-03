"""Self-service signup: who it creates, and what it refuses."""
import pytest

from guest import GUEST_EMAIL


def signup(client, email="new@example.com", password="long-enough-pw"):
    return client.post("/api/v1/auth/signup", json={"email": email, "password": password})


def test_signup_creates_an_analyst(client):
    res = signup(client)
    assert res.status_code == 201
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {res.json()['access_token']}"})
    assert me.json()["role"] == "analyst"


def test_signup_cannot_claim_the_guest_email(client):
    assert signup(client, email=GUEST_EMAIL).status_code == 409


def test_signup_rejects_a_duplicate_email(client):
    signup(client)
    assert signup(client).status_code == 409


def test_signup_rejects_a_short_password(client):
    assert signup(client, password="short").status_code == 400


@pytest.mark.parametrize("email", ["x", "no-at-sign.com", "a@b", "a" * 250 + "@example.com"])
def test_signup_rejects_malformed_emails(client, email):
    assert signup(client, email=email).status_code == 422


def test_signup_is_rate_limited(client):
    from routers.auth import limiter
    limiter.reset()
    limiter.enabled = True  # off by default in tests; see conftest
    codes = [signup(client, email=f"user{i}@example.com").status_code for i in range(6)]
    assert codes[:5] == [201] * 5 and codes[5] == 429


def test_guest_password_login_always_fails(client, guest_headers):
    for password in ["!", "anything-long"]:
        res = client.post("/api/v1/auth/login", json={"email": GUEST_EMAIL, "password": password})
        assert res.status_code == 401


def test_me_returns_only_declared_fields(client):
    token = signup(client).json()["access_token"]
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert set(me) == {"id", "email", "role", "created_at", "last_login_at"}
