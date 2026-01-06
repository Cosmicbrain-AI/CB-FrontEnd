import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import archiver from "archiver";

import type { BundleFile, BundleManifest, EpisodeIndexFile, EpisodeSummary } from "@shared/marketplace";

import { storage } from "../storage";
import { getBlobStore } from "../blobstore";
import {
  bundleChecksumsObjectKey,
  bundleEpisodesObjectKey,
  bundleManifestObjectKey,
  bundleZipObjectKey,
  captureMetadataObjectKey,
} from "../blobstore/keys";
import { inferContentTypeFromKeyOrPath } from "../blobstore/objectContentType";

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (d) => hash.update(d));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function kindForPath(p: string): BundleFile["kind"] {
  const ext = path.extname(p).toLowerCase();
  if (ext === ".mp4" || ext === ".mov" || ext === ".avi") return "video";
  if (ext === ".json" || ext === ".jsonl") return "json";
  if (ext === ".npz") return "npz";
  if (ext === ".hdf5" || ext === ".h5") return "hdf5";
  if (ext === ".txt") return "txt";
  return "other";
}

export type GenerateRawCaptureBundleInput = {
  sellerUserId: string;
  capturePublicId: string;
  /** Bundle version string (e.g. v0.1.0) */
  version: string;
};

/**
 * Generate a raw capture bundle:
 * - capture/metadata.json (snapshot)
 * - capture/videos/*
 * - capture/modalities/*
 * - dataset/episodes.json (Phase I placeholder)
 * - manifest.json + checksums.txt
 */
export async function generateRawCaptureBundleZip(input: GenerateRawCaptureBundleInput): Promise<{
  captureDbId: number;
  manifest: BundleManifest;
  bundleZipPath: string;
  manifestPath: string;
  checksumsPath: string;
}> {
  const capture = await storage.getCaptureByPublicId(input.capturePublicId);
  if (!capture || capture.sellerUserId !== input.sellerUserId) {
    throw Object.assign(new Error("Capture not found"), { status: 404 });
  }

  const captureVideos = await storage.listCaptureVideos(capture.id);
  const captureModalities = await storage.listCaptureModalities(capture.id);
  const blobStore = getBlobStore();

  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), `cb-capture-bundle-${capture.publicId}-`));
  const outDir = path.join(workRoot, "out");
  const captureDir = path.join(outDir, "capture");
  const captureVideosDir = path.join(captureDir, "videos");
  const captureModalitiesDir = path.join(captureDir, "modalities");
  const datasetDir = path.join(outDir, "dataset");
  const bundleDir = path.join(outDir, "bundle");

  fs.mkdirSync(captureVideosDir, { recursive: true });
  fs.mkdirSync(captureModalitiesDir, { recursive: true });
  fs.mkdirSync(datasetDir, { recursive: true });
  fs.mkdirSync(bundleDir, { recursive: true });

  // capture/metadata.json
  const captureMetadataKey = captureMetadataObjectKey({
    sellerUserId: input.sellerUserId,
    capturePublicId: capture.publicId,
  });
  const captureMetadataAbs = path.join(captureDir, "metadata.json");
  try {
    const buf = await blobStore.getObjectBuffer(captureMetadataKey);
    fs.writeFileSync(captureMetadataAbs, buf);
  } catch {
    // Fallback: synthesize minimal metadata snapshot.
    const payload = {
      capturePublicId: capture.publicId,
      sellerUserId: capture.sellerUserId,
      title: capture.title,
      description: capture.description,
      createdAt: capture.createdAt.toISOString(),
      updatedAt: capture.updatedAt.toISOString(),
    };
    fs.writeFileSync(captureMetadataAbs, JSON.stringify(payload, null, 2));
  }

  // capture/videos/*
  const episodeSummaries: EpisodeSummary[] = [];
  let epIndex = 1;
  for (const cv of captureVideos) {
    // eslint-disable-next-line no-await-in-loop
    const video = await storage.getVideo(cv.videoId);
    if (!video || video.ownerUserId !== input.sellerUserId) {
      throw Object.assign(new Error(`Capture references missing video ${cv.videoId}`), { status: 409 });
    }
    if (!video.blobKey) {
      throw Object.assign(new Error(`Video ${cv.videoId} is missing blobKey`), { status: 409 });
    }

    const fileName = `video_${video.id}__${cv.viewTag}.mp4`;
    const outAbs = path.join(captureVideosDir, fileName);

    // eslint-disable-next-line no-await-in-loop
    const buf = await blobStore.getObjectBuffer(video.blobKey);
    fs.writeFileSync(outAbs, buf);

    // Phase I placeholder: one "episode" per video.
    episodeSummaries.push({
      id: `${capture.publicId}_ep_${String(epIndex).padStart(3, "0")}`,
      index: epIndex,
      durationSec: 0,
      fps: 0,
      frames: 0,
      skillTags: [],
      scene: cv.viewTag,
      validations: [],
    });
    epIndex += 1;
  }

  // capture/modalities/*
  for (const mod of captureModalities) {
    if (!mod.blobKey) continue;
    const kind = String(mod.kind ?? "other");
    const safeKind = kind.trim().toLowerCase();
    const subDir = path.join(captureModalitiesDir, safeKind);
    fs.mkdirSync(subDir, { recursive: true });

    const ext = path.extname(mod.originalName || "") || "";
    const baseName = `${capture.publicId}__${safeKind}${ext || ""}`;
    const outAbs = path.join(subDir, baseName);

    // eslint-disable-next-line no-await-in-loop
    const buf = await blobStore.getObjectBuffer(mod.blobKey);
    fs.writeFileSync(outAbs, buf);
  }

  // dataset/episodes.json
  const episodeIndex: EpisodeIndexFile = {
    contractVersion: "v0",
    runId: `capture_${capture.publicId}`,
    createdAt: new Date().toISOString(),
    episodes: episodeSummaries,
  };
  const episodesAbs = path.join(datasetDir, "episodes.json");
  fs.writeFileSync(episodesAbs, JSON.stringify(episodeIndex, null, 2));

  // Collect files to bundle (manifest/checksums generated from exact bytes).
  const filesToBundle: { abs: string; rel: string }[] = [];

  // Walk a directory and add all files.
  function addAllFilesUnder(rootAbs: string, relPrefix: string) {
    const entries = fs.readdirSync(rootAbs, { withFileTypes: true });
    for (const entry of entries) {
      const abs = path.join(rootAbs, entry.name);
      const rel = path.posix.join(relPrefix, entry.name);
      if (entry.isDirectory()) {
        addAllFilesUnder(abs, rel);
      } else if (entry.isFile()) {
        filesToBundle.push({ abs, rel });
      }
    }
  }

  addAllFilesUnder(captureDir, "capture");
  addAllFilesUnder(datasetDir, "dataset");

  const bundleFiles: BundleFile[] = [];
  let totalBytes = 0;
  for (const f of filesToBundle) {
    const stat = fs.statSync(f.abs);
    // eslint-disable-next-line no-await-in-loop
    const checksumSha256 = await sha256File(f.abs);
    bundleFiles.push({
      path: f.rel,
      bytes: stat.size,
      kind: kindForPath(f.rel),
      checksumSha256,
    });
    totalBytes += stat.size;
  }

  const manifest: BundleManifest = {
    listingId: "", // listing is created later; keep manifest stable and store listingId in DB fields.
    version: input.version,
    totalBytes,
    files: bundleFiles,
  };

  const manifestPath = path.join(bundleDir, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  const checksumsPath = path.join(bundleDir, "checksums.txt");
  const checksumsTxt = bundleFiles.map((f) => `${f.checksumSha256}  ${f.path}`).join("\n") + "\n";
  fs.writeFileSync(checksumsPath, checksumsTxt);

  const bundleZipPath = path.join(bundleDir, "bundle.zip");
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(bundleZipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);

    archive.pipe(output);

    archive.file(manifestPath, { name: "manifest.json" });
    archive.file(checksumsPath, { name: "checksums.txt" });
    for (const f of filesToBundle) {
      archive.file(f.abs, { name: f.rel });
    }

    archive.finalize();
  });

  return {
    captureDbId: capture.id,
    manifest,
    bundleZipPath,
    manifestPath,
    checksumsPath,
  };
}

export async function uploadRawCaptureBundleArtifacts(input: {
  sellerUserId: string;
  bundleId: number;
  bundleZipPath: string;
  manifestPath: string;
  checksumsPath: string;
}): Promise<{ bundleZipKey: string }> {
  const blobStore = getBlobStore();

  const bundleZipKey = bundleZipObjectKey({ sellerUserId: input.sellerUserId, bundleId: input.bundleId });
  await blobStore.putObject({
    key: bundleZipKey,
    body: fs.createReadStream(input.bundleZipPath),
    contentType: "application/zip",
  });

  await blobStore.putObject({
    key: bundleManifestObjectKey({ sellerUserId: input.sellerUserId, bundleId: input.bundleId }),
    body: fs.createReadStream(input.manifestPath),
    contentType: inferContentTypeFromKeyOrPath(input.manifestPath),
  });

  await blobStore.putObject({
    key: bundleChecksumsObjectKey({ sellerUserId: input.sellerUserId, bundleId: input.bundleId }),
    body: fs.createReadStream(input.checksumsPath),
    contentType: "text/plain",
  });

  // Also upload dataset/episodes.json so marketplace preview can read it without unzipping.
  try {
    const episodesAbs = path.resolve(input.bundleZipPath, "..", "..", "dataset", "episodes.json");
    if (fs.existsSync(episodesAbs)) {
      await blobStore.putObject({
        key: bundleEpisodesObjectKey({ sellerUserId: input.sellerUserId, bundleId: input.bundleId }),
        body: fs.createReadStream(episodesAbs),
        contentType: "application/json",
      });
    }
  } catch {
    // ignore
  }

  return { bundleZipKey };
}

export function safeCleanupCaptureBundleWorkspace(bundleZipPath: string) {
  try {
    // bundleZipPath: <tmp>/.../out/bundle/bundle.zip
    const root = path.resolve(bundleZipPath, "..", "..", "..");
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    // ignore
  }
}
