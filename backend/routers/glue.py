from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from data_sources import DataProvider, get_data_provider
from database import get_db
from models import AlertLog
from routers.anomalies import scan_job

router = APIRouter()

HEALTH_WINDOW = 10        # finished runs the success rate is taken over
ANOMALY_PENALTY = 25      # points off the health score per active anomaly
SPARKLINE_RUNS = 7
UNFINISHED = {"STARTING", "RUNNING", "STOPPING", "WAITING"}


def health_band(score: int) -> str:
    return "green" if score >= 80 else "amber" if score >= 50 else "red"


def job_summary(name: str, runs: list[dict], anomalies: list[dict], since: datetime) -> dict:
    """Card and table numbers for one job. `runs` is newest first."""
    finished = [r for r in runs if r["status"] not in UNFINISHED]
    window = finished[:HEALTH_WINDOW]
    success_rate = (
        round(100 * sum(r["status"] == "SUCCEEDED" for r in window) / len(window))
        if window else None
    )
    score = max(0, (success_rate if success_rate is not None else 100) - ANOMALY_PENALTY * len(anomalies))
    return {
        "name":             name,
        "health_score":     score,
        "health_band":      health_band(score),
        "success_rate":     success_rate,
        "active_anomalies": len(anomalies),
        "runs_last_24h":    sum(datetime.fromisoformat(r["started_on"]) >= since for r in runs),
        "last_status":      runs[0]["status"] if runs else None,
        # oldest first, so the sparkline reads left to right
        "sparkline":        [r["execution_time"] for r in finished[:SPARKLINE_RUNS]][::-1],
    }


@router.get("/jobs")
def list_glue_jobs(provider: DataProvider = Depends(get_data_provider)):
    jobs = provider.list_jobs()
    return {"count": len(jobs), "jobs": jobs, "source": provider.name}


@router.get("/summary")
def get_summary(
    provider: DataProvider = Depends(get_data_provider),
    db: Session = Depends(get_db),
):
    """Everything the summary cards and per-job sparklines need, in one request."""
    since = datetime.now(UTC) - timedelta(hours=24)
    jobs = [job_summary(j["name"], *scan_job(provider, j["name"]), since) for j in provider.list_jobs()]
    last_alert = db.query(AlertLog).order_by(AlertLog.sent_at.desc()).first()
    return {
        "totals": {
            "jobs":             len(jobs),
            "runs_last_24h":    sum(j["runs_last_24h"] for j in jobs),
            "active_anomalies": sum(j["active_anomalies"] for j in jobs),
            "last_alert": {
                "job_name": last_alert.job_name,
                "sent_at":  last_alert.sent_at.isoformat() if last_alert.sent_at else None,
            } if last_alert else None,
        },
        "jobs":   jobs,
        "source": provider.name,
    }


@router.get("/jobs/{job_name}/runs")
def get_job_runs(
    job_name: str,
    max_results: int = Query(20, ge=1, le=200),
    provider: DataProvider = Depends(get_data_provider),
):
    runs = provider.get_runs(job_name, max_results=max_results)
    return {"job_name": job_name, "count": len(runs), "runs": runs, "source": provider.name}
