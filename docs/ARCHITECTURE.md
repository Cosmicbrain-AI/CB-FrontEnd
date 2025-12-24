# Architecture (Phase I)

This document describes how CosmicBrain Phase I is structured in this repo.

It is written to:
- help new devs understand boundaries quickly
- keep the system extensible (Web3/SSI, Stripe, multi-robot pipelines)
- support “production evidence” demos

---

## 1) System overview

**Goal:** supplier uploads video → processing produces artifacts → seller publishes listing → buyer purchases → entitlement → download.

The architecture is intentionally split into:

1) **Control plane (metadata + auth + commerce)**
   - Node/Express API
   - Postgres (Drizzle)
2) **Data plane (large blobs + artifacts)**
   - Local disk (dev)
   - Google Cloud Storage (hosted)

This matches modern ML/data marketplace patterns:
- database stores pointers, not blobs
- object storage stores large immutable artifacts

---

## 2) Repo structure

### `client/` (React)
- SPA UI built with Vite + Tailwind + shadcn/ui.
- Uses TanStack Query for server state.
- Routes (Wouter) will expand beyond `/`.

### `server/` (Express API)
- API endpoints for uploads, jobs/runs, marketplace, admin.
- Auth integration (SuperTokens).
- Will host signed-download endpoints (and/or mint GCS signed URLs).

### `shared/` (Schema + shared types)
- `shared/schema.ts` is the source of truth for DB schema.
- Both client and server import types.

### `backend/` (FastAPI Gemini service)
- Not part of Phase I marketplace loop.
- Can remain separate.

---

## 3) Core domain model

See `docs/ASSUMPTIONS_AND_DEFINITIONS.md`.

Key invariants:
- A `Listing` references a specific immutable `Bundle`.
- An `Entitlement` is minted only after an `Order` is paid.
- Seller operations require admin approval (`sellerStatus=approved`).

---

## 4) Artifact pipeline (filesystem/object-store contract)

We adopt the `video2robot` pattern:
- each stage writes predictable artifacts to a run folder
- later stages consume those artifacts
- stages are idempotent (skip if present)

The normative contract is `docs/ARTIFACT_CONTRACT.md`.

---

## 5) Auth architecture

We use **SuperTokens (self-hosted)**.

Principles:
- SuperTokens is the system of record for identity + sessions.
- Our database is the system of record for marketplace authorization state:
  - role
  - sellerStatus
  - seller applications
  - entitlements

Future:
- add SSI/Web3 as additional auth methods linked to the same internal user.

---

## 6) Storage architecture

We implement a `BlobStore` interface.

- `LocalDiskBlobStore` for local dev.
- `GcsBlobStore` for hosted.

All uploads and bundles are stored in the blob store. Postgres stores keys and metadata.

---

## 7) Payments architecture

Payments are behind a provider interface:
- `MockPaymentProvider` for Phase I (no Stripe keys required)
- `StripePaymentProvider` can be added later without touching orders/entitlements

---

## 8) Security model

See `docs/SECURITY.md`.

