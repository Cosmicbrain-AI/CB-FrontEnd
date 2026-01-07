# CosmicBrain (Phase I) — Marketplace bundles from video

CosmicBrain is a **marketplace + pipeline orchestrator** that turns **one or many videos** (plus optional modalities like glove/hand tracking) into a **sellable bundle.zip**.

Phase I focuses on:
- A reliable local MVP demo (seller→buyer purchase loop)
- Deterministic E2E tests
- A clean artifact/bundle contract that can later be backed by real processing workers

## What you can do in the MVP demo

Seller side:
- Upload video(s)
- (Optional) Run a simulated processing job to produce a run artifact set
- Create a listing and publish it

Buyer side:
- Browse marketplace listings
- Checkout (mock payments)
- Receive an entitlement and download `bundle.zip`

## Quickstart

### Prerequisites

- Node.js 22 (see `.nvmrc`)
- Docker (for Postgres + SuperTokens + MinIO in E2E)

Install deps:

```bash
npm ci
```

### Run E2E (persistent demo mode via MinIO)

This runs the full seller→buyer loop using an isolated docker stack and MinIO-backed blob persistence:

```bash
npm run e2e:s3
```

### Run the dev server

**Automated (recommended):**

```bash
npm run dev:up   # Start Postgres, SuperTokens, MinIO
npm run dev      # Start the app (in another terminal)
```

**Other commands:**

```bash
npm run dev:down    # Stop services (preserves data)
npm run dev:reset   # Full teardown + fresh bringup
npm run dev:status  # Check service health
```

See `docs/LOCAL_DEV_SETUP.md` for the complete demo walk-through.

### Dev Auth Switcher

During development, use the **Dev Auth Switcher** (visible in the header) to switch between test users:
- **Seller 1/2 (Alice/Bob)** - Seller role
- **Buyer 1/2 (Carol/Dave)** - Buyer role  
- **Admin (Eve)** - Admin role

Role is auto-determined from user selection.

## Docs

- `docs/README.md` (docs index)
- `docs/PR_ROADMAP_NEXT_20.md` (current PR roadmap)
- `docs/ARCHITECTURE.md` (control plane vs data plane)
- `docs/ARTIFACT_CONTRACT.md` (run folder + bundle contract)

## Repo structure

- `client/` — React SPA
- `server/` — Express API
- `shared/` — DB schema + shared types
- `docs/` — documentation

