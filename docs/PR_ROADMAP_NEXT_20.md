# PR roadmap: MVP demo readiness (Phase I)

This is the authoritative, sequential roadmap for building **Phase I** (investor MVP)
from the current codebase.

It mirrors the PR-by-PR structure we use across our internal projects:
- Each PR is **small**, mergeable, and testable.
- We follow the **sequential PR rule**: PR N+1 is branched from `staging` after PR N is merged.
- `staging` is always green.
- `main` is always green (release branch).
- Local-only: do not push to origin unless explicitly instructed.

## Primary outcome (MVP demo)

> End-to-end investor demo:
> seller applies → admin approves → seller uploads → (optional) processing run completes →
> seller publishes listing → buyer purchases (mock checkout) → entitlement minted → buyer downloads bundle.

**Expanded MVP scope (new):**
- **Raw bundle sales (primary):** Seller can create a sellable bundle from **one or many videos** (+ optional modalities)
  and list it on the marketplace.
- **Processed bundle sales (secondary):** Seller can optionally process a capture into a run and sell the processed bundle.

We intentionally keep “cloud deployment” out of the MVP-critical path.
The priority is: **local demo + deterministic E2E + clean docs + clean architecture boundaries**.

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

## Current status snapshot (as of `staging` @ PR0024)

Completed work already on `staging`:
- SuperTokens + Postgres E2E harness (see `npm run e2e`)
- MinIO/S3-backed blob persistence (uploads + bundle.zip) + E2E mode (`npm run e2e:s3`)

**Milestone command:**

```bash
npm run e2e:s3
```

---

## PR0025–PR0033 (current top priorities)

These PRs are the shortest path to a **publishable MVP demo repo**.

### PR 0025: MVP docs rewrite + code quality audit (docs-first)

Status: **DONE** (merged into `staging`).

Goal: make the repo understandable and reproducible for a new developer and for demos.

Deliverables:
- Root `README.md` (new): what this is + 5-minute demo quickstart
- Update `docs/README.md` to act as an index into deeper docs
- Add a short **Code quality notes** section in this roadmap (file-by-file cleanup list + which PR addresses each item)
- Rewrite this roadmap to reflect the actual current PR sequence and MVP scope (captures + multimodal)

Acceptance criteria:
- A new dev can run:

  ```bash
  npm ci
  npm run e2e:s3
  ```

  and follow a short runbook to reproduce the seller→buyer demo.

Test plan:
- `npm run check`

#### Code quality notes (tracked, not a standalone doc)

Highest-impact cleanup targets (to be executed primarily in PR0027+):

- `server/routes.ts`: too many responsibilities; split into routers + services; reduce sync fs ops in request paths.
- `server/services/processor.ts`: mixes orchestration + artifact writing + blobstore upload; factor into testable units.
- `server/marketplace/bundler.ts`: currently run-oriented; extend for capture-oriented raw bundles.
- `shared/schema.ts`: missing capture model (multi-video + modalities).
- `client/src/pages/seller-bundles.tsx`: chatty polling + no multi-select/filter UX for building multi-video bundles.

### PR 0027: Server refactor (no behavior change)

Status: **DONE** (merged into `staging`).

Goal: professional maintainability.

Deliverables:
- Split `server/routes.ts` into domain routers (seller/admin/marketplace/uploads/jobs)
- Move business logic into `server/services/*`
- Standardize API error response schema and status codes
- Reduce sync filesystem operations in hot request paths where possible

Acceptance criteria:
- No endpoint behavior regressions
- Tests remain green

Test plan:
- `npm run check`
- `npm run test`
- `npm run e2e:s3`

### PR 0029: Capture model (multi-video + modalities)

Status: **DONE** (merged into `staging`).

Goal: create a first-class **Capture**: a group of one-or-many videos plus optional modality files that represent a single
real-world recording session (a “task attempt”).

This is the seller-facing unit for curation and raw bundle sales.

MVP requirements:
- Capture can contain **one or many videos**
- Videos have a `viewTag` (e.g. `pov`, `front`, `overhead`, `wrist`)
- Capture can include modality files:
  - glove tracking: `CSV`
  - hand pose: `NPZ`

Deliverables:
- DB tables: `captures`, `capture_videos`, `capture_modalities`
- Seller APIs:
  - create capture
  - attach/detach videos
  - upload modality files

Key design rules:
- Captures are **owned** by exactly one seller.
- Object keys are derived from authoritative IDs (never user filenames).
- Capture assets are the system-of-record for raw bundle generation.

Test plan:
- `npm run test`

Status:
- ✅ Implemented and merged into `staging` (Capture tables + seller APIs + modality presign/complete + E2E coverage).

### PR 0030: Raw capture bundle generation + listing/purchase/download (primary sale)

Status: **DONE** (merged into `staging`).

Goal: sell bundles made from **one or many videos** (+ modalities) without requiring processing.

Deliverables:
- Generate `bundle.zip` from a capture (videos + modality files + manifest + checksums)
- Create/publish listing from a capture bundle
- Buyer purchase + entitlement + download works in both local and MinIO/S3 modes

Bundle layout (inside `bundle.zip`) must be stable and buyer-friendly:

```
manifest.json
checksums.txt
capture/
  metadata.json
  videos/
    <videoPublicId>__<viewTag>.mp4
  modalities/
    glove/<capturePublicId>__glove.csv
    hand_pose/<capturePublicId>__mano.npz
    calibration/intrinsics.json
    calibration/extrinsics.json
dataset/
  episodes.json
```

Notes:
- Raw capture bundles are explicitly **not** run bundles.
- We still include `dataset/episodes.json` so buyers can index episodes uniformly.

Test plan:
- `npm run test`
- `npm run e2e:s3`

Implementation notes (authoritative for PR0030):
- Keep **Capture** and **Run** separate:
  - Capture = seller-curated input grouping (multi-video + modalities)
  - Run = processing execution over a capture (Phase I+)
- PR0030 ships the **raw capture bundle** path only (no processing required).
- Bundle sources:
  - `capture_raw`: bundle.zip assembled directly from capture assets
  - `run_processed`: existing bundle.zip assembled from run artifacts
- New upload source (Phase I): seller can import by pasting a list of **signed download URLs** (simple mode).
  - Future (advanced): STS AssumeRole (seller-provided roleArn + externalId) to list/copy from seller bucket+prefix.

Acceptance criteria (tight):
1) Seller can generate `bundle.zip` from a Capture following `docs/ARTIFACT_CONTRACT.md` raw layout.
2) Seller can create + publish a listing from that capture bundle.
3) Buyer can purchase (mock) and obtain an entitlement.
4) Buyer signed download returns a pre-signed GET URL to the capture bundle.zip.
5) Marketplace preview + episodes endpoints work for capture-based listings.
6) Seller UI can initiate raw bundle generation from:
   - `/seller/captures` page
   - `/seller/bundles` (Asset Library) via a shared modal

Status:
- ✅ Implemented and merged into `staging`.

Notes (what shipped in PR0030):
- Raw capture bundle generation endpoint (`POST /api/seller/captures/:publicId/bundles`)
- Listing creation supports `capturePublicId` in addition to `runId`
- Marketplace episodes + preview support capture-based listings
- Import from signed URLs (presigned GET) added for Phase I imports

Follow-ups (next PRs after PR0030 merge):
- PR0031: Capture Detail page (seller curation UX) + bundle status/download
- PR0032: Buyer UX improvements for capture listings (multi-preview, file tree, modalities visibility)

### PR 0033: Processed bundle from capture (secondary sale)

Status: **DONE** (merged into `staging`).

Goal: optional processing pipeline that takes a capture and produces a processed bundle.

Deliverables:
- Processing jobs reference captureId (not just videoId)
- Run contract includes multi-video inputs + modality passthrough
- Bundler can generate a processed bundle suitable for marketplace sale

Notes:
- Processed bundles should follow `docs/ARTIFACT_CONTRACT.md` (run contract).
- Capture raw assets are inputs; the run contract is the system-of-record for processed artifacts.

Test plan:
- `npm run test`
- `npm run e2e:s3`

---

## PR 0001: Developer standards + docs pack

Status: **DONE** (merged into `staging`).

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
- `docs/PR_ROADMAP_NEXT_20.md`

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
