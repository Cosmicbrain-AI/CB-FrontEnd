# ADR 0030: Capture bundles + imports (Phase I)

Status: **Accepted** (PR0030)

## Context

Phase I MVP requires:
- Raw multi-video bundle sales without requiring processing
- A clean future path to process entire captures into processed bundles
- An additional ingestion method where sellers can provide externally hosted videos

## Decision

### 1) Keep Capture and Run separate

- **Capture**: seller-owned grouping of one-or-many videos + modality files.
- **Run**: a processing execution over a capture.

Rationale:
- Sellers will want multiple processing attempts/configs over the same capture.
- Captures are stable source-of-truth; runs are ephemeral attempts.

### 2) Support two bundle sources

- `capture_raw`: bundle assembled directly from Capture assets
- `run_processed`: bundle assembled from Run artifacts (existing)

Listings reference a bundle; buyers download via entitlement-gated signed URLs.

### 3) Support import via seller pre-signed GET URLs (simple)

Phase I default import flow:
- Seller provides a list of **signed download URLs** (time-limited).
  - Supported sources (Phase I):
    - **AWS S3 presigned GET** URLs
    - **GCS signed URL** downloads
- Backend streams bytes from each URL and re-uploads into canonical keys in our bucket.

Rationale:
- Minimal seller friction
- No IAM integration required

Security notes:
- This endpoint is powerful and creates SSRF risk if left unconstrained.
- Phase I mitigations:
  - strict byte limit (500MB)
  - request timeout
  - analytics event emitted for imports
- Phase I+ hardening (follow-up): block private IP ranges / metadata IPs, and optionally host allowlisting.

### 4) Future advanced import: STS AssumeRole for bucket+prefix

Industry standard B2B approach:
- seller provides `bucket`, `prefix`, `region`, `roleArn`, and `externalId`
- platform assumes role and copies objects into canonical keys

Rationale:
- No long-lived keys exchanged
- Least privilege

## Consequences

- Schema needs to represent capture-derived bundles (not just run-derived).
- Marketplace preview/episodes endpoints must branch based on bundle source.
- Seller UI should expose bundle generation from both Capture and Asset Library surfaces.

## Implementation notes (PR0030)

### Canonical raw-capture bundle generation

- A `Bundle` can be sourced from either:
  - `capture_raw` (raw capture bundle)
  - `run_processed` (existing run-oriented bundle)
- The raw capture bundler assembles `bundle.zip` (videos + modalities + metadata snapshot)
  and also uploads a sidecar `dataset/episodes.json` to avoid unzipping at read-time.

### Seller UX surfaces shipped in PR0030

- `/seller/captures`: sellers can generate a raw bundle and create a draft listing.
- `/seller/bundles` (Asset Library):
  - sellers can import videos via signed URLs
  - sellers can manage uploaded videos and runs

Known follow-ups:
- Capture Detail page for curation (attach/reorder videos, upload modalities, bundle status)
- Buyer listing improvements for capture listings (multi-preview, file tree, included modalities)
