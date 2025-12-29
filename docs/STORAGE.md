# Storage (local today; object storage next)

This doc describes how we store:
- **metadata** (DB)
- **large blobs** (uploads, run artifacts, bundle.zip)

## Current reality (in this repo)

### Metadata: `STORAGE_BACKEND`

We can run with either in-memory or Postgres-backed metadata storage:

- `STORAGE_BACKEND=memory` (default): `MemStorage` (in-process maps)
- `STORAGE_BACKEND=db`: `DbStorage` (Postgres via Drizzle)

Metadata includes:
- users (role + sellerStatus)
- videos (ownerUserId + file path)
- processing jobs / runs
- bundles
- listings
- orders + entitlements
- analytics events (when db-backed)

### Blobs: local filesystem

Large files are currently stored locally:

- Raw uploads: `uploads/<filename>`
- Run artifacts: `runs/<runId>/...`
  - includes `dataset/episodes.json`
- Bundle zip: `runs/<runId>/bundle/bundle.zip`

Important:
- `runs/` and `uploads/` are **generated artifacts** and are ignored by git.

## Key naming convention (target)

We standardize blob keys so local disk and object storage share the same layout:

```
uploads/<ownerUserId>/<videoId>/original.mp4
runs/<runId>/inputs/original.mp4
runs/<runId>/dataset/episodes.json
runs/<runId>/bundle/bundle.zip
```

## Near-term design (next PR)

We will add persistent blob storage for multi-tenant operation:

- **Object storage**: S3-compatible (AWS S3 or MinIO for dev)
- **Database**: Postgres remains the control plane

### Upload strategy (GB scale)

Best practice is direct-to-object-storage (resumable/multipart):

1) Browser requests an upload session from backend
2) Backend returns a pre-signed multipart/resumable upload plan
3) Browser uploads directly to S3
4) Backend records the object key + metadata in Postgres

### Download strategy (entitlement-gated)

Golden rule:
> Buyers never receive bucket credentials.

Flow:
1) Buyer requests download
2) Backend verifies entitlement
3) Backend returns a short-lived signed URL (or proxies download for local)

## Multi-tenant isolation

Two layers:

1) **DB ownership checks** (authoritative)
   - Every row has an ownerUserId (or references a row that does)
2) **Object key prefixes** (defense-in-depth)
   - e.g. `uploads/<ownerUserId>/...`

