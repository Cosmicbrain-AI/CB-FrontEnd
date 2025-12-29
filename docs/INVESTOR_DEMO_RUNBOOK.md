# Investor demo runbook (Phase I)

This runbook is designed to be followed step-by-step to demonstrate:

**seller → upload → run → listing → purchase → entitlement → download**

Phase I uses **mock payments** (no Stripe keys required).

---

## 0) Preconditions

- You have the app running locally:

```bash
npm ci
npm run dev
```

- You have Postgres + SuperTokens running (will be fully scripted after PR0004).

### Postgres (optional but recommended)

If you want persistence across restarts:

```bash
docker compose up -d postgres
cp .env.example .env

# edit .env:
# STORAGE_BACKEND=db
```

Then apply schema:

```bash
npm run db:push
```

### SuperTokens (required once PR0006 lands)

```bash
docker compose up -d supertokens
```

Ensure `.env` contains:

```bash
SUPERTOKENS_CONNECTION_URI=http://localhost:3567
```

---

## 1) Demo roles

We will demonstrate with three accounts:

- Admin (approves sellers)
- Seller (uploads + publishes)
- Buyer (purchases + downloads)

---

## 2) Demo script

### Step A — Admin approves a seller

1) Seller signs up.
2) Seller submits “Apply to Sell”.
3) Admin signs in.
4) Admin opens Admin → Seller Applications.
5) Admin approves the seller.

Dev/testing note: until the Admin UI exists, you can hit the admin API endpoints.
In test-mode we use headers; in real runtime it will be session + role.

Expected outcome:
- Seller status is `approved`.
- Seller can access Seller Portal.

### Step B — Seller uploads and publishes a listing

1) Seller uploads an `original.mp4`.
2) Seller starts a processing run (Phase I can be simulated).
3) Seller opens the run detail report.
4) Seller clicks “Create Listing” → drafts a listing.
5) Seller publishes listing.

Optional (nice for investor demo): open `/seller/dashboard` to show the seller analytics UI.

Expected outcome:
- Listing is visible in Marketplace.

### Step C — Buyer purchases and downloads

1) Buyer signs up / signs in.
2) Buyer opens Marketplace listing.
3) Buyer clicks “Buy & Download”.
   - In Phase I this performs: start checkout → mock pay → request signed download → redirect.
4) Buyer can also visit Purchases page and download later.

Expected outcome:
- Entitlement minted.
- Download link works.

---

## UI stub walkthrough (design iteration)

These pages are fully clickable (mock data):

- Buyer marketplace: `/marketplace`
- Listing detail: `/marketplace/listing/<listingId>`
  - Preview tab: robot selector + episode preview (stub player)
  - Bundle browser tab: file manifest / artifacts (stub)
  - Analytics tab: listing funnel time-series (stub)
- Seller dashboard: `/seller/dashboard`
  - Marketplace tab: seller-wide funnel, top listings, payouts (stub)

### Seller portal (new)

These pages exist now to make the seller experience feel “real” while we iterate:

- `/seller/dashboard`
- `/seller/listings`
- `/seller/listings/new`
- `/seller/orders`
- `/seller/bundles` (asset library)
- `/seller/analytics`
- `/seller/payouts`

### Dev auth (for quick demos)

`npm run dev` now defaults to:
- `DEV_AUTH_BYPASS=true` (server)
- `VITE_DEV_AUTH=true` (client)

So Seller/Admin pages should work out-of-the-box in local dev.

---

## 3) “Evidence artifacts” to point at

For investors, explicitly show:

- The run folder contract (files produced):
  - `runs/<runId>/...`
- The bundle:
  - `bundle.zip`
  - `manifest.json`
  - `checksums.txt`
- The order + entitlement records (UI or admin view)

---

## 4) After-demo cleanup

- Unlist the listing (optional)
- Revoke entitlements (optional)
