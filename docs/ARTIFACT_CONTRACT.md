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

---

## 1) Terminology

- **Run**: a versioned processing execution with a unique `runId`.
- **Run root**: a folder/prefix containing all artifacts for the run.
- **Artifact**: a file produced by a stage (inputs, calibration, pose, robot, QC, preview).
- **Bundle**: the sellable downloadable artifact (a `.zip`) derived from the run.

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
