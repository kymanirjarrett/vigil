"""The demo guest can record simulated alerts on sample data, and only there."""
from conftest import auth_header

import settings
from models import AlertLog
from permissions import invalidate_cache
from routers.alerts import DEMO_RECIPIENT

ALERT = {"job_name": "customer-data-pipeline", "recipient_email": "visitor@example.com"}


def test_guest_records_a_simulated_alert_to_the_demo_inbox(client, guest_headers, db):
    res = client.post("/api/v1/alerts/trigger", json=ALERT, headers=guest_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["sent"] is True and body["simulated"] is True
    assert body["recipient"] == DEMO_RECIPIENT  # the typed address is never stored
    assert db.query(AlertLog).one().recipient == DEMO_RECIPIENT


def test_guest_cannot_alert_outside_sample_data(client, guest_headers, monkeypatch):
    monkeypatch.setattr(settings, "DATA_SOURCE", "aws")
    res = client.post("/api/v1/alerts/trigger", json=ALERT, headers=guest_headers)
    assert res.status_code == 403


def test_analyst_still_cannot_trigger(client, make_user):
    invalidate_cache()
    res = client.post("/api/v1/alerts/trigger", json=ALERT, headers=auth_header(make_user("analyst")))
    assert res.status_code == 403


def test_admin_keeps_the_typed_recipient(client, make_user, db):
    res = client.post("/api/v1/alerts/trigger", json=ALERT, headers=auth_header(make_user("admin")))
    assert res.status_code == 200
    assert db.query(AlertLog).one().recipient == "visitor@example.com"
