# KwentAI — Product & Technical Specification (`SPEC.md`)

## 1. Problem Statement & Goals

KwentAI is a mobile-first **Receipt & Group Bill Splitter** built for real outings and as a flagship **Python Backend Core** portfolio repository.

- **User goal:** Snap a receipt, fix any OCR typo in seconds, assign items (individually, evenly, or by quantity/share weights), handle real-world Philippine and international receipt math, copy a chat-ready summary, share a read-only link, and track who has paid—even after post-share edits.
- **Portfolio goal:** Demonstrate production-grade FastAPI, Pydantic v2, async SQLAlchemy 2.0 (`asyncpg`), Alembic, `uv`, `pytest`, Docker, local JWKS verification, strict BOLA ownership checks, and OpenAPI-driven TypeScript codegen.
- **Hosting target ($0 Free Tier):**
  - `frontend/`: Next.js (App Router, TypeScript, Tailwind CSS, Shadcn/ui, manifest-only PWA) on **Vercel Hobby**.
  - `backend/`: FastAPI containerized via multi-stage Docker (`0.0.0.0:${PORT:-8000}`) on **Render Free**.
  - Database & Auth: **Supabase Free** (PostgreSQL via Session Pooler port `5432`, PostgREST Data API OFF, RLS enabled as defense-in-depth).
  - AI extraction: Single typed call via `google-genai` SDK on **Google AI Studio Free** (env-configured primary + fallback models).

---

## 2. Domain Rules & Math Engine (`backend/app/services/splitter.py`)

### 2.1 Representation & Currencies
- Money is stored and computed strictly as **integer minor units** (2 decimal places, suffix `*_minor`) using `Decimal` / `Fraction` for intermediate math—never `float`.
- Supported ISO 4217 currencies (2-decimal minor units only): `PHP` (default), `USD`, `CAD`, `SGD`, `EUR`.

### 2.2 Tax, Charges & Discounts
- **VAT-inclusive tax** (`included_tax_minor`) is **informational only** and is never added to or subtracted from totals.
- **Adjustments** (`bill_adjustments`) represent printed line items as signed integers:
  - Additive charge: `amount_minor > 0` (e.g., service charge, additive tax, delivery fee).
  - Bill-wide discount: `amount_minor < 0` (e.g., promo voucher, bill-wide discount).
  - Distribution modes: `proportional` (default) or `equal`.
- No per-person or targeted Senior Citizen / PWD tax-exemption formulas in MVP.

### 2.3 Item Allocations (`item_allocations`)
- Every `(item_id, participant_id)` allocation has a positive integer `weight >= 1`.
- An item with **one or more** allocations distributes **100%** of `line_total_minor` across its weights (`weight / sum(weights)`).
  - 1 person: `[(A, 1)]` -> 100%
  - Even split across 3: `[(A, 1), (B, 1), (C, 1)]` -> 1/3 each
  - Multi-quantity (`3x Iced Latte`): `[(A, 2), (B, 1)]` -> 2/3 and 1/3
- An item with **zero** allocations is placed entirely into the virtual **`Unassigned`** bucket.
- When `item.quantity > 1` and `sum(weights) != item.quantity`, the UI displays a non-blocking hint badge (e.g., `"1 / 3 units assigned"`).

### 2.4 Adjustment Distribution Rules
- **`proportional`:** Scales across all item subtotals **including `Unassigned` as a virtual bucket** (`bucket_item_subtotal / items_subtotal`). If `items_subtotal == 0`, the full proportional adjustment lands in `Unassigned`.
- **`equal`:** Splits equally across all participants with `item_subtotal_minor > 0`.
  - Fallback 1: if no participant has assigned items yet, split equally across all bill participants.
  - Fallback 2: if the bill has 0 participants, assign to `Unassigned`.

### 2.5 Sign-Aware Largest Remainder Rounding
- To allocate integer `total_minor` across buckets with exact fractional targets `target_i`:
  - If `total_minor >= 0`: take `base_i = floor(target_i)` and distribute `total_minor - sum(base_i)` units of `+1` minor unit ordered by `(fractional_remainder_i DESC, sort_order_i ASC)`.
  - If `total_minor < 0`: run the identical algorithm on `abs(total_minor)` and negate each bucket's result.
- `Unassigned` always uses `sort_order = +inf` so ties deterministically favor participants in `sort_order` order.

### 2.6 Reconciliation & Hard Invariants
- `items_subtotal_minor = sum(item.line_total_minor)`
- `adjustments_total_minor = sum(adj.amount_minor)`
- `computed_total_minor = items_subtotal_minor + adjustments_total_minor`
- `reconciliation_delta_minor = computed_total_minor - printed_total_minor` (or `null` if `printed_total_minor` is `null`)
- **Hard invariant:** `sum(p.total_minor for p in participants) + unassigned_total_minor == computed_total_minor` for every possible input.
- Saving a bill is **never blocked** when `reconciliation_delta_minor != 0` or `unassigned_total_minor > 0`. UI displays a reconciliation banner and a soft confirmation prompt before copying/sharing an unbalanced or partially unassigned bill.

### 2.7 Payer & Paid Drift Tracking
- Single payer per bill (`paid_by_participant_id`, nullable). New bills pre-seed Participant #1 with the owner's `display_name` (fallback `"Me"`) and default `paid_by_participant_id` to them.
- **Payer:** `is_payer = true`, `owes_minor = 0`, implicitly settled, no Paid toggle.
- **Non-payer:** `owes_minor = total_minor`. When toggled Paid, record `is_paid = true`, `paid_at = now(UTC)`, and `paid_amount_minor = current_total_minor`. When toggled Unpaid, clear `is_paid = false`, `paid_at = null`, `paid_amount_minor = null`.
- **Negative participant totals:** `total_minor` (and non-payer `owes_minor`) is signed and allowed to go negative when an extreme `equal` discount exceeds a participant's item subtotal (no water-filling redistribution in MVP), preserving `sum(p.total_minor for p in participants) + unassigned_total_minor == computed_total_minor` unconditionally.
- **Balance drift:** For any non-payer with `is_paid = true` and `paid_amount_minor != null`, compute `paid_drift_minor = current_total_minor - paid_amount_minor` (`> 0` underpaid, `< 0` overpaid, `0` exact). Always return `paid_drift_minor = null` whenever `is_payer = true`. Editing a bill must **never** silently wipe a non-payer's `is_paid`.

---

## 3. Relational Schema (`public.*`, Alembic-Managed)

> Alembic manages `public.*` exclusively with **no cross-schema FK to `auth.users`** so local Docker Postgres and CI run cleanly.

| Table | Columns & Types | Constraints / Indexes |
|---|---|---|
| `profiles` | `id UUID PK`, `email TEXT NOT NULL`, `display_name TEXT`, `default_payment_note TEXT`, `status TEXT NOT NULL DEFAULT 'pending'`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL` | `CHECK (status IN ('pending','active','disabled'))`; `UNIQUE (email)` |
| `bills` | `id UUID PK`, `owner_id UUID NOT NULL`, `title TEXT NOT NULL`, `bill_date DATE NOT NULL`, `currency TEXT NOT NULL DEFAULT 'PHP'`, `included_tax_minor BIGINT`, `printed_total_minor BIGINT`, `payment_note TEXT`, `paid_by_participant_id UUID`, `share_slug TEXT NOT NULL`, `is_public BOOLEAN NOT NULL DEFAULT false`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL` | `FK owner_id -> profiles.id ON DELETE CASCADE`; `FK paid_by_participant_id -> bill_participants.id ON DELETE SET NULL` (`use_alter=True`); `UNIQUE (share_slug)` (`secrets.token_urlsafe(12)`, 96-bit); `CHECK (currency IN ('PHP','USD','CAD','SGD','EUR'))`; `INDEX (owner_id, bill_date DESC)` |
| `bill_participants` | `id UUID PK`, `bill_id UUID NOT NULL`, `name TEXT NOT NULL`, `sort_order INT NOT NULL`, `is_paid BOOLEAN NOT NULL DEFAULT false`, `paid_at TIMESTAMPTZ`, `paid_amount_minor BIGINT` | `FK bill_id -> bills.id ON DELETE CASCADE`; `INDEX (bill_id, sort_order)` (non-unique so in-place reordering never violates mid-statement; `sort_order` is derived from array order `0..n-1` on `POST`/`PUT`) |
| `bill_items` | `id UUID PK`, `bill_id UUID NOT NULL`, `name TEXT NOT NULL`, `quantity INT NOT NULL DEFAULT 1`, `line_total_minor BIGINT NOT NULL`, `sort_order INT NOT NULL` | `FK bill_id -> bills.id ON DELETE CASCADE`; `CHECK (quantity >= 1)`; `CHECK (line_total_minor >= 0)`; `INDEX (bill_id)` |
| `bill_adjustments` | `id UUID PK`, `bill_id UUID NOT NULL`, `label TEXT NOT NULL`, `amount_minor BIGINT NOT NULL`, `distribution TEXT NOT NULL DEFAULT 'proportional'`, `sort_order INT NOT NULL` | `FK bill_id -> bills.id ON DELETE CASCADE`; `CHECK (distribution IN ('proportional','equal'))`; `INDEX (bill_id)` |
| `item_allocations` | `item_id UUID NOT NULL`, `participant_id UUID NOT NULL`, `weight INT NOT NULL DEFAULT 1` | `PK (item_id, participant_id)`; `FK item_id -> bill_items.id ON DELETE CASCADE`; `FK participant_id -> bill_participants.id ON DELETE CASCADE`; `CHECK (weight >= 1)`; `INDEX (participant_id)` |
| `scan_logs` | `id UUID PK`, `user_id UUID NOT NULL`, `scanned_date DATE NOT NULL`, `model_used TEXT NOT NULL`, `status TEXT NOT NULL`, `created_at TIMESTAMPTZ NOT NULL` | `FK user_id -> profiles.id ON DELETE CASCADE`; `CHECK (status IN ('pending','success','not_receipt','upstream_error'))`; `INDEX (user_id, scanned_date)`; `INDEX (scanned_date, status)` |

### Supabase Bootstrap (`backend/supabase/bootstrap.sql`)
Idempotent SQL script run manually once in Supabase SQL Editor (outside Alembic):
1. Creates `SECURITY DEFINER` trigger function on `auth.users` insert to upsert `public.profiles(id, email, display_name, status='pending')`.
2. Enables `ROW LEVEL SECURITY` on all 7 `public.*` tables with no anonymous PostgREST policies (defense-in-depth alongside PostgREST Data API turned OFF).
3. Runs a one-time idempotent backfill (`INSERT INTO public.profiles ... SELECT ... FROM auth.users ON CONFLICT (id) DO NOTHING`) so pre-existing auth users never hit `404` on `/api/v1/me`.

---

## 4. API Contracts (`/api/v1`)

### 4.1 Auth & Error Envelope
- **Auth dependencies:**
  - `get_current_auth_user`: verifies Supabase asymmetric JWT (`RS256`/`ES256`) locally via async-cached JWKS (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, `aud="authenticated"`, `iss="<SUPABASE_URL>/auth/v1"`).
  - `require_active_user`: loads `public.profiles` and requires `status == 'active'` (returns `403` for `pending` or `disabled`).
  - `get_owned_bill`: loads bill and enforces `bill.owner_id == user.id` (returns `404` if missing or not owned, preventing ID enumeration / BOLA).
- **Dev provisioning:** If `DEV_AUTO_PROVISION_ACTIVE_PROFILE=true` (hard-rejected at startup when `ENVIRONMENT=production`), first valid JWT creates a local `public.profiles` row with `status='active'`.
- **Standard error envelope:**
  ```json
  { "error": { "code": "string", "message": "string", "details": null } }
  ```

### 4.2 Endpoint Matrix

| Method & Path | Auth | Summary | Key Status Codes |
|---|---|---|---|
| `GET /healthz` | Public | Liveness / cold-start warm-up probe (`{"status": "ok"}`) | `200` |
| `GET /api/v1/me` | `get_current_auth_user` | Returns profile (`id`, `email`, `display_name`, `default_payment_note`, `status`) | `200`, `401`, `404` |
| `PATCH /api/v1/me` | `require_active_user` | Updates `display_name` and `default_payment_note` | `200`, `401`, `403`, `422` |
| `POST /api/v1/receipts/scan` | `require_active_user` | Stateless multipart `file` upload -> validates `<= 5 MB` + JPEG/PNG/WebP magic bytes -> atomically reserves a `'pending'` slot under `pg_advisory_xact_lock` against `DAILY_SCAN_LIMIT` (default `15`/user/UTC day) and `GLOBAL_DAILY_SCAN_LIMIT` (default `100`/all users/UTC day) -> Gemini extraction -> updates log status -> reconciliation | `200`, `413`, `415`, `422`, `429`, `503` |
| `GET /api/v1/bills` | `require_active_user` | Lists a paginated batch of owner's bill summaries (`limit` default `20`, max `100`; `offset` default `0`) ordered by `bill_date DESC, created_at DESC`, returning `{ items, has_more }` | `200`, `422` |
| `POST /api/v1/bills` | `require_active_user` | Atomically creates bill + participants + items + adjustments + allocations (wired via temporary `client_id`); returns `BillDetailResponse` with server-generated UUIDv4s and computed `split` | `201`, `422` |
| `GET /api/v1/bills/{bill_id}` | `get_owned_bill` | Full bill + server-computed `split` | `200`, `404` |
| `PUT /api/v1/bills/{bill_id}` | `get_owned_bill` | Atomic full-document replace; **verifies incoming `participant.id`s belong to `bill_id` (`422` otherwise), matches retained `bill_participants` in place to preserve `is_paid`/`paid_at`/`paid_amount_minor`, derives `sort_order` from array order, and resolves `client_id` references after flush** | `200`, `404`, `422` |
| `DELETE /api/v1/bills/{bill_id}` | `get_owned_bill` | Deletes bill and cascades children | `204`, `404` |
| `PATCH /api/v1/bills/{bill_id}/participants/{participant_id}/payment` | `get_owned_bill` | Body: `{"is_paid": bool}`. Rejects payer with `400`. Records `paid_at` & `paid_amount_minor` | `200`, `400`, `404` |
| `PATCH /api/v1/bills/{bill_id}/sharing` | `get_owned_bill` | Body: `{"is_public": bool \| None, "rotate_slug": bool}`. Returns updated `share_slug`, `is_public` | `200`, `404` |
| `GET /api/v1/share/{slug}` | Public | Live read-only `PublicBillResponse` when `is_public=true`; **never exposes `owner_id`, `email`, or internal user IDs** | `200`, `404` |
| `GET /api/v1/demo/bills` | Public | 2–3 curated sample receipts (PH VAT-inc dinner, coffee run with multi-qty/promo/delivery) | `200` |
| `POST /api/v1/split/preview` | Public | Stateless `splitter.py` calculation on any unsaved draft payload using `client_id` references (zero DB writes, zero LLM calls). Powers both the embedded `/` live demo and debounced live previews on `/bills/new` & `/bills/[id]` | `200`, `422` |

### 4.3 Key Schemas
- **`ExtractedReceipt`** (flat Gemini structured output schema):
  - `is_receipt: bool`
  - `merchant_name: str | None`
  - `receipt_date: str | None` (`YYYY-MM-DD`)
  - `currency: Literal["PHP", "USD", "CAD", "SGD", "EUR"]` (default `"PHP"`)
  - `items: list[{name: str, quantity: int, line_total_minor: int}]`
  - `adjustments: list[{label: str, amount_minor: int, distribution: Literal["proportional", "equal"]}]`
  - `included_tax_minor: int | None` (informational only)
  - `printed_total_minor: int | None`
  - `warnings: list[str]`
- **Gemini failure & quota rules:**
  - Two-tier Postgres quota protecting the shared free-tier Google AI Studio key: `DAILY_SCAN_LIMIT` (default `15`/active user/UTC day) and `GLOBAL_DAILY_SCAN_LIMIT` (default `100`/all users/UTC day). Before calling Gemini, acquire a short transaction-scoped advisory lock (`pg_advisory_xact_lock`), count `WHERE scanned_date = :today_utc AND (status IN ('success', 'not_receipt') OR (status = 'pending' AND created_at >= :stale_cutoff))` (2-minute stale cutoff prevents crashed requests from locking slots forever), reject with `429` if over either cap, otherwise insert a `status='pending'` row and commit immediately so no lock or DB connection is held during the Gemini call. On completion, update that row to `'success'`, `'not_receipt'`, or `'upstream_error'` (excluded from quotas).
  - `is_receipt == False` -> log `status='not_receipt'` (counts against quotas), return `422`.
  - Upstream `429` -> retry once on `GEMINI_FALLBACK_MODEL`.
  - Per-model timeout `25s` or upstream `5xx` -> log `status='upstream_error'` (excluded from quotas), return `503`.
- **Atomic bill write contract (`POST /api/v1/bills`, `PUT /api/v1/bills/{bill_id}`):**
  - Each participant in the request carries a required temporary `client_id: str` (unique within the request; frontend generates via `crypto.randomUUID()`; never persisted) plus optional `id: UUID | None` (only passed for existing participants on `PUT`).
  - `paid_by_client_id: str | None` and `items[].allocations[].participant_client_id: str` reference `client_id` uniformly on both `POST` and `PUT`; all referenced `client_id`s must exist in `participants[]` (`422` otherwise).
  - `sort_order` is derived from `participants[]` array order (`0, 1, 2, ...`).
  - On `PUT`, non-null `participant.id` values must be unique within `participants[]` (`422` on duplicates) and verified strictly scoped to `bill_id` (`422` if unknown/foreign to prevent cross-bill hijacking). Retained rows are updated in place (preserving `is_paid`, `paid_at`, `paid_amount_minor`—except if a previously `is_paid = true` participant is switched to become `paid_by_participant_id`, clear their `is_paid = false`, `paid_at = null`, `paid_amount_minor = null`), new entries (`id: null`) are inserted with server-generated UUIDv4s, omitted old rows are deleted, participants are flushed to build `client_id -> db_uuid`, and finally `paid_by_participant_id` and `item_allocations` are written in the same transaction.
- **`SplitResult`** (returned on `BillDetailResponse`, `PublicBillResponse`, and `POST /api/v1/split/preview`):
  - `items_subtotal_minor: int`, `adjustments_total_minor: int`, `computed_total_minor: int`
  - `printed_total_minor: int | None`, `reconciliation_delta_minor: int | None`, `included_tax_minor: int | None`
  - `participants: list[{participant_id, name, sort_order, is_payer, item_subtotal_minor, adjustments_minor, total_minor, owes_minor, is_paid, paid_at, paid_amount_minor, paid_drift_minor, items: list[{item_id, name, weight, share_minor}]}]`
  - `unassigned: {item_subtotal_minor, adjustments_minor, total_minor, items: list[{item_id, name, line_total_minor}]}`
- **`PublicBillResponse`:** `title`, `bill_date`, `currency`, `payment_note`, `payer_name`, `split` (strips `owner_id`, `email`, and internal auth IDs; participant `id` omitted or replaced by opaque sort-ordered display data).

### 4.4 Environment Variables
- **Backend:** `ENVIRONMENT`, `DATABASE_URL`, `SUPABASE_URL`, `GEMINI_API_KEY`, `GEMINI_PRIMARY_MODEL`, `GEMINI_FALLBACK_MODEL`, `DAILY_SCAN_LIMIT`, `GLOBAL_DAILY_SCAN_LIMIT`, `CORS_ORIGINS`, `DEV_AUTO_PROVISION_ACTIVE_PROFILE`, `PORT`.
- **Frontend:** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(Supabase's newer `sb_publishable_...` key works in this same variable)*.

---

## 5. Frontend Routes & Operational UX

- **5 route groups:**
  1. `/` — Luminous Fintech landing page with embedded interactive live receipt demo (pre-computed `src/lib/demo-bills.json` synced with `GET /api/v1/demo/bills` + debounced `POST /api/v1/split/preview` on taps; redirects active signed-in users to `/bills`).
  2. `/login` — Supabase Auth log-in/sign-up (with optional `display_name` metadata and password visibility toggle) + Pending Approval holding view (linking to `/#live-demo`) + Disabled view.
  3. `/bills` — My Bills list with automatic infinite scroll (20 bills per batch via `IntersectionObserver` consuming `{ items, has_more }`) + Profile Settings modal (`display_name`, `default_payment_note`).
  4. `/bills/new` & `/bills/[id]` — Unified workspace: Snap/Upload (or Manual Add) -> OCR Reconciliation banner -> Item Assignment (with multi-qty hint badge) -> debounced (~250–300ms) live `POST /api/v1/split/preview` -> Save / Paid toggles, drift badges, Messenger copy summary, Share link toggle/rotate.
  5. `/s/[slug]` — Public read-only settlement view.
- **No blocking SSR calls to Render:** Next.js Server Components must never call the FastAPI backend directly. Routes (`/`, `/bills`, `/s/[slug]`) paint an instant static shell / route-scoped neutral `<Skeleton />` and fetch FastAPI client-side via `src/lib/api/client.ts` so Render Free cold starts never hang SSR or trigger Vercel serverless timeouts.
- **Cold-start UX:** Silent `GET /healthz` warm-up ping on `/` only (while the pre-computed demo renders instantly); `/bills` and `/s/[slug]` go straight to their real API calls with a calm inline `"Waking up the calculator…"` shimmer (no navbar status pill, no duplicate `/healthz` ping). Client-side Canvas resizes/compresses uploads (`<=1600px` long edge, JPEG ~0.8, target `<1 MB`) held in memory. Scan request uses `90s` timeout + 1x auto-retry on `502`/`503`/network failure before surfacing `"Retry Scan"`.
- **PWA (manifest-only):** `src/app/manifest.ts`, `192x192` & `512x512` icons, `appleWebApp` metadata in `layout.tsx` (`display: "standalone"`). No offline Service Worker.

---

## 6. Key Edge Cases

| Scenario | Expected Behavior |
|---|---|
| PH VAT-inc dinner + 10% service charge + 3-way tie | `included_tax_minor` displayed info-only; Largest Remainder breaks centavo ties by `sort_order ASC`; exact sum equals `computed_total_minor`. |
| Participant added with zero assigned items | Excluded from `equal` adjustments (e.g., delivery fee) while any participant has `> 0` items; owes `0`. |
| Extreme `equal` discount exceeds a participant's item subtotal | Signed `total_minor` (and non-payer `owes_minor`) is allowed to go negative (no redistribution); exact sum invariant still holds. |
| OCR mismatch & partially assigned bill | Reconciliation banner highlights exact `reconciliation_delta_minor`; save succeeds; `Unassigned` absorbs its proportional share of adjustments; soft confirmation before sharing. |
| Post-share edit changes a Paid person's total | `/s/[slug]` updates live; `is_paid` preserved; `paid_drift_minor` highlights underpaid/overpaid delta. |
| Cold start, non-receipt photo, or Gemini `429` | Compressed image kept in memory on cold start/retry; `is_receipt=false` returns `422` (counts toward quotas); `429` retries once on `GEMINI_FALLBACK_MODEL`; `upstream_error` (`503`/timeout) does not consume quota. |
| Pending user or recruiter walkthrough | `/api/v1/bills` & `/api/v1/receipts/scan` return `403`; the embedded live demo on `/` (`/#live-demo`) runs live FastAPI + `POST /api/v1/split/preview` (`splitter.py`) with zero DB writes and zero LLM calls. |

---

## 7. Explicit Non-Goals (MVP)

- No RAG, MCP, or agent frameworks.
- No receipt image persistence (S3 / Supabase Storage).
- No online payment gateway integrations.
- No multi-payer debt simplification or multi-bill trip tabs (V2).
- No per-person Senior/PWD tax-exemption formulas.
- No ephemeral BYOK Gemini API keys (V2).
- No 0-decimal currencies like `JPY` / `KRW` (V2).
- No offline Service Worker / IndexedDB sync (V2).
