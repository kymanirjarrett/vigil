import logging
import time
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from database import get_db
from models import Permission, Role, RolePermission, User
from routers.auth import get_current_user

log = logging.getLogger(__name__)

# Static fallback used if DB tables aren't reachable yet
PERMISSIONS = {
    "admin": {
        "jobs:read", "jobs:read:live", "alerts:read", "alerts:trigger",
        "anomalies:read", "users:read", "users:manage", "audit:read",
        "security:read", "account:manage",
    },
    "analyst": {
        "jobs:read", "alerts:read", "anomalies:read", "account:manage",
    },
    "guest": {
        "jobs:read", "alerts:read", "anomalies:read", "security:read:sample",
        "alerts:trigger:sample",
    },
}

# Short TTL: invalidate_cache() only clears the worker that made a change, so
# other workers pick up grants within this many seconds.
_CACHE_TTL = 30
_perm_cache: dict = {}
_cache_ts: float = 0.0


def invalidate_cache() -> None:
    global _cache_ts
    _cache_ts = 0.0


def _load_permissions(db: Session) -> dict:
    global _perm_cache, _cache_ts
    now = time.monotonic()
    if _perm_cache and (now - _cache_ts) < _CACHE_TTL:
        return _perm_cache
    try:
        # One query for every role's permissions (roles with none still appear).
        rows = (
            db.query(Role.name, Permission.name)
            .outerjoin(RolePermission, RolePermission.role_id == Role.id)
            .outerjoin(Permission, Permission.id == RolePermission.permission_id)
            .all()
        )
        result: dict = {}
        for role_name, perm_name in rows:
            perms = result.setdefault(role_name, set())
            if perm_name:
                perms.add(perm_name)
        if result:
            _perm_cache = result
            _cache_ts = now
        return result or PERMISSIONS
    except SQLAlchemyError:
        log.exception("permissions: database unavailable, using the static map")
        return PERMISSIONS


def has_permission(role: str, permission: str, db: Session = None) -> bool:
    perms = _load_permissions(db) if db is not None else PERMISSIONS
    return permission in perms.get(role, set())


def require_permission(permission: str):
    def checker(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        if not has_permission(current_user.role, permission, db):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user
    return checker


SAMPLE_SECURITY_PERMISSION = "security:read:sample"
SAMPLE_ALERT_PERMISSION = "alerts:trigger:sample"


@dataclass(frozen=True)
class SecurityViewer:
    user: User
    sample: bool  # True: serve synthetic security data, never real rows


def require_security_view(permission: str):
    """Guard for security pages. Holders of `permission` see real data;
    holders of security:read:sample (the guest) see synthetic data; everyone
    else gets 403. Routes must branch on `viewer.sample`."""
    def checker(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> SecurityViewer:
        if has_permission(current_user.role, permission, db):
            return SecurityViewer(current_user, sample=False)
        if has_permission(current_user.role, SAMPLE_SECURITY_PERMISSION, db):
            return SecurityViewer(current_user, sample=True)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions",
        )
    return checker
