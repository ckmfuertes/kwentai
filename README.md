# KwentAI

Mobile-first receipt and group bill splitter built with **FastAPI**, **PostgreSQL**, **Supabase Auth**, **Google Gemini**, and **Next.js**.

See [SPEC.md](SPEC.md), [AGENTS.md](AGENTS.md), and [TASKS.md](TASKS.md) for the full specification, architecture rules, and implementation plan.

## Current Status

**Slice 1** — Monorepo scaffold, FastAPI `/healthz` skeleton with standard error envelopes and production config guardrails, local `postgres:16-alpine` via Docker Compose, multi-stage Dockerfile, and CI workflow.

## Repository Layout

```text
kwentai/
├── backend/
│   ├── app/
│   │   ├── core/
│   │   │   ├── config.py     # Pydantic BaseSettings + prod guardrails
│   │   │   └── errors.py     # Standard error envelope handlers
│   │   └── main.py           # FastAPI factory, CORS, GET /healthz
│   ├── tests/
│   │   └── test_health.py    # /healthz, error envelope & config guardrail tests
│   ├── .dockerignore
│   ├── .env.example
│   ├── .python-version       # Python 3.14
│   ├── Dockerfile            # Multi-stage uv build, non-root, PORT env
│   ├── pyproject.toml
│   └── uv.lock
├── .github/workflows/ci.yml
├── docker-compose.yml        # Local postgres:16-alpine with healthcheck
├── AGENTS.md
├── SPEC.md
└── TASKS.md
```

## Quick Start (Slice 1)

```powershell
# 1. Start local Postgres 16
docker compose up -d db

# 2. Configure local backend environment (optional for /healthz)
Copy-Item backend\.env.example backend\.env

# 3. Install dependencies and run the API
cd backend
uv sync --frozen
uv run uvicorn app.main:app --reload --port 8000
```

Health check: `GET http://localhost:8000/healthz` -> `{"status": "ok"}`.

## Verification Commands

```powershell
docker compose up -d db
cd backend; uv run ruff check .; uv run ruff format --check .; uv run pyright; uv run pytest -v
docker build -t kwentai-backend ./backend
```
