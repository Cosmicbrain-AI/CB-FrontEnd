import { getBlobStoreEnv } from "./env";
import type { BlobStore } from "./types";
import { S3BlobStore } from "./s3BlobStore";

let cached: BlobStore | null = null;

export function getBlobStore(): BlobStore {
  if (cached) return cached;

  const env = getBlobStoreEnv();
  cached = new S3BlobStore(env);
  return cached;
}
