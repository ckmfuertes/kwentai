# KwentAI

Mobile-first receipt and group bill splitter built with **FastAPI**, **PostgreSQL**, **Supabase Auth**, **Google Gemini**, and **Next.js**.

See [SPEC.md](SPEC.md), [AGENTS.md](AGENTS.md), [TASKS.md](TASKS.md), [PRODUCT.md](PRODUCT.md), and [DESIGN.md](DESIGN.md) for the specification, architecture rules, implementation plan, and visual system.

## Current Status

**Slices 1–8 code complete** (manual Supabase/Render/Vercel deploy runbook check remaining in `TASKS.md`):

- **Slice 1:** Monorepo scaffold, FastAPI `/healthz` skeleton with standard error envelopes and production config guardrails, local `postgres:16-alpine` via Docker Compose, multi-stage Dockerfile, and CI workflow.
- **Slice 2:** Pure integer minor-unit receipt math engine (`splitter.py`, `schemas/split.py`) with sign-aware Largest Remainder rounding, reconciliation, and paid-drift unit tests.
- **Slice 3:** Async SQLAlchemy 2.0 engine/session factory (`core/db.py`), `public.*` ORM models (`models/`), initial Alembic migration (`0001_initial_schema.py`), and idempotent Supabase trigger/RLS/backfill script (`supabase/bootstrap.sql`).
- **Slice 4:** Async JWKS JWT verification (`core/security.py`) with TTL cache and key-rotation refresh, access-control dependencies (`api/deps.py`) with `pending`/`active`/`disabled` gating and dev auto-provisioning, `/api/v1/me` (`GET`/`PATCH`), and offline RSA-signed tests (`tests/conftest.py`, `tests/test_security.py`).
- **Slice 5:** Atomic bills CRUD with `client_id` wiring, in-place participant reordering, paid-state preservation & balance drift, BOLA ownership checks (`get_owned_bill`), payment toggle & sharing endpoints, privacy-safe `GET /api/v1/share/{slug}`, stateless `POST /api/v1/split/preview`, curated `GET /api/v1/demo/bills`, and Postgres-backed integration tests.
- **Slice 6:** Stateless `POST /api/v1/receipts/scan` with `<= 5 MB` & JPEG/PNG/WebP magic-byte upload guards, two-tier UTC daily scan quotas (`DAILY_SCAN_LIMIT` / `GLOBAL_DAILY_SCAN_LIMIT`, excluding `upstream_error`), single `google-genai` structured extraction (`receipt_scanner.py`) with `429/503` fallback retry and 25s timeout, reconciliation summary reuse, and offline mocked tests (`tests/test_receipts_api.py`).
- **Slice 7:** Offline OpenAPI export (`scripts/export_openapi.py` -> `openapi.json`), generated TypeScript client (`openapi-typescript` + `openapi-fetch` with Bearer JWT middleware and scan retry wrapper), Next.js App Router frontend with Luminous Fintech landing & embedded live receipt splitter on `/`, Supabase Auth `/login` with pending/disabled holding screens, route-scoped neutral loading skeletons, branded 404, and manifest-only PWA icons.
- **Slice 8:** Authenticated `/bills` list with Profile Settings modal, client-side Canvas receipt image compressor (`image-compress.ts`, `<=1600px` JPEG `<1 MB` kept in memory across retries), unified `/bills/new` & `/bills/[id]` workspace (snap/upload or manual add, OCR warnings, inline assign & edit tabs, debounced `POST /api/v1/split/preview` with `AbortController`, Paid toggles, balance drift, Messenger/Viber copy warning, share link toggle/rotate with soft confirmation, delete confirmation, sticky `MobileTotalBar`), and public read-only `/s/[slug]` page. Cloud deploy runbook check remains manual.

## Repository Layout

```text
kwentai/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   └── 0001_initial_schema.py
│   │   └── env.py
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py           # Auth, active-profile, BOLA ownership & JWKS deps
│   │   │   └── v1/
│   │   │       ├── bills.py      # Bills CRUD, payment toggle & sharing endpoints
│   │   │       ├── demo.py       # GET /api/v1/demo/bills
│   │   │       ├── me.py         # GET/PATCH /api/v1/me
│   │   │       ├── receipts.py   # POST /api/v1/receipts/scan
│   │   │       ├── router.py     # Mounts v1 sub-routers
│   │   │       ├── share.py      # GET /api/v1/share/{slug}
│   │   │       └── split.py      # POST /api/v1/split/preview
│   │   ├── core/
│   │   │   ├── config.py         # Pydantic BaseSettings + prod guardrails
│   │   │   ├── db.py             # Async SQLAlchemy engine & session factory
│   │   │   ├── errors.py         # Standard error envelope handlers
│   │   │   └── security.py       # Async-safe JWKS cache + PyJWT verification
│   │   ├── models/               # SQLAlchemy 2.0 ORM (public.* only)
│   │   │   ├── __init__.py
│   │   │   ├── base.py           # DeclarativeBase, naming conventions, UTC timestamps
│   │   │   ├── bill.py           # bills, bill_participants, bill_items, bill_adjustments, item_allocations
│   │   │   ├── profile.py        # profiles
│   │   │   └── scan_log.py       # scan_logs
│   │   ├── schemas/
│   │   │   ├── bill.py           # Bill CRUD, preview, payment & sharing DTOs
│   │   │   ├── demo.py           # Demo bill DTOs
│   │   │   ├── profile.py        # Profile response & update DTOs
│   │   │   ├── receipt.py        # Extracted receipt & scan response DTOs
│   │   │   ├── share.py          # Public read-only bill DTOs
│   │   │   └── split.py          # Pure Pydantic v2 split DTOs
│   │   ├── services/
│   │   │   ├── bills.py          # Bill persistence, drift, sharing & split preview
│   │   │   ├── demo.py           # Static curated demo bills
│   │   │   ├── receipt_scanner.py # Sole google-genai integration + upload guards & quotas
│   │   │   └── splitter.py       # Pure receipt math engine
│   │   └── main.py               # FastAPI factory, CORS, /api/v1, GET /healthz
│   ├── scripts/
│   │   └── export_openapi.py     # Offline OpenAPI JSON export for frontend codegen
│   ├── supabase/
│   │   └── bootstrap.sql         # Supabase-only auth.users trigger + RLS + backfill
│   ├── tests/
│   │   ├── conftest.py           # Shared offline RSA/JWT auth & DB fixtures
│   │   ├── test_bills_api.py     # Bills CRUD, BOLA, reorder & paid-drift tests
│   │   ├── test_demo_api.py      # Demo bills & split preview tests
│   │   ├── test_health.py        # /healthz, error envelope & config guardrail tests
│   │   ├── test_receipts_api.py  # Offline receipt scanner, fallback & quota tests
│   │   ├── test_security.py      # Offline JWKS, auth gating & /api/v1/me tests
│   │   ├── test_share_api.py     # Public share toggle, rotate, revoke & privacy tests
│   │   └── test_splitter.py      # Receipt math & invariant tests
│   ├── .dockerignore
│   ├── .env.example
│   ├── .python-version           # Python 3.14
│   ├── alembic.ini
│   ├── Dockerfile                # Multi-stage uv build, non-root, PORT env
│   ├── openapi.json              # Exported OpenAPI schema for frontend codegen
│   ├── pyproject.toml
│   └── uv.lock
├── frontend/
│   ├── public/icons/             # 192x192 & 512x512 PWA icons
│   ├── src/
│   │   ├── app/
│   │   │   ├── (home)/           # / landing + embedded live receipt demo + loading.tsx
│   │   │   ├── bills/            # /bills list, /bills/new, /bills/[id] + loading.tsx
│   │   │   ├── login/            # /login + pending/disabled states + loading.tsx
│   │   │   ├── s/[slug]/         # Public read-only shared bill view + loading.tsx
│   │   │   ├── favicon.ico
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   ├── manifest.ts       # Manifest-only PWA config
│   │   │   └── not-found.tsx
│   │   ├── components/           # Feature components + ui/ Shadcn primitives
│   │   └── lib/                  # api/, supabase/, image-compress.ts, money.ts, summary.ts, participant-colors.ts
│   ├── .env.example
│   ├── components.json
│   ├── next.config.ts
│   ├── package.json
│   └── tsconfig.json
├── .github/workflows/ci.yml
├── docker-compose.yml            # Local postgres:16-alpine with healthcheck
├── AGENTS.md
├── DESIGN.md
├── PRODUCT.md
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

```powershell
# 4. Configure and run the frontend (in a second terminal)
Copy-Item frontend\.env.example frontend\.env
cd frontend
npm ci
npm run dev
```

For Supabase deployment (after `alembic upgrade head`), run `backend/supabase/bootstrap.sql` once in the Supabase SQL Editor.

## Verification Commands

```powershell
# Backend
docker compose up -d db
cd backend; uv run alembic upgrade head; uv run alembic downgrade base; uv run alembic upgrade head
cd backend; uv run ruff check .; uv run ruff format --check .; uv run pyright; uv run pytest -v
docker build -t kwentai-backend ./backend

# OpenAPI codegen & frontend
cd backend; uv run python scripts/export_openapi.py
cd frontend; npm run gen:api; npx tsc --noEmit; npm run lint; npm run build
```
