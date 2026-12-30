# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js App Router, strict TypeScript (`"strict": true`), Tailwind CSS, minimal Shadcn/ui primitives, `openapi-typescript` + `openapi-fetch`, and `@supabase/supabase-js` (all FastAPI calls run client-side; zero SSR backend calls). Backend is FastAPI, Pydantic v2, async SQLAlchemy 2.0 (`asyncpg`), Alembic, `uv`, and `google-genai`. Hosting targets $0 free tier: Vercel Hobby (frontend), Render Free (backend), Supabase Free (Postgres + Auth), Google AI Studio Free (receipt extraction).

## Users

- **Primary:** Friends, coworkers, and families splitting real Philippine and international group receipts (dinners, coffee runs, grocery runs) on their phones at the table or shortly after in group chat.
- **Secondary:** Engineering and hiring reviewers trying the live interactive receipt directly on `/` and inspecting repository architecture on GitHub.

## Product Purpose

Turn a messy paper receipt into an exact, trustworthy per-person breakdown in under a minute, supporting VAT-inclusive tax info, proportional vs. equal adjustments, deterministic centavo rounding, shareable live links, and non-destructive paid tracking even after post-share edits.

## Positioning

Exact server-computed integer minor-unit math (`backend/app/services/splitter.py`) with Philippine VAT-inclusive realism, Largest Remainder centavo tie-breaking, and non-destructive balance-drift tracking (`paid_drift_minor`). The frontend never duplicates split math or uses floating-point money; uploaded receipt images are processed in memory and never persisted.

## Operating Context

- Dimly lit restaurants and quick one-handed mobile sessions (`375px` portrait).
- Group chat handoffs (Messenger/Viber) with GCash/Maya/Venmo payment notes.
- Free-tier Render cold starts handled transparently inside the interactive demo stage with a silent `GET /healthz` warm-up ping and calm inline shimmer (zero status badge clutter in the navbar).
- Supported 2-decimal ISO 4217 currencies: `PHP` (default), `USD`, `CAD`, `SGD`, `EUR`.

## Capabilities and Constraints

- Single source of truth for math: `frontend/src/lib/money.ts` strictly formats integer `*_minor` values; all calculations come from FastAPI (`POST /api/v1/split/preview` for unsaved/demo drafts and persisted bill endpoints for saved bills).
- Saving a bill is never blocked by `reconciliation_delta_minor != 0` or `unassigned_total_minor > 0`; the UI displays clear non-blocking warnings.
- Auth is invite-gated (`pending` / `active` / `disabled` profiles). The live interactive receipt on `/` (no separate `/demo` route) and `/s/[slug]` stay publicly accessible without login.
- Next.js Server Components must never call FastAPI directly.
- Installable manifest-only PWA (`manifest.ts`, `192x192` & `512x512` icons, `appleWebApp` metadata). No offline Service Worker or IndexedDB in MVP.
- No receipt image persistence, no payment gateway integrations, no multi-payer debt simplification, and no Senior/PWD per-person tax formulas in MVP.

## Brand Commitments

- **Name:** KwentAI (*kwenta* + AI).
- **Voice:** Plain, warm, zero-jargon consumer copy (avoid engineering/accounting terminology and em dashes in the UI). Keep technical depth in the GitHub repo docs.
- **Visual posture:** Light mode only for MVP. **Luminous Fintech**: mint-tinted canvas (`#F6FAF8`), seafoam top atmosphere (`#E7F6F0`), pine-emerald (`#0B4F44`) accent and hero total card, serrated thermal-receipt bottom edge, **`Be Vietnam Pro`** typography, and distinct soft per-friend chip colors.

## Evidence on Hand

- Three curated, backend-served demo bills in `backend/app/services/demo.py`:
  - `Manam Dinner — BGC` (`ph-vat-dinner`, PHP, VAT-inclusive info-only tax + 10% service charge + 3-way ties; displayed without em dashes as `Manam Dinner, BGC`)
  - `Team Coffee Run` (`coffee-run-promo`, PHP, multi-quantity `3x Iced Spanish Latte` weights + promo voucher + equal delivery fee + zero-item friend)
  - `Weekend Grocery Run` (`grocery-unassigned`, USD, unassigned item absorbing proportional tax + reconciliation mismatch)
- No testimonials, external press, or usage metrics exist; do not fabricate them.

## Product Principles

1. **Zero-friction first touch.** Visitors interact with the real receipt splitter directly on `/` with no login or extra route hop.
2. **Thumb-first, zero modal clutter.** Assign items with direct color-coded inline chips and compact steppers.
3. **Honest about imperfect receipts.** Surface mismatches and unnamed items clearly without blocking progress.
4. **Warmth on gated and slow states.** Pending approval and server cold starts feel calm and intentional rather than broken dead-ends.

## Accessibility & Inclusion

- Light mode with WCAG AA+ contrast (`>= 4.5:1` body text, crisp white text on pine-emerald `#0B4F44`).
- `44px+` minimum mobile touch targets on primary interactive controls and safe-area insets for installed PWAs.
- `tabular-nums` on every monetary figure, quantity, weight, and delta.
- Full keyboard focus visibility and zero horizontal overflow at `375px`.
