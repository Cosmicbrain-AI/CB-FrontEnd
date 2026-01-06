# ADR 0031: Capture Detail UX (seller curation, Phase I)

Status: **Proposed** (PR0031)

## Context

PR0030 shipped the end-to-end raw capture bundle sale path, but sellers currently lack a best-in-class curation surface.

Phase I seller primary workflow (target):
1) Upload or import raw videos
2) Create Capture
3) Curate Capture (attach/reorder videos, set view tags, upload modalities)
4) Generate raw bundle
5) Create listing draft → edit → publish

We need a dedicated Capture Detail page to make this flow efficient, obvious, and “production evidence” quality.

## Decision

### 1) Add a dedicated Capture Detail route

Route:
- Seller: `/seller/captures/:publicId`

Rationale:
- A capture is the seller’s unit of curation.
- List views are good for discovery; detail views are required for authoring.

### 2) Capture detail is a guided, step-based UX (but not a rigid wizard)

We keep the UI fast by providing a “next best action” at the top, while allowing experts to jump tabs.

Top-level sections:
- **Overview**: title/description, createdAt, status summary
- **Videos**: attach videos, set viewTag, reorder, preview
- **Modalities**: upload glove/pose/calibration, list existing, download
- **Bundle**: generate bundle, show bundle status, download bundle.zip, create listing

### 3) Bundle generation is explicit (not automatic)

We do **not** auto-generate bundles in the background.

Rationale:
- Bundling can be large/expensive; sellers should control when it happens.
- Sellers need a clear “bundle is a snapshot” mental model.
- Avoid surprise compute/storage costs.

UX rule:
- If seller clicks “Create listing” and no bundle exists, we open a **Generate bundle** dialog explaining:
  - what will be included
  - estimated size
  - version label
  - that this creates a snapshot used for marketplace sale

### 4) Imports support both S3 and GCS signed URLs (Phase I)

Capture Detail does not implement imports itself; imports remain in Asset Library.
Capture Detail supports attaching any uploaded/imported videos.

## API / data implications

Required API additions (Phase I):
- List seller videos: already exists
- Capture detail endpoint: already exists (`GET /api/seller/captures/:publicId`)
- Attach/detach video: attach exists; detach needed if not present
- Update capture metadata (title/description): add `PATCH /api/seller/captures/:publicId`
- Update capture video metadata:
  - reorder
  - change viewTag
  - detach

## Acceptance criteria

- Seller can fully curate a capture without leaving `/seller/captures/:publicId`:
  - attach videos
  - reorder
  - set view tags
  - upload modalities
- Seller can generate a raw bundle and download it
- Seller can create a draft listing only after bundle exists (or via the bundle prompt)

## Test plan

- `npm run check`
- `npm test`

