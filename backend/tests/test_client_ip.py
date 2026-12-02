from starlette.requests import Request

from audit import client_ip


def request(headers: dict, host="10.0.0.5") -> Request:
    return Request({
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (host, 1234),
    })


def test_spoofed_x_forwarded_for_is_ignored():
    assert client_ip(request({"X-Forwarded-For": "1.2.3.4, 203.0.113.9"})) == "10.0.0.5"


def test_true_client_ip_is_used_when_present():
    headers = {"True-Client-Ip": "203.0.113.9", "X-Forwarded-For": "1.2.3.4"}
    assert client_ip(request(headers)) == "203.0.113.9"


def test_falls_back_to_socket_address():
    assert client_ip(request({})) == "10.0.0.5"


def test_short_jwt_secret_is_reported(monkeypatch, caplog):
    import logging

    from routers.auth import check_secret_strength
    # Alembic's fileConfig (run by the test migrations) disables existing loggers.
    monkeypatch.setattr(logging.getLogger("vigil"), "disabled", False)
    monkeypatch.setenv("VIGIL_JWT_SECRET", "short")
    check_secret_strength()
    assert "VIGIL_JWT_SECRET is 5 bytes" in caplog.text
