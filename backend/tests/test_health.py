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
