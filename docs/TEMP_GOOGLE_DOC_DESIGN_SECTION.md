# Design section (copy/paste into Google Doc)

**Proposal:** Supplier Video → Sellable Datasets and Models with Robot Behavior Validation

**Repo / Project:** CosmicBrain (Marketplace Track + Robot Behaviors Track; MANO-first MVP)

**Date:** 2025-12-18 (updated 2025-12-29)

This section is written for a team **design review**. It explains:
- the current Phase I implementation state in this repo
- the target end-state architecture
- the planned interfaces / data model / security posture
- the PR-by-PR execution plan

> Security note: this doc contains **no secrets**. All credentials must be stored only in local `.env` or secret managers.

---

## 1) Executive summary

We are building an end-to-end workflow:

**Supplier uploads video → processing run produces standardized artifacts + QC → publish listing → buyer purchase → entitlement → signed download**.

To increase buyer confidence and make datasets truly “robot-native”, each processing run will also produce **robot executable supervision** (retargeted end-effector intent and IK joint trajectories) plus **validation evidence** (simulation replay + QC report). Buyers can preview the simulation replay in a browser before purchase.

This repo already contains a Phase I marketplace loop (upload → simulated processing → listing → mock purchase → signed download). The next milestone is completing the MANO→robot supervision pipeline and upgrading blob storage to S3-compatible object storage for large artifacts.

---

## 2) Current implementation status (what exists today)

### 2.1 Product loop implemented (Phase I)

The following flow is implemented end-to-end and covered by an integration test:

1) Seller applies and is approved (dev/test bypass)
2) Seller uploads a video
3) Seller creates a processing job (simulated) that completes and produces a run
4) Seller creates a listing from the run
5) Seller publishes the listing
6) Buyer browses listing and opens preview
7) Buyer starts checkout
8) Buyer pays (mock provider)
9) Buyer sees purchase in “My Purchases”
10) Buyer gets signed download URL
11) Buyer downloads the bundle

### 2.2 Artifact pipeline (simulated but contract-driven)

The server simulates processing and produces a run folder structure (local disk in current implementation) aligned with the artifact contract. The processing step creates:
- run inputs (`inputs/original.mp4`, metadata)
- pose artifacts (placeholder)
- QC summary JSON
- preview replay video (placeholder)
- dataset index (`dataset/episodes.json`)
- bundle zip + manifest/checksums

### 2.3 Tests are stable

`npm test` passes and exits cleanly. We have explicit server shutdown and shortened delays for test-mode simulation.

---

## 3) Target end-to-end demo definition (Phase I + Phase II)

**Supplier-side**
- Upload one or more videos (video-first path must work without specialized hardware)
- Pipeline run produces:
  - MANO hand pose outputs
  - calibration tiers (intrinsics/extrinsics) with provenance
  - canonical end-effector intent trajectories
  - robot joint trajectories (IK)
  - QC report + simulation replay artifacts
- Supplier reviews run report and publishes a listing derived from the run/bundle

**Buyer-side**
- Buyer views listing
- Buyer previews simulation replay (MuJoCo in-browser)
- Buyer purchases and receives entitlement
- Buyer downloads bundle through signed URLs

**Scale proof**
- A bulk harness runs N uploads through the same loop to show throughput, bundling, listing, and test purchases.

---

## 4) Architecture: control plane vs data plane

We split the platform into two planes.

### 4.1 Control plane (Postgres)

Postgres is the system of record for transactional metadata and authorization:
- users, roles, sellerStatus
- seller applications and approvals
- videos (metadata + blob pointer)
- jobs and processing runs
- bundles and listings
- orders and entitlements
- analytics events

Why:
- transactional consistency
- strong ownership checks
- queryability for dashboards and admin tools

### 4.2 Data plane (S3-compatible object storage)

Object storage is the system of record for large blobs:
- raw uploads
- run artifacts
- bundle zips

Why:
- large immutable artifacts fit object storage
- enables distributed pipeline workers
- supports signed URLs for direct upload/download

Local dev uses **MinIO** (S3-compatible) to exercise the same codepaths without AWS credentials.

---

## 5) Storage + delivery design (S3/MinIO)

### 5.1 Canonical object key layout (multi-tenant)

All objects are namespaced per seller for defense-in-depth:

```
tenants/<sellerUserId>/uploads/<videoId>/original.mp4

tenants/<sellerUserId>/runs/<runId>/inputs/original.mp4
tenants/<sellerUserId>/runs/<runId>/qc/summary.json
tenants/<sellerUserId>/runs/<runId>/preview/replay.mp4
tenants/<sellerUserId>/runs/<runId>/dataset/episodes.json

tenants/<sellerUserId>/bundles/<bundleId>/bundle.zip
tenants/<sellerUserId>/bundles/<bundleId>/manifest.json
tenants/<sellerUserId>/bundles/<bundleId>/checksums.txt
```

Important invariants:
- never use user-provided filenames in object keys
- keys are derived from authoritative IDs (videoId/runId/bundleId)

### 5.1b Human-friendly dataset library hierarchy (partner/category)

We support a human-friendly “dataset library” hierarchy for browsing/export, while keeping the **run folder contract** as the pipeline system-of-record.

Human-friendly library view (easy to read, stable enough for teams to organize datasets):

```
cosmicbrain-marketplace/
  partner_<orgOrSellerSlug>/
    <categoryOrDatasetSlug>/
      raw/
        <captureId>/
          video_front.mp4
          video_wrist.mp4
          metadata.json
      processed/
        <runId>/
          ...
      validated/
        <runId>/
          qc/
          robot/<robotName>/
          preview/
      handtracking/
        <runId>/
          pose/
      annotations/
        <runId>/
          annotations/
      synthetic/
        <runId>/
          synthetic/variations/
```

Merged storage approach (what we are building):

1) **System-of-record keys** (IDs, immutable, worker-friendly):
   - `tenants/<sellerUserId>/uploads/<videoId>/...`
   - `tenants/<sellerUserId>/runs/<runId>/...`
   - `tenants/<sellerUserId>/bundles/<bundleId>/...`

2) **Library metadata lives inside the run + bundle** so it can be indexed/exported deterministically:
   - `runs/<runId>/inputs/metadata.json`
   - bundle `manifest.json`
   - fields: `partnerSlug`, `datasetSlug`, `categorySlug`, `captureId`, `cameraStreams[]`

3) **Optional exported library prefix** (derived view, generated by an export job or bundle builder):
   - `tenants/<sellerUserId>/library/partner_<partnerSlug>/<datasetSlug>/raw/<captureId>/...`
   - `tenants/<sellerUserId>/library/partner_<partnerSlug>/<datasetSlug>/processed/<runId>/...`
   - includes `index.json` mapping:
     - `captureId → videoId(s)`
     - `runId → bundleId/listingId`

Folder mapping (library view → run contract):
- `raw/` → `inputs/` (+ upload records); multi-camera is modeled as `cameraStreams[]` (Phase II) or multiple `Video` records grouped by `captureId`.
- `processed/` → `runs/<runId>/...` full artifact set.
- `handtracking/` → `pose/`.
- `validated/` → `qc/` + `robot/<robotName>/diagnostics.json` (+ sim replay when available).
- `annotations/` → `annotations/<schemaVersion>/...`.
- `synthetic/` → `synthetic/variations/...`.

### 5.2 Direct-to-object-store uploads (MVP)

MVP upload strategy:
1) client requests a presigned PUT URL from backend
2) client uploads directly to S3/MinIO
3) client calls “complete” so backend can `HEAD` the object and finalize DB state

Multipart/resumable uploads are a Phase II/III enhancement.

### 5.3 Entitlement-gated downloads

Golden rule: buyers never receive bucket credentials.

Download flow:
1) buyer requests download
2) backend verifies entitlement
3) backend returns a short-lived presigned GET URL

### 5.4 Delete-only-pre-sale policy

We enforce marketplace invariants:
- once a bundle has entitlements, it must remain available

Rules:
- videos deletable only if no runs reference them
- runs deletable only if no published listing references their bundle
- bundles deletable only if no entitlements exist

Implementation detail:
- deleting an S3 “folder” is: list keys by prefix (paged) + batch delete.

---

## 6) Domain model (Phase I + Phase II direction)

### 6.1 Phase I canonical objects

- **Video**: raw upload
- **ProcessingRun**: versioned pipeline execution producing artifacts
- **Bundle**: downloadable product payload (zip) derived from a run
- **Listing**: sellable product derived from a bundle
- **Order**: purchase attempt
- **Entitlement**: right to download a purchased bundle

### 6.2 Episodes, variations, and bundles (Phase II+)

Current MVP: one run produces one logical episode via `runs/<runId>/dataset/episodes.json`.

Target direction:
- **Episode** becomes a first-class entity (trajectory + metadata)
- **Variation** becomes per-episode variants (physics/camera/appearance/modality)
- **Bundle** references many episodes via a join table

Seller UX direction:
- evolve “Create listing from run” into a “Bundle Builder”:
  - sources: runs/episodes/variations
  - bundle contents view
  - quality + compatibility summary

---

## 7) Processing pipeline design (MANO → retarget → IK)

### 7.1 Inputs (MVP is video-first)

Primary input:
- POV video (default)

Optional inputs (supplier-dependent):
- glove data
- robot telemetry

Design principle:
- keep the video-only path fully functional
- additional modalities are additive and isolated per supplier

### 7.2 Calibration + coordinate frames (tiered)

Calibration outputs must be explicit and reproducible:
- intrinsics: focal lengths, principal point, distortion
- extrinsics: camera pose relative to world/map/robot frame

Tiered calibration paths:
1) provided calibration (highest confidence)
2) metadata-assisted intrinsics (mid confidence)
3) vision-based extrinsics via SLAM/SfM (variable confidence)
4) world anchoring via fiducials/known objects (optional upgrade)

All outputs record:
- calibration tier
- transforms used
- failure modes / confidence scores

#### Supplier calibration UX (how sellers provide intrinsics/extrinsics)

We support both **automatic** and **seller-provided** calibration. Sellers choose one per processing run.

**Calibration modes (Phase I → Phase II):**

1) **Auto (default)**
   - Pipeline infers intrinsics/extrinsics when possible.
   - Outputs `calibration/tier.json`, `calibration/intrinsics.json`, `calibration/extrinsics.json` with confidence scores.

2) **Provided (seller-supplied)**
   - Seller supplies intrinsics/extrinsics (JSON).
   - For MVP UX: paste JSON or upload a small JSON file; both end up persisted into run artifacts.
   - The provenance is explicit in `calibration/tier.json` (source = `provided`).

**Where this data lives:**
- Control-plane: a processing request stores a pointer + small knobs in `processingJobs.parameters`.
- Data-plane / artifact contract: the canonical source-of-truth is the run folder:
  - `runs/<runId>/calibration/tier.json`
  - `runs/<runId>/calibration/intrinsics.json`
  - `runs/<runId>/calibration/extrinsics.json`

**Other processing parameters (“knobs”)** are stored in `runs/<runId>/inputs/metadata.json` under `pipeline`, including:
- robot target + retarget settings
- action generation settings
- variation generation settings
- privacy policy knobs (e.g. include/exclude original video)

### 7.3 Retarget + IK supervision

Stages:
1) MANO hand pose inference
2) canonical frame normalization
3) retarget to end-effector intent representation
4) solve IK (joint + velocity limits) to produce joint trajectories
5) generate feasibility diagnostics (IK success rate, violations)

Outputs:
- end-effector trajectories (task-space intent)
- joint trajectories (robot executable)
- diagnostics used in QC gating

#### Retargeting + action generation options

We separate:
- **retarget** (pose → end-effector intent)
- **action generation** (intent → robot actions / joint trajectories)

Phase I (what we ship):
- Retarget: MANO → end-effector intent (v1)
- Action generation: IK solve to joint trajectories (robot executable)

Phase II extensions:
- Multiple retarget policies (e.g. bimanual, constraints, contact-aware)
- Multiple action generators:
  - IK-only
  - learned action policy (GPU-heavy)
  - hybrid (learned proposal + IK feasibility)

---

## 8) Validation and QC tiers

Each ProcessingRun produces a QC report. Listings can be gated by QC tier.

Suggested tiers:
- **Unverified**: processing completed but calibration/validation confidence is insufficient
- **Validated**: meets thresholds and has zero hard violations in simulation replay

### Publish gating policy (Phase I)

We support an explicit publish policy, enforced server-side:
- Each seller has `minPublishQcTier` (default `Unverified`).
- Admin can set a seller’s minimum tier to `Validated`.

This is enforced when a seller publishes a listing:
- listing must meet minimum metadata requirements (see Taxonomy section)
- listing QC tier must be ≥ seller’s minimum tier

Suggested initial thresholds (robot-specific):
- MANO coverage ≥ 0.95 valid frames
- IK success ≥ 0.95 frames
- 0 hard violations (joint limits, NaN/inf, missing timestamps)
- continuity: joint/EE jumps below thresholds
- timestamps strictly monotonic

Buyer-facing preview must show:
- QC tier badge
- quality card (coverage, IK success, violations)

---

## 9) Simulation preview (MuJoCo)

Requirements:
- Every listing provides a replay preview in-browser (MuJoCo playground)
- Uses replay artifacts emitted by the processing run

Validation layer detects:
- joint limit violations
- unreachable poses
- discontinuities
- collisions (where supported)

Artifacts:
- structured QC report (JSON)
- replay video (mp4) as fallback
- sim-ready trajectory file(s)

---

## 10) Security posture

Key principles:
- strict RBAC (buyer/seller/admin)
- seller approval gating (`sellerStatus=approved`)
- multi-tenant isolation via DB checks + object key prefixes
- downloads always entitlement-verified
- no secrets committed; prefer workload identity / secret managers

Uploads:
- backend only mints upload sessions (presigned URLs)
- enforce max sizes/mime types

Downloads:
- short TTL signed URLs
- log download events

---

## 11) Observability and analytics

Two-lane strategy:
1) operational telemetry: logs/metrics/traces
2) product analytics: append-only domain events

Canonical IDs:
- requestId for correlation
- domain IDs (videoId/runId/bundleId/listingId/orderId/entitlementId)

Minimal event taxonomy:
- upload_completed
- job_created
- listing_view
- preview_open
- checkout_started
- purchase_completed
- download_started

Privacy:
- never store raw IP addresses; store HMAC hash
- never store payment instrument details

---

## 12) PR-by-PR execution plan (implementation roadmap)

Recommended incremental PR sequence:

1) **BlobStore abstraction + MinIO local dev**
   - add `BlobStore` interface
   - add `LocalBlobStore` and `S3BlobStore`
   - add MinIO to docker compose

2) **Direct-to-S3 uploads**
   - `/api/seller/uploads/presign` + `/complete`
   - client uploads via presigned PUT
   - persist `videos.blobKey` + metadata

3) **Persist run artifacts + bundles to object storage**
   - processor writes to temp then uploads to run prefix
   - bundle stored under bundle prefix
   - signed URL endpoints for preview + download

4) **Deletion endpoints + UI delete actions (pre-sale only)**
   - DB dependency checks
   - `deletePrefix` implementation
   - surface delete actions in seller UX

5) **MANO → retarget → IK for one target robot**
   - define canonical coordinate frames
   - emit end-effector + joint trajectories
   - feasibility diagnostics

6) **Simulation replay + QC report + listing preview**
   - MuJoCo replay artifacts
   - QC tier gating + UI

7) **Bulk harness / scale test**
   - automate N uploads through run→listing→purchase
   - report throughput and failure taxonomy

---

## 13) Open questions for design review

All prior design-review questions are answered and implemented into the Phase I plan:

1) **Primary robot target**
   - Unitree **G1** is the primary robot for demos and Phase I dataset compatibility.

2) **Initial taxonomy**
   - Canonical taxonomy is defined in `shared/taxonomy.ts`:
     - capture views: `pov`, `wrist`, `tripod`, `overhead`, `multicam`
     - scenes: `kitchen`, `living_room`, `workbench`, `warehouse`, `factory`, `lab`, `outdoor`, `other`
     - skill tags (stored in `listing.skills`): `pick_place`, `grasping`, `open_close`, etc.

3) **Minimum supplier metadata (publish requirements)**
   - required at publish time:
     - descriptive title (not auto-generated)
     - description (>= 30 chars)
     - supported robots includes `g1`
     - at least 1 capture view tag + 1 scene tag
     - at least 1 skill tag
   - optional (but strongly recommended for library/export):
     - `partnerSlug`, `datasetSlug`, `categorySlug`, `captureId`, `cameraStreams[]`
     - calibration (auto or provided)

4) **QC tier required to sell**
   - Default policy allows `Unverified` listings (Phase I flexibility).
   - Admin can raise a seller’s minimum to `Validated` (per-seller gating).

---

## 14) Compute cost + pricing model (GPU-heavy processing)

Some pipeline stages (pose estimation, action generation, synthetic variation generation, training) can be GPU-intensive.

We treat these as metered operations:

- **Cost drivers**
  - GPU minutes (primary)
  - CPU minutes
  - storage egress (downloads)
  - synthetic variation count (multiplicative)

- **Policy**
  - Phase I demo: allow a free tier / internal credits for approved sellers.
  - Phase II+: introduce a compute credit model:
    - sellers purchase credits (or pay per run)
    - advanced options (heavy pose model, learned action generation, many variations) consume more credits
    - admin can enforce quotas per seller to protect GPU capacity

- **UX**
  - the processing dialog displays an estimated cost before starting a run
  - a run’s `inputs/metadata.json` records the estimated + actual compute usage for auditability
