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

export function bundleZipObjectKey(input: { sellerUserId: string; bundleId: number }): string {
  return `tenants/${input.sellerUserId}/bundles/${input.bundleId}/bundle.zip`;
}

