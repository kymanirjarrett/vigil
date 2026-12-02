"""Two-factor sign-in: the password step, the code step, and what each token can do."""
import pyotp
import pytest
from conftest import PASSWORD


@pytest.fixture
def totp_user(make_user, db):
    """An admin with 2FA on, so a bypass would reach the most sensitive routes."""
    user = make_user("admin")
    user.totp_secret = pyotp.random_base32()
    user.totp_enabled = True
    db.commit()
    return user


def password_step(client, user):
    res = client.post("/api/v1/auth/login", json={"email": user.email, "password": PASSWORD})
    assert res.status_code == 200
    return res.json()


def test_password_alone_returns_only_a_temp_token(client, totp_user):
    body = password_step(client, totp_user)
    assert body["requires_2fa"] is True
    assert "access_token" not in body and "refresh_token" not in body


@pytest.mark.parametrize("path", ["/api/v1/auth/me", "/api/v1/admin/users", "/api/v1/glue/jobs"])
def test_pre_2fa_token_is_not_an_access_token(client, totp_user, path):
    temp = password_step(client, totp_user)["temp_token"]
    res = client.get(path, headers={"Authorization": f"Bearer {temp}"})
    assert res.status_code == 401
