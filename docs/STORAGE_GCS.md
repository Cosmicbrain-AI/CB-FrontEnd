# Storage (Google Cloud Storage)

We use **Google Cloud Storage (GCS)** for all large blobs:
- raw uploads
- run artifacts
- sellable bundles (`bundle.zip`)

This is required for multi-GB datasets and for marketplace-grade downloads.

---

## 1) What goes where

### Postgres (metadata)
- videos table stores: ownerId, filename, size, mime, blob key
- runs store: runId, run root prefix
- bundles store: object key + checksums + manifest metadata

### GCS (blobs)
- the actual bytes: mp4, npz, jsonl, zip

---

## 2) Key naming convention

We standardize keys so local disk and GCS look identical:

```
raw/<sellerId>/<videoId>/original.mp4
runs/<runId>/inputs/original.mp4
runs/<runId>/pose/...
runs/<runId>/bundle/bundle.zip
bundles/<bundleId>/bundle.zip   # optional alias
```

---

## 3) Upload strategy (GB scale)

Best practice is **direct-to-GCS resumable uploads**.

Approach:
1) Browser requests an upload session from backend
2) Backend creates a resumable upload URL
3) Browser uploads chunks directly to GCS
4) Backend stores the final object key and metadata in Postgres

Why:
- avoids routing GB data through our API server
- supports resume on flaky networks

---

## 4) Download strategy (entitlement gated)

Golden rule:
> Buyers never receive bucket credentials.

Flow:
1) Buyer requests download
2) Backend verifies entitlement
3) Backend returns:
   - GCS signed URL (preferred for hosted)
   - or server-signed download token (useful for local)

---

## 5) IAM best practices (hosted)

When running on GCP:
- Use **Workload Identity** (Cloud Run / GKE) so the service can access GCS without long-lived keys.
- Grant least privilege:
  - read/write only to the bucket(s) required
  - optionally prefix-level constraints via bucket policy

---

## 6) Local dev

Local dev uses `LocalDiskBlobStore` with the same path layout.

Later PRs will include a `docker-compose` setup for local Postgres + SuperTokens.

