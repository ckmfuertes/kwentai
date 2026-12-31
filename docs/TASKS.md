# KwentAI — Phased Implementation Plan (`TASKS.md`)

> 8 vertically sliced milestones targeting a clean, tested v1 MVP in **5–7 days**. Complete and verify each slice before starting the next.

---

## Slice 1 — Monorepo Scaffold, Local Docker Postgres & CI Pipeline (Day 1 AM)

**Goal:** Establish a runnable FastAPI `/healthz` skeleton, local `postgres:16-alpine` database, production multi-stage Dockerfile, and free-tier CI workflow.

**Target Files:**

- `backend/pyproject.toml`, `backend/uv.lock`
- `backend/app/__init__.py`, `backend/app/main.py`
- `backend/app/core/config.py`, `backend/app/core/errors.py`
- `backend/tests/test_health.py`
- `backend/Dockerfile`, `backend/.dockerignore`, `backend/.env.example`
- `docker-compose.yml`
- `.github/workflows/ci.yml`
- `.gitignore`, `README.md`

**Deliverables:**

- [X] Configure `uv` project with FastAPI, Pydantic v2, `pydantic-settings`, SQLAlchemy 2.0, `asyncpg`, Alembic, `httpx`, `PyJWT[crypto]`, `google-genai`, `python-multipart`, plus dev deps (`ruff`, `pyright`, `pytest`, `pytest-asyncio`).
- [X] `Settings` loads all env vars from `SPEC.md` §4.4 (including `DAILY_SCAN_LIMIT` default `15` and `GLOBAL_DAILY_SCAN_LIMIT` default `100`) and raises `ValueError` at startup if `ENVIRONMENT == "production"` and `DEV_AUTO_PROVISION_ACTIVE_PROFILE == True`.
- [X] `GET /healthz` returns `{"status": "ok"}`; global error handlers emit `{"error": {"code", "message", "details"}}`; CORS reads `CORS_ORIGINS`.
- [X] `backend/tests/test_health.py` tests `GET /healthz` and the production `DEV_AUTO_PROVISION_ACTIVE_PROFILE` startup `ValueError` so `pytest` never fails with exit code 5.
- [X] Multi-stage `backend/Dockerfile` uses `uv`, non-root user, and runs uvicorn bound to `0.0.0.0:${PORT:-8000}`.
- [X] `docker-compose.yml` defines `db` (`postgres:16-alpine` with healthcheck).
- [X] `.github/workflows/ci.yml` runs backend (`ruff`, `pyright`, `pytest` against `postgres:16-alpine` service) and frontend jobs (`tsc --noEmit`, `lint`, `build` once `frontend/` exists).

**Verification:**

```powershell
docker compose up -d db
cd backend; uv run ruff check .; uv run pyright; uv run pytest -v
docker build -t kwentai-backend ./backend
```

Expected: Postgres healthy, lint/typecheck clean, Docker image builds successfully.

---

## Slice 2 — Pure Receipt Math Engine (`splitter.py`) & Unit Tests (Day 1 PM)

**Goal:** Implement and exhaustively test the zero-dependency integer minor-unit splitting and reconciliation engine.

**Target Files:**

- `backend/app/schemas/split.py`
- `backend/app/services/splitter.py`
- `backend/tests/test_splitter.py`

**Deliverables:**

- [X] Pure Pydantic v2 input/output DTOs (`SplitInput`, `SplitResult`, `ParticipantSplit`, `UnassignedSplit`) with zero `float` money fields.
- [X] Implement uniform integer `weight >= 1` item allocation, zero-allocation `Unassigned` bucket, `proportional` (including `Unassigned`, handling `items_subtotal == 0`) and `equal` (active participants with `> 0` items, with documented fallbacks) adjustments.
- [X] Implement sign-aware Largest Remainder rounding with deterministic `(fractional_remainder DESC, sort_order ASC)` tie-breaking (`Unassigned` last).
- [X] Implement reconciliation delta, payer implicit settlement (`owes_minor = 0`, `paid_drift_minor = None`), and non-payer `paid_drift_minor`.
- [X] Write unit tests covering: PH VAT-inc dinner + 10% SC + 3-way tie, multi-qty weights + promo discount + flat delivery fee + zero-item participant, partially unassigned proportional adjustment, `items_subtotal == 0`, negative discount tie-breaking, extreme `equal` discount producing signed negative participant totals while preserving the sum invariant, paid drift (underpaid/overpaid/exact, plus `is_payer=True` always yields `paid_drift_minor=None`), and property-style sum invariant across varied cases.

**Verification:**

```powershell
cd backend; uv run ruff check .; uv run pyright; uv run pytest tests/test_splitter.py -v
```

Expected: All splitter tests pass; invariant `sum(participants) + unassigned == computed_total` holds on every case.

---

## Slice 3 — Async SQLAlchemy Models, Alembic Migrations & Supabase Bootstrap (Day 2 AM)

**Goal:** Create the `public.*` relational schema, initial Alembic migration, and isolated Supabase trigger/RLS script.

**Target Files:**

- `backend/app/core/db.py`
- `backend/app/models/__init__.py`, `backend/app/models/base.py`
- `backend/app/models/profile.py`, `backend/app/models/bill.py`, `backend/app/models/scan_log.py`
- `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_initial_schema.py`
- `backend/supabase/bootstrap.sql`

**Deliverables:**

- [X] Async SQLAlchemy 2.0 engine (`asyncpg`, `pool_pre_ping=True`) and `AsyncSession` factory.
- [X] Models and constraints matching `SPEC.md` §3 (`profiles`, `bills`, `bill_participants`, `bill_items`, `bill_adjustments`, `item_allocations`, `scan_logs`), including `use_alter=True` on `bills.paid_by_participant_id` and a **non-unique** composite index `(bill_id, sort_order)` on `bill_participants` (not `UNIQUE`).
- [X] Async `alembic/env.py` targeting `public.*` only (zero references to `auth.users`).
- [X] Idempotent `backend/supabase/bootstrap.sql` containing the `auth.users` -> `public.profiles` trigger (`status='pending'`), `ENABLE ROW LEVEL SECURITY` on all 7 `public.*` tables, and a one-time `INSERT INTO public.profiles ... SELECT ... FROM auth.users ON CONFLICT (id) DO NOTHING` backfill for pre-existing users.

**Verification:**

```powershell
cd backend; uv run alembic upgrade head; uv run alembic downgrade base; uv run alembic upgrade head
cd backend; uv run ruff check .; uv run pyright
```

Expected: Clean round-trip migration on local Docker Postgres with zero errors.

---

## Slice 4 — Supabase JWKS Auth, Access Control & Profile API (Day 2 PM)

**Goal:** Implement async-safe local JWT verification via JWKS, `pending`/`active`/`disabled` gating, dev auto-provisioning, and `/api/v1/me`.

**Target Files:**

- `backend/app/core/security.py`
- `backend/app/api/deps.py`
- `backend/app/schemas/profile.py`
- `backend/app/api/v1/me.py`, `backend/app/api/v1/router.py`
- `backend/app/main.py` (mount `/api/v1`)
- `backend/tests/conftest.py`, `backend/tests/test_security.py`

**Deliverables:**

- [X] Async JWKS fetcher using `httpx.AsyncClient` with TTL cache + single refresh on unknown `kid`, verifying `RS256`/`ES256`, `aud="authenticated"`, `iss`, and `exp` via `PyJWT`.
- [X] `get_current_auth_user`, `require_active_user` (returns `403` for `pending`/`disabled`), and dev-only `DEV_AUTO_PROVISION_ACTIVE_PROFILE` upsert.
- [X] `GET /api/v1/me` (any valid JWT) and `PATCH /api/v1/me` (`require_active_user`, updates `display_name` & `default_payment_note`).
- [X] Offline `pytest` tests using a locally generated RSA keypair + mocked JWKS HTTP response (expired token, bad `aud`, bad `iss`, unknown `kid` key rotation, `pending` -> `403`, `disabled` -> `403`, prod guard rejects dev auto-provision).

**Verification:**

```powershell
cd backend; uv run ruff check .; uv run pyright; uv run pytest tests/test_security.py -v
```

Expected: All security & profile tests pass 100% offline.

---

## Slice 5 — Bills CRUD, Paid Drift, Public `/s/{slug}` & Demo API (Day 3)

**Goal:** Ship atomic bill persistence with participant payment-state preservation, BOLA enforcement, public share links, and backend-powered Demo Mode.

**Target Files:**

- `backend/app/schemas/bill.py`, `backend/app/schemas/share.py`, `backend/app/schemas/demo.py`
- `backend/app/services/bills.py`, `backend/app/services/demo.py`
- `backend/app/api/deps.py` (add `get_owned_bill`)
- `backend/app/api/v1/bills.py`, `backend/app/api/v1/share.py`, `backend/app/api/v1/split.py`, `backend/app/api/v1/demo.py`, `backend/app/api/v1/router.py`
- `backend/tests/test_bills_api.py`, `backend/tests/test_share_api.py`, `backend/tests/test_demo_api.py`

**Deliverables:**

- [X] `GET/POST /api/v1/bills`, `GET/PUT/DELETE /api/v1/bills/{bill_id}` with `Depends(get_owned_bill)`.
- [X] Request payloads wire participants via temporary unique `client_id` (`paid_by_client_id`, `participant_client_id`) plus optional `id` on `PUT`; `sort_order` is derived from array order (`0..n-1`); participants are flushed before writing `paid_by_participant_id` and `item_allocations`.
- [X] `PUT /api/v1/bills/{bill_id}` validates non-null `participant.id` values are unique within `participants[]` (`422` on duplicates) and strictly belong to `bill_id` (`422` otherwise); updates retained rows in place inside a single DB transaction, preserving `is_paid`, `paid_at`, and `paid_amount_minor` (except clearing all three if a previously `is_paid=true` participant is switched to become the bill's payer).
- [X] `PATCH /api/v1/bills/{bill_id}/participants/{participant_id}/payment` (rejects payer with `400`) and `PATCH /api/v1/bills/{bill_id}/sharing` (toggle `is_public`, `rotate_slug` generating 96-bit `secrets.token_urlsafe(12)`).
- [X] `GET /api/v1/share/{slug}` returns `PublicBillResponse` when `is_public=true` else `404`; never leaks `owner_id`, `email`, or internal auth IDs.
- [X] `GET /api/v1/demo/bills` (2–3 curated receipts including PH VAT-inc dinner & coffee run) + unified stateless `POST /api/v1/split/preview` (used by both the embedded `/` live demo and pre-save editor previews).
- [X] Integration tests against local Docker Postgres covering CRUD, BOLA (`404` on other user's bill), participant reordering on `PUT`, duplicate & foreign `participant.id` rejection (`422`), post-share edit preserving Paid + computing drift (plus clearing paid state when switched to payer), slug revoke/rotate, privacy leak assertions, `GET /api/v1/demo/bills`, and `POST /api/v1/split/preview`.

**Verification:**

```powershell
cd backend; uv run ruff check .; uv run pyright; uv run pytest -v
```

Expected: All backend unit and DB integration tests pass.

---

## Slice 6 — Gemini Receipt Scanner, Validation & Daily Quota (Day 4 AM)

**Goal:** Add stateless `POST /api/v1/receipts/scan` with strict upload guards, structured Gemini extraction, `429` model fallback, and Postgres-backed daily scan quota.

**Target Files:**

- `backend/app/schemas/receipt.py`
- `backend/app/services/receipt_scanner.py`
- `backend/app/api/v1/receipts.py`, `backend/app/api/v1/router.py`
- `backend/tests/test_receipts_api.py`

**Deliverables:**

- [X] Validate upload size `<= 5 MB` (`413`) and JPEG/PNG/WebP magic bytes (`415`) before invoking Gemini.
- [X] Enforce two-tier UTC daily quota via `scan_logs WHERE status IN ('success', 'not_receipt')`: per-user `DAILY_SCAN_LIMIT` (default `15`) and global `GLOBAL_DAILY_SCAN_LIMIT` (default `100`), returning `429` when either cap is reached.
- [X] Single structured call via `google-genai` SDK using env-configured `GEMINI_PRIMARY_MODEL`, validating output into flat `ExtractedReceipt` (`SPEC.md` §4.3) and computing initial reconciliation summary (zero bill DB writes).
- [X] Handle `is_receipt=false` -> `422` (logged as `'not_receipt'`, counted against quotas), `429` -> 1x retry on `GEMINI_FALLBACK_MODEL`, 25s timeout per model / upstream `5xx` -> `503` (logged as `'upstream_error'`, **excluded** from quotas).
- [X] Unit/API tests mocking the Gemini client (valid receipt, non-receipt `422`, `429` fallback success, double failure `503` proving `upstream_error` does not burn quota, oversized `413`, spoofed MIME `415`, per-user quota `429`, global quota `429`).

**Verification:**

```powershell
cd backend; uv run ruff check .; uv run pyright; uv run pytest -v
```

Expected: All scanner tests pass 100% offline with zero live Gemini calls.

---

## Slice 7 — Frontend Shell, OpenAPI Client, Auth/Pending Flow, PWA & Embedded Live Demo (Day 4 PM – Day 5)

**Goal:** Scaffold Next.js App Router + Shadcn/ui + OpenAPI-typed client + Supabase Auth + installable PWA + Luminous Fintech `/` landing with embedded interactive receipt demo (no separate `/demo` route).

**Target Files:**

- `backend/scripts/export_openapi.py`
- `frontend/package.json`, `frontend/tsconfig.json`, `frontend/.env.example`
- `frontend/public/icons/icon-192.png`, `frontend/public/icons/icon-512.png`, `frontend/src/app/favicon.ico`
- `frontend/src/app/manifest.ts`, `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css`, `frontend/src/app/(home)/loading.tsx`, `frontend/src/app/login/loading.tsx`, `frontend/src/app/not-found.tsx`
- `frontend/src/lib/api/schema.d.ts`, `frontend/src/lib/api/client.ts`
- `frontend/src/lib/supabase/client.ts`, `frontend/src/lib/money.ts`, `frontend/src/lib/summary.ts`, `frontend/src/lib/participant-colors.ts`
- `frontend/src/components/brand-mark.tsx`, `frontend/src/components/app-header.tsx`, `frontend/src/components/app-footer.tsx`, `frontend/src/components/receipt-ledger.tsx`, `frontend/src/components/split-breakdown.tsx`, `frontend/src/components/live-demo-stage.tsx`, `frontend/src/components/mobile-total-bar.tsx`
- `frontend/src/app/(home)/page.tsx`, `frontend/src/app/login/page.tsx`

**Deliverables:**

- [X] `backend/scripts/export_openapi.py` sets harmless dummy env defaults via `os.environ.setdefault(...)` (keeping `ENVIRONMENT=development`) *before* importing `app.main` so it runs cleanly without `.env` on fresh clones/CI, and writes `app.openapi()` to `backend/openapi.json`; `npm run gen:api` generates `src/lib/api/schema.d.ts` from `../backend/openapi.json`, and `openapi-fetch` attaches Supabase Bearer JWT + `90s` timeout / 1x retry wrapper for scan requests.
- [X] `frontend/.env.example` documents `NEXT_PUBLIC_SUPABASE_ANON_KEY` (noting Supabase's newer `sb_publishable_...` key works in the same variable).
- [X] Silent `GET /healthz` warm-up ping on `/` while pre-computed demo renders instantly; calm inline `"Waking up the calculator…"` shimmer on `/bills` and `/s/[slug]` (no navbar status pill). All FastAPI calls run client-side (zero SSR calls to Render Free).
- [X] Installable manifest-only PWA (`manifest.ts`, matching pine-emerald `#0B4F44` icons & `favicon.ico`, `appleWebApp` metadata).
- [X] Luminous Fintech `/` landing page (`Split dinner, skip the math.`, S3 Step Card, slim dark footer with `Log in` & `GitHub`) embedding the interactive live receipt workspace directly (pre-computed `src/lib/demo-bills.json` parity-tested against `GET /api/v1/demo/bills` + debounced `POST /api/v1/split/preview` on taps with `AbortController`, serrated receipt edge, distinct friend chip colors, individual floating friend cards, chat summary preview/copy, no `/demo` route, no mobile drawer on `/`).
- [X] `/login` with Supabase Auth sign-in/sign-up (password visibility toggle + optional `display_name` metadata matching `bootstrap.sql`), plus warm Pending Approval and Disabled holding screens linking back to `/#live-demo`.
- [X] Route-scoped neutral white/gray `<Skeleton />` loading screens (`(home)/loading.tsx` and `login/loading.tsx`) and branded universal `not-found.tsx` matching Luminous Fintech.

**Verification:**

```powershell
cd backend; uv run python scripts/export_openapi.py
cd frontend; npm run gen:api; npx tsc --noEmit; npm run lint; npm run build
```

Expected: Zero TypeScript, lint, or build errors; `/` updates splits via real FastAPI backend.

---

## Slice 8 — Unified Bill Workspace, Image Compression, Sharing, `/s/[slug]` & Deploy Verification (Day 6 – Day 7)

**Goal:** Complete authenticated bill flows, client-side photo compression, chat summary export, public `/s/[slug]`, and verify free-tier deployments end-to-end.

**Target Files:**

- `frontend/src/lib/image-compress.ts`
- `frontend/src/components/profile-modal.tsx`, `frontend/src/components/bill-workspace.tsx`, `frontend/src/components/receipt-upload-card.tsx`
- `frontend/src/app/bills/page.tsx`
- `frontend/src/app/bills/new/page.tsx`
- `frontend/src/app/bills/[id]/page.tsx`
- `frontend/src/app/s/[slug]/page.tsx`

**Deliverables:**

- [X] `/bills` list + Profile Settings modal (`display_name`, `default_payment_note`).
- [X] Client-side Canvas compressor (`<=1600px` long edge, JPEG ~0.8, target `<1 MB`) keeping compressed blob in memory across cold-start retries.
- [X] Unified `/bills/new` & `/bills/[id]` mobile-first workspace (client-side fetch behind neutral skeleton + calm inline cold-start shimmer):
  - Snap/Upload (or Manual Add) -> OCR Reconciliation banner -> editable items, adjustments (`proportional`/`equal`), informational VAT-inclusive tax, currency selector (`PHP`/`USD`/`CAD`/`SGD`/`EUR`).
  - Pre-seed Participant #1 with owner `display_name` (fallback `"Me"`) as default payer; generate temporary `client_id`s via `crypto.randomUUID()` on the client.
  - Item assignment drawer/chips with multi-qty hint badge (`"1 / 3 units assigned"` when `quantity > 1 && sum(weights) != quantity`) and debounced (~250–300ms) live preview via `POST /api/v1/split/preview` using `AbortController` to cancel stale in-flight mobile responses.
  - Settlement panel: Paid toggles (hidden for payer), balance drift badge (`Paid X · Now Y · diff`), Messenger/chat copy-paste summary, share link toggle/rotate with soft confirmation if `unassigned_total_minor > 0` or `reconciliation_delta_minor != 0`.
- [X] Public read-only `/s/[slug]` page fetching client-side behind a neutral skeleton + calm inline cold-start shimmer, showing live breakdown, `payment_note`, payer name, Paid status, and drift badges (zero edit controls, zero owner PII).
- [X] Deployment runbook check: run `backend/supabase/bootstrap.sql` in Supabase SQL Editor, disable PostgREST Data API, configure env vars on Render Free & Vercel Hobby, push to `main`, and smoke-test all 7 scenarios from `SPEC.md` §6 (including mobile "Add to Home Screen").

**Verification:**

```powershell
cd backend; uv run ruff check .; uv run pyright; uv run pytest -v
cd frontend; npx tsc --noEmit; npm run lint; npm run build
```

Expected: Full CI green; live Vercel + Render + Supabase deployment passes end-to-end receipt scan, save, share, paid-drift edit, and embedded `/` live demo smoke tests.

---

## Slice 9 — Architecture Audit Hardening, Frontend Modularity & Automated Tests

**Goal:** Close concurrency, pagination, indexing, and UI-interaction gaps surfaced by the repository audit, modularize `bill-workspace.tsx`, deduplicate frontend auth/preview/skeleton code, and add Vitest + Playwright (Chromium-only) test suites.

**Backend Deliverables:**

- [X] Alembic migration `0002_indexes_and_pending_scan_status.py` + model updates: add indexes on `bill_items(bill_id)`, `bill_adjustments(bill_id)`, `item_allocations(participant_id)`, and `scan_logs(scanned_date, status)`; expand `ck_scan_logs_status` to allow `'pending'`.
- [X] Atomic daily scan quota reservation in `receipt_scanner.py` using `pg_advisory_xact_lock`, `'pending'` row insertion before Gemini, 2-minute stale pending cutoff, and in-place status update on completion/cancellation/error.
- [X] Paginated `GET /api/v1/bills?limit=20&offset=0` returning `BillListResponse(items, has_more)` (fetching `limit + 1` rows, no extra `COUNT(*)` query).
- [X] Backend tests covering concurrent burst scans (`asyncio.gather`) and bills pagination/offset.

**Frontend Deliverables:**

- [X] Regenerate `backend/openapi.json` and `frontend/src/lib/api/schema.d.ts`.
- [X] Extract `src/lib/format.ts` (`formatBillDate`), `src/lib/bill-draft.ts` (`quantityInput: string` fixing Backspace editing), `src/lib/use-split-preview.ts` (shared debounced preview + 1x retry), and `src/lib/use-active-profile.ts` (shared `/bills*` session + `/api/v1/me` gate).
- [X] Split `bill-workspace.tsx` into `bill-edit-form.tsx` (disabled while saving via `<fieldset disabled={saving}>`), `bill-share-panel.tsx`, and a slim coordinator (disable all Mark paid buttons while any payment toggle is in flight; disable assignment toggles while saving).
- [X] Update `/bills` for `IntersectionObserver` infinite scroll (20 per batch) and reuse sibling `loading.tsx` skeletons across all 5 routes; deduplicate `loadProfile` in `/login`; remove redundant `/healthz` pings off `/`; scope `animate-num-pop` strictly to `<Money>` in `split-breakdown.tsx` so card DOM & focus persist across taps; accept leading-dot decimals (`.50`) in `parseMinorInput`.
- [X] Add Vitest unit tests (`tests/unit/`) for `money.ts`, `summary.ts`, and `bill-draft.ts`.
- [X] Add Playwright Chromium-only mocked E2E tests (`tests/e2e/`) covering `/`, `/bills/new` & `/bills/[id]`, `/bills` infinite scroll, and `/s/[slug]`.
- [X] Remove obsolete `hashFiles('frontend/package.json')` guards in `.github/workflows/ci.yml` and wire Vitest + Playwright into CI.

**Verification:**

```powershell
docker compose up -d db
cd backend; uv run alembic upgrade head; uv run alembic downgrade -1; uv run alembic upgrade head
cd backend; uv run ruff check .; uv run ruff format --check .; uv run pyright; uv run pytest -v
cd backend; uv run python scripts/export_openapi.py
cd frontend; npm run gen:api; npx tsc --noEmit; npm run lint; npm run test; npm run build; npm run test:e2e
```
