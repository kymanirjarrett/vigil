"""GET /api/v1/glue/trends?days=7|30: the dashboard trend chart."""
from datetime import UTC, datetime, timedelta

import pytest
from conftest import auth_header

from models import AlertLog


@pytest.mark.parametrize("days", [7, 30])
def test_trends_cover_each_day(client, make_user, days):
    res = client.get(f"/api/v1/glue/trends?days={days}", headers=auth_header(make_user()))
    assert res.status_code == 200
    body = res.json()
    series = body["series"]
    assert body["days"] == days and len(series) == days
    assert series[-1]["date"] == datetime.now(UTC).date().isoformat()
    # 30 days of daily sample runs fill the window.
    assert all(day["durations"] for day in series)
    assert sum(day["anomalies"] for day in series) == 2


def test_trend_durations_skip_failed_runs(client, make_user):
    series = client.get("/api/v1/glue/trends?days=7", headers=auth_header(make_user())).json()["series"]
    # customer-data-pipeline's two newest runs failed, so its newest day has no average.
    assert "customer-data-pipeline" not in series[-1]["durations"]
    assert max(d["durations"].get("ml-feature-extraction", 0) for d in series) > 4000  # the spike


def test_trends_count_alerts_per_day(client, make_user, db):
    old = datetime.now(UTC) - timedelta(days=40)
    db.add_all([
        AlertLog(recipient="a@example.com", job_name="j", anomaly_count=1),
        AlertLog(recipient="a@example.com", job_name="j", anomaly_count=1),
        AlertLog(recipient="a@example.com", job_name="j", anomaly_count=1, sent_at=old),
    ])
    db.commit()
    series = client.get("/api/v1/glue/trends?days=30", headers=auth_header(make_user())).json()["series"]
    assert sum(d["alerts"] for d in series) == 2  # the 40-day-old alert is outside the window
    assert series[-1]["alerts"] == 2


@pytest.mark.parametrize("days", ["14", "0", "abc", "-7"])
def test_trends_reject_other_windows(client, make_user, days):
    res = client.get(f"/api/v1/glue/trends?days={days}", headers=auth_header(make_user()))
    assert res.status_code == 422


def test_trends_require_auth(client):
    assert client.get("/api/v1/glue/trends").status_code == 401
