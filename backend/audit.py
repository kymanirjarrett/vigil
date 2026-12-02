import uuid

from fastapi import Request
from sqlalchemy.orm import Session

from models import AuditLogEntry, User


def log_action(
    db: Session,
    action: str,
    request: Request,
    user: User = None,
    resource_type: str = None,
    resource_id: str = None,
    metadata: dict = None,
    commit: bool = True,
) -> None:
    """Append an immutable audit record. Never update or delete rows from audit_log.

    Pass commit=False to add the record to the caller's open transaction, so the
    change and its audit row are committed together or not at all."""
    ip = client_ip(request)
    ua = request.headers.get("user-agent")

    entry = AuditLogEntry(
        id=uuid.uuid4(),
        user_id=user.id if user else None,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        meta=metadata,
        ip_address=ip,
        user_agent=ua,
    )
    db.add(entry)
    if commit:
        db.commit()


def client_ip(request: Request) -> str | None:
    # Render sits behind Cloudflare, which sets True-Client-Ip to the address it
    # saw. Never trust the first X-Forwarded-For value: Render appends to that
    # header without stripping what the client sent, so it can be spoofed to
    # dodge brute-force lockouts.
    true_ip = request.headers.get("true-client-ip")
    if true_ip:
        return true_ip.strip()
    return request.client.host if request.client else None
