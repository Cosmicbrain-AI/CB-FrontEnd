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
