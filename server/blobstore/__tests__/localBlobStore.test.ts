import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";

import { LocalBlobStore } from "../localBlobStore";

const blobRoot = path.join(process.cwd(), ".blobstore");

function rmBlobRoot() {
  if (fs.existsSync(blobRoot)) {
    fs.rmSync(blobRoot, { recursive: true, force: true });
  }
}

describe("LocalBlobStore", () => {
  afterEach(() => {
    rmBlobRoot();
  });

  it("writes and heads an object (Buffer)", async () => {
    const store = new LocalBlobStore();
    await store.putObject({
      key: "tenants/u1/uploads/1/original.mp4",
      body: Buffer.from("hello"),
      contentType: "video/mp4",
    });

    const head = await store.headObject("tenants/u1/uploads/1/original.mp4");
    expect(head.exists).toBe(true);
    expect(head.size).toBe(5);
    expect(typeof head.etag).toBe("string");
  });

  it("writes object body from a stream", async () => {
    const store = new LocalBlobStore();
    const body = Readable.from([Buffer.from("a"), Buffer.from("b"), Buffer.from("c")]);

    await store.putObject({
      key: "tenants/u1/runs/r1/dataset/episodes.json",
      body,
      contentType: "application/json",
    });

    const head = await store.headObject("tenants/u1/runs/r1/dataset/episodes.json");
    expect(head.exists).toBe(true);
    expect(head.size).toBe(3);
  });

  it("deletes a prefix", async () => {
    const store = new LocalBlobStore();
    await store.putObject({ key: "a/b/c.txt", body: Buffer.from("1") });
    await store.putObject({ key: "a/b/d.txt", body: Buffer.from("2") });
    await store.putObject({ key: "a/x/y.txt", body: Buffer.from("3") });

    await store.deletePrefix("a/b");

    expect((await store.headObject("a/b/c.txt")).exists).toBe(false);
    expect((await store.headObject("a/b/d.txt")).exists).toBe(false);
    expect((await store.headObject("a/x/y.txt")).exists).toBe(true);
  });
});

