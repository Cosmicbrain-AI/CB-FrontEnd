# Local dev setup

This repo is built as a full-stack TypeScript app:

- React (Vite) frontend
- Express API server
- Postgres via Drizzle (required)
- SuperTokens self-hosted auth (wired in PR0004)
- Object storage: AWS S3 in hosted envs + MinIO locally

This doc is written so any dev can get productive quickly.

---

## 1) Prerequisites

- Node.js 22 (see `.nvmrc`)
- npm 10+
- Docker (recommended) for Postgres and SuperTokens locally

Optional (only if working on the Python backend or pipeline workers):
- Python (see `backend/.python-version`)
- `uv` (recommended)

We strongly recommend using **nvm** (Node Version Manager) and the repo-pinned Node version.

---

## 2) Install dependencies

Use the repo Node version:

```bash
source ~/.nvm/nvm.sh
nvm use
```

```bash
npm test
```

### Node version pinning (nvm)

This repo pins Node via **nvm** to avoid “works on my machine” drift.

Policy:
- The exact Node version is pinned in `.nvmrc`.
- `package.json#engines` defines allowed ranges.
- `.npmrc` sets `engine-strict=true`.

Usage:

```bash
source ~/.nvm/nvm.sh
nvm use

node -v
npm -v
```

If the version is not installed:

```bash
source ~/.nvm/nvm.sh
nvm install
nvm use
```

### Python environment (backend + future workers)

This repo is primarily a Node/React application, but it also contains a Python backend in `backend/`
(FastAPI Gemini service). Future pipeline workers may also be Python.

Principles:
1) Never install Python deps globally (no system `pip install`).
2) Each Python subproject owns its own environment and lockfile.
3) Commands should be reproducible and documented in PRs.

We standardize on `uv` for dependency management.

Setup:

```bash
cd backend
uv sync
uvicorn main:app --host 0.0.0.0 --port 8000
```

Run Python tests:

```bash
cd backend
uv run python tests/full_e2e_test.py
```

---

## 3) Environment variables

Create `.env` (do not commit) based on `.env.example`.

### Dev UI auth bypass (temporary)

Until SuperTokens web auth is wired in the frontend, you can enable a development-only
UI flow using explicit env flags.

As of PR0013, `npm run dev` defaults to enabling dev auth automatically:

- `DEV_AUTH_BYPASS=true` (server)
- `VITE_DEV_AUTH=true` (client)

You can still override them if needed:

```bash
DEV_AUTH_BYPASS=false VITE_DEV_AUTH=false npm run dev
```

And you can pin a default user/role via env if you prefer:

```bash
export VITE_DEV_AUTH_USER_ID=seller-user-1
export VITE_DEV_AUTH_ROLE=seller   # or admin
```

Or switch at runtime using the "Dev Auth" switcher shown at the top of key pages.

### Observability / analytics

Optional (recommended) to avoid reversible IP hashes:

```bash
ANALYTICS_IP_HASH_SECRET=<random-secret>
```

Database (required):

- `DATABASE_URL=postgres://...`
- `SUPERTOKENS_CONNECTION_URI=http://localhost:3567`
- `SUPERTOKENS_API_KEY=...` (if configured)

Blob storage (data plane) configuration (placeholders only):
- `BLOB_BACKEND=s3`
- `S3_BUCKET=...`
- `AWS_REGION=...`
- `S3_ENDPOINT=...` (MinIO)
- `S3_FORCE_PATH_STYLE=true` (MinIO)

---

## 4) Run the dev server

### Quick start (recommended)

Use the automated dev environment script to bring up all services:

```bash
npm run dev:up
```

This starts Postgres, SuperTokens, and MinIO, waits for them to be ready, and pushes the DB schema.

Then in another terminal:

```bash
npm run dev
```

### Dev environment management commands

```bash
npm run dev:up      # Start all services
npm run dev:down    # Stop all services (preserves data)
npm run dev:reset   # Full teardown + fresh bringup (clean slate)
npm run dev:status  # Check service health
```

### Manual setup (alternative)

If you prefer to manage services manually:

#### Postgres (for DB storage)

```bash
docker compose up -d postgres
```

Then set in `.env`:

```bash
DATABASE_URL=postgres://cb:cb@localhost:5432/cb
```

Apply schema:

```bash
npm run db:push
```

#### SuperTokens (local)

```bash
docker compose up -d supertokens
```

Then set in `.env`:

```bash
SUPERTOKENS_CONNECTION_URI=http://localhost:3567
```

#### MinIO (local S3-compatible storage)

MinIO is an S3-compatible object store that runs locally via Docker.
It lets us develop and test the S3 codepaths without AWS credentials.

Start it:

```bash
docker compose up -d minio
```

Then set in `.env` (do not commit secrets):

```bash
BLOB_BACKEND=s3
S3_ENDPOINT=http://localhost:9000
S3_FORCE_PATH_STYLE=true
S3_BUCKET=cb-dev
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=minioadmin
AWS_SECRET_ACCESS_KEY=minioadmin
```

Design reference:
- `docs/STORAGE.md`

---

## 5) Golden validation commands

```bash
npm run check
npm run test
npm run smoke
npm run build
```

Notes:
- `npm run test` runs the docker-backed E2E harness (see `scripts/run-e2e.mjs`).

### E2E (Postgres + SuperTokens) tests

We also maintain a small **auth + DB** E2E test that uses real SuperTokens sessions.

Run it with:

```bash
npm test
```

What it does:
- Brings up isolated Docker services (`docker-compose.e2e.yml`)
- Waits for Postgres + SuperTokens readiness
- Pushes the Drizzle schema to the **app DB** (`cb_e2e`)
- Runs Vitest using `vitest.e2e.config.ts`
- Tears everything down

Logs:
- E2E runner logs are written to `.logs/e2e-*.log` (the terminal only prints a short tail on failure).
- If docker ports get stuck, run `npm run e2e:diag` to produce a diagnostic log in `.logs/e2e-diag-*.log`.

Important:
- `npm test` is the canonical “staging must be green” command.

---

# Investor demo runbook (Phase I)

This is a condensed investor demo runbook co-located with local setup.
It demonstrates:

**seller → upload/import → capture → raw bundle → listing → purchase (mock) → entitlement → download**

Phase I uses **mock payments** (no Stripe keys required).

## Preconditions

```bash
npm ci
npm run dev:up   # Start Postgres, SuperTokens, MinIO
npm run dev      # In another terminal
```

Services (all started automatically by `npm run dev:up`):
- Postgres (DB)
- SuperTokens (auth)
- MinIO (S3-compatible object storage)

Storage reference:
- `docs/STORAGE.md`

## Demo roles

- Admin (approves sellers)
- Seller (uploads + publishes)
- Buyer (purchases + downloads)

## Demo script

### A) Admin approves a seller

1) Seller signs up
2) Seller submits “Apply to Sell”
3) Admin signs in
4) Admin opens Admin → Seller Applications
5) Admin approves seller

Expected: sellerStatus becomes `approved` and seller can access Seller Portal.

### B) Seller uploads and publishes a listing

1) Seller uploads one or more videos
   - Option A (default): upload from browser using pre-signed PUT
   - Option B (simple import): paste a list of **signed download URLs** for videos already hosted elsewhere
     - Supported sources (Phase I): AWS S3 presigned GET, GCS signed URLs
     - The server will download and re-upload into our canonical object keys.
2) Seller creates a Capture (groups videos + optional modalities)
3) Seller generates a raw bundle from the Capture
4) Seller clicks “Create Listing” → drafts listing
5) Seller publishes listing

Expected: listing appears in Marketplace.

### C) Buyer purchases and downloads

1) Buyer signs up/signs in
2) Buyer opens Marketplace listing
3) Buyer clicks “Buy & Download”
4) Buyer can visit Purchases page and download later

Expected:
- entitlement minted
- signed download works

## Evidence artifacts (what to point at)

- Capture assets (raw):
  - object store: `tenants/<sellerUserId>/captures/<captureId>/...`
- Run folder contract (processed):
  - object store: `tenants/<sellerUserId>/runs/<runId>/...`
- Bundle:
  - object store: `tenants/<sellerUserId>/bundles/<bundleId>/bundle.zip`
  - `manifest.json`
  - `checksums.txt`

## Notes on Capture vs Run taxonomy (important)

- **Capture** is the seller-curated input grouping (1..N videos + modalities).
- **Run** is a processing execution over a Capture.
- Phase I primary sale path is **raw capture bundles** (no processing required).
- Phase I+ can add processed bundles derived from runs.
