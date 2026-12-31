# Vigil

**ETL observability for AWS Glue: monitoring, anomaly detection and alerting, on a security foundation built like an internal tool would need.**

[![CI](https://github.com/kymanirjarrett/vigil/actions/workflows/ci.yml/badge.svg)](https://github.com/kymanirjarrett/vigil/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> The live demo is linked in the repository's About section. **Try the demo** signs you in as a shared, read-only guest on sample pipeline data. The API runs on Render's free tier and sleeps when idle, so the first request after a while can take about a minute.

## Why

AWS Glue jobs fail quietly. Usually the first sign is a downstream user noticing stale data, hours after the job broke. CloudWatch has the raw signal, but turning it into something a team can watch takes real work. Vigil puts every job on one dashboard, flags runs that look wrong, and alerts someone before the failure reaches anyone downstream.

## Features

- **Pipeline health:** summary cards, a health score per job (success rate of its last 10 runs, minus 25 points per active anomaly), sparklines, 7- and 30-day trends, and per-job run history.
- **Anomaly detection:** flags runs more than 2 standard deviations slower than the job's other runs (leave-one-out, so jobs with few runs can still be flagged), and repeated failures.
- **Alerts:** one scan-and-alert action per job, recorded in history. Simulated on sample data; SendGrid email with live AWS data.
- **Access control:** admin, analyst and guest roles mapped to database-stored permissions, checked on every route; row-level security on every table.
- **Account security:** bcrypt, short-lived JWTs with rotating refresh tokens (reuse revokes the token family), TOTP two-factor with backup codes, rate-limited login and lockouts.
- **Security monitoring:** every login attempt recorded, brute-force and credential-stuffing detection, a security posture page, and an audit log the database itself keeps append-only.
- **Fast to use:** keyboard-friendly dashboard with Cmd/Ctrl K quick actions, and a landing page prerendered to HTML for search engines and AI crawlers.

## Architecture

```mermaid
flowchart LR
    U[Browser] --> FE

    subgraph Vercel
      FE["Frontend<br/>React 19 · Vite · React Router · Recharts<br/>landing page prerendered with react-dom/server"]
    end

    subgraph Render["Render (Docker)"]
      API["API<br/>FastAPI · SQLAlchemy 2 · Alembic<br/>SlowAPI rate limits · PyJWT<br/>bcrypt · PyOTP"]
      SEED["Seed data provider<br/>(default: DATA_SOURCE=seed)"]
      SIM["Simulated alert sender"]
    end

    subgraph Supabase
      DB[("PostgreSQL<br/>RLS on every table<br/>append-only audit trigger")]
    end

    FE -- "REST + JWT" --> API
    API --> DB
    API --> SEED
    API --> SIM
    API -. "DATA_SOURCE=aws (off)" .-> AWS["AWS Glue · Athena · S3<br/>via boto3"]
    API -. "DATA_SOURCE=aws (off)" .-> SG[SendGrid]
    CRON["Vercel cron (daily)<br/>/api/keepalive"] -- "SELECT 1 as keepalive role" --> DB
```

Dashed paths are built and tested but switched off in the deployed app. Permissions are checked in one dependency (`require_permission`) and audited writes go through one function (`log_action`), so authorization and auditing are not repeated per route.

**Tooling:** GitHub Actions CI (Ruff, pytest against a real Postgres, ESLint, Vitest, a production build and `npm audit`), plus Husky hooks with secretlint.

## Design decisions

- **Rate limits on every route.** The API is public and runs on one free instance, so everything except `/health` is capped at 120 requests a minute per client, with tighter limits on sign-in, sign-up and other expensive routes.
- **Limits live in memory, not Redis.** Counters reset on each deploy or spin-down, which is fine for a single instance. Redis is the upgrade if Vigil ever runs more than one.
- **The audit log is protected by the database.** A trigger rejects edits and deletes, so the log holds even if application code has a bug.
- **Row-level security closes the side door.** Supabase can expose tables through its own public API. The policies leave the public key with no access, so visitors only reach data through Vigil's permission checks.
- **Short-lived access tokens.** Refresh tokens rotate on every use, and reusing an old one revokes the whole token family.

## Why it runs on sample data

Vigil was built against a real AWS pipeline: a CloudFormation stack (Glue job, crawler, Athena, S3) and a GitHub Actions workflow that deployed it. Keeping that live meant paying for AWS once the free tier ended, and keeping long-lived AWS keys in the repository's secrets for a demo that mostly sits idle.

So the deploy workflow and the AWS keys were removed, and the app now defaults to a seed data provider: deterministic sample runs, laid out from the current time, that tell three stories (a job failing twice in a row, a one-off duration spike, and isolated failures that are deliberately not flagged). The demo keeps working without an AWS bill or credentials. The AWS provider and SendGrid sender are still in the code behind `DATA_SOURCE=aws`, and [`infra/`](infra/README.md) keeps the stack as reference.

**Database keep-alive:** Supabase pauses free projects after a week of inactivity, so a daily Vercel cron calls [`/api/keepalive`](frontend/api/keepalive.js), which runs `SELECT 1` as `keepalive`, a Postgres role that can connect but read nothing. It skips the API on purpose: Render's free instances don't wake for external schedulers, and GitHub disables schedules after 60 days without repository activity.

## Run it locally

```bash
git clone https://github.com/kymanirjarrett/vigil.git
cd vigil
npm run setup            # installs both apps and the git hooks
npm run reveal-secrets   # creates backend/.env from backend/.env.example
```

Fill in `backend/.env` (each variable is explained in [`backend/.env.example`](backend/.env.example)), then run each app in its own terminal:

```bash
npm run dev:backend    # FastAPI on :8000
npm run dev:frontend   # Vite on :5173
```

### Run the tests

```bash
# Backend: needs a disposable Postgres, never the production database
docker run -d --name vigil-test-pg -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:17
cd backend && pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://postgres:test@localhost:5433/postgres python -m pytest

# Frontend
cd frontend && npm test
```

## Project structure

| Path | What's there |
|---|---|
| `backend/` | FastAPI app: `routers/`, `data_sources/` (seed and aws), `alembic/` (migrations with RLS), `tests/`, plus the permissions, audit and detection modules |
| `frontend/` | React app: `src/components/`, `scripts/prerender.mjs` for the landing page, and `api/` for the keep-alive function |
| `infra/` | CloudFormation stack, Glue script and seed CSV, kept as reference |
| `.github/workflows/` | CI |
| `.husky/` | Pre-commit secret scan and pre-push checks |

## License

[MIT](LICENSE) © 2026 Kymani Jarrett
