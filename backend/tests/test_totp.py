"""Two-factor sign-in: the password step, the code step, and what each token can do."""
import time

import pyotp
import pytest
from conftest import PASSWORD

from models import AuthEvent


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


def next_code(secret):
    return pyotp.TOTP(secret).at(time.time() + 30)


def code_step(client, temp, code):
    return client.post("/api/v1/auth/totp/verify-login", json={"temp_token": temp, "code": code})


def test_valid_code_completes_sign_in(client, totp_user):
    temp = password_step(client, totp_user)["temp_token"]
    res = code_step(client, temp, pyotp.TOTP(totp_user.totp_secret).now())
    assert res.status_code == 200
    assert res.json()["access_token"] and res.json()["refresh_token"]


def test_wrong_code_is_rejected_and_recorded(client, totp_user, db):
    temp = password_step(client, totp_user)["temp_token"]
    assert code_step(client, temp, "000000").status_code == 401
    assert db.query(AuthEvent).filter(AuthEvent.event_type == "login_failure_2fa").count() == 1


def test_access_token_cannot_stand_in_for_the_temp_token(client, totp_user):
    from routers.auth import create_access_token
    code = pyotp.TOTP(totp_user.totp_secret).now()
    assert code_step(client, create_access_token(totp_user), code).status_code == 401


def test_backup_code_works_once(client, totp_user):
    login = client.post("/api/v1/auth/login", json={"email": totp_user.email, "password": PASSWORD})
    # Backup codes come from the 2FA-managed account: generate them with a full session.
    full = code_step(client, login.json()["temp_token"], pyotp.TOTP(totp_user.totp_secret).now()).json()
    # Each time step is accepted once, so regenerate with the next step's code.
    codes = client.post("/api/v1/auth/totp/backup-codes",
                        json={"code": next_code(totp_user.totp_secret)},
                        headers={"Authorization": f"Bearer {full['access_token']}"}).json()["backup_codes"]
    assert code_step(client, password_step(client, totp_user)["temp_token"], codes[0]).status_code == 200
    assert code_step(client, password_step(client, totp_user)["temp_token"], codes[0]).status_code == 401


def test_code_step_is_rate_limited(client, totp_user):
    from routers.auth import limiter
    temp = password_step(client, totp_user)["temp_token"]
    limiter.reset()
    limiter.enabled = True  # off by default in tests; see conftest
    statuses = [code_step(client, temp, "000000").status_code for _ in range(6)]
    assert statuses[:5] == [401] * 5 and statuses[5] == 429


def test_wrong_codes_lock_a_non_admin_account(client, make_user, db):
    user = make_user("analyst")
    user.totp_secret, user.totp_enabled = pyotp.random_base32(), True
    db.commit()
    temp = password_step(client, user)["temp_token"]
    for _ in range(5):
        code_step(client, temp, "000000")
    db.refresh(user)
    assert user.locked_until is not None
    # Locked: the password step is refused too, so new temp tokens can't be minted.
    res = client.post("/api/v1/auth/login", json={"email": user.email, "password": PASSWORD})
    assert res.status_code == 401 and "temp_token" not in res.json()


def test_enroll_refuses_to_replace_an_active_second_factor(client, totp_user):
    from conftest import auth_header
    res = client.post("/api/v1/auth/totp/enroll", headers=auth_header(totp_user))
    assert res.status_code == 409


def test_analyst_can_turn_2fa_on_and_off(client, make_user, db):
    from conftest import auth_header
    user = make_user("analyst")
    headers = auth_header(user)
    secret = client.post("/api/v1/auth/totp/enroll", headers=headers).json()["secret"]

    assert client.post("/api/v1/auth/totp/confirm", json={"code": "000000"}, headers=headers).status_code == 400
    confirmed = client.post("/api/v1/auth/totp/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=headers)
    assert confirmed.status_code == 200 and len(confirmed.json()["backup_codes"]) == 8

    assert client.post("/api/v1/auth/totp/disable", json={"code": "000000"}, headers=headers).status_code == 400
    db.refresh(user)
    assert user.totp_enabled is True
    assert client.post("/api/v1/auth/totp/disable", json={"code": next_code(secret)}, headers=headers).status_code == 200
    db.refresh(user)
    assert user.totp_enabled is False


def test_a_code_cannot_be_replayed(client, totp_user):
    code = pyotp.TOTP(totp_user.totp_secret).now()
    assert code_step(client, password_step(client, totp_user)["temp_token"], code).status_code == 200
    assert code_step(client, password_step(client, totp_user)["temp_token"], code).status_code == 401


def test_secrets_are_encrypted_at_rest_when_a_key_is_set(client, make_user, db, monkeypatch):
    from conftest import auth_header
    from cryptography.fernet import Fernet
    monkeypatch.setenv("TOTP_ENCRYPTION_KEY", Fernet.generate_key().decode())
    user = make_user("analyst")
    headers = auth_header(user)
    secret = client.post("/api/v1/auth/totp/enroll", headers=headers).json()["secret"]
    db.refresh(user)
    assert user.totp_secret.startswith("fernet:") and secret not in user.totp_secret
    assert client.post("/api/v1/auth/totp/confirm", json={"code": pyotp.TOTP(secret).now()},
                       headers=headers).status_code == 200


def test_plaintext_secrets_are_sealed_on_next_use(client, totp_user, db, monkeypatch):
    from cryptography.fernet import Fernet
    monkeypatch.setenv("TOTP_ENCRYPTION_KEY", Fernet.generate_key().decode())
    secret = totp_user.totp_secret
    code_step(client, password_step(client, totp_user)["temp_token"], pyotp.TOTP(secret).now())
    db.refresh(totp_user)
    assert totp_user.totp_secret.startswith("fernet:")
