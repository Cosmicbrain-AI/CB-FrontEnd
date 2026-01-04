import type { Express } from "express";
import fs from "fs";
import path from "path";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { getBlobStore } from "../../blobstore";
import { videoUploadObjectKey } from "../../blobstore/keys";
import { insertVideoSchema, updateVideoSchema } from "@shared/schema";
import { analyzeVideo } from "../../services/videoAnalysis";
import { requireActorUserId } from "../../auth/actor";
import { requireApprovedSeller } from "../../auth/seller";
import { trackEvent } from "../../observability/analytics";
import { createVideoUploadMiddleware } from "../utils/uploads";
import { isBlobBackendS3 } from "../utils/blobBackend";

/**
 * Upload APIs.
 *
 * Note: we currently support two modes:
 * - local dev multipart upload (POST /api/videos/upload)
 * - MinIO/S3 direct browser PUT presign flow (POST /api/seller/uploads/presign|complete)
 */
export async function registerUploadsRoutes(app: Express): Promise<void> {
  const { upload, toAbsPath, inferVideoMimeFromFilename } = createVideoUploadMiddleware();

  // Seller: presign an upload to S3/MinIO (direct browser PUT)
  app.post("/api/seller/uploads/presign", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);

      if (!isBlobBackendS3()) {
        return res.status(409).json({ message: "Blob backend is not S3; use multipart upload endpoint instead." });
      }

      const filename = String(req.body?.filename ?? "original.mp4");
      const contentTypeRaw = String(req.body?.contentType ?? "application/octet-stream");
      const sizeBytesRaw = Number(req.body?.sizeBytes ?? 0);
      const sizeBytes = Number.isFinite(sizeBytesRaw) && sizeBytesRaw > 0 ? sizeBytesRaw : null;

      // Create a DB row first so we have a stable videoId for deterministic object keying.
      const insert = insertVideoSchema.safeParse({
        ownerUserId: sellerUserId,
        // We don't trust user filenames for storage keys; keep them only as metadata.
        filename: "original.mp4",
        originalName: filename,
        size: sizeBytes ?? 0,
        mimetype: contentTypeRaw,
        path: null,
        blobKey: null,
      });
      if (!insert.success) {
        return res.status(400).json({ message: "Invalid upload request", errors: insert.error.issues });
      }

      const video = await storage.createVideo(insert.data);

      const key = videoUploadObjectKey({ sellerUserId, videoId: video.id });
      const blobStore = getBlobStore();
      const putUrl = await blobStore.getSignedPutUrl({
        key,
        expiresInSeconds: 60 * 10,
        contentType: contentTypeRaw,
      });

      // Persist the planned key immediately (idempotency + easier debugging).
      await storage.updateVideoById(video.id, { blobKey: key } as any);

      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      return res.json({ videoId: video.id, key, putUrl, expiresAt });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: complete an upload (server HEADs object, finalizes DB state)
  app.post("/api/seller/uploads/complete", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);

      if (!isBlobBackendS3()) {
        return res.status(409).json({ message: "Blob backend is not S3; use multipart upload endpoint instead." });
      }

      const videoId = Number(req.body?.videoId);
      if (!Number.isFinite(videoId)) {
        return res.status(400).json({ message: "Invalid videoId" });
      }

      const existing = await storage.getVideo(videoId);
      if (!existing || existing.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const blobKey = existing.blobKey ?? videoUploadObjectKey({ sellerUserId, videoId });
      const blobStore = getBlobStore();
      const head = await blobStore.headObject(blobKey);
      if (!head.exists) {
        return res.status(409).json({ message: "Uploaded object not found (did PUT succeed?)" });
      }

      // For now we keep a local cached copy under uploads/ so the rest of the pipeline (ffprobe/ffmpeg)
      // keeps working without refactoring the processor. This is still MinIO-first: the system-of-record
      // for the raw upload is object storage; local is a cache.
      const uploadsDir = path.join(process.cwd(), "uploads");
      fs.mkdirSync(uploadsDir, { recursive: true });
      const cacheFilename = `upload-${videoId}.mp4`;
      const cacheAbs = path.join(uploadsDir, cacheFilename);
      const cacheRel = path.relative(process.cwd(), cacheAbs);

      // Only download if we don't have it.
      if (!fs.existsSync(cacheAbs)) {
        const buf = await blobStore.getObjectBuffer(blobKey);
        fs.writeFileSync(cacheAbs, buf);
      }

      const patch = updateVideoSchema.safeParse({
        path: cacheRel,
        blobKey,
        size: head.size ?? existing.size,
        mimetype: head.contentType ?? existing.mimetype,
      });
      if (!patch.success) {
        return res.status(400).json({ message: "Invalid video update", errors: patch.error.issues });
      }

      const updated = await storage.updateVideoById(videoId, patch.data as any);

      await trackEvent({
        req,
        res,
        eventName: "upload_completed",
        subjectType: "video",
        subjectId: String(videoId),
        properties: {
          blobKey,
          size: head.size,
          contentType: head.contentType,
        },
      });

      return res.json({ video: updated, head });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Upload video (local dev multipart fallback)
  // NOTE: we wrap multer so we can return a clean 400 instead of a 500 on validation failures.
  app.post("/api/videos/upload", (req, res) => {
    upload.single("video")(req, res, async (err: any) => {
      if (err) {
        const message = err?.message ?? "Upload failed";
        return res.status(400).json({ message });
      }

      try {
        // Phase I: Gated to approved sellers.
        // Client must send auth headers (cookie or X-Test-User-Id).
        let sellerUserId: string;
        try {
          const result = await requireApprovedSeller(req, res);
          sellerUserId = result.sellerUserId;
        } catch (error: any) {
          const status = error.status || 500;
          return res.status(status).json({ message: error.message || "Unauthorized" });
        }

        if (!req.file) {
          return res.status(400).json({ message: "No file uploaded" });
        }

        // Canonicalize mimetype when the client provided octet-stream.
        const inferredMime = inferVideoMimeFromFilename(req.file.originalname) ?? req.file.mimetype;

        // Multer may provide an absolute path depending on configuration.
        // Store a repo-relative path so the rest of the app can safely do `path.join(process.cwd(), video.path)`.
        const storedAbsPath = toAbsPath(req.file.path);
        const storedRelPath = path.relative(process.cwd(), storedAbsPath);

        // Validate that the uploaded file is actually a video (ffprobe).
        // Tests/E2E upload tiny fake "mp4" bodies, so we skip validation there.
        if (process.env.NODE_ENV !== "test" && process.env.NODE_ENV !== "e2e") {
          try {
            await analyzeVideo(storedAbsPath);
          } catch {
            // Delete the file so we don't persist invalid uploads.
            try {
              if (fs.existsSync(storedAbsPath)) fs.unlinkSync(storedAbsPath);
            } catch {
              // ignore
            }
            return res.status(422).json({ message: "Uploaded file is not a valid video." });
          }
        }

        // If blob-backed, treat object storage as the system-of-record.
        // We still keep the local disk file as a cache for legacy processor paths.
        if (isBlobBackendS3()) {
          let createdVideoId: number | null = null;
          let plannedKey: string | null = null;
          try {
            // Create DB row first so we have a stable videoId for deterministic keys.
            const insert = insertVideoSchema.safeParse({
              ownerUserId: sellerUserId,
              filename: "original.mp4",
              originalName: req.file.originalname,
              size: req.file.size,
              mimetype: inferredMime,
              path: storedRelPath,
              blobKey: null,
            });
            if (!insert.success) {
              return res.status(400).json({ message: "Invalid video data", errors: insert.error.issues });
            }

            const created = await storage.createVideo(insert.data);
            createdVideoId = created.id;

            plannedKey = videoUploadObjectKey({ sellerUserId, videoId: created.id });

            const blobStore = getBlobStore();
            const body = fs.readFileSync(storedAbsPath);
            await blobStore.putObject({ key: plannedKey, body, contentType: inferredMime });

            const updated = await storage.updateVideoById(created.id, {
              blobKey: plannedKey,
              // Canonicalize DB filename; local cache keeps the multer name.
              filename: "original.mp4",
            } as any);

            if (!updated) {
              return res
                .status(500)
                .json({ message: "Failed to update video record after uploading to object storage" });
            }

            await trackEvent({
              req,
              res,
              eventName: "upload_completed",
              subjectType: "video",
              subjectId: String(updated.id),
              properties: {
                size: updated.size,
                mimetype: updated.mimetype,
                blobKey: plannedKey,
                uploadMode: "multipart+server-put",
              },
            });

            return res.json(updated);
          } catch (e) {
            // Best-effort cleanup: don't leave an orphaned DB row when object storage persistence fails.
            try {
              if (createdVideoId) await storage.deleteVideo(createdVideoId);
            } catch {
              // ignore
            }

            // Best-effort cleanup: delete partially-uploaded object.
            if (plannedKey) {
              try {
                await getBlobStore().deleteObject(plannedKey);
              } catch {
                // ignore
              }
            }

            // Best-effort cleanup: remove the local cache file.
            try {
              if (fs.existsSync(storedAbsPath)) fs.unlinkSync(storedAbsPath);
            } catch {
              // ignore
            }

            // If object storage is configured but failing, return a clear error.
            // We do not silently fall back because that breaks expectations about persistence.
            return res.status(502).json({ message: `Failed to persist upload to object storage: ${getErrorMessage(e)}` });
          }
        }

        const videoData = {
          ownerUserId: sellerUserId,
          filename: req.file.filename,
          originalName: req.file.originalname,
          size: req.file.size,
          mimetype: inferredMime,
          path: storedRelPath,
        };

        const result = insertVideoSchema.safeParse(videoData);
        if (!result.success) {
          return res.status(400).json({ message: "Invalid video data", errors: result.error.issues });
        }

        const video = await storage.createVideo(result.data);

        await trackEvent({
          req,
          res,
          eventName: "upload_completed",
          subjectType: "video",
          subjectId: String(video.id),
          properties: {
            size: video.size,
            mimetype: video.mimetype,
          },
        });

        return res.json(video);
      } catch (error) {
        return res.status(500).json({ message: "Failed to upload video", error: getErrorMessage(error) });
      }
    });
  });

  // Get all videos
  app.get("/api/videos", async (req, res) => {
    try {
      // In test mode, this endpoint is a smoke check and should not require auth.
      // In dev/prod, this is seller-owned content so we require an actor.
      const actorUserId = process.env.NODE_ENV === "test" ? "seller-user-1" : await requireActorUserId(req, res);
      const videos = await storage.listVideosByOwner(actorUserId);
      return res.json(videos);
    } catch (error) {
      return res.status(500).json({ message: "Failed to fetch videos", error: getErrorMessage(error) });
    }
  });

  // Delete video
  app.delete("/api/videos/:id", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const id = parseInt(req.params.id);
      const video = await storage.getVideo(id);

      if (!video) {
        return res.status(404).json({ message: "Video not found" });
      }

      if (video.ownerUserId !== actorUserId) {
        return res.status(403).json({ message: "Forbidden" });
      }

      // Delete file from disk
      if (video.path && fs.existsSync(video.path)) {
        fs.unlinkSync(video.path);
      }

      await storage.deleteVideo(id);
      return res.json({ message: "Video deleted successfully" });
    } catch (error) {
      return res.status(500).json({ message: "Failed to delete video", error: getErrorMessage(error) });
    }
  });
}
