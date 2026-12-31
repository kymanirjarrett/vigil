"""Refresh-token rotation and reuse detection, and account lockout."""
import threading
from datetime import UTC, datetime, timedelta
from unittest import mock

from conftest import PASSWORD
from fastapi.testclient import TestClient

from main import app
from models import RefreshToken
from routers.auth import prune_expired_sessions

LOGIN   = "/api/v1/auth/login"
REFRESH = "/api/v1/auth/refresh"


def login(client, email, password=PASSWORD):
    return client.post(LOGIN, json={"email": email, "password": password})


def refresh(client, token):
    return client.post(REFRESH, json={"refresh_token": token})


# ── Refresh tokens ────────────────────────────────────────────────────────────

def test_rotation_issues_a_new_token_and_retires_the_old(client, make_user):
    user = make_user()
    first = login(client, user.email).json()["refresh_token"]

    res = refresh(client, first)
    assert res.status_code == 200
    second = res.json()["refresh_token"]
    assert second != first
    assert refresh(client, second).status_code == 200


def test_reusing_a_rotated_token_revokes_its_whole_family(client, make_user, db):
    user = make_user()
    stolen = login(client, user.email).json()["refresh_token"]
    current = refresh(client, stolen).json()["refresh_token"]

    res = refresh(client, stolen)  # replayed by an attacker
    assert res.status_code == 401
    assert "reuse" in res.json()["detail"].lower()
    # The legitimate holder's newer token is revoked too.
    assert refresh(client, current).status_code == 401


def test_reuse_revocation_is_scoped_to_one_session_chain(client, make_user, db):
    """Reuse revokes the compromised chain (the token family), not the user's
    other devices. This matters for the shared guest: one visitor replaying a
    token must not sign every other visitor out."""
    user = make_user()
    laptop = login(client, user.email).json()["refresh_token"]
    phone  = login(client, user.email).json()["refresh_token"]

    refresh(client, laptop)
    refresh(client, laptop)  # reuse on the laptop chain

    assert refresh(client, phone).status_code == 200


def test_expired_refresh_token_is_rejected(client, make_user, db):
    user = make_user()
    raw = login(client, user.email).json()["refresh_token"]
    db.query(RefreshToken).update({"expires_at": datetime.now(UTC) - timedelta(seconds=1)})
    db.commit()
    assert refresh(client, raw).status_code == 401


# ── Lockout ───────────────────────────────────────────────────────────────────

def test_locks_after_threshold_then_unlocks_after_cooldown(client, make_user, db):
    user = make_user("analyst")
    for _ in range(5):
        assert login(client, user.email, "wrong-password").status_code == 401

    # Locked: even the right password is refused, with the same answer as a wrong
    # one, so a lock doesn't reveal that the account exists.
    locked = login(client, user.email)
    assert locked.status_code == 401
    assert locked.json()["detail"] == "Invalid email or password"
    db.refresh(user)
    assert user.locked_until > datetime.now(UTC)

    # Cooldown passes.
    user.locked_until = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert login(client, user.email).status_code == 200
    db.refresh(user)
    assert user.locked_until is None


def test_below_threshold_does_not_lock(client, make_user):
    user = make_user("analyst")
    for _ in range(4):
        login(client, user.email, "wrong-password")
    assert login(client, user.email).status_code == 200


def test_admins_get_only_a_short_lockout(client, make_user, db):
    admin = make_user("admin")
    for _ in range(5):
        login(client, admin.email, "wrong-password")
    db.refresh(admin)
    remaining = admin.locked_until - datetime.now(UTC)
    assert timedelta(0) < remaining <= timedelta(minutes=1)


def test_unknown_and_wrong_password_answer_the_same(client, make_user):
    user = make_user("analyst")
    unknown = login(client, "nobody@example.com", "wrong-password")
    wrong = login(client, user.email, "wrong-password")
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()


def test_login_rate_limit_returns_429(client, make_user):
    from routers.auth import limiter
    limiter.reset()
    limiter.enabled = True
    codes = [login(client, "nobody@example.com", "x" * 8).status_code for _ in range(6)]
    assert codes[:5] == [401] * 5
    assert codes[5] == 429


def test_prune_deletes_only_long_expired_sessions(make_user, db):
    user = make_user()
    now = datetime.now(UTC)
    for days_ago, name in [(3, "old"), (-1, "live")]:
        db.add(RefreshToken(user_id=user.id, token_hash=name, family_id=user.id,
                            expires_at=now - timedelta(days=days_ago)))
    db.commit()
    prune_expired_sessions()
    db.expire_all()
    assert [t.token_hash for t in db.query(RefreshToken).all()] == ["live"]


def test_prune_survives_an_unreachable_database():
    with mock.patch("routers.auth.SessionLocal", side_effect=Exception("unreachable")):
        prune_expired_sessions()


def test_startup_prunes_without_waiting_for_it():
    started, release = threading.Event(), threading.Event()

    def slow_prune():
        started.set()
        release.wait(10)

    with mock.patch("main.prune_expired_sessions", slow_prune), TestClient(app) as client:
        assert started.wait(5)
        assert client.get("/health").status_code == 200  # serving while the prune still runs
        release.set()
