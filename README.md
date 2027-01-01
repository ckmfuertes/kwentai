# KwentAI

Mobile-first group receipt and bill splitter built with **FastAPI**, **PostgreSQL**, **Supabase Auth**, **Google Gemini**, and **Next.js**.

Snap a receipt, fix any OCR typo, assign items individually, evenly, or by quantity weight, copy a chat-ready summary, share a live read-only link, and track who has paid—even after post-share edits.

<a href="https://kwentai.vercel.app">
  <img src="docs/screenshots/hero-landing.jpg" alt="KwentAI landing page and live interactive receipt demo" />
</a>
<p align="center">
  <a href="https://kwentai.vercel.app"><strong>Live Demo — kwentai.vercel.app ↗</strong></a>
</p>

<table>
  <tr>
    <td width="33.3%"><img src="docs/screenshots/edit-receipt.jpg" alt="KwentAI — Edit receipt details and participants" /></td>
    <td width="33.3%"><img src="docs/screenshots/assign-items.jpg" alt="KwentAI — Assign items and live split breakdown" /></td>
    <td width="33.3%"><img src="docs/screenshots/shared-link.jpg" alt="KwentAI — Public read-only share view" /></td>
  </tr>
  <tr>
    <td align="center"><strong>1. Add the receipt</strong><br /><sub>Details, people &amp; totals</sub></td>
    <td align="center"><strong>2. Assign items</strong><br /><sub>Evenly or by quantity</sub></td>
    <td align="center"><strong>3. Share with friends</strong><br /><sub>Live link, zero login</sub></td>
  </tr>
</table>

---

## Architecture Highlights

- **Exact Integer Minor-Unit Math (`backend/app/services/splitter.py`):** Zero floating-point money anywhere in the backend. Uses sign-aware Largest Remainder rounding with deterministic tie-breaking, informational VAT-inclusive tax handling, proportional vs. equal adjustments, and a hard invariant check (`sum(participants) + unassigned == computed_total`).
- **Non-Destructive Paid Drift Tracking:** `PUT /api/v1/bills/{bill_id}` updates retained participants in place inside a single transaction (preserving `is_paid`, `paid_at`, and `paid_amount_minor`) while computing signed balance drift (`paid_drift_minor`) after edits.
- **Async JWKS Auth & Strict Ownership:** Verifies Supabase asymmetric JWTs (`RS256`/`ES256`) locally via an async `httpx` JWKS cache with key-rotation refresh and a 30s cooldown against forged `kid` floods. Every owner-scoped route enforces `get_owned_bill` (`404` on missing or foreign bills).
- **Privacy-First Receipt Scanning:** Images are resized in the browser (`<=1600px` JPEG held in memory), checked by size (`<= 5 MB`) and magic bytes, extracted via a single typed `google-genai` call with model fallback and two-tier Postgres UTC daily quotas, and **never persisted** to disk or storage.
- **Public Share Links Without PII:** `GET /api/v1/share/{slug}` serves live read-only breakdowns with opaque IDs and zero `owner_id`, `email`, or internal auth IDs.
- **End-to-End Type Safety:** Offline OpenAPI export (`scripts/export_openapi.py` -> `openapi.json`) drives `openapi-typescript` + `openapi-fetch` in the frontend. Server Components never call FastAPI directly, keeping Render Free cold starts non-blocking.

## Tech Stack

| Layer             | Stack                                                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Backend           | Python 3.14, `uv`, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async `asyncpg`), Alembic, `PyJWT[crypto]`, `httpx`, `google-genai` |
| Frontend          | Next.js App Router, strict TypeScript, Tailwind CSS, Shadcn/ui, `openapi-typescript`, `openapi-fetch`, `@supabase/supabase-js`   |
| Database & Auth   | PostgreSQL 16 (local Docker) / Supabase Free (Session Pooler + RLS)                                                                    |
| Hosting ($0 Tier) | Vercel Hobby (frontend), Render Free (Docker backend), Google AI Studio Free (Gemini OCR)                                              |
| Quality           | `ruff`, `pyright`, `pytest`, `tsc`, `eslint`, `vitest`, `playwright` (Chromium), GitHub Actions CI                                |

## Repository Structure

```text
kwentai/
├── backend/
│   ├── alembic/                # public.* migrations only (no auth.users coupling)
│   ├── app/
│   │   ├── api/                # Auth/BOLA dependencies & /api/v1 routers
│   │   ├── core/               # Config guardrails, async DB, error envelopes, JWKS security
│   │   ├── models/             # SQLAlchemy 2.0 ORM models
│   │   ├── schemas/            # Pydantic v2 DTOs & request size limits
│   │   ├── services/           # Pure splitter, bills/sharing, Gemini scanner, demo bills
│   │   └── main.py             # FastAPI factory, CORS, /api/v1, /healthz
│   ├── scripts/export_openapi.py
│   ├── supabase/bootstrap.sql  # Trigger, RLS & backfill (run once in Supabase SQL Editor)
│   ├── tests/                  # Offline unit tests + Postgres-backed API tests
│   ├── Dockerfile              # Multi-stage uv build, non-root, includes Alembic
│   ├── openapi.json            # Exported schema for frontend codegen
│   └── pyproject.toml
├── frontend/
│   ├── public/icons/           # 192x192 & 512x512 PWA icons
│   ├── src/
│   │   ├── app/                # /, /login, /bills, /bills/new, /bills/[id], /s/[slug]
│   │   ├── components/         # Feature components + Shadcn/ui primitives
│   │   └── lib/                # OpenAPI client, Supabase helper, draft/hooks, formatting
│   ├── tests/                  # Vitest unit tests + Playwright mocked E2E flows
│   └── package.json
├── docs/
│   ├── SPEC.md                 # Full product & API specification
│   ├── DESIGN.md               # Visual tokens & component system
│   ├── PRODUCT.md              # Product principles & brand voice
│   ├── TASKS.md                # Implementation plan & deploy checklist
│   └── v2.md                   # Post-MVP scaling & polish backlog
├── docker-compose.yml          # Local postgres:16-alpine
├── AGENTS.md                   # Architecture boundaries & coding rules
└── LICENSE
```

## Quick Start

```powershell
# 1. Start local Postgres 16
docker compose up -d db

# 2. Configure & run the backend
Copy-Item backend\.env.example backend\.env
cd backend
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
```

Health check: `GET http://localhost:8000/healthz` -> `{"status": "ok"}`.

```powershell
# 3. Configure & run the frontend (second terminal)
Copy-Item frontend\.env.example frontend\.env
cd frontend
npm ci
npm run dev
```

For Supabase deployment (after `alembic upgrade head`), run `backend/supabase/bootstrap.sql` once in the Supabase SQL Editor.

## Verification

```powershell
# Backend
docker compose up -d db
cd backend; uv run alembic upgrade head; uv run ruff check .; uv run ruff format --check .; uv run pyright; uv run pytest -v
docker build -t kwentai-backend ./backend

# OpenAPI codegen & frontend
cd backend; uv run python scripts/export_openapi.py
cd frontend; npm run gen:api; npx tsc --noEmit; npm run lint; npm run test; npm run build; npm run test:e2e
```

## Documentation

- [docs/SPEC.md](docs/SPEC.md) — Domain math, relational schema, API contracts, and edge cases
- [docs/DESIGN.md](docs/DESIGN.md) — Luminous Fintech design tokens, typography, and component inventory
- [docs/PRODUCT.md](docs/PRODUCT.md) — Product principles, users, and brand voice
- [AGENTS.md](AGENTS.md) — Import boundaries, security guardrails, and conventions
- [docs/v2.md](docs/v2.md) — Post-MVP scaling and polish backlog
