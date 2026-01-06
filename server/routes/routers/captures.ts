import type { Express } from "express";

import { z } from "zod";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { requireApprovedSeller } from "../../auth/seller";
import { getBlobStore } from "../../blobstore";
import {
  captureModalityObjectKey,
  captureMetadataObjectKey,
  captureVideoObjectKey,
} from "../../blobstore/keys";
import {
  insertCaptureModalitySchema,
  insertCaptureSchema,
  insertCaptureVideoSchema,
  updateCaptureModalitySchema,
} from "@shared/schema";
import { makeCapturePublicId } from "../../marketplace/publicIds";
import { isKnownCaptureViewTag } from "@shared/taxonomy";
import { inferContentTypeFromKeyOrPath } from "../../blobstore/objectContentType";
import {
  generateRawCaptureBundleZip,
  safeCleanupCaptureBundleWorkspace,
  uploadRawCaptureBundleArtifacts,
} from "../../marketplace/captureBundler";

const captureCreateSchema = z.object({
  title: z.string().min(3),
  description: z.string().optional(),
});

const attachVideoSchema = z.object({
  videoId: z.number().int().positive(),
  viewTag: z.string().min(1),
  orderIndex: z.number().int().min(0).optional(),
});

const createModalitySchema = z.object({
  kind: z.string().min(1),
  originalName: z.string().min(1),
  contentType: z.string().min(1).optional(),
});

const allowedModalityKinds = [
  "glove_csv",
  "hand_pose_npz",
  "calibration_intrinsics_json",
  "calibration_extrinsics_json",
] as const;

function normalizeModalityKind(raw: string): string {
  const v = String(raw ?? "").trim();
  if ((allowedModalityKinds as readonly string[]).includes(v)) return v;
  return "other";
}

/**
 * Capture APIs (PR0029)
 *
 * Capture = multi-video (+ modalities) grouping for raw bundle sales.
 */
export function registerCaptureRoutes(app: Express) {
  // Seller: create capture
  app.post("/api/seller/captures", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const parsed = captureCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid capture", errors: parsed.error.issues });
      }

      const publicId = makeCapturePublicId();
      const insert = insertCaptureSchema.safeParse({
        publicId,
        sellerUserId,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
      });
      if (!insert.success) {
        return res.status(400).json({ message: "Invalid capture", errors: insert.error.issues });
      }

      const capture = await storage.createCapture(insert.data);

      // Create minimal metadata.json for the capture. (Best effort; non-fatal)
      try {
        const key = captureMetadataObjectKey({ sellerUserId, capturePublicId: capture.publicId });
        const payload = {
          capturePublicId: capture.publicId,
          sellerUserId,
          title: capture.title,
          description: capture.description,
          createdAt: capture.createdAt.toISOString(),
        };
        await getBlobStore().putObject({
          key,
          body: Buffer.from(JSON.stringify(payload, null, 2), "utf8"),
          contentType: "application/json",
        });
      } catch {
        // ignore
      }

      return res.json({ capture });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: list captures
  app.get("/api/seller/captures", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const captures = await storage.listCapturesBySeller(sellerUserId);
      return res.json({ captures });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: capture detail (videos + modalities)
  app.get("/api/seller/captures/:publicId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const videos = await storage.listCaptureVideos(capture.id);
      const modalities = await storage.listCaptureModalities(capture.id);
      return res.json({ capture, videos, modalities });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: attach a video to a capture
  app.post("/api/seller/captures/:publicId/videos", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const parsed = attachVideoSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.issues });
      }
      if (!isKnownCaptureViewTag(parsed.data.viewTag)) {
        return res.status(400).json({ message: `Unknown viewTag: ${parsed.data.viewTag}` });
      }

      const video = await storage.getVideo(parsed.data.videoId);
      if (!video || video.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Video not found" });
      }
      if (!video.blobKey) {
        return res.status(409).json({ message: "Video blobKey missing" });
      }

      const insert = insertCaptureVideoSchema.safeParse({
        captureId: capture.id,
        videoId: parsed.data.videoId,
        viewTag: parsed.data.viewTag,
        orderIndex: parsed.data.orderIndex ?? 0,
      });
      if (!insert.success) {
        return res.status(400).json({ message: "Invalid capture video", errors: insert.error.issues });
      }

      // For now we do not copy the video bytes; PR0029 only models metadata.
      // PR0030 will assemble bundle.zip with stable names.
      // We still compute the canonical capture video object key to make PR0030 deterministic.
      void captureVideoObjectKey({
        sellerUserId,
        capturePublicId: capture.publicId,
        videoId: parsed.data.videoId,
        viewTag: parsed.data.viewTag,
      });

      const captureVideo = await storage.addVideoToCapture(insert.data);
      return res.json({ captureVideo });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: detach a video from a capture
  app.delete("/api/seller/captures/:publicId/videos/:videoId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const videoId = Number(req.params.videoId);
      if (!Number.isFinite(videoId)) return res.status(400).json({ message: "Invalid videoId" });

      await storage.removeVideoFromCapture({ captureId: capture.id, videoId });
      return res.json({ ok: true });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: create a modality record + get presigned PUT
  app.post("/api/seller/captures/:publicId/modalities/presign", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const parsed = createModalitySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.issues });
      }

      const kind = normalizeModalityKind(parsed.data.kind);
      const insert = insertCaptureModalitySchema.safeParse({
        captureId: capture.id,
        kind,
        originalName: parsed.data.originalName,
      });
      if (!insert.success) {
        return res.status(400).json({ message: "Invalid modality", errors: insert.error.issues });
      }

      const modality = await storage.createCaptureModality(insert.data);
      const key = captureModalityObjectKey({
        sellerUserId,
        capturePublicId: capture.publicId,
        modalityKind: kind,
        modalityId: modality.id,
      });

      const contentType = parsed.data.contentType ?? inferContentTypeFromKeyOrPath(parsed.data.originalName);
      const putUrl = await getBlobStore().getSignedPutUrl({
        key,
        expiresInSeconds: 60 * 10,
        contentType,
      });

      await storage.updateCaptureModalityById(modality.id, { blobKey: key } as any);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      return res.json({ modalityId: modality.id, key, putUrl, expiresAt });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: complete modality upload (HEAD object, record bytes/contentType)
  app.post("/api/seller/captures/:publicId/modalities/:modalityId/complete", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const modalityId = Number(req.params.modalityId);
      if (!Number.isFinite(modalityId)) return res.status(400).json({ message: "Invalid modalityId" });

      const modality = await storage.getCaptureModalityById(modalityId);
      if (!modality || modality.captureId !== capture.id) {
        return res.status(404).json({ message: "Not found" });
      }
      if (!modality.blobKey) {
        return res.status(409).json({ message: "Modality blobKey missing" });
      }

      const head = await getBlobStore().headObject(modality.blobKey);
      if (!head.exists) {
        return res.status(409).json({ message: "Uploaded object not found (did PUT succeed?)" });
      }

      const patch = updateCaptureModalitySchema.safeParse({
        bytes: head.size ?? null,
        contentType: head.contentType ?? null,
      });
      if (!patch.success) {
        return res.status(400).json({ message: "Invalid update", errors: patch.error.issues });
      }

      const updated = await storage.updateCaptureModalityById(modalityId, patch.data as any);
      return res.json({ modality: updated, head });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: download/preview a modality (signed GET)
  app.get("/api/seller/captures/:publicId/modalities/:modalityId/file", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const modalityId = Number(req.params.modalityId);
      if (!Number.isFinite(modalityId)) return res.status(400).json({ message: "Invalid modalityId" });

      const modality = await storage.getCaptureModalityById(modalityId);
      if (!modality || modality.captureId !== capture.id) {
        return res.status(404).json({ message: "Not found" });
      }
      if (!modality.blobKey) {
        return res.status(409).json({ message: "Modality blobKey missing" });
      }

      const url = await getBlobStore().getSignedGetUrl({
        key: modality.blobKey,
        expiresInSeconds: 60 * 10,
        responseContentType: modality.contentType ?? inferContentTypeFromKeyOrPath(modality.blobKey),
      });
      return res.redirect(url);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: generate a raw bundle from a capture (PR0030)
  app.post("/api/seller/captures/:publicId/bundles", async (req, res) => {
    let bundleZipPathForCleanup: string | null = null;
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const publicId = String(req.params.publicId ?? "");
      const capture = await storage.getCaptureByPublicId(publicId);
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      // Idempotent-ish: if a bundle already exists, return it.
      const existing = await storage.getBundleByCaptureId(capture.id);
      if (existing && existing.blobKey) {
        return res.json({ bundle: existing, reused: true });
      }

      const version = String(req.body?.version ?? "v0.1.0");

      const gen = await generateRawCaptureBundleZip({
        sellerUserId,
        capturePublicId: capture.publicId,
        version,
      });
      bundleZipPathForCleanup = gen.bundleZipPath;

      // Create bundle DB row first (stable id for keys)
      const created = await storage.createBundle({
        runId: null as any,
        captureId: gen.captureDbId as any,
        sourceType: "capture_raw" as any,
        version,
        manifest: gen.manifest,
        totalBytes: gen.manifest.totalBytes,
      } as any);

      const upload = await uploadRawCaptureBundleArtifacts({
        sellerUserId,
        bundleId: created.id,
        bundleZipPath: gen.bundleZipPath,
        manifestPath: gen.manifestPath,
        checksumsPath: gen.checksumsPath,
      });

      const updated = await storage.updateBundleById(created.id, { blobKey: upload.bundleZipKey } as any);
      return res.json({ bundle: updated ?? created, reused: false });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    } finally {
      if (bundleZipPathForCleanup) safeCleanupCaptureBundleWorkspace(bundleZipPathForCleanup);
    }
  });
}
