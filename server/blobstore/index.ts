import { getBlobStoreEnv } from "./env";
import type { BlobStore } from "./types";
import { LocalBlobStore } from "./localBlobStore";
import { S3BlobStore } from "./s3BlobStore";

let cached: BlobStore | null = null;

export function getBlobStore(): BlobStore {
  if (cached) return cached;
  const env = getBlobStoreEnv();
  cached = env.backend === "s3" ? new S3BlobStore(env) : new LocalBlobStore();
  return cached;
}

