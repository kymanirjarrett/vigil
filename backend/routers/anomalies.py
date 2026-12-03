from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from anomaly_detection import detect_anomalies
from data_sources import DataProvider, get_data_provider
from database import get_db

router = APIRouter()


def scan_job(provider: DataProvider, job_name: str) -> tuple[list, list]:
    """Fetch a job's recent runs and run the anomaly rules over them."""
    runs = provider.get_runs(job_name, max_results=50)
    anomalies = detect_anomalies(runs)
    for a in anomalies:
        a["job_name"] = job_name
    return runs, anomalies


@router.get("/jobs/{job_name}/anomalies")
def get_job_anomalies(job_name: str, provider: DataProvider = Depends(get_data_provider)):
    runs, anomalies = scan_job(provider, job_name)
    return {
        "job_name":      job_name,
        "runs_analyzed": len(runs),
        "anomaly_count": len(anomalies),
        "anomalies":     anomalies,
        "source":        provider.name,
    }


def _scan_all(provider: DataProvider) -> tuple[list, list]:
    jobs = provider.list_jobs()
    found = []
    for job in jobs:
        found.extend(scan_job(provider, job["name"])[1])
    return jobs, found


def _summary(provider: DataProvider, jobs: list, found: list) -> dict:
    return {
        "jobs_scanned":  len(jobs),
        "anomaly_count": len(found),
        "anomalies":     found,
        "source":        provider.name,
    }


@router.get("/summary")
def get_all_anomalies(provider: DataProvider = Depends(get_data_provider)):
    """Current anomalies across every job. Read-only."""
    return _summary(provider, *_scan_all(provider))


@router.post("/scan")
def scan_and_record(
    provider: DataProvider = Depends(get_data_provider),
    db: Session = Depends(get_db),
):
    """Re-scan every job and record what it finds in the anomaly history."""
    jobs, found = _scan_all(provider)
    provider.record_anomalies(db, found)
    return _summary(provider, jobs, found)
