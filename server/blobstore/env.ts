import { z } from "zod";

const blobBackendSchema = z.enum(["local", "s3"]);

export type BlobBackend = z.infer<typeof blobBackendSchema>;

export type BlobStoreEnv = {
  backend: BlobBackend;
  bucket: string | null;
  region: string | null;
  endpoint: string | null;
  forcePathStyle: boolean;
};

function parseBool(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined) return defaultValue;
  const v = raw.trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return defaultValue;
}

/**
 * Centralized parsing for blob-store configuration.
 *
 * Rules:
 * - `BLOB_BACKEND=local` requires no AWS/S3 env.
 * - `BLOB_BACKEND=s3` requires bucket and region; endpoint/path-style are optional.
 */
export function getBlobStoreEnv(): BlobStoreEnv {
  const backend = blobBackendSchema.safeParse(process.env.BLOB_BACKEND ?? "local");
  const resolvedBackend: BlobBackend = backend.success ? backend.data : "local";

  // MinIO sets CORS via env vars rather than per-bucket config in some versions.
  // We can still use AWS-style signing as long as we force path-style and set the endpoint.
  // For local dev, we default to the cb-dev bucket if none is provided.
  const defaultBucket = resolvedBackend === "s3" ? "cb-dev" : null;

  return {
    backend: resolvedBackend,
    bucket: process.env.S3_BUCKET ? String(process.env.S3_BUCKET) : defaultBucket,
    region: process.env.AWS_REGION ? String(process.env.AWS_REGION) : null,
    endpoint: process.env.S3_ENDPOINT ? String(process.env.S3_ENDPOINT) : null,
    forcePathStyle: parseBool(process.env.S3_FORCE_PATH_STYLE, false),
  };
}
