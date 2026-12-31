import logging
import os
import threading
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

import settings  # noqa: F401  (validates DATA_SOURCE at startup)
from data_sources import DataSourceError, JobNotFoundError
from logging_config import configure_logging
from permissions import require_permission
from routers import (
    admin,
    alerts,
    anomalies,
    audit,
    auth,
    auth_anomalies,
    auth_events,
    glue,
    health,
    history,
    security,
    totp,
)
from routers.auth import (
    check_secret_strength,
    default_rate_limit,
    get_current_user,
    limiter,
    prune_expired_sessions,
)

# Schema is owned by Alembic and applied by start.sh before the server boots.
# Do not call Base.metadata.create_all() here: it creates tables without RLS,
# policies, or seed data, and it cannot add columns to existing tables.

configure_logging()
log = logging.getLogger("vigil")
check_secret_strength()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # In a thread, so a slow or unreachable database can't delay startup.
    # shortcut: runs once per start, enough while Render's free instance sleeps when
    # idle; move to a scheduled job if the API becomes always-on.
    threading.Thread(target=prune_expired_sessions, daemon=True).start()
    yield


app = FastAPI(
    title="Vigil API",
    description="ETL Monitoring & Observability Platform",
    version="1.0.0",
    lifespan=lifespan,
    dependencies=[Depends(default_rate_limit)],  # app-wide default limit
)
# One limiter for the whole app: a default for every route, tighter per-route
# limits on auth and expensive endpoints. Policy: docs/adr/0001-rate-limiting.md.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(JobNotFoundError)
def _job_not_found(_: Request, exc: JobNotFoundError):
    return JSONResponse(status_code=404, content={"detail": f"Job not found: {exc}"})


@app.exception_handler(DataSourceError)
def _data_source_error(_: Request, exc: DataSourceError):
    # The upstream message can name buckets, tables and accounts: log it, return a summary.
    log.error("data source error: %s", exc)
    return JSONResponse(status_code=502, content={"detail": "The pipeline data source is unavailable."})

_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Public — no auth required
app.include_router(health.router, tags=["Health"])
app.include_router(auth.router,  prefix="/api/v1/auth", tags=["Auth"])
app.include_router(totp.router,  prefix="/api/v1/auth", tags=["TOTP"])

# Protected — all routes require a valid Bearer token
_auth = [Depends(get_current_user)]
# The read permissions are real: revoking one on the Permissions page blocks the routes.
app.include_router(glue.router,      prefix="/api/v1/glue",      tags=["Glue"],
                   dependencies=[Depends(require_permission("jobs:read"))])
app.include_router(anomalies.router, prefix="/api/v1/anomalies", tags=["Anomalies"],
                   dependencies=[Depends(require_permission("anomalies:read"))])
app.include_router(alerts.router,    prefix="/api/v1/alerts",    tags=["Alerts"],    dependencies=_auth)
app.include_router(history.router,   prefix="/api/v1/history",   tags=["History"],   dependencies=_auth)
app.include_router(audit.router,      prefix="/api/v1/audit",       tags=["Audit"],       dependencies=_auth)
app.include_router(auth_events.router,    prefix="/api/v1/auth-events",    tags=["AuthEvents"],    dependencies=_auth)
app.include_router(auth_anomalies.router, prefix="/api/v1/auth-anomalies", tags=["AuthAnomalies"], dependencies=_auth)
app.include_router(admin.router,          prefix="/api/v1/admin",          tags=["Admin"],          dependencies=_auth)
app.include_router(security.router,       prefix="/api/v1/security",        tags=["Security"],       dependencies=_auth)
