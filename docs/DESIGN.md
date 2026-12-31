# Design System: KwentAI (`DESIGN.md`)

## 1. Visual Direction & Surface Modes

**Luminous Fintech** (Light Mode only for MVP).

- **Atmosphere & Depth:** Crisp mint-tinted daylight canvas (`#F6FAF8`), luminous seafoam top wash (`#E7F6F0`), elevated white cards (`#FFFFFF`, `rounded-[22px]`) with soft neutral elevation shadows, and a solid deep pine-emerald hero total card (`#0B4F44` to `#12695B`).
- **Tactile Receipt Cue:** Itemized receipt cards end with a crisp **serrated thermal-receipt bottom edge** seamlessly meeting the `#F6FAF8` ground. Inside the receipt, rows are separated by subtle dashed hairlines (`#D5E3DD`).
- **Zero SaaS Bloat:** No `"Ready"` server status pill in the navbar, no marketing fluff grids, no subheadline duplicating the step card, and no mobile bottom drawer on the landing page.

| Route | Mode | Purpose |
|---|---|---|
| `/` | **Persuade + Operate** | Luminous hero (`Split dinner, skip the math.`), single `Try it below ↓` CTA, compact S3 Step Card, live FastAPI-powered interactive receipt with individual floating friend cards, and slim dark footer (`Log in`, `GitHub`). |
| `/login` | **Operate** | `Log in` / `Sign up` (with optional `display_name` on signup matching `bootstrap.sql`, plus password visibility toggle), warm **Access Pending** (`You're on the list.`), and **Account Disabled** holding screens linking back to `/#live-demo`. |
| `(home)/loading.tsx` / `login/loading.tsx` / `not-found.tsx` | **Operate** | Route-accurate neutral white/gray Shadcn `<Skeleton />` loading states scoped per route, plus a branded universal 404 screen. |
| `/bills`, `/bills/new`, `/bills/[id]`, `/s/[slug]` (Slice 8) | **Operate** | Authenticated bill workspace (where `MobileTotalBar` bottom sheet is used on mobile) and public read-only settlement view reusing the exact same ledger and breakdown components. |

---

## 2. Color Token Palette (`frontend/src/app/globals.css`)

| Role | Token | Value | Usage |
|---|---|---|---|
| Page canvas | `--background` | `#F6FAF8` | Luminous mint-tinted daylight ground |
| Seafoam wash | `--bg-soft` | `#E7F6F0` | Hero and auth top radial atmosphere |
| Elevated surface | `--card` | `#FFFFFF` | Receipt card, step card, friend cards, auth card |
| Subtle surface | `--muted` | `#F0F6F3` | Unselected chips, qty pills, segmented tracks, chat bubble |
| Primary brand | `--primary` | `#0B4F44` | Primary CTAs, active bill pills, focus outlines |
| Primary hover | `--primary-hover` | `#083D34` | Hover and pressed primary states |
| Soft brand wash | `--accent` | `#DFF3EB` | Step numbers, `Paid the bill` badge, first-tap hint |
| Hero total card | `--ledger-hero` / `--ledger-hero-2` | `#0B4F44` / `#12695B` | Solid pine-emerald total card and slim dark footer |
| Hero card inset | `--ledger-hero-sub` | `#083C33` | `Send to` payment note bar inside total card |
| Hero muted ink | `--ledger-hero-muted` | `#D1EBE3` | Secondary text on dark pine-emerald surfaces (AA+ contrast) |
| Primary ink | `--foreground` | `#0F241F` | Headings, item names, major currency digits |
| Secondary ink | `--muted-foreground` | `#4D625C` | Metadata, minor `.xx` digits, subtle captions (AA+ contrast) |
| Hairline border | `--border` | `rgba(11, 79, 68, 0.11)` | Subtle card and button outlines |
| Ledger rule | `--receipt-rule` | `#D5E3DD` | Dashed dividers inside receipts |

### Per-Participant Soft Chip Colors (`src/lib/participant-colors.ts`)
Each friend receives a deterministic soft color (coral-rose, slate-blue, amber-ochre, pine-mint, plum, teal, warm-stone) so users can visually scan who shared each dish at a glance across chips, weight steppers, and settlement avatars.

### Semantic Status Tokens (functional only)

| State | Text | Background | Border | Purpose |
|---|---|---|---|---|
| **Paid / Balanced** | `#0B4F44` | `#DFF3EB` | `#B5DCCB` | Paid badge, `Paid the bill` tag, hints |
| **Payer** | `#1E4B8A` | `#EAF1FC` | `#BCD1F2` | Distinct payer badge when combined with Paid in Slice 8 |
| **Warning / Unassigned / Pending** | `#8A4B08` | `#FFF6E6` | `#F5D39B` | Receipt total mismatch, unnamed items, pending approval |
| **Underpaid Drift / Error** | `#9F1D22` | `#FDECEC` | `#F4C2C4` | Positive `paid_drift_minor` and form/API errors |
| **Overpaid Drift / Discount** | `#0D5C52` | `#E3F5F1` | `#A7DFD3` | Negative `paid_drift_minor` and promo discounts |

---

## 3. Typography & Numeric Hierarchy

- **Font Family:** **`Be Vietnam Pro`** (`400`, `500`, `600`, `700`) via `next/font/google` (`--font-be-vietnam-pro`), with system sans fallback (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`) for reliable `₱` (`U+20B1`) glyph rendering.
- **Tabular Numerals:** Every currency value, quantity, weight, and delta renders through `<Money />` or `.tabular-money` (`font-variant-numeric: tabular-nums`), splitting integer major digits from slightly smaller/softer `.xx` minor cents via integer math only.
- **Copy Rules:**
  - **Zero em dashes (`—`)** anywhere in UI copy or bill display titles.
  - **Zero backend jargon** in consumer-facing UI (use `Bill total`, `Subtotal`, `Still needs a name`, `Receipt total is off by ...`, `Incl. VAT (info)`, `(equal)` instead of engineering/accounting terminology).

---

## 4. Layout, Elevation & Craft Rules

- **Neutral elevation only:** `0 14px 36px -20px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.04)` for cards; zero chromatic glow shadows.
- **Focus visibility:** Crisp `outline: 2px solid var(--primary); outline-offset: 2px;` on interactive elements (white outline on dark footer).
- **Mobile ergonomics (`375px`):** `44px+` primary touch targets, zero horizontal overflow, clean vertical flow on `/` (receipt above, breakdown directly below; no bottom drawer on the landing page).
- **Desktop balance:** 2-column live receipt workspace (`minmax(0, 1.32fr) minmax(320px, 0.9fr)`). The right settlement column is **non-sticky** on `/`.
- **Single clear CTA hierarchy:** Navbar holds only `KwentAI` + `Log in`; hero holds only `Split dinner, skip the math.` + `Try it below ↓`; slim dark footer holds only `KwentAI` + `Log in` and `GitHub` (no footer CTA box).

---

## 5. Component Inventory

| Component / Helper | Path | Responsibility |
|---|---|---|
| `formatMinor` / `splitMinorParts` | `src/lib/money.ts` | Display-only integer minor-unit formatter. Zero split math. |
| `formatChatSummary` | `src/lib/summary.ts` | Plain-English Messenger/Viber summary text formatter. |
| `getParticipantColor` | `src/lib/participant-colors.ts` | Deterministic soft color palette per participant. |
| `<BrandMark />` | `src/components/brand-mark.tsx` | Pine-emerald (or inverted white) receipt SVG logo mark. |
| `<Money />` | `src/components/money.tsx` | Renders major/minor currency hierarchy with `tabular-nums`. |
| `<AppHeader />` | `src/components/app-header.tsx` | Sticky `62px` bar: `KwentAI` (left) + `Log in` pill (right). |
| `<AppFooter />` | `src/components/app-footer.tsx` | Slim dark pine-emerald footer: `KwentAI` + `Log in` and `GitHub`. |
| `<ReceiptLedger />` | `src/components/receipt-ledger.tsx` | Serrated receipt card, decluttered header/footer, color-coded chips, weight steppers. |
| `<SplitBreakdown />` | `src/components/split-breakdown.tsx` | Pine-emerald total card (with `Preview chat summary`), unnamed alert, individual floating friend cards. |
| `<LiveDemoStage />` | `src/components/live-demo-stage.tsx` | Embedded `/` workspace: pre-computed `demo-bills.json` instant render, silent `GET /healthz`, debounced `POST /api/v1/split/preview` on taps with retry button. |
| `<MobileTotalBar />` | `src/components/mobile-total-bar.tsx` | Luminous-styled sticky mobile sheet trigger reserved for Slice 8 bill editor routes (not rendered on `/`). |
