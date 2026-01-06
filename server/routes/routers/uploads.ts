import type { Express } from "express";
import multer from "multer";
import { Readable, Transform } from "node:stream";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { getBlobStore } from "../../blobstore";
import { videoUploadObjectKey } from "../../blobstore/keys";
import { insertVideoSchema, updateVideoSchema } from "@shared/schema";
import { requireActorUserId } from "../../auth/actor";
import { requireApprovedSeller } from "../../auth/seller";
import { trackEvent } from "../../observability/analytics";

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

function inferVideoMimeFromFilename(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".avi")) return "video/x-msvideo";
  if (lower.endsWith(".m4v")) return "video/mp4";
  return null;
}

/**
 * Upload APIs.
 *
 * Note: we currently support two modes:
 * - local dev multipart upload (POST /api/videos/upload)
 * - MinIO/S3 direct browser PUT presign flow (POST /api/seller/uploads/presign|complete)
 */
export async function registerUploadsRoutes(app: Express): Promise<void> {
  // Phase I+: we never write uploads to local disk.
  // For older clients that cannot do direct-to-S3 presigned PUT,
  // we accept multipart upload into memory and immediately upload to S3.
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (_req, file, cb) => {
      const allowedMimes = [
        "video/mp4",
        "video/avi",
        "video/quicktime",
        "video/x-msvideo",
        "application/octet-stream",
      ];
      const inferred = inferVideoMimeFromFilename(file.originalname);
      if (allowedMimes.includes(file.mimetype) && (file.mimetype !== "application/octet-stream" || inferred)) {
        cb(null, true);
      } else {
        cb(new Error("Invalid file type. Only MP4, AVI, and MOV files are allowed."));
      }
    },
  });

  const importPresignedGetSchema = (reqBody: any) => {
    const urlsRaw = reqBody?.urls ?? reqBody?.url;
    const urls = Array.isArray(urlsRaw) ? urlsRaw : urlsRaw ? [urlsRaw] : [];
    return {
      urls: urls.map((u) => String(u)).filter(Boolean),
      originalName: reqBody?.originalName ? String(reqBody.originalName) : null,
      contentType: reqBody?.contentType ? String(reqBody.contentType) : null,
    };
  };

  function byteLimitTransform(limitBytes: number, onLimitExceeded: () => void): Transform {
    let seen = 0;
    return new Transform({
      transform(chunk, _enc, cb) {
        seen += Buffer.byteLength(chunk);
        if (seen > limitBytes) {
          try {
            onLimitExceeded();
          } catch {
            // ignore
          }
          cb(new Error(`File too large (max ${(limitBytes / 1024 / 1024).toFixed(0)}MB)`));
          return;
        }
        cb(null, chunk);
      },
    });
  }

  // Seller: presign an upload to S3/MinIO (direct browser PUT)
  app.post("/api/seller/uploads/presign", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);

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

  /**
   * Seller: import a video from a presigned GET URL (PR0030).
   *
   * This is the inverse of our direct-to-S3 PUT flow:
   * - seller provides a time-limited URL (e.g. S3 presigned GET)
   * - server streams bytes into our canonical blobstore key
   * - server creates/updates the `videos` DB row
   */
  app.post("/api/seller/uploads/import/presigned-get", async (req, res) => {
    const blobStore = getBlobStore();
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const parsed = importPresignedGetSchema(req.body ?? {});
      if (!parsed.urls.length) return res.status(400).json({ message: "Missing url(s)" });
      if (parsed.urls.length > 10) return res.status(400).json({ message: "Too many URLs (max 10)" });

      const results: any[] = [];
      for (const urlStr of parsed.urls) {
        let createdVideoId: number | null = null;
        let plannedKey: string | null = null;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 60_000);

        try {
          const u = new URL(urlStr);
          if (u.protocol !== "https:" && u.protocol !== "http:") {
            throw Object.assign(new Error(`Unsupported URL protocol: ${u.protocol}`), { status: 400 });
          }

          const inferredName = decodeURIComponent(u.pathname.split("/").pop() || "imported.mp4");
          const originalName = parsed.originalName ?? inferredName;

          const inferredMime = inferVideoMimeFromFilename(originalName);
          const requestedContentType = parsed.contentType ?? inferredMime ?? "application/octet-stream";

          const insert = insertVideoSchema.safeParse({
            ownerUserId: sellerUserId,
            filename: "original.mp4",
            originalName,
            size: 0,
            mimetype: requestedContentType,
            blobKey: null,
          });
          if (!insert.success) {
            throw Object.assign(new Error("Invalid import request"), { status: 400, errors: insert.error.issues });
          }

          const created = await storage.createVideo(insert.data);
          createdVideoId = created.id;

          plannedKey = videoUploadObjectKey({ sellerUserId, videoId: created.id });
          await storage.updateVideoById(created.id, { blobKey: plannedKey } as any);

          // eslint-disable-next-line no-await-in-loop
          const upstream = await fetch(urlStr, {
            method: "GET",
            redirect: "follow",
            signal: controller.signal,
          });
          if (!upstream.ok) {
            const text = await upstream.text().catch(() => "");
            throw Object.assign(new Error(`Upstream download failed: ${upstream.status} ${text || upstream.statusText}`), {
              status: 502,
            });
          }
          if (!upstream.body) {
            throw Object.assign(new Error("Upstream response missing body"), { status: 502 });
          }

          const lenHeader = upstream.headers.get("content-length");
          const len = lenHeader ? Number(lenHeader) : NaN;
          if (Number.isFinite(len) && len > MAX_UPLOAD_BYTES) {
            throw Object.assign(new Error(`File too large (max ${(MAX_UPLOAD_BYTES / 1024 / 1024).toFixed(0)}MB)`), {
              status: 413,
            });
          }

          const upstreamContentType = upstream.headers.get("content-type") || undefined;
          const finalContentType = upstreamContentType || requestedContentType;

          const upstreamNodeStream = Readable.fromWeb(upstream.body as any);
          const limited = byteLimitTransform(MAX_UPLOAD_BYTES, () => controller.abort());
          const body = upstreamNodeStream.pipe(limited);

          await blobStore.putObject({ key: plannedKey, body, contentType: finalContentType });

          const head = await blobStore.headObject(plannedKey);
          const patch = updateVideoSchema.safeParse({
            blobKey: plannedKey,
            size: head.size ?? 0,
            mimetype: head.contentType ?? finalContentType,
          });
          if (!patch.success) {
            throw Object.assign(new Error("Invalid video update"), { status: 400, errors: patch.error.issues });
          }
          const updated = await storage.updateVideoById(created.id, patch.data as any);

          await trackEvent({
            req,
            res,
            eventName: "upload_completed",
            subjectType: "video",
            subjectId: String(created.id),
            properties: {
              blobKey: plannedKey,
              size: head.size,
              contentType: head.contentType,
              uploadMode: "import-presigned-get",
              sourceUrlHost: new URL(urlStr).host,
            },
          });

          results.push({ ok: true, video: updated ?? created });
        } catch (e: any) {
          const status = e?.status ?? 500;

          // Best-effort cleanup: delete DB row and any partially-uploaded object.
          try {
            if (createdVideoId) await storage.deleteVideo(createdVideoId);
          } catch {
            // ignore
          }
          if (plannedKey) {
            try {
              await blobStore.deleteObject(plannedKey);
            } catch {
              // ignore
            }
          }

          results.push({ ok: false, url: urlStr, status, message: getErrorMessage(e) });
        } finally {
          clearTimeout(timeout);
        }
      }

      // If single URL, preserve ergonomic response.
      if (results.length === 1) {
        const r = results[0];
        if (!r.ok) return res.status(r.status ?? 500).json({ message: r.message, url: r.url });
        return res.json({ video: r.video });
      }
      return res.json({ results });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: complete an upload (server HEADs object, finalizes DB state)
  app.post("/api/seller/uploads/complete", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);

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

      const patch = updateVideoSchema.safeParse({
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
            blobKey: null,
          });
          if (!insert.success) {
            return res.status(400).json({ message: "Invalid video data", errors: insert.error.issues });
          }

          const created = await storage.createVideo(insert.data);
          createdVideoId = created.id;

          plannedKey = videoUploadObjectKey({ sellerUserId, videoId: created.id });
          await getBlobStore().putObject({
            key: plannedKey,
            body: req.file.buffer,
            contentType: inferredMime,
          });

          const updated = await storage.updateVideoById(created.id, {
            blobKey: plannedKey,
            filename: "original.mp4",
          } as any);
          if (!updated) {
            return res.status(500).json({ message: "Failed to finalize video record" });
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

          return res.status(502).json({ message: `Failed to persist upload to object storage: ${getErrorMessage(e)}` });
        }
      } catch (error) {
        return res.status(500).json({ message: "Failed to upload video", error: getErrorMessage(error) });
      }
    });
  });

  // Get all videos
  app.get("/api/videos", async (req, res) => {
    try {
      // Seller-owned content: always require an actor.
      const actorUserId = await requireActorUserId(req, res);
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

      // Delete object from S3/MinIO (best-effort). Note: deletion policy may change (pre-sale only).
      if (video.blobKey) {
        try {
          await getBlobStore().deleteObject(video.blobKey);
        } catch {
          // ignore
        }
      }

      await storage.deleteVideo(id);
      return res.json({ message: "Video deleted successfully" });
    } catch (error) {
      return res.status(500).json({ message: "Failed to delete video", error: getErrorMessage(error) });
    }
  });
}
