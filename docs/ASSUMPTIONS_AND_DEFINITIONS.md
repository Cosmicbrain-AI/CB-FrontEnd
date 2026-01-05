# Assumptions & definitions (Phase I reference)

This document is the single source of truth for **what words mean** in this repo.
It mirrors the style of our internal Phase I definition docs.

Scope: Phase I investor MVP (supplier-to-sale loop) and the platform foundations
required to ship it.

---

## 1) Roles & gating

We have three roles:

- `buyer`: can browse, purchase, and download entitlements.
- `seller`: can upload, run processing, create listings, and see sales.
- `admin`: can approve sellers and moderate listings/orders.

### Seller verification

Sellers must be admin-verified.

`sellerStatus` lifecycle (current implementation):

- `unapproved`: default (normal buyer account)
- `approved`: can upload/publish
- `suspended`: previously approved seller is blocked

Gating rule:

- Any seller action that affects marketplace inventory requires:
  - authenticated session
  - `role = seller`
  - `sellerStatus = approved`

We keep `role` and `sellerStatus` in our **application database**, even though
authentication is delegated to SuperTokens.

---

## 2) Core domain objects

### Video
An uploaded raw media file (typically video-first).

Fields (conceptual):
- owner (seller)
- file location (local disk today; object storage later)
- metadata (size, mime, duration, fps, etc.)

### Capture (PR0029; primary for raw bundle sales)
A **Capture** is a first-class grouping of one-or-many Videos plus optional modality files.

It represents a single real-world recording session / task attempt and is the seller-facing unit for:
- curating raw datasets
- generating **raw bundles** for sale (PR0030)
- providing multi-video + multimodal inputs to processing (PR0031)

Key properties:
- owned by a single seller
- contains multiple camera views (via `viewTag`: `pov`, `front`, `overhead`, `wrist`, …)
- can attach modality files (MVP: glove tracking CSV, hand pose NPZ)

### ProcessingRun
Represents a **versioned pipeline execution** for some uploaded inputs.

In Phase I, this may be simulated, but it must still produce a standardized
artifact folder and a bundle.

Properties:
- status/progress/stage
- run root URI (filesystem path today; object prefix later)
- links to outputs (bundle + QC summary)

### Bundle
The downloadable “product payload”.

In Phase I, a bundle is a **single `.zip`** containing a standardized internal
layout + manifest.

---

## Episodes, variations, and bundles (data model + UX direction)

This section consolidates prior episode/bundle data-model guidance.

### Current MVP reality (Phase I)

- A Processing Run currently produces **one** logical episode.
- That episode is represented by a canonical file:
  - `runs/<runId>/dataset/episodes.json`
- Marketplace “Episodes” UI must reflect this file (no synthetic placeholders).

### Capture → Episode mapping (important)
An **Episode** is the canonical dataset datapoint as represented in `dataset/episodes.json`.

In the Capture-first model:
- A Capture may map to **one** Episode (simple case) or **many** Episodes (segmentation, multi-take, variations).
- Raw capture bundles (PR0030) must still ship a `dataset/episodes.json` so buyers have a stable index format.

### Definitions (target)

#### Episode

An **Episode** is a single, replayable datapoint (trajectory) with associated metadata.

Minimum fields:
- `episodeId`
- `index`
- `durationSec`, `fps`, `frames`
- tags: `skillTags`, `scene`
- validations (per robot): IK success, violations, etc.

#### Variation

A **Variation** is a different rendering of the same underlying task intent, created by changing:
- physical parameters (mass/friction/compliance)
- camera intrinsics/extrinsics
- appearance/lighting/background
- sensor modality (RGB vs depth vs tactile)

Variations typically produce additional episodes (or additional per-episode “views”).

#### Bundle

A **Bundle** is what buyers download. It should contain:
- episode index (`dataset/episodes.json`)
- artifacts referenced by the index
- provenance (`inputs/metadata.json`, `qc/*`, etc.)

Bundle types:
- **Raw capture bundle (PR0030):** includes raw capture videos + modality files + metadata, plus a minimal `dataset/episodes.json` index.
- **Processed run bundle (PR0031):** follows the run artifact contract (`docs/ARTIFACT_CONTRACT.md`).

### Recommended evolution (Phase II+)

#### Data model direction

To support “multiple episodes per listing” and “bundling across runs”, we will likely want:

1) Episodes become first-class DB entities
- `episodes` table keyed by `episodeId`
- `episode_variants` table for per-variation assets

2) Bundles reference many episodes
- `bundle_items` join table `{ bundleId, episodeId, variantId? }`

3) Listings reference bundles (already true)

#### UX direction (seller flow)

Seller workflow steps:
1) Upload video (Raw Videos)
2) Create Capture (multi-video + modalities)
3) Create raw Bundle from Capture (primary sale)
4) Create Listing from raw Bundle → publish

Optional processed path (secondary sale):
5) Process Capture → Run
6) Inspect Run (QC snapshot, preview replay, episodes)
7) Create Listing from processed Bundle

Future: “Bundle Builder” UX:
- Left rail: Runs / Episodes / Variations
- Main: Bundle contents
- Right: Quality + compatibility summary (robot coverage, QC tier distribution, totals)

### Listing
A sellable marketplace product derived from a bundle.

Properties:
- seller
- price
- status (draft/published/unlisted)
- compatibility metadata (robot type, control mode, etc.)

### Order
Represents the purchase attempt.

Properties:
- listing
- buyer
- status (pending/paid/failed/refunded)

### Entitlement
Represents the buyer’s right to download.

Properties:
- buyer
- listing
- bundle
- active/revoked

---

## 3) Artifact contract

This repo follows a video2robot-style **artifact contract**:

- Each pipeline stage writes **well-known files** into a run folder.
- Next stage reads those outputs.
- Stages are idempotent: “if artifact exists, skip unless forced.”

The normative contract is defined in `docs/ARTIFACT_CONTRACT.md`.

---

## 4) Storage model

We separate:

1) **Metadata / control plane** → Postgres (Drizzle ORM)
2) **Large blobs** (GB scale) → object storage (or local disk for dev)

Current implementation note:
- Blobs are stored on local disk under `uploads/` and `runs/`.
- Object storage (S3-compatible) is the next planned step.

Access principles:
- Buyers never receive bucket credentials.
- Downloads are via **signed URLs or signed download tokens** after entitlement verification.

---

## 5) Payments

We implement a payments abstraction:

- Phase I: `MockPaymentProvider` (in-app checkout)
- Future: `StripePaymentProvider` (once keys provided)

Orders and entitlements must not depend on the payment provider.

---

## 6) Authentication

Authentication is **self-hosted** via SuperTokens.

- SuperTokens handles user identity + session tokens.
- Our DB handles marketplace authorization (roles/sellerStatus) and business state.
- Agentic access is planned via scoped Personal Access Tokens (PATs).
