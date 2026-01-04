import { getBlobStoreEnv } from "../../blobstore/env";

export function isBlobBackendS3(): boolean {
  return getBlobStoreEnv().backend === "s3";
}

