import hashlib
import hmac
import os
import secrets
import time
from datetime import UTC, datetime

import jwt
import pyotp
from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, HTTPException, Request, status
from jwt import PyJWTError as JWTError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from audit import log_action
from database import get_db
from models import BackupCode, User
from routers.auth import (
    ALGORITHM,
    SessionOut,
    _record_auth_event,
    _secret_key,
    get_current_user,
    issue_session,
    limiter,
    lock_if_too_many_failures,
    require_account_manage,
)

router = APIRouter()

_ISSUER = "Vigil"


# ── helpers ───────────────────────────────────────────────────────────────────

def _decode_pre_auth_token(token: str) -> str:
    try:
        payload = jwt.decode(token, _secret_key(), algorithms=[ALGORITHM])
        if payload.get("stage") != "pre_2fa":
            raise ValueError("wrong stage")
        return payload["sub"]
    except (JWTError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired 2FA session") from None


# ── secrets at rest ──────────────────────────────────────────────────────────
# With TOTP_ENCRYPTION_KEY set (a Fernet key: Fernet.generate_key()), secrets are
# stored encrypted with a "fernet:" prefix. Without it they stay plaintext, so an
# app without the key keeps working; plaintext secrets are re-sealed on next use.
_SEALED = "fernet:"


def _fernet():
    key = os.getenv("TOTP_ENCRYPTION_KEY")
    return Fernet(key) if key else None


def _seal(secret: str) -> str:
    f = _fernet()
    return _SEALED + f.encrypt(secret.encode()).decode() if f else secret


def _open(stored: str) -> str:
    if stored.startswith(_SEALED):
        return _fernet().decrypt(stored[len(_SEALED):].encode()).decode()
    return stored


def _accept_totp(user: User, code: str, db: Session) -> bool:
    """Check a 6-digit code against the current time step and its neighbours,
    and accept each step at most once, so a seen code can't be replayed."""
    secret = _open(user.totp_secret)
    totp   = pyotp.TOTP(secret)
    now    = int(time.time() // 30)
    for step in (now - 1, now, now + 1):
        if hmac.compare_digest(totp.at(step * 30), code):
            if user.last_totp_step is not None and step <= user.last_totp_step:
                return False
            user.last_totp_step = step
            if not user.totp_secret.startswith(_SEALED):
                user.totp_secret = _seal(secret)
            db.commit()
            return True
    return False


def _normalize_code(code: str) -> str:
    return code.strip().upper().replace("-", "").replace(" ", "")


def _make_backup_codes(db: Session, user_id) -> list[str]:
    db.query(BackupCode).filter(BackupCode.user_id == user_id).delete()
    codes = []
    for _ in range(8):
        raw = secrets.token_hex(4).upper()   # 8-char hex, e.g. "A1B2C3D4"
        db.add(BackupCode(
            user_id   = user_id,
            code_hash = hashlib.sha256(raw.encode()).hexdigest(),
        ))
        codes.append(f"{raw[:4]}-{raw[4:]}")  # display as "A1B2-C3D4"
    db.commit()
    return codes


def _verify_code(user: User, raw_code: str, db: Session) -> bool:
    normalized = _normalize_code(raw_code)

    # TOTP (6 digits)
    if user.totp_secret and normalized.isdigit() and len(normalized) == 6:
        return _accept_totp(user, normalized, db)

    # Backup code (8 hex chars after stripping dash)
    if len(normalized) == 8:
        code_hash = hashlib.sha256(normalized.encode()).hexdigest()
        record = db.query(BackupCode).filter(
            BackupCode.user_id   == user.id,
            BackupCode.code_hash == code_hash,
            ~BackupCode.used,
        ).first()
        if record:
            record.used    = True
            record.used_at = datetime.now(UTC)
            db.commit()
            return True

    return False


# ── request bodies ─────────────────────────────────────────────────────────────

class ConfirmBody(BaseModel):
    code: str


class VerifyLoginBody(BaseModel):
    temp_token: str
    code: str


class DisableBody(BaseModel):
    code: str


# ── endpoints ──────────────────────────────────────────────────────────────────

@router.get("/totp/status")
def totp_status(current_user: User = Depends(get_current_user)):
    return {"enabled": current_user.totp_enabled}


@router.post("/totp/enroll")
def totp_enroll(
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    # Re-enrolling would replace the secret and switch 2FA off without proof of the
    # second factor; turning it off goes through /totp/disable, which asks for a code.
    if current_user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="Two-factor sign-in is already on. Turn it off first.")
    secret = pyotp.random_base32()
    uri    = pyotp.TOTP(secret).provisioning_uri(
        name        = current_user.email,
        issuer_name = _ISSUER,
    )
    current_user.totp_secret    = _seal(secret)
    current_user.totp_enabled   = False   # not yet confirmed
    current_user.last_totp_step = None
    db.commit()
    return {"secret": secret, "uri": uri}


@router.post("/totp/confirm")
def totp_confirm(
    body: ConfirmBody,
    request: Request,
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    if not current_user.totp_secret:
        raise HTTPException(status_code=400, detail="No pending TOTP enrollment — call /totp/enroll first")

    normalized = _normalize_code(body.code)
    if not (normalized.isdigit() and len(normalized) == 6):
        raise HTTPException(status_code=400, detail="Code must be a 6-digit number")

    if not _accept_totp(current_user, normalized, db):
        raise HTTPException(status_code=400, detail="Invalid code")

    current_user.totp_enabled = True
    db.commit()

    backup_codes = _make_backup_codes(db, current_user.id)

    log_action(db, "user.totp_enabled", request, user=current_user,
               resource_type="user", resource_id=str(current_user.id))

    return {"backup_codes": backup_codes}


@router.post("/totp/disable")
def totp_disable(
    body: DisableBody,
    request: Request,
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    if not current_user.totp_enabled:
        raise HTTPException(status_code=400, detail="2FA is not enabled")

    if not _verify_code(current_user, body.code, db):
        raise HTTPException(status_code=400, detail="Invalid code")

    current_user.totp_enabled   = False
    current_user.totp_secret    = None
    current_user.last_totp_step = None
    db.query(BackupCode).filter(BackupCode.user_id == current_user.id).delete()
    db.commit()

    log_action(db, "user.totp_disabled", request, user=current_user,
               resource_type="user", resource_id=str(current_user.id))

    return {"message": "2FA disabled"}


@router.post("/totp/backup-codes")
def regenerate_backup_codes(
    body: ConfirmBody,
    request: Request,
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    if not current_user.totp_enabled:
        raise HTTPException(status_code=400, detail="2FA is not enabled")

    if not _verify_code(current_user, body.code, db):
        raise HTTPException(status_code=400, detail="Invalid code")

    backup_codes = _make_backup_codes(db, current_user.id)

    log_action(db, "user.backup_codes_regenerated", request, user=current_user,
               resource_type="user", resource_id=str(current_user.id))

    return {"backup_codes": backup_codes}


@router.post("/totp/verify-login", response_model=SessionOut)
@limiter.limit("5/minute")
def totp_verify_login(
    body: VerifyLoginBody,
    request: Request,
    db: Session = Depends(get_db),
):
    user_id = _decode_pre_auth_token(body.temp_token)

    user = db.query(User).filter(User.id == user_id, User.is_active).first()
    if not user or not user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")

    now = datetime.now(UTC)
    if user.locked_until and user.locked_until > now:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail="Too many login attempts, please try again later")

    if not _verify_code(user, body.code, db):
        _record_auth_event(db, request, "login_failure_2fa", user.email, user)
        lock_if_too_many_failures(db, request, user, now)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid code")

    _record_auth_event(db, request, "login_success", user.email, user)

    return issue_session(db, user, request)
