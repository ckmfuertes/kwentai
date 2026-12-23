# KwentAI

Mobile-first receipt and group bill splitter built with **FastAPI**, **PostgreSQL**, **Supabase Auth**, **Google Gemini**, and **Next.js**.

See [SPEC.md](SPEC.md), [AGENTS.md](AGENTS.md), and [TASKS.md](TASKS.md) for the full specification, architecture rules, and implementation plan.

## Current Status

**Slices 1–3 complete** (next: Slice 4 — Supabase JWKS Auth, Access Control & Profile API):

- **Slice 1:** Monorepo scaffold, FastAPI `/healthz` skeleton with standard error envelopes and production config guardrails, local `postgres:16-alpine` via Docker Compose, multi-stage Dockerfile, and CI workflow.
- **Slice 2:** Pure integer minor-unit receipt math engine (`splitter.py`, `schemas/split.py`) with sign-aware Largest Remainder rounding, reconciliation, and paid-drift unit tests.
- **Slice 3:** Async SQLAlchemy 2.0 engine/session factory (`core/db.py`), `public.*` ORM models (`models/`), initial Alembic migration (`0001_initial_schema.py`), and idempotent Supabase trigger/RLS/backfill script (`supabase/bootstrap.sql`).

## Repository Layout

```text
kwentai/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   └── 0001_initial_schema.py
│   │   └── env.py
│   ├── app/
│   │   ├── core/
│   │   │   ├── config.py         # Pydantic BaseSettings + prod guardrails
│   │   │   ├── db.py             # Async SQLAlchemy engine & session factory
│   │   │   └── errors.py         # Standard error envelope handlers
│   │   ├── models/               # SQLAlchemy 2.0 ORM (public.* only)
│   │   │   ├── __init__.py
│   │   │   ├── base.py           # DeclarativeBase, naming conventions, UTC timestamps
│   │   │   ├── bill.py           # bills, bill_participants, bill_items, bill_adjustments, item_allocations
│   │   │   ├── profile.py        # profiles
│   │   │   └── scan_log.py       # scan_logs
│   │   ├── schemas/
│   │   │   └── split.py          # Pure Pydantic v2 split DTOs
│   │   ├── services/
│   │   │   └── splitter.py       # Pure receipt math engine
│   │   └── main.py               # FastAPI factory, CORS, GET /healthz
│   ├── supabase/
│   │   └── bootstrap.sql         # Supabase-only auth.users trigger + RLS + backfill
│   ├── tests/
│   │   ├── test_health.py        # /healthz, error envelope & config guardrail tests
│   │   └── test_splitter.py      # Receipt math & invariant tests
│   ├── .dockerignore
│   ├── .env.example
│   ├── .python-version           # Python 3.14
│   ├── alembic.ini
│   ├── Dockerfile                # Multi-stage uv build, non-root, PORT env
│   ├── pyproject.toml
│   └── uv.lock
├── .github/workflows/ci.yml
├── docker-compose.yml            # Local postgres:16-alpine with healthcheck
├── AGENTS.md
├── SPEC.md
└── TASKS.md
```

## Quick Start

```powershell
# 1. Start local Postgres 16
docker compose up -d db

# 2. Configure local backend environment (optional for local defaults)
Copy-Item backend\.env.example backend\.env

# 3. Install dependencies, apply migrations, and run the API
cd backend
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
```

Health check: `GET http://localhost:8000/healthz` -> `{"status": "ok"}`.

For Supabase deployment (after `alembic upgrade head`), run `backend/supabase/bootstrap.sql` once in the Supabase SQL Editor.

## Verification Commands

```powershell
docker compose up -d db
cd backend; uv run alembic upgrade head; uv run alembic downgrade base; uv run alembic upgrade head
cd backend; uv run ruff check .; uv run ruff format --check .; uv run pyright; uv run pytest -v
docker build -t kwentai-backend ./backend
```
