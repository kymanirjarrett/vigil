"""GET /api/v1/glue/summary: the dashboard cards and per-job sparklines."""
from datetime import UTC, datetime, timedelta

from conftest import auth_header

from models import AlertLog
from routers.glue import health_band, job_summary

NOW = datetime(2026, 1, 1, 12, tzinfo=UTC)


def _run(status="SUCCEEDED", hours_ago=0, seconds=100):
    return {"status": status, "started_on": str(NOW - timedelta(hours=hours_ago)), "execution_time": seconds}


def test_health_score_is_success_rate_minus_25_per_anomaly():
    runs = [_run("FAILED", h) for h in range(2)] + [_run(hours_ago=h) for h in range(2, 12)]
    summary = job_summary("job", runs, [{"type": "CONSECUTIVE_FAILURES"}], NOW - timedelta(hours=24))
    # last 10 finished runs: 2 failed, 8 succeeded -> 80, minus 25 for one anomaly
    assert summary["success_rate"] == 80
    assert summary["health_score"] == 55
    assert summary["health_band"] == "amber"


def test_health_score_ignores_running_runs_and_never_goes_negative():
    runs = [_run("RUNNING")] + [_run("FAILED", h) for h in range(1, 4)]
    summary = job_summary("job", runs, [{}] * 2, NOW - timedelta(hours=24))
    assert summary["success_rate"] == 0
    assert summary["health_score"] == 0
    assert summary["last_status"] == "RUNNING"


def test_runs_last_24h_and_sparkline_order():
    runs = [_run(hours_ago=h, seconds=s) for h, s in [(1, 30), (23, 20), (25, 10)]]
    summary = job_summary("job", runs, [], NOW - timedelta(hours=24))
    assert summary["runs_last_24h"] == 2
    assert summary["sparkline"] == [10, 20, 30]  # oldest first


def test_health_bands():
    assert [health_band(s) for s in (100, 80, 79, 50, 49, 0)] == [
        "green", "green", "amber", "amber", "red", "red",
    ]


def test_summary_endpoint_on_seed_data(client, make_user, db):
    db.add(AlertLog(recipient="oncall@example.com", job_name="customer-data-pipeline",
                    anomaly_count=1, simulated=True))
    db.commit()

    res = client.get("/api/v1/glue/summary", headers=auth_header(make_user()))
    assert res.status_code == 200
    body = res.json()
    jobs = {j["name"]: j for j in body["jobs"]}

    # The sample-data stories, as the cards show them.
    assert jobs["customer-data-pipeline"]["health_band"] == "red"     # two failures in a row
    assert jobs["ml-feature-extraction"]["health_band"] == "amber"    # duration spike
    assert jobs["revenue-aggregation"]["health_band"] == "green"
    assert jobs["revenue-aggregation"]["runs_last_24h"] == 24          # hourly job
    assert all(len(j["sparkline"]) == 7 for j in jobs.values())

    totals = body["totals"]
    assert totals["jobs"] == 4
    assert totals["active_anomalies"] == 2
    assert totals["runs_last_24h"] == sum(j["runs_last_24h"] for j in jobs.values())
    assert totals["last_alert"]["job_name"] == "customer-data-pipeline"
    assert "recipient" not in totals["last_alert"]


def test_summary_without_alerts(client, make_user):
    res = client.get("/api/v1/glue/summary", headers=auth_header(make_user()))
    assert res.json()["totals"]["last_alert"] is None


def test_summary_requires_auth(client):
    assert client.get("/api/v1/glue/summary").status_code == 401
