# Storage (Postgres control plane + S3/MinIO data plane)

This doc describes how we store:
- **metadata** (DB)
- **large blobs** (uploads, run artifacts, bundle.zip)

---

## Current reality (Phase I, current code)

### Metadata: `STORAGE_BACKEND`

Phase I+ requires Postgres-backed metadata storage:

- `STORAGE_BACKEND=db` (required): `DbStorage` (Postgres via Drizzle)

Note: `STORAGE_BACKEND=memory` is no longer supported. The marketplace requires persistent storage.

Metadata includes:
- users (role + sellerStatus)
- videos (ownerUserId + file path)
- processing jobs / runs
- bundles
- listings
- orders + entitlements
- analytics events (when db-backed)

### Blobs: local filesystem (default)

Large files are currently stored locally:

- Raw uploads: `uploads/<filename>`
- Run artifacts: `runs/<runId>/...`
  - includes `dataset/episodes.json`
- Bundle zip: `runs/<runId>/bundle/bundle.zip`

Important:
- `runs/` and `uploads/` are **generated artifacts** and are ignored by git.

## Target architecture (Phase I MVP)

We are moving to the standard ML marketplace split:

- **Control plane**: Postgres (Drizzle) for metadata + authorization + commerce.
- **Data plane**: S3-compatible object storage (AWS S3 in hosted envs; MinIO locally) for blobs.

Architecture decisions (including delete-only-pre-sale) are captured in the inlined ADR section in:
- `docs/ARCHITECTURE.md`

### Key naming convention (canonical object keys)

We standardize blob keys so local disk and object storage share the same layout:

```
tenants/<ownerUserId>/uploads/<videoId>/original.mp4
tenants/<ownerUserId>/captures/<captureId>/metadata.json
tenants/<ownerUserId>/captures/<captureId>/videos/<videoId>__<viewTag>.mp4
tenants/<ownerUserId>/captures/<captureId>/modalities/<kind>/<artifactId>
tenants/<ownerUserId>/runs/<runId>/inputs/original.mp4
tenants/<ownerUserId>/runs/<runId>/dataset/episodes.json
tenants/<ownerUserId>/bundles/<bundleId>/bundle.zip
```

Notes:
- **Captures (PR0029)** are the system-of-record for raw bundle generation (PR0030).
- `viewTag` is a normalized camera/view label (`pov`, `front`, `overhead`, `wrist`, ...).
- Modalities (MVP): glove CSV and hand pose NPZ.

## Upload + download strategy

### Uploads: direct-to-object-store (MVP)

We will use direct-to-S3 uploads (pre-signed PUT) as the default Phase I flow:

1) Browser requests a pre-signed upload URL from backend
2) Browser uploads the file directly to S3/MinIO
3) Browser calls a “complete” endpoint so the backend can `HEAD` the object and persist metadata

### Imports: seller-provided pre-signed GET URLs (MVP)

Some sellers already have data stored in their own buckets.
For Phase I, we support a simple import flow:

1) Seller pastes a list of **signed download URLs** for video objects
   - Supported sources (Phase I):
     - AWS S3 presigned GET
     - GCS signed URL downloads
2) Backend downloads each URL and re-uploads the bytes into our canonical object keys:
   `tenants/<sellerUserId>/uploads/<videoId>/original.mp4`
3) Imported videos can be attached to Captures and bundled/sold normally.

Future (advanced): STS AssumeRole for bucket+prefix imports without pre-signed URLs.

### Downloads: entitlement-gated (signed URL)

Golden rule:
> Buyers never receive bucket credentials.

1) Buyer requests download
2) Backend verifies entitlement
3) Backend returns a short-lived pre-signed GET URL (or proxies download in local mode)

## Multi-tenant isolation

Two layers:

1) **DB ownership checks** (authoritative)
   - Every row has an ownerUserId (or references a row that does)
2) **Object key prefixes** (defense-in-depth)
   - e.g. `uploads/<ownerUserId>/...`

---

# Implementation-ready design (S3/MinIO)

This section was previously a separate design doc and is now consolidated here.

## Goals

- Postgres is the system of record for metadata.
- S3-compatible object storage is the system of record for blobs.
- Pipeline stages may run on different machines (distributed workers).
- Uploads are direct-to-object-store via pre-signed URLs.
- Downloads/previews are entitlement-gated via pre-signed URLs.
- Multi-tenant isolation via DB ownership + object key prefixes.
- Deletion policy: delete-only-pre-sale (see inlined ADRs in `docs/ARCHITECTURE.md`).

Non-goals (Phase I):
- Multipart/resumable uploads initially (start with pre-signed PUT; add multipart later).
- Bucket-per-customer isolation.

## Bucket strategy

One bucket per environment (dev/staging/prod). Tenant separation via:
- `tenants/<sellerUserId>/...` key prefixes
- strict DB checks

## Canonical object key layout

```
tenants/<sellerUserId>/uploads/<videoId>/original.mp4

tenants/<sellerUserId>/runs/<runId>/inputs/original.mp4
tenants/<sellerUserId>/runs/<runId>/inputs/metadata.json
tenants/<sellerUserId>/runs/<runId>/qc/summary.json
tenants/<sellerUserId>/runs/<runId>/qc/report.json
tenants/<sellerUserId>/runs/<runId>/preview/replay.mp4
tenants/<sellerUserId>/runs/<runId>/preview/pose_overlay.mp4
tenants/<sellerUserId>/runs/<runId>/dataset/episodes.json

tenants/<sellerUserId>/bundles/<bundleId>/manifest.json
tenants/<sellerUserId>/bundles/<bundleId>/checksums.txt
tenants/<sellerUserId>/bundles/<bundleId>/bundle.zip
```

Notes:
- never use user-provided filenames in keys
- derive keys from authoritative IDs (videoId/runId/bundleId)

## BlobStore abstraction

Implement a `BlobStore` interface so local dev and S3 behave identically.

```ts
export interface BlobStore {
  putObject(input: { key: string; body: Readable | Buffer; contentType?: string }): Promise<{ etag?: string }>;
  headObject(key: string): Promise<{ exists: boolean; size?: number; contentType?: string; etag?: string }>;

  getSignedGetUrl(input: {
    key: string;
    expiresInSeconds: number;
    responseContentType?: string;
    responseContentDisposition?: string;
  }): Promise<string>;

  getSignedPutUrl(input: {
    key: string;
    expiresInSeconds: number;
    contentType?: string;
  }): Promise<string>;

  deleteObject(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>; // ListObjectsV2 paging + batch DeleteObjects
}
```

Implementations:
- `LocalBlobStore` (dev/test)
- `S3BlobStore` (AWS SDK v3) with MinIO support:
  - optional `S3_ENDPOINT`
  - optional `S3_FORCE_PATH_STYLE=true`

## Env config (placeholders only; never commit secrets)

See `.env.example`:
- `BLOB_BACKEND=local|s3`
- `S3_BUCKET=cb-dev`
- `AWS_REGION=us-east-1`
- `S3_ENDPOINT=http://localhost:9000` (MinIO)
- `S3_FORCE_PATH_STYLE=true` (MinIO)

### AWS S3 setup (Lambda Labs)

This mirrors the provided AWS CLI guidance (no credentials in repo):

```bash
sudo apt update
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
sudo apt install unzip
unzip awscliv2.zip
sudo ./aws/install
aws --version

aws configure
aws configure set region us-east-1
aws s3 mb s3://cosmicbrain-$(date +%s)
aws s3 ls
```

## MinIO local development

MinIO is an S3-compatible object store you can run locally via Docker.

Why MinIO:
- test S3 codepaths without AWS credentials
- deterministic local environment
- faster iteration

Planned compose services:
- `minio`
- `minio_init` (optional to create bucket)

## E2E testing with MinIO (S3 mode)

The repo includes an E2E docker stack (`docker-compose.e2e.yml`) that can run in:

- **local blob mode** (default): raw uploads + bundle zip live on local disk
- **S3/MinIO blob mode**: raw uploads + bundle zip are persisted to MinIO (S3-compatible)

### Run E2E locally (default blob mode)

```bash
npm run e2e
```

### Run E2E with MinIO (S3 blob mode)

```bash
npm run e2e:s3
```

This uses:

- `BLOB_BACKEND=s3`
- `S3_ENDPOINT=http://localhost:9000`
- `S3_BUCKET=cb-dev`
- `S3_FORCE_PATH_STYLE=true`
- `AWS_ACCESS_KEY_ID=minioadmin`
- `AWS_SECRET_ACCESS_KEY=minioadmin`
- `AWS_REGION=us-east-1`

Note: these are local dev defaults for MinIO only; never use them for production.

## API contracts to implement (direct-to-S3)

### Pre-signed upload session

- `POST /api/seller/uploads/presign`
  - input: `{ filename, contentType, sizeBytes }`
  - output: `{ videoId, key, putUrl, expiresAt }`

- `POST /api/seller/uploads/complete`
  - input: `{ videoId, etag? }`
  - behavior: `HEAD` object and persist metadata

### Pre-signed download URLs

- `POST /api/entitlements/:entitlementId/signed-download`
  - verifies entitlement
  - returns signed GET URL to bundle zip

### Pre-signed preview URLs

Return signed URLs for:
- seller raw video preview
- seller run preview mp4
- buyer listing preview mp4

## Deletion endpoints (pre-sale only)

See the inlined ADRs in `docs/ARCHITECTURE.md` for policy.

Endpoints:
- `DELETE /api/seller/videos/:videoId`
- `DELETE /api/seller/runs/:runId`
- `DELETE /api/seller/bundles/:bundleId`

Implementation:
- delete S3 “directories” via `deletePrefix(prefix)` (paged list + batch delete)

## Distributed pipeline model

Stages run on different machines by using Postgres pointers + object storage blobs.

Worker flow:
1) read job/run from Postgres
2) download required inputs
3) produce artifacts
4) upload artifacts
5) update Postgres

Idempotency:
- stages should check output keys and skip if present

## PR-by-PR implementation plan

### PR 0016a: BlobStore abstraction + MinIO local dev
- `server/blobstore/*` interface + implementations
- add MinIO to `docker-compose.yml`

### PR 0016b: Direct-to-S3 uploads
- presign + complete endpoints
- client upload via PUT
- store `videos.blobKey`

### PR 0016c: Persist run artifacts + bundles to object storage
- upload run artifacts to `tenants/<sellerUserId>/runs/<runId>/...`
- store run + bundle pointers
- signed URL previews/downloads

### PR 0016d: Deletion endpoints + UI delete actions
- dependency checks + deletePrefix

### PR 0016e (optional): Multipart/resumable uploads
- multipart plan + client uploader
