import hashlib
import logging
import os
import secrets
import uuid as uuid_lib
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError as JWTError
from limits import parse
from pydantic import BaseModel, Field
from slowapi import Limiter
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from audit import client_ip, log_action
from database import SessionLocal, get_db
from guest import GUEST_EMAIL, GuestAccountError, get_or_create_guest, is_guest
from models import AuthEvent, RefreshToken, User
from passwords import MAX_PASSWORD_BYTES, hash_password, verify_password

log = logging.getLogger(__name__)

router = APIRouter()
# Per real client, not per Render proxy. Policy: docs/adr/0001-rate-limiting.md.
limiter = Limiter(key_func=client_ip)
DEFAULT_LIMIT = parse(os.getenv("API_RATE_LIMIT", "120/minute"))


def default_rate_limit(request: Request) -> None:
    """App-wide limit, applied as a global dependency. SlowAPI's middleware can't
    see routes inside FastAPI's included routers, so it would exempt everything.
    Shares the limiter's storage, so limiter.reset() clears it too."""
    if not limiter.enabled or request.url.path == "/health":  # uptime monitors
        return
    if not limiter._limiter.hit(DEFAULT_LIMIT, "default", client_ip(request)):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail=f"Rate limit exceeded: {DEFAULT_LIMIT}")

ALGORITHM                   = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
REFRESH_TOKEN_EXPIRE_DAYS   = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS",   "7"))
MAX_LOGIN_ATTEMPTS          = int(os.getenv("MAX_LOGIN_ATTEMPTS",           "5"))
LOCKOUT_MINUTES             = int(os.getenv("LOCKOUT_MINUTES",              "15"))
# Admins get a short lockout: long enough to slow guessing, short enough that an
# attacker can't keep the only admins out for long.
ADMIN_LOCKOUT_MINUTES       = int(os.getenv("ADMIN_LOCKOUT_MINUTES",        "1"))

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")

# Checked against when the email has no account, so a miss costs the same bcrypt time.
_DUMMY_HASH = hash_password("no-account-has-this-password")

# Failed passwords and failed 2FA codes count toward the same lockout.
FAILURE_EVENTS = ("login_failure", "login_failure_2fa")


def lock_if_too_many_failures(db: Session, request: Request, user: User, now: datetime) -> None:
    """Lock the account after MAX_LOGIN_ATTEMPTS failures in the window. Admins get
    ADMIN_LOCKOUT_MINUTES; the shared guest is exempt so one visitor cannot lock it
    for everyone. All of them also sit behind the per-IP rate limits."""
    if is_guest(user):
        return
    window_start  = now - timedelta(minutes=LOCKOUT_MINUTES)
    failure_count = db.query(AuthEvent).filter(
        AuthEvent.email      == user.email,
        AuthEvent.event_type.in_(FAILURE_EVENTS),
        AuthEvent.created_at >= window_start,
    ).count()
    if failure_count >= MAX_LOGIN_ATTEMPTS:
        minutes = ADMIN_LOCKOUT_MINUTES if user.role == "admin" else LOCKOUT_MINUTES
        user.locked_until = now + timedelta(minutes=minutes)
        db.commit()
        log_action(db, "user.locked", request, user=user, resource_type="user", resource_id=str(user.id))


MIN_SECRET_BYTES = 32  # HS256 needs a key at least as long as its hash (RFC 7518 3.2)


def _secret_key() -> str:
    key = os.getenv("VIGIL_JWT_SECRET")
    if not key:
        raise RuntimeError("VIGIL_JWT_SECRET is not set in .env")
    return key


def check_secret_strength() -> None:
    """Warn at startup if the signing key is short enough to brute-force offline.
    shortcut: warns instead of refusing to boot, so an existing short production
    secret can't take the API down on deploy; make it fatal once the secret is rotated."""
    key = os.getenv("VIGIL_JWT_SECRET", "")
    if 0 < len(key.encode()) < MIN_SECRET_BYTES:
        logging.getLogger("vigil").error(
            "VIGIL_JWT_SECRET is %d bytes; use at least %d (openssl rand -hex 32)",
            len(key.encode()), MIN_SECRET_BYTES)


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _record_auth_event(db, request, event_type, email, user=None):
    db.add(AuthEvent(
        email=email,
        user_id=user.id if user else None,
        event_type=event_type,
        ip_address=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    ))
    db.commit()


def _user_dict(user: User) -> dict:
    return {
        "id":       str(user.id),
        "email":    user.email,
        "role":     user.role,
    }


def create_access_token(user: User) -> str:
    expire = datetime.now(UTC) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    return jwt.encode(
        {"sub": str(user.id), "email": user.email, "role": user.role, "exp": expire},
        _secret_key(),
        algorithm=ALGORITHM,
    )


def create_pre_auth_token(user_id: str) -> str:
    """Short-lived token issued after password verification when TOTP is required."""
    expire = datetime.now(UTC) + timedelta(minutes=5)
    return jwt.encode(
        {"sub": user_id, "stage": "pre_2fa", "exp": expire},
        _secret_key(),
        algorithm=ALGORITHM,
    )


def _issue_refresh_token(
    db: Session,
    user: User,
    request: Request,
    family_id=None,
) -> tuple[str, RefreshToken]:
    raw       = secrets.token_urlsafe(32)
    fid       = family_id if family_id else uuid_lib.uuid4()
    expires   = datetime.now(UTC) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    record    = RefreshToken(
        user_id    = user.id,
        token_hash = _hash_token(raw),
        family_id  = fid,
        expires_at = expires,
        ip_address = client_ip(request),
        user_agent = request.headers.get("user-agent"),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return raw, record


def prune_expired_sessions() -> None:
    """Delete refresh tokens expired over a day ago, so the table doesn't grow
    forever on the free tier. Never raises: it runs in the background at startup."""
    try:
        with SessionLocal() as db:
            cutoff = datetime.now(UTC) - timedelta(days=1)
            db.query(RefreshToken).filter(RefreshToken.expires_at < cutoff).delete()
            db.commit()
    except Exception:
        log.exception("could not prune expired sessions")


def issue_session(db: Session, user: User, request: Request) -> dict:
    """Access + refresh tokens for a completed sign-in (password, 2FA, or guest)."""
    refresh_raw, _ = _issue_refresh_token(db, user, request)
    return {
        "access_token":  create_access_token(user),
        "refresh_token": refresh_raw,
        "token_type":    "bearer",
        "user":          _user_dict(user),
    }


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload    = jwt.decode(token, _secret_key(), algorithms=[ALGORITHM],
                                options={"require": ["exp", "sub"]})
        user_id_str: str = payload.get("sub")
        # The pre-2FA token is signed with the same key; it must never pass as an access token.
        if not user_id_str or payload.get("stage"):
            raise credentials_exc
        user_id = uuid_lib.UUID(user_id_str)
    except (JWTError, ValueError):
        raise credentials_exc from None

    user = db.query(User).filter(User.id == user_id, User.is_active).first()
    if not user:
        raise credentials_exc
    return user


def require_account_manage(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Self-service account changes (2FA, sessions). The shared guest lacks it."""
    from permissions import has_permission  # permissions imports this module
    if not has_permission(current_user.role, "account:manage", db):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
    return current_user


# ── Request bodies ────────────────────────────────────────────────────────────

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)


class SignupRequest(BaseModel):
    email: str = Field(max_length=254, pattern=EMAIL_PATTERN)
    password: str = Field(max_length=1024)


# ── Responses ─────────────────────────────────────────────────────────────────
# Declared so the OpenAPI schema documents them, and so a field added to a
# returned dict by mistake (a hash, a secret) is dropped instead of sent.

class UserOut(BaseModel):
    id: str
    email: str
    role: str


class MeOut(UserOut):
    created_at: str | None
    last_login_at: str | None


class SessionOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str
    user: UserOut


class RefreshOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class RefreshRequest(BaseModel):
    refresh_token: str


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/signup", status_code=201, response_model=SessionOut)
@limiter.limit("5/minute")
def signup(req: SignupRequest, request: Request, db: Session = Depends(get_db)):
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    if len(req.password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=400, detail="Password must be at most 72 bytes")

    email    = _normalize_email(req.email)
    existing = db.query(User).filter(User.email == email).first()
    if existing or email == GUEST_EMAIL:
        raise HTTPException(status_code=409, detail="Email already registered")

    user = User(
        email         = email,
        password_hash = hash_password(req.password),
        role          = "analyst",
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # a concurrent signup took the email between the check and here
        db.rollback()
        raise HTTPException(status_code=409, detail="Email already registered") from None
    db.refresh(user)

    _record_auth_event(db, request, "signup", email, user)

    log_action(db, "user.signup", request, user=user, resource_type="user", resource_id=str(user.id))

    return issue_session(db, user, request)


@router.post("/login")
@limiter.limit("5/minute")
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = _normalize_email(req.email)
    user  = db.query(User).filter(User.email == email, User.is_active).first()

    now = datetime.now(UTC)

    # Every failure looks the same from outside (same status, same message, a bcrypt
    # check each time), so responses don't reveal which emails have accounts or
    # which accounts are locked.
    locked   = bool(user and user.locked_until and user.locked_until > now)
    password_ok = verify_password(req.password, user.password_hash if user else _DUMMY_HASH)

    if locked:
        _record_auth_event(db, request, "login_failure", email, user)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user or is_guest(user) or not password_ok:
        _record_auth_event(db, request, "login_failure", email, user)
        if user:
            lock_if_too_many_failures(db, request, user, now)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.locked_until:
        user.locked_until = None

    user.last_login_at = now
    db.commit()

    _record_auth_event(db, request, "login_success", email, user)

    log_action(db, "user.login", request, user=user, resource_type="user", resource_id=str(user.id))

    if user.totp_enabled:
        return {
            "requires_2fa": True,
            "temp_token":   create_pre_auth_token(str(user.id)),
        }

    return issue_session(db, user, request)


@router.post("/guest", response_model=SessionOut)
@limiter.limit("10/minute")
def guest_login(request: Request, db: Session = Depends(get_db)):
    """One-click demo access: normal tokens for the shared read-only guest."""
    try:
        user = get_or_create_guest(db)
    except GuestAccountError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                            detail="Demo access is unavailable") from None

    _record_auth_event(db, request, "guest_login", user.email, user)
    log_action(db, "user.guest_login", request, user=user, resource_type="user", resource_id=str(user.id))

    return issue_session(db, user, request)


@router.post("/refresh", response_model=RefreshOut)
@limiter.limit("30/minute")
def refresh_token(req: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    token_hash = _hash_token(req.refresh_token)
    record     = db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).first()

    if not record:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    now = datetime.now(UTC)

    if record.is_revoked:
        # Token reuse — entire family is compromised; revoke all siblings
        db.query(RefreshToken).filter(RefreshToken.family_id == record.family_id).update(
            {"is_revoked": True, "revoked_at": now}
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token reuse detected — all sessions revoked for security",
        )

    if record.expires_at < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    user = db.query(User).filter(User.id == record.user_id, User.is_active).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    # Rotate: claim the token atomically, so two concurrent refreshes with the same
    # token can't both pass the is_revoked check above. The loser is treated as reuse.
    claimed = db.query(RefreshToken).filter(
        RefreshToken.id == record.id, ~RefreshToken.is_revoked,
    ).update({"is_revoked": True, "revoked_at": now}, synchronize_session=False)
    db.commit()
    if claimed == 0:
        db.query(RefreshToken).filter(RefreshToken.family_id == record.family_id).update(
            {"is_revoked": True, "revoked_at": now}
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token reuse detected — all sessions revoked for security",
        )

    new_access      = create_access_token(user)
    new_refresh_raw, _ = _issue_refresh_token(db, user, request, family_id=record.family_id)

    return {
        "access_token":  new_access,
        "refresh_token": new_refresh_raw,
        "token_type":    "bearer",
    }


@router.post("/logout")
def logout(
    req: LogoutRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke this device's session chain (the refresh token's family). Without
    a refresh token, revoke all of the user's sessions, except for the shared
    guest, where that would sign out every other visitor."""
    now   = datetime.now(UTC)
    query = db.query(RefreshToken).filter(
        RefreshToken.user_id == current_user.id,
        ~RefreshToken.is_revoked,
    )
    if req and req.refresh_token:
        record = db.query(RefreshToken).filter(
            RefreshToken.token_hash == _hash_token(req.refresh_token),
            RefreshToken.user_id    == current_user.id,
        ).first()
        if record is None:
            return {"message": "Logged out"}
        query = query.filter(RefreshToken.family_id == record.family_id)
    elif is_guest(current_user):
        return {"message": "Logged out"}

    query.update({"is_revoked": True, "revoked_at": now}, synchronize_session=False)
    db.commit()
    return {"message": "Logged out"}


@router.get("/sessions")
def list_sessions(
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    now     = datetime.now(UTC)
    records = (
        db.query(RefreshToken)
        .filter(
            RefreshToken.user_id    == current_user.id,
            ~RefreshToken.is_revoked,
            RefreshToken.expires_at >  now,
        )
        .order_by(RefreshToken.created_at.desc())
        .all()
    )
    return {
        "sessions": [
            {
                "id":         str(r.id),
                "ip_address": r.ip_address,
                "user_agent": r.user_agent,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in records
        ]
    }


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    current_user: User = Depends(require_account_manage),
    db: Session = Depends(get_db),
):
    try:
        sid = uuid_lib.UUID(session_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid session ID") from None

    record = db.query(RefreshToken).filter(
        RefreshToken.id      == sid,
        RefreshToken.user_id == current_user.id,
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="Session not found")

    record.is_revoked = True
    record.revoked_at = datetime.now(UTC)
    db.commit()
    return {"message": "Session revoked"}


@router.get("/me", response_model=MeOut)
def me(current_user: User = Depends(get_current_user)):
    return {
        **_user_dict(current_user),
        "created_at":   current_user.created_at.isoformat()   if current_user.created_at   else None,
        "last_login_at": current_user.last_login_at.isoformat() if current_user.last_login_at else None,
    }
