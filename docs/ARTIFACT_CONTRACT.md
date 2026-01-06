# Artifact contract (run folder + bundle layout)

This document defines the **normative on-disk / object-store contract** for pipeline artifacts.

It is explicitly inspired by `../video2robot/ARCHITECTURE.md` and its “project folder contract”,
where each pipeline stage writes well-known files and the next stage consumes them.

## Why this pattern

We use this contract to ensure:
- stages can be run by different workers (orchestrated later)
- retries/resume are easy
- provenance and versioning are straightforward
- marketplace listings can reference immutable bundles

### Phase I implementation note (important for demos)

This document defines the **normative/target** contract.

The Phase I codebase intentionally ships a **contract-shaped but partially placeholder** artifact set:
- Some artifact *paths* are present but the contents are mock/placeholder (e.g. dummy `.npz`, simple JSONL stubs).
- Some Phase II filenames in the contract (e.g. `pose/mano.npz`, `retarget/end_effector_intent_track_1.jsonl`) are not
  yet emitted by the simulated processor; instead we may emit simplified placeholders (e.g. `pose/pose_landmarks.npz`).

For the MVP demo this is acceptable because the purpose is to prove:
1) the end-to-end marketplace flow (upload → run → listing → purchase → download)
2) the **shape** of the artifact contract (stable paths, resumable stages)

As we implement the real MANO → retarget → IK pipeline, we will converge the emitted filenames to match the normative
contract exactly.

---

## 1) Terminology

- **Run**: a versioned processing execution with a unique `runId`.
- **Run root**: a folder/prefix containing all artifacts for the run.
- **Artifact**: a file produced by a stage (inputs, calibration, pose, robot, QC, preview).
- **Bundle**: the sellable downloadable artifact (a `.zip`) derived from the run.

Additional Phase I+ terminology (Capture-first roadmap):

- **Capture**: a seller-owned grouping of one-or-many videos plus optional modality files representing a single
  real-world recording session / task attempt. Captures are the source-of-truth for **raw bundle** generation.
- **Raw capture bundle**: a sellable bundle.zip produced directly from capture assets (no processing run required).

---

## 2) Storage backends

This contract is backend-agnostic:

- Local dev: `runs/<runId>/...` on local filesystem.
- Hosted: object storage under a prefix like `runs/<runId>/...`.

Current implementation note:
- This repo currently writes artifacts to the local filesystem.
- A blob storage interface (S3-compatible) is planned; the on-disk layout remains the canonical key layout.

---

## 3) Run folder layout (normative)

Run root:

```
runs/<runId>/
  inputs/
    original.mp4
    metadata.json
  calibration/
    tier.json
    intrinsics.json
    extrinsics.json
    debug/
  pose/
    mano_track_1.npz
    mano.npz
    tracks.json
  retarget/
    end_effector_intent_track_1.jsonl
    end_effector_intent.jsonl
  robot/<robotName>/
    joint_trajectory_track_1.jsonl
    joint_trajectory.jsonl
    diagnostics.json
  annotations/                    # optional (Phase II+)
    <toolOrSchemaVersion>/
      labels.json
      segments.json
  synthetic/                       # optional (Phase II+)
    variations/<variationId>/
      params.json
      dataset/
  qc/
    report.json
    summary.json
  preview/
    replay.mp4
  dataset/
    episodes.json
  bundle/
    manifest.json
    checksums.txt
    bundle.zip
```

Notes:
- `*_track_N` files support multi-person/multi-track extraction.
- Non-track aliases (e.g. `mano.npz`) always point to the “best/default” track.

Optional folders:
- `annotations/` (aka “labeled/annotations”): human or model-generated labels/segments.
- `synthetic/`: physics/camera/appearance variations; can produce additional episodes.

---

## 4) Stage producers (who writes what)

This table mirrors video2robot’s “File → Producer → Purpose” pattern.

| Path | Producer stage | Purpose |
|---|---|---|
| `inputs/original.mp4` | Upload | Raw supplier input |
| `inputs/metadata.json` | Upload/ingest | Capture metadata + inferred tags |
| `calibration/*` | Calibration | Camera intrinsics/extrinsics + tiering |
| `pose/*` | Pose (MANO) | MANO hand pose output + track info |
| `retarget/*` | Retarget | Canonical intent representation |
| `robot/<robotName>/*` | IK/robot | Robot joint trajectories + diagnostics |
| `qc/*` | Validation/QC | QC report and publish tier summary |
| `preview/*` | Replay | Buyer preview media (Phase II+) |
| `dataset/episodes.json` | Episode index | What episodes are included in this run/bundle |
| `bundle/*` | Bundler | Marketplace payload (zip + manifest) |

---

## 5) Idempotency and resume

Each stage must be idempotent:
- If its output artifact exists, the stage should skip by default.
- A `--force` flag may delete and regenerate outputs.

This enables:
- resuming failed runs
- partial recomputation
- stable, inspectable outputs

---

## 6) Bundle layout (inside bundle.zip)

`bundle.zip` is the sellable payload.

Inside it, we include:

```
manifest.json
checksums.txt
inputs/original.mp4            # optional (policy-based)
calibration/
pose/
retarget/
robot/<robotName>/
qc/
preview/
```

Policy note:
- For privacy/licensing, we may exclude raw `original.mp4` from sold bundles
  and only include processed derivatives. This is a product/legal decision.

### Packaging note (integrity/provenance)

The bundle uses a lightweight packaging approach:
- `manifest.json`: structured listing of bundle files + metadata
- `checksums.txt`: SHA256 per file

This is conceptually similar to standards like **BagIt** (checksum manifest packaging), but we are not claiming formal
BagIt compliance in Phase I.

---

## 7) Raw capture bundle layout (PR0030)

Raw capture bundles are the **primary sale** path for Phase I:

- They do **not** require a processing run.
- They are designed for buyer downstream training/processing.
- They still ship a `dataset/episodes.json` index so buyers can uniformly ingest data.

Inside `bundle.zip`:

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
- `viewTag` is a normalized label (`pov`, `front`, `overhead`, `wrist`, ...).
- Modality formats for MVP are:
  - glove tracking: `CSV`
  - hand pose: `NPZ`
- `capture/metadata.json` is the system-of-record metadata snapshot needed to interpret the bundle.
- This raw layout is intentionally separate from the run contract; processed bundles should follow the run layout.

Implementation note (Phase I):
- If the system does not yet have a stable `videoPublicId`, the bundle may name videos using:
  `video_<videoId>__<viewTag>.mp4`.
  This is still deterministic and buyer-friendly.

Implementation note (current PR0030 code):
- We currently name raw-capture videos as: `video_<videoId>__<viewTag>.mp4`.

---

## 8) Dataset library layout (partner/category taxonomy) and mapping

Teams often want a human-friendly “library” directory structure like:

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
      labeled/
      validated/
      handtracking/
      annotations/
      synthetic/
```

This is compatible with our run contract, but it represents a **human-friendly library view**.
The run contract remains the system-of-record layout used by pipeline workers.

### 8.1 Why we keep two layers

1) **System-of-record (IDs, immutable, worker-friendly)**
   - stable keys for uploads/runs/bundles
   - designed for retries, distributed workers, and entitlement gating

2) **Human-friendly library view (partner/category taxonomy)**
   - optimized for browsing and sharing within a team
   - can be produced by export jobs or bundle assembly

In object storage, “folder views” are implemented via prefixes + index manifests (not symlinks).

### 8.2 Recommended merged approach

We recommend:

- Keep the canonical run contract exactly as defined above.
- Add **library metadata** (partner/dataset/category/captureId) into:
  - `inputs/metadata.json`
  - bundle `manifest.json`
- Optionally generate an export prefix that mirrors the partner/category hierarchy.

### 8.3 Mapping table

| Library folder | Canonical run contract mapping | Notes |
|---|---|---|
| `raw/` | `inputs/` + upload records | Multi-camera “front/wrist” should be modeled as multiple streams (Phase II) or multiple `Video` records grouped by `captureId`. |
| `processed/` | `runs/<runId>/...` | “processed” is the full run artifact set. |
| `handtracking/` | `pose/` | We keep `pose/` as canonical; “handtracking” is an alias used in exports/UI. |
| `annotations/` / `labeled/` | `annotations/` (optional) | Standardize an annotation schema versioned under `annotations/<schemaVersion>/...`. |
| `validated/` | `qc/` + `robot/<robotName>/diagnostics.json` | Validation evidence (QC tier + sim/IK diagnostics). |
| `synthetic/` | `synthetic/variations/...` (optional) | Variations can add extra episodes or alternative views. |

### 8.4 Example: object storage prefixes

Canonical (system-of-record):

```
tenants/<sellerUserId>/uploads/<videoId>/original.mp4
tenants/<sellerUserId>/captures/<captureId>/metadata.json
tenants/<sellerUserId>/captures/<captureId>/videos/<videoId>__<viewTag>.mp4
tenants/<sellerUserId>/captures/<captureId>/modalities/<kind>/<artifactId>
tenants/<sellerUserId>/runs/<runId>/...
tenants/<sellerUserId>/bundles/<bundleId>/bundle.zip
```

Optional exported library view (derived):

```
tenants/<sellerUserId>/library/partner_<partnerSlug>/<datasetSlug>/raw/<captureId>/...
tenants/<sellerUserId>/library/partner_<partnerSlug>/<datasetSlug>/processed/<runId>/...
```

The export view should include an `index.json` that maps:
- `captureId → videoId(s)`
- `runId → bundleId/listingId`

This keeps the “pretty” structure without losing ID-based traceability.

---

## 7) Provenance

Every `manifest.json` must include:
- `contract_version`
- `runId`
- `createdAt`
- tool versions / git commit SHA (when available)
- calibration tier
- QC tier summary

`checksums.txt` should include SHA256 of all files in the bundle.
