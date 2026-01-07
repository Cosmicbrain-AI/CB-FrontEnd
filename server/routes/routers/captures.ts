import type { Express, Request, Response } from "express";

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
import type { Capture, CaptureVideo } from "@shared/schema";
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

const captureUpdateSchema = z.object({
  title: z.string().min(3).optional(),
  description: z.string().optional().nullable(),
});

const attachVideoSchema = z.object({
  videoId: z.number().int().positive(),
  viewTag: z.string().min(1),
  orderIndex: z.number().int().min(0).optional(),
});

const updateCaptureVideoSchema = z.object({
  viewTag: z.string().min(1).optional(),
  orderIndex: z.number().int().min(0).optional(),
});

const reorderCaptureVideosSchema = z.object({
  // Ordered list of capture_video row ids.
  // Server will normalize to orderIndex = 0..n-1.
  orderedIds: z.array(z.number().int().positive()).min(1),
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
  async function getOwnedCapture(
    req: Request,
    res: Response,
  ): Promise<{ sellerUserId: string; capture: Capture } | null> {
    const { sellerUserId } = await requireApprovedSeller(req, res);
    const publicId = String(req.params.publicId ?? "");
    const capture = await storage.getCaptureByPublicId(publicId);
    if (!capture || capture.sellerUserId !== sellerUserId) return null;
    return { sellerUserId, capture };
  }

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
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      const videos = await storage.listCaptureVideos(capture.id);
      const modalities = await storage.listCaptureModalities(capture.id);
      return res.json({ capture, videos, modalities });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: update capture metadata (title/description)
  app.patch("/api/seller/captures/:publicId", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { sellerUserId, capture } = owned;

      const parsed = captureUpdateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.issues });
      }

      const updated = await storage.updateCaptureById(capture.id, {
        ...(parsed.data.title === undefined ? {} : { title: parsed.data.title }),
        ...(parsed.data.description === undefined
          ? {}
          : { description: parsed.data.description === null ? null : parsed.data.description }),
      } as any);

      // Best-effort: keep capture metadata json in sync.
      try {
        const next = updated ?? capture;
        const key = captureMetadataObjectKey({ sellerUserId, capturePublicId: next.publicId });
        const payload = {
          capturePublicId: next.publicId,
          sellerUserId,
          title: next.title,
          description: next.description,
          createdAt: next.createdAt.toISOString(),
          updatedAt: next.updatedAt.toISOString(),
        };
        await getBlobStore().putObject({
          key,
          body: Buffer.from(JSON.stringify(payload, null, 2), "utf8"),
          contentType: "application/json",
        });
      } catch {
        // ignore
      }

      return res.json({ capture: updated ?? capture });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: attach a video to a capture
  app.post("/api/seller/captures/:publicId/videos", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { sellerUserId, capture } = owned;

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
        orderIndex:
          parsed.data.orderIndex ??
          // Default behavior: append to end.
          (await storage.listCaptureVideos(capture.id)).length,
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

  // Seller: update capture video metadata (viewTag/orderIndex)
  app.patch("/api/seller/captures/:publicId/videos/:captureVideoId", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      const captureVideoId = Number(req.params.captureVideoId);
      if (!Number.isFinite(captureVideoId)) {
        return res.status(400).json({ message: "Invalid captureVideoId" });
      }

      const existing = await storage.getCaptureVideoById(captureVideoId);
      if (!existing || existing.captureId !== capture.id) {
        return res.status(404).json({ message: "Not found" });
      }

      const parsed = updateCaptureVideoSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.issues });
      }

      if (parsed.data.viewTag !== undefined && !isKnownCaptureViewTag(parsed.data.viewTag)) {
        return res.status(400).json({ message: `Unknown viewTag: ${parsed.data.viewTag}` });
      }

      const updated = await storage.updateCaptureVideoById(captureVideoId, {
        ...(parsed.data.viewTag === undefined ? {} : { viewTag: parsed.data.viewTag }),
        ...(parsed.data.orderIndex === undefined ? {} : { orderIndex: parsed.data.orderIndex }),
      } as any);

      return res.json({ captureVideo: updated ?? existing });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: reorder all capture videos in one call
  app.post("/api/seller/captures/:publicId/videos/reorder", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      const parsed = reorderCaptureVideosSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.issues });
      }

      const existing = await storage.listCaptureVideos(capture.id);
      if (parsed.data.orderedIds.length !== existing.length) {
        return res.status(400).json({ message: "orderedIds must include every capture video" });
      }

      const allowedIds = new Set(existing.map((cv) => cv.id));
      const seen = new Set<number>();
      for (const id of parsed.data.orderedIds) {
        if (!allowedIds.has(id)) {
          return res.status(400).json({ message: "Invalid captureVideo id in reorder list" });
        }
        if (seen.has(id)) {
          return res.status(400).json({ message: "Duplicate captureVideo id in reorder list" });
        }
        seen.add(id);
      }

      for (let i = 0; i < parsed.data.orderedIds.length; i += 1) {
        const id = parsed.data.orderedIds[i];
        // eslint-disable-next-line no-await-in-loop
        await storage.updateCaptureVideoById(id, { orderIndex: i } as any);
      }

      const videos = await storage.listCaptureVideos(capture.id);
      return res.json({ videos });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: detach a video from a capture
  app.delete("/api/seller/captures/:publicId/videos/:videoId", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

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
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { sellerUserId, capture } = owned;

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
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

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
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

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
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { sellerUserId, capture } = owned;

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

  // Seller: get raw bundle status for a capture
  app.get("/api/seller/captures/:publicId/bundle", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      const bundle = await storage.getBundleByCaptureId(capture.id);
      return res.json({ bundle: bundle ?? null });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: delete a capture (and related videos/modalities from DB, not blob storage)
  // Cascade: if bundle exists but no listing references it, delete both bundle and capture
  app.delete("/api/seller/captures/:publicId", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      // Check if capture has a bundle
      const bundle = await storage.getBundleByCaptureId(capture.id);
      if (bundle) {
        // Check if any listing references this bundle
        const listings = await storage.listListingsBySeller(owned.sellerUserId);
        const listingForBundle = listings.find((l) => l.bundleId === bundle.id);

        if (listingForBundle) {
          return res.status(409).json({
            message: `Cannot delete capture with an active listing (${listingForBundle.publicId}). Delete the listing first.`,
          });
        }

        // No listing references bundle - cascade delete: delete bundle first, then capture
        await storage.deleteBundleById(bundle.id);
      }

      await storage.deleteCaptureById(capture.id);
      return res.json({ ok: true });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: download bundle.zip for a capture (owner-only)
  app.get("/api/seller/captures/:publicId/bundle.zip", async (req, res) => {
    try {
      const owned = await getOwnedCapture(req, res);
      if (!owned) {
        return res.status(404).json({ message: "Not found" });
      }

      const { capture } = owned;

      const bundle = await storage.getBundleByCaptureId(capture.id);
      if (!bundle || !bundle.blobKey) {
        return res.status(404).json({ message: "Bundle not found" });
      }

      const url = await getBlobStore().getSignedGetUrl({
        key: bundle.blobKey,
        expiresInSeconds: 60 * 10,
        responseContentType: "application/zip",
        responseContentDisposition: `attachment; filename=\"${capture.publicId}.zip\"`,
      });
      return res.redirect(url);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });
}
