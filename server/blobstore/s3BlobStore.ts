import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
  type ListObjectsV2CommandOutput,
  type _Object,
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import type { BlobBody, BlobStore, HeadObjectResult, PutObjectResult } from "./types";
import type { BlobStoreEnv } from "./env";

export class S3BlobStore implements BlobStore {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(env: BlobStoreEnv) {
    if (!env.bucket) throw new Error("S3_BUCKET is required for BLOB_BACKEND=s3");
    // Region defaults to us-east-1 in env.ts for MinIO compatibility; should never be null.
    const region = env.region ?? "us-east-1";

    this.bucket = env.bucket;
    this.client = new S3Client({
      region,
      endpoint: env.endpoint ?? undefined,
      forcePathStyle: env.forcePathStyle,
      // credentials are discovered via the default provider chain.
      // For MinIO local dev, users will set AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY in `.env`.
    });
  }

  async putObject(input: { key: string; body: BlobBody; contentType?: string }): Promise<PutObjectResult> {
    const res = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
    return { etag: res.ETag ?? undefined };
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return {
        exists: true,
        size: res.ContentLength ?? undefined,
        contentType: res.ContentType ?? undefined,
        etag: res.ETag ?? undefined,
      };
    } catch (e: any) {
      const name = String(e?.name ?? "");
      const httpStatus = Number(e?.$metadata?.httpStatusCode ?? 0);
      if (name === "NotFound" || httpStatus === 404) return { exists: false };
      throw e;
    }
  }

  async getSignedGetUrl(input: {
    key: string;
    expiresInSeconds: number;
    responseContentType?: string;
    responseContentDisposition?: string;
  }): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        ResponseContentType: input.responseContentType,
        ResponseContentDisposition: input.responseContentDisposition,
      }),
      { expiresIn: input.expiresInSeconds },
    );
  }

  async getSignedPutUrl(input: { key: string; expiresInSeconds: number; contentType?: string }): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: input.key, ContentType: input.contentType }),
      { expiresIn: input.expiresInSeconds },
    );
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) throw new Error(`Missing body for S3 object: ${key}`);

    // In Node, AWS SDK v3 returns a Readable stream.
    const stream = res.Body as unknown as Readable;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async deletePrefix(prefix: string): Promise<void> {
    let continuationToken: string | undefined = undefined;

    for (;;) {
      const page: ListObjectsV2CommandOutput = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );

      const keys = (page.Contents ?? [])
        .map((c: _Object) => c.Key)
        .filter((k: string | undefined): k is string => typeof k === "string" && k.length > 0);

      if (keys.length) {
        await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {
              Objects: keys.map((key) => ({ Key: key })),
              Quiet: true,
            },
          }),
        );
      }

      if (!page.IsTruncated) break;
      continuationToken = page.NextContinuationToken;
      if (!continuationToken) break;
    }
  }
}
