# Architecture (Phase I)

This document describes how CosmicBrain Phase I is structured in this repo.

It is written to:
- help new devs understand boundaries quickly
- keep the system extensible (Web3/SSI, Stripe, multi-robot pipelines)
- support “production evidence” demos

---

## 1) System overview

**Goal (Phase I, Capture-first):**

1) seller uploads video(s) (+ optional modalities)
2) seller groups them into a **Capture** (one task attempt; multi-video + multimodal)
3) seller generates a **raw bundle** from the Capture (primary sale path)
4) seller publishes listing → buyer purchases → entitlement → signed download

**Secondary goal (Phase I+):** seller optionally processes a Capture into a Run and sells a processed bundle.

The architecture is intentionally split into:

1) **Control plane (metadata + auth + commerce)**
   - Node/Express API
   - Postgres (Drizzle)
2) **Data plane (large blobs + artifacts)**
   - Local disk (dev)
   - Object storage (S3-compatible) (hosted; planned)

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
- Will host signed-download endpoints (and/or mint object-storage signed URLs).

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

Capture-first invariants:
- A `Capture` is the seller-facing unit of curation (multi-video + modalities).
- A raw bundle is generated from a `Capture` without requiring a processing run.
- A processed bundle is generated from a `Run` that references a `Capture`.

Upload/import invariants:
- Videos may originate from browser upload (pre-signed PUT) or import (seller pre-signed GET URLs).
- Regardless of origin, videos are persisted under canonical keys owned by our platform.

Import note (Phase I):
- Signed URL imports are supported for both **S3 presigned GET** and **GCS signed URL** downloads.

---

## 4) Artifact pipeline (filesystem/object-store contract)

We adopt the `video2robot` pattern:
- each stage writes predictable artifacts to a run folder
- later stages consume those artifacts
- stages are idempotent (skip if present)

The normative run contract is `docs/ARTIFACT_CONTRACT.md`.

In addition, Phase I defines a **raw capture bundle layout** for marketplace sales
that do not require processing. This is also defined in `docs/ARTIFACT_CONTRACT.md`.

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

### Current reality (Phase I in this repo)

Metadata persistence:
- Postgres via Drizzle (control plane).

Large blobs (data plane):
- Object storage (S3-compatible; MinIO locally for E2E).
- Canonical prefixes are derived from authoritative IDs (never user filenames).

### Near-term direction (next PRs)

We will introduce an explicit blob storage interface (S3/GCS-compatible) so we can:
- store large immutable artifacts in object storage
- keep Postgres as the control plane (metadata + auth + commerce)
- enforce multi-tenant isolation by object prefixes and DB ownership checks

Implementation-ready design docs:
- `docs/STORAGE.md`
- ADRs + observability guidance are inlined below in this document.

---

## 7) Payments architecture

Payments are behind a provider interface:
- `MockPaymentProvider` for Phase I (no Stripe keys required)
- `StripePaymentProvider` can be added later without touching orders/entitlements

---

## 8) Security model

See `docs/SECURITY.md`.

---

# Observability + analytics

This section consolidates the former dedicated observability/analytics doc.

We adopt a two-lane telemetry strategy:
1) Operational telemetry (engineering/SRE): traces, metrics, logs
2) Product analytics (business/marketplace): append-only domain events

Key design principle: canonical IDs everywhere.

## Canonical IDs

Request/session:
- `requestId` (per HTTP request; returned as `X-Request-Id`)
- `sessionId` (per browser session; future hardening)

User:
- `userId` (SuperTokens)
- `role` (`buyer | seller | admin`)

Entities:
- `videoId`, `processingRunId`, `bundleId`, `listingId`, `orderId`, `entitlementId`

Implementation note:
- In local dev/test we support `DEV_AUTH_BYPASS=true` and `X-Test-User-Id` / `X-Test-User-Role` headers so UI/tests can run without SuperTokens Core.

## Lane A: Operational telemetry

Minimum bar:
- structured JSON logs
- request correlation (`requestId`)
- error capture (stack traces)

Recommended path:
- OpenTelemetry (traces + metrics)
- Export to Grafana Cloud / Cloud Monitoring / Honeycomb
- Error reporting: Sentry

Key metrics:
- API latency (p50/p95) by route
- error rate by route
- upload sizes/durations
- pipeline stage durations + failure taxonomy
- download issuance and completion rate

## Lane B: Product analytics (append-only domain events)

We model product analytics as append-only events rather than scattered counters.

Schema (conceptual):

```ts
type AnalyticsEvent = {
  id: string;
  occurredAt: string;
  eventName: string;
  actorUserId?: string;
  actorRole?: "buyer" | "seller" | "admin" | "anonymous";
  sessionId?: string;
  requestId?: string;
  subjectType?: "listing" | "order" | "bundle" | "run" | "video";
  subjectId?: string;
  ipHash?: string;
  userAgent?: string;
  properties?: Record<string, unknown>;
};
```

Minimal event taxonomy:
- seller onboarding: `seller_applied`, `seller_approved`
- upload + processing: `upload_completed`, `job_created`, `run_completed`, `run_failed`
- marketplace funnel: `listing_view`, `checkout_started`, `purchase_completed`
- preview: `preview_open`
- delivery: `download_started`

Implementation direction:
1) `trackEvent()` helper
2) sink interface (dev: console; prod: Postgres `analytics_events` + optional exports)
3) aggregations (Phase I: SQL; later: rollups/BI)

Privacy:
- never store raw IP addresses; store an HMAC hash
- never store payment instrument details in events

---

# Architecture decisions (ADRs)

This section inlines key architecture decisions to keep the Phase I doc set compact.

## ADR: Control plane in Postgres; data plane in S3-compatible object storage

Decision:
- Control plane (metadata + auth + commerce) lives in Postgres.
- Data plane (uploads + artifacts + bundles) lives in S3-compatible object storage.

Rationale:
- object storage is the correct place for GB/TB immutable artifacts
- enables distributed pipeline workers
- Postgres stays authoritative for business invariants and authorization

Consequences:
- define canonical object key layout and enforce multi-tenant prefixes
- implement `BlobStore` abstraction so local dev and hosted storage behave identically

## ADR: Object lifecycle + deletion semantics (delete-only-pre-sale)

Policy:
- Sellers may delete artifacts only before a bundle has been sold.
- Post-sale bundles must remain available to buyers with entitlements.

Rules:
- videos deletable only if no runs reference them
- captures deletable only if no bundles/listings reference them
- runs deletable only if no published listing references their bundle
- bundles deletable only if no entitlements exist

Implementation:
- S3 “folder delete” is implemented as paged list-by-prefix + batch delete
- deletion eligibility is determined by Postgres dependency checks (source of truth)
