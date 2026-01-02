import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { S3BlobStore } from "../s3BlobStore";

// NOTE:
// These are pure unit tests around URL generation.
// They do NOT perform network calls.

describe("S3BlobStore signed URLs", () => {
  const prevAccessKey = process.env.AWS_ACCESS_KEY_ID;
  const prevSecretKey = process.env.AWS_SECRET_ACCESS_KEY;

  beforeAll(() => {
    // The AWS presigner requires credentials even if we never make a network call.
    // Use deterministic dummy creds for unit tests.
    process.env.AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID ?? "test-access-key";
    process.env.AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY ?? "test-secret-key";
  });

  afterAll(() => {
    if (prevAccessKey === undefined) delete process.env.AWS_ACCESS_KEY_ID;
    else process.env.AWS_ACCESS_KEY_ID = prevAccessKey;

    if (prevSecretKey === undefined) delete process.env.AWS_SECRET_ACCESS_KEY;
    else process.env.AWS_SECRET_ACCESS_KEY = prevSecretKey;
  });

  it("includes the Key in the signed PUT url", async () => {
    const store = new S3BlobStore({
      backend: "s3",
      bucket: "cb-dev",
      region: "us-east-1",
      endpoint: "http://localhost:9000",
      forcePathStyle: true,
    });

    const url = await store.getSignedPutUrl({
      key: "tenants/u1/uploads/123/original.mp4",
      expiresInSeconds: 60,
      contentType: "video/mp4",
    });

    expect(url).toContain("tenants/u1/uploads/123/original.mp4");
    expect(url).toMatch(/X-Amz-Signature=/);
  });

  it("includes response-content-disposition in the signed GET url when provided", async () => {
    const store = new S3BlobStore({
      backend: "s3",
      bucket: "cb-dev",
      region: "us-east-1",
      endpoint: "http://localhost:9000",
      forcePathStyle: true,
    });

    const url = await store.getSignedGetUrl({
      key: "tenants/u1/bundles/10/bundle.zip",
      expiresInSeconds: 60,
      responseContentType: "application/zip",
      responseContentDisposition: 'attachment; filename="bundle.zip"',
    });

    expect(url).toContain("tenants/u1/bundles/10/bundle.zip");
    expect(url).toMatch(/X-Amz-Signature=/);
    expect(decodeURIComponent(url)).toContain("response-content-disposition=");
  });
});
