import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Readable } from "node:stream";

import type { BlobStore, HeadObjectResult, PutObjectResult } from "./types";

function ensureParentDir(absPath: string) {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
}

function safeLocalKeyToAbsPath(key: string): string {
  // Key is treated like an object-store key. In local mode we store it under `.blobstore/`.
  // We do not allow path traversal.
  const normalized = key.replace(/\\/g, "/");
  const stripped = normalized.replace(/^\/+/, "");
  if (stripped.includes("..")) {
    throw new Error("Invalid blob key: path traversal is not allowed");
  }
  return path.join(process.cwd(), ".blobstore", stripped);
}

function sha256File(absPath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(absPath));
  return hash.digest("hex");
}

export class LocalBlobStore implements BlobStore {
  async putObject(input: { key: string; body: Buffer | Readable; contentType?: string }): Promise<PutObjectResult> {
    const abs = safeLocalKeyToAbsPath(input.key);
    ensureParentDir(abs);

    if (Buffer.isBuffer(input.body)) {
      fs.writeFileSync(abs, input.body);
    } else {
      const stream = input.body;
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(abs);
        stream.pipe(out);
        out.on("finish", () => resolve());
        out.on("error", (e) => reject(e));
        stream.on("error", (e: unknown) => reject(e));
      });
    }

    // Use sha256 as a deterministic local "etag".
    return { etag: sha256File(abs) };
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const abs = safeLocalKeyToAbsPath(key);
    if (!fs.existsSync(abs)) return { exists: false };
    const stat = fs.statSync(abs);
    return {
      exists: true,
      size: stat.size,
      // contentType is not stored in local mode yet; callers can infer.
      contentType: undefined,
      etag: sha256File(abs),
    };
  }

  async getSignedGetUrl(input: {
    key: string;
    expiresInSeconds: number;
    responseContentType?: string;
    responseContentDisposition?: string;
  }): Promise<string> {
    // Local mode: we don't provide real signed URLs.
    // The API layer should translate this into a direct internal download route.
    throw new Error("LocalBlobStore does not support signed URLs; use an API proxy route.");
  }

  async getSignedPutUrl(_input: { key: string; expiresInSeconds: number; contentType?: string }): Promise<string> {
    throw new Error("LocalBlobStore does not support signed URLs; use multipart/form-data upload in dev.");
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const abs = safeLocalKeyToAbsPath(key);
    if (!fs.existsSync(abs)) {
      throw new Error(`Blob not found: ${key}`);
    }
    return fs.readFileSync(abs);
  }

  async deleteObject(key: string): Promise<void> {
    const abs = safeLocalKeyToAbsPath(key);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }

  async deletePrefix(prefix: string): Promise<void> {
    const absPrefix = safeLocalKeyToAbsPath(prefix);
    const root = path.join(process.cwd(), ".blobstore");
    // If the prefix doesn't exist, we are done.
    if (!fs.existsSync(absPrefix)) return;

    // Defensive: only allow deletes within `.blobstore`.
    const rel = path.relative(root, absPrefix);
    if (rel.startsWith("..")) throw new Error("Refusing to delete outside .blobstore");

    fs.rmSync(absPrefix, { recursive: true, force: true });
  }
}
