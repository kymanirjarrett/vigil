# 1. Rate limiting

**Status:** accepted, 2026-12-02

## Context

Vigil's API is public (the demo needs no account), runs as one Render instance on the free tier, and uses a free-tier Postgres. Unlimited requests could burn CPU on bcrypt, fill tables with rows, or take the demo down. A board review found that only three routes had limits.

## Decision

SlowAPI keys every limit on the client IP from `audit.client_ip()` (Cloudflare's `True-Client-Ip`, falling back to the socket address).

| Route | Limit | Why |
|---|---|---|
| Every route by default | 120/minute (`API_RATE_LIMIT`) | Caps scripted abuse; normal dashboard use is far below it |
| `POST /auth/login` | 5/minute | Password guessing |
| `POST /auth/totp/verify-login` | 5/minute | 2FA code guessing; failures also count toward account lockout |
| `POST /auth/signup` | 5/minute | Account creation costs a bcrypt hash and several writes |
| `POST /auth/guest` | 10/minute | Each demo sign-in writes rows |
| `POST /auth/refresh` | 30/minute | Rotation writes a row per call |
| `POST /alerts/trigger` | 10/minute | Runs a scan and writes an alert |
| `GET /health/deep` | 6/minute | Public and touches the database; the keep-alive cron calls it every 3 days |
| `GET /health` | exempt | Uptime monitors; touches nothing but the process |

## Consequences

- Counters live in process memory: they reset on every deploy or Render spin-down, and each worker counts separately. That's acceptable for a single free instance. Moving to Redis (`storage_uri`) is the upgrade if Vigil ever runs more than one instance.
- `True-Client-Ip` is only trustworthy if Cloudflare always overwrites it. If a request can reach Render directly with its own header, the per-IP limits can be sidestepped. This needs one production check: send a login with a spoofed `True-Client-Ip` straight to the Render URL and see which IP `auth_events` records.
- The default limit is a global FastAPI dependency (`default_rate_limit`), not SlowAPI's middleware: the middleware can't see routes inside FastAPI's included routers and would silently exempt every route. It shares SlowAPI's storage, so `limiter.reset()` clears both.
- Tests turn the limiter off by default (shared test-client IP) and re-enable it in the tests that check a limit.
