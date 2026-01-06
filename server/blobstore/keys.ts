/**
 * Canonical object key helpers.
 *
 * We centralize these so:
 * - keys remain consistent across routes, processors, and workers
 * - we avoid subtle “nearly the same” prefixes
 * - object storage layout matches docs/STORAGE.md
 */

export function videoUploadObjectKey(input: { sellerUserId: string; videoId: number }): string {
  return `tenants/${input.sellerUserId}/uploads/${input.videoId}/original.mp4`;
}

export function captureMetadataObjectKey(input: { sellerUserId: string; capturePublicId: string }): string {
  return `tenants/${input.sellerUserId}/captures/${input.capturePublicId}/metadata.json`;
}

export function captureVideoObjectKey(input: {
  sellerUserId: string;
  capturePublicId: string;
  videoId: number;
  viewTag: string;
}): string {
  const safeView = String(input.viewTag ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
  const view = safeView || "unknown";
  return `tenants/${input.sellerUserId}/captures/${input.capturePublicId}/videos/${input.videoId}__${view}.mp4`;
}

export function captureModalityObjectKey(input: {
  sellerUserId: string;
  capturePublicId: string;
  modalityKind: string;
  modalityId: number;
}): string {
  const safeKind = String(input.modalityKind ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
  const kind = safeKind || "other";
  return `tenants/${input.sellerUserId}/captures/${input.capturePublicId}/modalities/${kind}/${input.modalityId}`;
}

/**
 * Canonical key for per-run artifacts (inputs/qc/preview/dataset).
 *
 * `relPath` must be a normalized POSIX-like path without traversal.
 */
export function runArtifactObjectKey(input: {
  sellerUserId: string;
  runId: string;
  relPath: string;
}): string {
  const normalized = input.relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new Error("Invalid relPath for run artifact key");
  }
  return `tenants/${input.sellerUserId}/runs/${input.runId}/${normalized}`;
}

export function bundleZipObjectKey(input: { sellerUserId: string; bundleId: number }): string {
  return `tenants/${input.sellerUserId}/bundles/${input.bundleId}/bundle.zip`;
}

export function bundleManifestObjectKey(input: { sellerUserId: string; bundleId: number }): string {
  return `tenants/${input.sellerUserId}/bundles/${input.bundleId}/manifest.json`;
}

export function bundleChecksumsObjectKey(input: { sellerUserId: string; bundleId: number }): string {
  return `tenants/${input.sellerUserId}/bundles/${input.bundleId}/checksums.txt`;
}

export function bundleEpisodesObjectKey(input: { sellerUserId: string; bundleId: number }): string {
  return `tenants/${input.sellerUserId}/bundles/${input.bundleId}/dataset/episodes.json`;
}
