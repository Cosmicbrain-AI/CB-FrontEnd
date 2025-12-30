# PR roadmap: next 20 PRs (Phase I investor MVP)

This is the authoritative, sequential roadmap for building **Phase I** (investor MVP)
from the current codebase.

It mirrors the PR-by-PR structure we use across our internal projects:
- Each PR is **small**, mergeable, and testable.
- We follow the **sequential PR rule**: PR N+1 is branched from `staging` after PR N is merged.
- `staging` is always green.
- `main` is always green (release branch).
- Local-only: do not push to origin unless explicitly instructed.

## Primary outcome by PR0020

> End-to-end investor demo:
> seller applies → admin approves → seller uploads → run completes → seller publishes listing →
> buyer purchases (mock checkout) → entitlement minted → buyer downloads bundle.

**Key platform decisions already locked in:**
- Storage: object storage (S3/GCS compatible) for GB-scale files; local disk for dev behind an interface.
- Auth: **SuperTokens (self-hosted)** for end-user auth.
- Payments: **MockPaymentProvider first** (Stripe deferred until keys are provided).
- Pipeline: filesystem/object-store **artifact contract** (video2robot-style stage outputs).

## Branch strategy

- All PR branches are created from `staging`.
- Each PR merges into `staging`.
- `main` is fast-forwarded from `staging` only when explicitly instructed.

---

## PR 0001: Developer standards + docs pack (this PR)

Goal: make this repo “future-dev ready” with strong engineering discipline.

Deliverables:
- `docs/DEVELOPMENT_WORKFLOW.md`
- `docs/ASSUMPTIONS_AND_DEFINITIONS.md`
- `docs/ARCHITECTURE.md`
- `docs/SECURITY.md`
- `docs/LOCAL_DEV_SETUP.md`
- `docs/ARTIFACT_CONTRACT.md`
- `docs/STORAGE.md`
- `.github/pull_request_template.md`
- `docs/PR_ROADMAP_NEXT_20.md` (this file)

Acceptance criteria:
- Docs clearly define the system, the workflow, and the next PRs.

Test plan:
- `npm run check`

---

## PR 0002: Node version pinning + staging trunk workflow

Status: **DONE** (merged into `staging`).

Goal: standardize runtime and adopt the staging-as-trunk strategy.

Deliverables:
- `.nvmrc` pinning Node
- `package.json#engines` + `.npmrc engine-strict=true`
- (now documented in `docs/LOCAL_DEV_SETUP.md`)
- Updated `docs/DEVELOPMENT_WORKFLOW.md` to define `staging`/`main`

Acceptance criteria:
- `nvm use` selects the repo version and `npm ci && npm run check` succeeds.

Test plan:
- `source ~/.nvm/nvm.sh && nvm use && npm ci && npm run check`

---

## PR 0003: Docs-only clarification (staging-as-trunk; main release-only)

Status: **DONE** (merged into `staging`).

Goal: remove ambiguity about the branch discipline.

Deliverables:
- `docs/DEVELOPMENT_WORKFLOW.md` explicitly forbids direct commits to `main`
- `.github/pull_request_template.md` explicitly targets `staging`
- Roadmap numbering adjusted to match reality

Acceptance criteria:
- Any developer can follow the workflow without accidentally committing to `main`.

Test plan:
- `source ~/.nvm/nvm.sh && nvm use && npm ci && npm run check`

---

## PR 0004: CI + test harness skeleton

Status: **DONE** (merged into `staging`).

Goal: enforce always-green staging via local tests and CI (even if not pushed).

Deliverables:
- Add Vitest + Supertest
- Add `npm run test`
- Add `npm run smoke` (initial stub)
- Add GitHub Actions workflow running `npm ci && npm run check && npm run test`

Acceptance criteria:
- `npm run test` passes locally.

Test plan:
- `npm run test`
- `npm run check`

---

## PR 0005: Postgres + Drizzle DB wiring

Status: **DONE** (merged into `staging`).

Goal: replace in-memory storage with real persistence.

Notes:
- Current implementation supports `STORAGE_BACKEND=memory|db`.
- Local Postgres is available via `docker-compose.yml`.

Deliverables:
- `server/db.ts` Drizzle connection
- Storage implementation using Drizzle for existing entities:
  - videos
  - processing_jobs
  - synthetic_variations
  - vla_outputs
- Keep API behavior identical to today.

Acceptance criteria:
- Upload a video, refresh page: data persists across server restart.

Test plan:
- `npm run test`

---

## PR 0006: SuperTokens (self-hosted) auth integration

Goal: real, secure auth & sessions.

Deliverables:
- SuperTokens core + Node integration (React auth pages come later)
- Auth routes wired (sign in/up), plus session verification middleware
- `GET /api/auth/me` endpoint
- DB table `users` (app-level user profile keyed by SuperTokens userId)
- Role model: buyer/seller/admin + sellerStatus

Acceptance criteria:
- User can sign up/in, refresh persists, `/api/auth/me` returns identity.

Test plan:
- `npm run test` (auth integration tests)

---

## PR 0007: Observability foundation + seller application (backend)

Goal: seller onboarding policy.

Deliverables:
- Observability foundation:
  - requestId propagation (`X-Request-Id`)
  - `analytics_events` table + `trackEvent()` helper
- Emit events at key points (at minimum: upload/job creation and seller apply)
- DB: `seller_applications` table
- API:
  - `POST /api/seller/apply`
  - `GET /api/seller/application`
- Middleware `requireApprovedSeller` gating upload/listing endpoints.

Acceptance criteria:
- Non-approved sellers cannot upload or publish.

Test plan:
- `npm run test` (RBAC gating)

---

## PR 0008: Admin endpoints for seller verification (backend)

Goal: admin can approve/reject sellers.

Deliverables:
- Admin endpoints:
  - list applications
  - approve/reject
  - suspend seller
- Emit analytics events:
  - `seller_approved`
  - `seller_rejected`
- Admin bootstrap strategy documented.

Acceptance criteria:
- Admin can approve seller; sellerStatus updates to approved.

Test plan:
- `npm run test`

---

## PR 0009: Frontend auth pages + session-aware nav

Goal: integrate auth UX without changing the design language.

Deliverables:
- `/auth/sign-in`, `/auth/sign-up`
- Global session hook (`useSession`)
- Header shows correct links based on auth/role/sellerStatus.

Acceptance criteria:
- Signed-out: sees sign-in
- Signed-in: sees marketplace/purchases

Test plan:
- manual smoke; optionally add RTL tests later

---

## PR 0010: Seller application UI

Goal: seller can apply and see waitlist status.

Deliverables:
- `/seller/apply` form
- `/seller/waitlist` status view

Acceptance criteria:
- Seller submits application; status persists.

---

## PR 0011: Admin portal UI (seller applications)

Goal: admin can approve sellers through UI.

Deliverables:
- `/admin` landing
- `/admin/seller-applications` queue

Acceptance criteria:
- Admin approves a seller; seller becomes approved and can access seller portal.

---

## PR 0012: Owner-scoped uploads + runs + listing gating

Goal: tie uploaded videos and runs to a seller.

Deliverables:
- Schema updates: add `ownerId` to videos and processing runs
- Update upload and job creation endpoints to attach owner
- Restrict seller operations to owner

Acceptance criteria:
- Seller can only see their own uploads/runs.

---

## PR 0013: Artifact contract + bundle entity + bundle generation stub

Goal: pipeline outputs are standardized artifacts.

Deliverables:
- `docs/ARTIFACT_CONTRACT.md` becomes normative
- DB `bundles` table
- On job completion, create run folder + manifest + placeholder bundle zip (local)

Acceptance criteria:
- Completed run has a bundle record and downloadable file.

---

## PR 0014: Listings model + seller listing CRUD

Goal: make sellable products derived from bundles.

Deliverables:
- `listings` table (draft/published)
- Seller APIs: create draft, edit, publish/unlist

Acceptance criteria:
- Approved seller can publish a listing.

---

## PR 0015: Seller portal UI (runs + listings)

Goal: sellers can publish without touching API tools.

Deliverables:
- `/seller` dashboard
- `/seller/runs` + run detail (show artifacts)
- `/seller/listings` + edit page

Acceptance criteria:
- Seller can create/publish listing from a completed run.

---

## PR 0016: Marketplace APIs

Goal: buyer can browse published listings.

Deliverables:
- `GET /api/marketplace/listings`
- `GET /api/marketplace/listings/:id`
- basic search/filter fields

---

## PR 0017: Marketplace UI + listing detail

Goal: buyer can browse and view listing page.

Deliverables:
- `/marketplace`
- `/listing/:id`
- view counter increment

---

## PR 0018: Orders + payments provider (mock checkout)

Goal: prove the purchase loop without Stripe keys.

Deliverables:
- `orders` table
- `PaymentProvider` interface
- `MockPaymentProvider`
- `POST /api/checkout/:listingId`
- UI: `/checkout/mock/:orderId` with “Pay” button

Acceptance criteria:
- Buyer can complete a mock purchase and get an entitlement.

---

## PR 0019: Entitlements + buyer purchases page

Goal: buyer can see entitlements.

Deliverables:
- `entitlements` table
- `GET /api/me/purchases`
- `/account/purchases` UI

---

## PR 0020: Download delivery (local + object-storage-ready)

Goal: entitlement-gated downloads with signed URL approach.

Deliverables:
- Download token/signing util
- `POST /api/bundles/:id/signed-download`
- `GET /api/downloads/:id?token=...`
- Log download events

---

## PR 0021: BlobStore implementation + resumable upload (hosted path)

Goal: make large uploads production-grade.

Deliverables:
- Object storage BlobStore implementation (S3/GCS compatible)
- Resumable/multipart upload session endpoint (direct-to-object-storage)
- Presigned download URL endpoint (optional)

Implementation notes:
- Start with pre-signed PUT uploads for MVP.
- Enforce delete-only-pre-sale retention rules (see inlined ADRs in `docs/ARCHITECTURE.md`).
- Prefer MinIO locally to exercise the S3 codepaths without requiring AWS credentials.

---

## PR 0022: Investor demo harness + runbook automation

Goal: reproducible investor demo.

Deliverables:
- Investor demo runbook finalized (now in `docs/LOCAL_DEV_SETUP.md`)
- `npm run demo:seed` (admin + seller + buyer)
- `npm run smoke` runs core happy-path APIs

Note:
- The investor demo runbook is now co-located in `docs/LOCAL_DEV_SETUP.md`.

Acceptance criteria:
- One command + runbook reproduces the demo.
