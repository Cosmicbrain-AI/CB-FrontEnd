import type { Readable } from "node:stream";

export type BlobBody = Buffer | Readable;

export type HeadObjectResult = {
  exists: boolean;
  size?: number;
  contentType?: string;
  etag?: string;
};

export type PutObjectResult = {
  etag?: string;
};

export interface BlobStore {
  /**
   * Store an object at `key`.
   *
   * NOTE: Callers should treat keys as immutable once referenced by entitlements.
   */
  putObject(input: { key: string; body: BlobBody; contentType?: string }): Promise<PutObjectResult>;

  /**
   * Check existence and metadata without downloading the object.
   */
  headObject(key: string): Promise<HeadObjectResult>;

  /**
   * Return a signed GET URL for direct download.
   */
  getSignedGetUrl(input: {
    key: string;
    expiresInSeconds: number;
    responseContentType?: string;
    responseContentDisposition?: string;
  }): Promise<string>;

  /**
   * Return a signed PUT URL for direct browser upload.
   */
  getSignedPutUrl(input: { key: string; expiresInSeconds: number; contentType?: string }): Promise<string>;

  /**
   * Download a full object body.
   *
   * NOTE: We only use this in server-side workflows (e.g. caching a blob to local disk
   * for legacy codepaths that still expect a file path).
   */
  getObjectBuffer(key: string): Promise<Buffer>;

  /**
   * Delete a single object.
   *
   * Must only be used when deletion policy allows it (e.g. pre-sale only).
   */
  deleteObject(key: string): Promise<void>;

  /**
   * Delete all objects under a prefix.
   *
   * Implementations must handle pagination.
   */
  deletePrefix(prefix: string): Promise<void>;
}
