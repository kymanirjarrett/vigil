import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import settings
from audit import log_action
from data_sources import DataProvider, get_data_provider
from database import get_db
from models import AlertLog, User
from notifications import AlertConfigError, get_alert_sender
from permissions import SAMPLE_ALERT_PERMISSION, has_permission
from routers.anomalies import scan_job
from routers.auth import get_current_user, limiter

log = logging.getLogger(__name__)
router = APIRouter()

# Sample-only senders (the demo guest) always alert this placeholder inbox, so
# the public demo never stores an address a visitor typed.
DEMO_RECIPIENT = "oncall@example.com"


def require_alert_trigger(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> tuple[User, bool]:
    """(user, sample_only). Holders of alerts:trigger may alert anyone; holders
    of alerts:trigger:sample may only record simulated alerts on sample data."""
    if has_permission(current_user.role, "alerts:trigger", db):
        return current_user, False
    if settings.DATA_SOURCE == "seed" and has_permission(current_user.role, SAMPLE_ALERT_PERMISSION, db):
        return current_user, True
    raise HTTPException(status_code=403, detail="Insufficient permissions")


class AlertRequest(BaseModel):
    job_name: str
    recipient_email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@router.post("/trigger")
@limiter.limit("10/minute")
def trigger_alert(
    req: AlertRequest,
    request: Request,
    access: tuple[User, bool] = Depends(require_alert_trigger),
    provider: DataProvider = Depends(get_data_provider),
    sender=Depends(get_alert_sender),
    db: Session = Depends(get_db),
):
    """Scan a job for anomalies and send (or, on sample data, simulate) an alert."""
    current_user, sample_only = access
    recipient = DEMO_RECIPIENT if sample_only else req.recipient_email
    _, anomalies = scan_job(provider, req.job_name)
    if not anomalies:
        return {"sent": False, "reason": "No anomalies detected, no alert sent.", "job": req.job_name}

    try:
        delivery = sender.send(recipient, req.job_name, anomalies)
    except AlertConfigError as exc:
        log.error("alert not sent for job %s: %s", req.job_name, exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        # The recipient is personal data, so log the job only.
        log.exception("alert delivery failed for job %s", req.job_name)
        raise HTTPException(status_code=502, detail="Email delivery failed") from exc

    db.add(AlertLog(
        recipient       = recipient,
        job_name        = req.job_name,
        anomaly_count   = len(anomalies),
        sendgrid_status = delivery.status_code,
        simulated       = delivery.simulated,
    ))
    db.commit()

    log_action(db, "alert.triggered", request, user=current_user,
               resource_type="glue_job", resource_id=req.job_name,
               metadata={"anomaly_count": len(anomalies), "simulated": delivery.simulated})

    return {
        "sent":            True,
        "simulated":       delivery.simulated,
        "anomaly_count":   len(anomalies),
        "recipient":       recipient,
        "sendgrid_status": delivery.status_code,
    }
