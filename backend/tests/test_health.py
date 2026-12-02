"""The public health checks report status without leaking connection details."""
from unittest import mock


def test_deep_health_hides_database_error_details(client):
    with mock.patch("routers.health.SessionLocal",
                    side_effect=Exception('connection to server at "db.secret-host" (10.0.0.1), port 5432 failed')):
        res = client.get("/health/deep")
    assert res.status_code == 503
    assert res.json()["checks"]["database"] == {"status": "error"}
    assert "secret-host" not in res.text


def test_deep_health_is_rate_limited(client):
    from routers.auth import limiter
    limiter.reset()
    limiter.enabled = True  # off by default in tests; see conftest
    codes = [client.get("/health/deep").status_code for _ in range(7)]
    assert codes[:6] == [200] * 6 and codes[6] == 429


def test_every_route_has_a_default_rate_limit(client, make_user):
    from conftest import auth_header

    from routers.auth import limiter
    limiter.reset()
    limiter.enabled = True  # off by default in tests; see conftest
    headers = auth_header(make_user())
    codes = [client.get("/api/v1/auth/me", headers=headers).status_code for _ in range(121)]
    assert codes[:120] == [200] * 120 and codes[120] == 429
    # /health stays exempt for uptime monitors.
    assert all(client.get("/health").status_code == 200 for _ in range(130))


def test_deep_health_prunes_long_expired_sessions(client, make_user, db):
    from datetime import UTC, datetime, timedelta

    from models import RefreshToken
    user = make_user()
    now = datetime.now(UTC)
    for days_ago, name in [(3, "old"), (-1, "live")]:
        db.add(RefreshToken(user_id=user.id, token_hash=name, family_id=user.id,
                            expires_at=now - timedelta(days=days_ago)))
    db.commit()
    assert client.get("/health/deep").status_code == 200
    db.expire_all()
    assert [t.token_hash for t in db.query(RefreshToken).all()] == ["live"]
