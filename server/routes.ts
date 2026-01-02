import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { getErrorMessage } from "./errors";
import multer from "multer";
import path from "path";
import fs from "fs";
import { getBlobStore } from "./blobstore";
import { bundleZipObjectKey, videoUploadObjectKey } from "./blobstore/keys";
import { getBlobStoreEnv } from "./blobstore/env";
import {
  insertProcessingJobSchema,
  insertSellerApplicationSchema,
  insertVideoSchema,
  updateVideoSchema,
} from "@shared/schema";
import Session from "supertokens-node/recipe/session";
import { isSuperTokensEnabled } from "./auth/supertokens";
import { trackEvent } from "./observability/analytics";
import { requireActorUserId } from "./auth/actor";
import { requireAdminActor } from "./auth/admin";
import { requireApprovedSeller } from "./auth/seller";
import { getSellerDashboardSummary } from "./analytics/sellerAnalytics";
import { getSellerMarketplaceOverview } from "./analytics/sellerMarketplaceOverview";
import { ROBOTS as CANONICAL_ROBOTS } from "./marketplace/robots";
import { ensureMarketplaceSeeded } from "./marketplace/seed";
import {
  getBundleManifestForListing,
  getDatasetListingByPublicId,
  listPublishedDatasetListings,
} from "./marketplace/dbMarketplace";
import { getEpisodesForListing } from "./marketplace/episodes";
import { listAnalyticsEvents } from "./observability/analyticsStore";
import { maybeBootstrapAdmin } from "./auth/adminBootstrap";
import { nanoid } from "nanoid";
import { generateBundleZip } from "./marketplace/bundler";
import { makeEntitlementId, makeListingPublicId, makeOrderId } from "./marketplace/publicIds";
import { runProcessor } from "./services/processor";
import { analyzeVideo } from "./services/videoAnalysis";
import {
  CAPTURE_VIEWS,
  PRIMARY_ROBOT_ID,
  SCENES,
  SKILL_TAG_IDS,
  isKnownCaptureViewTag,
  isKnownSceneTag,
  isKnownSkillId,
  isQcTierAtLeast,
  slugifyForFilename,
} from "@shared/taxonomy";
import type { QcTier } from "@shared/marketplace";

function isBlobBackendS3(): boolean {
  return getBlobStoreEnv().backend === "s3";
}

// NOTE: object key helpers live in server/blobstore/keys.ts

function validateListingForPublish(input: {
  title: string;
  description: string;
  robotsSupported: unknown;
  tags: unknown;
  skills: unknown;
}): { ok: true } | { ok: false; message: string } {
  const title = String(input.title ?? "").trim();
  if (title.length < 8) return { ok: false, message: "Title must be at least 8 characters." };
  if (title.toLowerCase().startsWith("dataset ")) {
    return { ok: false, message: "Title is too generic. Please provide a descriptive title." };
  }
  if (title.startsWith("G1 | Dataset |")) {
    return { ok: false, message: "Title is still the auto-generated default. Please rename it to something descriptive." };
  }

  const description = String(input.description ?? "").trim();
  if (description.length < 30) return { ok: false, message: "Description must be at least 30 characters." };

  const robots = Array.isArray(input.robotsSupported) ? (input.robotsSupported as any[]) : [];
  const robotIds = robots.map((r) => String(r)).filter(Boolean);
  if (robotIds.length < 1) return { ok: false, message: "Select at least one supported robot." };
  if (!robotIds.includes(PRIMARY_ROBOT_ID)) {
    return { ok: false, message: `Phase I requires including the primary robot: ${PRIMARY_ROBOT_ID}.` };
  }

  const tags = Array.isArray(input.tags) ? (input.tags as any[]) : [];
  const tagStrings = tags.map((t) => String(t)).filter(Boolean);
  const hasView = tagStrings.some((t) => isKnownCaptureViewTag(t));
  if (!hasView) {
    return {
      ok: false,
      message: `Select a capture view tag (${CAPTURE_VIEWS.join(", ")}).`,
    };
  }
  const hasScene = tagStrings.some((t) => isKnownSceneTag(t));
  if (!hasScene) {
    return {
      ok: false,
      message: `Select a scene tag (${SCENES.join(", ")}).`,
    };
  }

  const skills = Array.isArray(input.skills) ? (input.skills as any[]) : [];
  const skillIds = skills.map((s) => String(s)).filter(Boolean);
  if (skillIds.length < 1) return { ok: false, message: "Select at least one skill tag." };
  const unknownSkill = skillIds.find((id) => !isKnownSkillId(id));
  if (unknownSkill) {
    return {
      ok: false,
      message: `Unknown skill tag: ${unknownSkill}. Allowed: ${SKILL_TAG_IDS.join(", ")}`,
    };
  }

  return { ok: true };
}

function guessVideoContentTypeFromPath(p: string): string {
  const ext = path.extname(p).toLowerCase();
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".avi") return "video/x-msvideo";
  return "application/octet-stream";
}

function sendVideoFile(req: express.Request, res: express.Response, absPath: string) {
  // Basic Range support for <video> seeking.
  // This is important for Chrome/Safari playback stability.
  const stat = fs.statSync(absPath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", guessVideoContentTypeFromPath(absPath));

  if (!range) {
    res.setHeader("Content-Length", fileSize);
    return fs.createReadStream(absPath).pipe(res);
  }

  const match = /^bytes=(\d+)-(\d+)?$/.exec(range);
  if (!match) {
    res.status(416);
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.end();
  }

  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : fileSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
    res.status(416);
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.end();
  }

  res.status(206);
  res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
  res.setHeader("Content-Length", end - start + 1);

  return fs.createReadStream(absPath, { start, end }).pipe(res);
}

// Configure multer for file uploads
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage_config = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

function toAbsPath(maybeAbs: string): string {
  return path.isAbsolute(maybeAbs) ? maybeAbs : path.join(process.cwd(), maybeAbs);
}

function inferVideoMimeFromFilename(filename: string): string | null {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".avi") return "video/x-msvideo";
  if (ext === ".m4v") return "video/mp4";
  return null;
}

const upload = multer({ 
  storage: storage_config,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500MB limit
  },
  fileFilter: (req, file, cb) => {
    // NOTE: Some clients (curl, some reverse proxies) send application/octet-stream.
    // We accept by mimetype OR by file extension and later (non-test) validate via ffprobe.
    const allowedMimes = ['video/mp4', 'video/avi', 'video/quicktime', 'video/x-msvideo', 'application/octet-stream'];
    const inferred = inferVideoMimeFromFilename(file.originalname);

    if (allowedMimes.includes(file.mimetype) && (file.mimetype !== "application/octet-stream" || inferred)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only MP4, AVI, and MOV files are allowed.'));
    }
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
  await ensureMarketplaceSeeded();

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

  // Health (used by smoke tests and hosting readiness checks)
  app.get("/api/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Client-side error reporting (helps debug "blank screen" issues)
  // This is intentionally best-effort: it must never block or crash the API.
  app.post("/api/observability/client-error", express.json(), async (req, res) => {
    try {
      const payload = req.body as {
        message?: string;
        stack?: string;
        href?: string;
        userAgent?: string;
        ts?: string;
      };

      const safe = {
        message: String(payload?.message ?? ""),
        href: String(payload?.href ?? ""),
        userAgent: String(payload?.userAgent ?? ""),
        ts: String(payload?.ts ?? new Date().toISOString()),
      };

      console.error("[client-error]", safe.message, safe.href);
      if (payload?.stack) {
        console.error(payload.stack);
      }

      await trackEvent({
        req,
        res,
        eventName: "client_error",
        subjectType: "client",
        subjectId: safe.href,
        properties: safe,
      });

      return res.json({ ok: true });
    } catch {
      return res.status(200).json({ ok: false });
    }
  });

  // Auth identity endpoint (works with SuperTokens sessions)
  // If SuperTokens is not configured, it returns null.
  app.get("/api/auth/me", async (_req, res) => {
    if (!isSuperTokensEnabled()) {
      // DEV_AUTH_BYPASS: treat X-Test headers as identity so the UI can work without SuperTokens.
      if (process.env.DEV_AUTH_BYPASS === "true") {
        try {
          const userId = _req.header("x-test-user-id") ?? null;
          if (!userId) return res.status(401).json({ message: "Unauthorized" });
          const role = (_req.header("x-test-user-role") as any) ?? "buyer";
          const user = await storage.upsertUserBySuperTokensId({
            supertokensUserId: userId,
            role,
            sellerStatus: role === "seller" || role === "admin" ? "approved" : "unapproved",
          });
          return res.json({
            userId: user.supertokensUserId,
            role: user.role,
            sellerStatus: user.sellerStatus,
            minPublishQcTier: (user as any).minPublishQcTier ?? "Unverified",
            email: user.email,
          });
        } catch (error) {
          return res.status(500).json({ message: getErrorMessage(error) });
        }
      }

      return res.json(null);
    }

    // Allow an allowlisted email to become an admin automatically.
    // This is MVP-only convenience for investor demos.
    await maybeBootstrapAdmin(_req, res);

    const session = await Session.getSession(_req, res, { sessionRequired: false });
    if (!session) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Best-effort user upsert so marketplace can attach roles and seller status.
    const userId = session.getUserId();
    const existing = await storage.getUserBySuperTokensId(userId);
    const user = existing ?? (await storage.upsertUserBySuperTokensId({
      supertokensUserId: userId,
      role: "buyer",
      sellerStatus: "unapproved",
    }));

    return res.json({
      userId: user.supertokensUserId,
      role: user.role,
      sellerStatus: user.sellerStatus,
      minPublishQcTier: (user as any).minPublishQcTier ?? "Unverified",
      email: user.email,
    });
  });

  // Seller application (Phase I)
  app.post("/api/seller/apply", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);

      const parsed = insertSellerApplicationSchema.safeParse({
        userId: actorUserId,
        companyName: req.body.companyName,
        website: req.body.website,
        notes: req.body.notes,
      });

      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid application", errors: parsed.error.issues });
      }

      const application = await storage.createSellerApplication(parsed.data);

      await trackEvent({
        req,
        res,
        eventName: "seller_applied",
        subjectType: "seller_application",
        subjectId: String(application.id),
        properties: {
          userId: actorUserId,
        },
      });

      return res.json(application);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/seller/application", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const application = await storage.getSellerApplicationByUserId(actorUserId);
      if (!application) {
        return res.status(404).json({ message: "Not found" });
      }
      return res.json(application);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Admin: list seller applications
  app.get("/api/admin/seller-applications", async (req, res) => {
    try {
      await requireAdminActor(req, res);
      const applications = await storage.listSellerApplications();
      return res.json(applications);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Admin: set a seller's publish policy (minimum QC tier)
  app.post("/api/admin/sellers/:sellerUserId/publish-policy", async (req, res) => {
    try {
      await requireAdminActor(req, res);
      const sellerUserId = String(req.params.sellerUserId ?? "");
      if (!sellerUserId) return res.status(400).json({ message: "Invalid seller id" });

      const minQcTierRaw = String(req.body?.minPublishQcTier ?? "");
      const minPublishQcTier: QcTier = minQcTierRaw === "Validated" ? "Validated" : "Unverified";

      const updatedUser = await storage.updateUserAuthorizationBySuperTokensId({
        supertokensUserId: sellerUserId,
        minPublishQcTier,
      });

      await trackEvent({
        req,
        res,
        eventName: "seller_publish_policy_updated",
        subjectType: "seller",
        subjectId: sellerUserId,
        properties: { minPublishQcTier },
      });

      return res.json({ user: updatedUser });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Admin: approve seller application
  app.post("/api/admin/seller-applications/:id/approve", async (req, res) => {
    try {
      await requireAdminActor(req, res);
      const applicationId = parseInt(req.params.id, 10);
      if (Number.isNaN(applicationId)) {
        return res.status(400).json({ message: "Invalid id" });
      }

      const application = await storage.updateSellerApplicationStatusById({
        id: applicationId,
        status: "approved",
      });

      if (!application) {
        return res.status(404).json({ message: "Not found" });
      }

      const updatedUser = await storage.updateUserAuthorizationBySuperTokensId({
        supertokensUserId: application.userId,
        role: "seller",
        sellerStatus: "approved",
      });

      await trackEvent({
        req,
        res,
        eventName: "seller_approved",
        subjectType: "seller_application",
        subjectId: String(application.id),
        properties: { userId: application.userId },
      });

      return res.json({ application, user: updatedUser });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Admin: reject seller application
  app.post("/api/admin/seller-applications/:id/reject", async (req, res) => {
    try {
      await requireAdminActor(req, res);
      const applicationId = parseInt(req.params.id, 10);
      if (Number.isNaN(applicationId)) {
        return res.status(400).json({ message: "Invalid id" });
      }

      const application = await storage.updateSellerApplicationStatusById({
        id: applicationId,
        status: "rejected",
      });

      if (!application) {
        return res.status(404).json({ message: "Not found" });
      }

      const updatedUser = await storage.updateUserAuthorizationBySuperTokensId({
        supertokensUserId: application.userId,
        sellerStatus: "unapproved",
      });

      await trackEvent({
        req,
        res,
        eventName: "seller_rejected",
        subjectType: "seller_application",
        subjectId: String(application.id),
        properties: { userId: application.userId },
      });

      return res.json({ application, user: updatedUser });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller analytics (Phase I UI)
  app.get("/api/seller/dashboard/summary", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const summary = await getSellerDashboardSummary({ sellerUserId: actorUserId });
      return res.json(summary);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: list uploaded videos
  app.get("/api/seller/videos", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const videos = await storage.listVideosByOwner(sellerUserId);
      return res.json({ videos });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: stream an uploaded raw video (owner-only)
  app.get("/api/seller/videos/:videoId/file", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const videoId = Number(req.params.videoId);
      if (!Number.isFinite(videoId)) {
        return res.status(400).json({ message: "Invalid video id" });
      }

      const video = await storage.getVideo(videoId);
      if (!video || video.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      // Phase II: if blob-backed, we will return a signed URL instead of streaming.
      // For now, support local disk only.
      if (!video.path) {
        return res.status(409).json({ message: "Video is stored in object storage; direct streaming is not available yet." });
      }

      const abs = path.join(process.cwd(), video.path);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      return sendVideoFile(req, res, abs);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: analyze a video (ffprobe)
  // Used by the Process/Reprocess dialog to auto-suggest settings.
  app.get("/api/seller/videos/:videoId/analysis", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const videoId = Number(req.params.videoId);
      if (!Number.isFinite(videoId)) {
        return res.status(400).json({ message: "Invalid video id" });
      }

      const video = await storage.getVideo(videoId);
      if (!video || video.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      if (!video.path) {
        return res.status(409).json({ message: "Video is stored in object storage; analysis is not available yet." });
      }

      const abs = path.join(process.cwd(), video.path);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      const analysis = await analyzeVideo(abs);
      return res.json({ analysis });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/seller/marketplace/overview", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const overview = await getSellerMarketplaceOverview(actorUserId);
      return res.json(overview);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: list ProcessingRuns
  app.get("/api/seller/runs", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runs = await storage.listProcessingRunsByOwner(sellerUserId);
      return res.json({ runs });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: run details + key artifacts
  app.get("/api/seller/runs/:runId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const bundle = await storage.getBundleByRunId(run.id);

      const runRoot = path.join(process.cwd(), "runs", run.runId);
      const qcSummaryPath = path.join(runRoot, "qc", "summary.json");
      let qcSummary: any = null;
      if (fs.existsSync(qcSummaryPath)) {
        try {
          qcSummary = JSON.parse(fs.readFileSync(qcSummaryPath, "utf8"));
        } catch {
          qcSummary = null;
        }
      }

      return res.json({
        run,
        qcSummary,
        bundle: bundle
          ? {
              id: bundle.id,
              version: bundle.version,
              manifest: bundle.manifest,
              bundlePath: bundle.bundlePath,
              totalBytes: bundle.totalBytes,
            }
          : null,
      });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: stream the staged input video for a run (owner-only)
  // This lets sellers confirm what's actually bundled before creating a listing.
  app.get("/api/seller/runs/:runId/inputs/original.mp4", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const abs = path.join(process.cwd(), "runs", run.runId, "inputs", "original.mp4");
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      return sendVideoFile(req, res, abs);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: serve replay preview mp4 for a run
  app.get("/api/seller/runs/:runId/preview/replay.mp4", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const abs = path.join(process.cwd(), "runs", run.runId, "preview", "replay.mp4");
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      res.setHeader("Content-Type", "video/mp4");
      return res.sendFile(abs);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: download bundle.zip for a run (owner-only)
  app.get("/api/seller/runs/:runId/bundle.zip", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const abs = path.join(process.cwd(), "runs", run.runId, "bundle", "bundle.zip");
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      return res.download(abs, `${run.runId}.zip`);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: serve inputs/metadata.json when present
  app.get("/api/seller/runs/:runId/inputs/metadata.json", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const abs = path.join(process.cwd(), "runs", run.runId, "inputs", "metadata.json");
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      res.setHeader("Content-Type", "application/json");
      return res.sendFile(abs);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: serve QC summary.json
  app.get("/api/seller/runs/:runId/qc/summary.json", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.params.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const abs = path.join(process.cwd(), "runs", run.runId, "qc", "summary.json");
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      res.setHeader("Content-Type", "application/json");
      return res.sendFile(abs);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: list Listings
  app.get("/api/seller/listings", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const rows = await storage.listListingsBySeller(sellerUserId);
      return res.json({ listings: rows });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: get listing by publicId
  app.get("/api/seller/listings/:publicId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const listing = await storage.getListingByPublicId(req.params.publicId);
      if (!listing || listing.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }
      return res.json({ listing });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: create listing draft from a run
  app.post("/api/seller/listings", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const runId = String(req.body.runId ?? "");
      const run = await storage.getProcessingRunByRunId(runId);
      if (!run || run.ownerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Run not found" });
      }

      const bundle = await storage.getBundleByRunId(run.id);
      if (!bundle) {
        return res.status(409).json({ message: "Run has no bundle yet" });
      }

      const publicId = makeListingPublicId("ds");

      const sourceVideo = await storage.getVideo(run.sourceVideoId);

      // Minimal "smart default" tags:
      // - POV is the most common in this MVP
      // - scene is best-effort inferred from filename
      const inferredScene = (() => {
        const base = String(sourceVideo?.originalName ?? "").toLowerCase();
        if (base.includes("kitchen")) return "kitchen";
        if (base.includes("warehouse")) return "warehouse";
        if (base.includes("factory")) return "factory";
        if (base.includes("lab")) return "lab";
        if (base.includes("bench") || base.includes("workbench")) return "workbench";
        return "other";
      })();

      const defaultTags = Array.from(new Set(["pov", inferredScene]));

      const listing = await storage.createListing({
        publicId,
        sellerUserId,
        bundleId: bundle.id,
        kind: "dataset",
        status: "draft",
        // Require sellers to name things well; we will enforce on publish.
        // For drafts, still seed a helpful default derived from file name.
        title: req.body.title ?? `G1 | Dataset | ${slugifyForFilename(sourceVideo?.originalName ?? publicId)}`,
        subtitle: req.body.subtitle ?? "Video → supervision bundle",
        description: req.body.description ?? "Phase I listing draft.",
        priceCents: req.body.priceCents ?? 0,
        currency: "USD",
        qcTier: run.qcTier,
        includeOriginalVideo: req.body.includeOriginalVideo ?? true,
        robotsSupported: req.body.robotsSupported ?? [PRIMARY_ROBOT_ID],
        tags: req.body.tags ?? defaultTags,
        skills: req.body.skills ?? [],
        thumbnailKey: req.body.thumbnailKey ?? "Robot_cutting_onions_chef_7f1761b6",
        datasetVersion: bundle.version,
      });

      // Ensure the bundle manifest + zip use the final listing publicId.
      // This keeps `/api/marketplace/listings/:id/bundle` consistent.
      const regen = await generateBundleZip({
        runId: run.runId,
        listingId: listing.publicId,
        version: bundle.version,
        includeOriginalVideo: listing.includeOriginalVideo,
        sourceVideoPathOnDisk: sourceVideo?.path ?? null,
      });

      // If running with MinIO/S3 enabled, re-upload the bundle zip so downloads
      // reflect the latest listing settings (e.g., includeOriginalVideo).
      const blobEnv = getBlobStoreEnv();
      if (blobEnv.backend === "s3") {
        const blobStore = getBlobStore();
        const key = bundle.blobKey ?? bundleZipObjectKey({ sellerUserId, bundleId: bundle.id });
        const body = fs.readFileSync(regen.bundleZipPath);
        await blobStore.putObject({ key, body, contentType: "application/zip" });
        await storage.updateBundleById(bundle.id, { blobKey: key });
      }

      await storage.updateBundleById(bundle.id, {
        manifest: regen.manifest as any,
        totalBytes: regen.manifest.totalBytes,
      });

      return res.json({ listing });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: update listing
  app.patch("/api/seller/listings/:publicId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const existing = await storage.getListingByPublicId(req.params.publicId);
      if (!existing || existing.sellerUserId !== sellerUserId) return res.status(404).json({ message: "Not found" });

      const allowed: any = {};
      const fields = [
        "title",
        "subtitle",
        "description",
        "priceCents",
        "qcTier",
        "robotsSupported",
        "tags",
        "skills",
        "thumbnailKey",
        "datasetVersion",
        "status",
        "includeOriginalVideo",
      ];
      for (const f of fields) {
        if (req.body[f] !== undefined) allowed[f] = req.body[f];
      }

      const updated = await storage.updateListingById(existing.id, allowed);
      return res.json({ listing: updated });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: publish listing
  app.post("/api/seller/listings/:publicId/publish", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const existing = await storage.getListingByPublicId(req.params.publicId);
      if (!existing || existing.sellerUserId !== sellerUserId) return res.status(404).json({ message: "Not found" });

      // Enforce minimum metadata requirements (title/description/robot/tags/skills)
      const validation = validateListingForPublish({
        title: existing.title,
        description: existing.description,
        robotsSupported: existing.robotsSupported,
        tags: existing.tags,
        skills: existing.skills,
      });
      if (!validation.ok) {
        return res.status(400).json({ message: validation.message });
      }

      // Enforce per-seller publish policy.
      const seller = await storage.getUserBySuperTokensId(sellerUserId);
      const minTier: QcTier = (seller as any)?.minPublishQcTier === "Validated" ? "Validated" : "Unverified";
      const listingTier: QcTier = existing.qcTier === "Validated" ? "Validated" : "Unverified";
      if (!isQcTierAtLeast(listingTier, minTier)) {
        return res.status(403).json({
          message: `Seller policy requires QC tier >= ${minTier}. This listing is ${listingTier}.`,
        });
      }

      const updated = await storage.updateListingById(existing.id, { status: "published" } as any);
      return res.json({ listing: updated });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Seller: list orders
  app.get("/api/seller/orders", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const orders = await storage.listOrdersBySeller(sellerUserId);
      return res.json({ orders });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Buyer: start checkout (mock)
  app.post("/api/checkout/:listingPublicId", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const listing = await storage.getListingByPublicId(req.params.listingPublicId);
      if (!listing || listing.status !== "published") {
        return res.status(404).json({ message: "Listing not found" });
      }

      await trackEvent({
        req,
        res,
        eventName: "checkout_started",
        subjectType: "listing",
        subjectId: listing.publicId,
        properties: { listingId: listing.publicId },
      });

      const order = await storage.createOrder({
        orderId: makeOrderId(),
        listingId: listing.id,
        buyerUserId,
        amountCents: listing.priceCents,
        currency: "USD",
        status: "created",
      });

      return res.json({ order });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Buyer: order details
  app.get("/api/orders/:orderId", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const order = await storage.getOrderByOrderId(req.params.orderId);
      if (!order || order.buyerUserId !== buyerUserId) {
        return res.status(404).json({ message: "Order not found" });
      }
      const listing = await storage.getListingById(order.listingId);
      return res.json({ order, listing });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Buyer: mock pay
  app.post("/api/checkout/:orderId/pay", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const order = await storage.getOrderByOrderId(req.params.orderId);
      if (!order || order.buyerUserId !== buyerUserId) {
        return res.status(404).json({ message: "Order not found" });
      }
      const listing = await storage.getListingById(order.listingId);
      if (!listing) {
        return res.status(500).json({ message: "Listing missing for order" });
      }

      // Idempotent: if already paid, return existing entitlement.
      const existingEntitlements = await storage.listEntitlementsByBuyer(buyerUserId);
      const existingEnt = existingEntitlements.find((e) => e.orderId === order.id) ?? null;
      if (order.status === "paid" && existingEnt) {
        return res.json({ order, entitlement: existingEnt });
      }

      const updatedOrder = await storage.updateOrderById(order.id, { status: "paid" } as any);

      const bundle = await storage.getBundle(listing.bundleId);
      if (!bundle) {
        return res.status(500).json({ message: "Bundle missing for listing" });
      }

      const entitlement =
        existingEnt ??
        (await storage.createEntitlement({
          entitlementId: makeEntitlementId(),
          orderId: order.id,
          buyerUserId,
          listingId: listing.id,
          bundleId: bundle.id,
        }));

      await trackEvent({
        req,
        res,
        eventName: "purchase_completed",
        subjectType: "listing",
        subjectId: listing.publicId,
        properties: { listingId: listing.publicId, orderId: order.orderId },
      });

      return res.json({ order: updatedOrder, entitlement });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Buyer: purchases
  app.get("/api/me/purchases", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const entitlements = await storage.listEntitlementsByBuyer(buyerUserId);
      const enriched = [] as any[];
      for (const ent of entitlements) {
        const listing = await storage.getListingById(ent.listingId);
        enriched.push({ entitlement: ent, listing });
      }
      return res.json({ entitlements: enriched });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Buyer: download URL
  app.post("/api/entitlements/:entitlementId/signed-download", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const ent = await storage.getEntitlementByEntitlementId(req.params.entitlementId);
      if (!ent || ent.buyerUserId !== buyerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const bundle = await storage.getBundle(ent.bundleId);
      if (!bundle) return res.status(500).json({ message: "Bundle missing" });

      // If bundle is stored in object storage, return a signed GET URL.
      if (isBlobBackendS3() && bundle.blobKey) {
        const blobStore = getBlobStore();
        const listing = await storage.getListingById(ent.listingId);
        const titleSlug = listing?.title ? slugifyForFilename(listing.title) : "bundle";
        const downloadName = listing
          ? `${listing.publicId}__${titleSlug}__${listing.datasetVersion}.zip`
          : `${titleSlug}.zip`;

        const url = await blobStore.getSignedGetUrl({
          key: bundle.blobKey,
          expiresInSeconds: 60 * 10,
          responseContentType: "application/zip",
          responseContentDisposition: `attachment; filename=\"${downloadName}\"`,
        });
        return res.json({ url });
      }

      // Local dev: return a direct API download route.
      return res.json({ url: `/api/downloads/${ent.entitlementId}` });
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Entitlement-gated download.
  app.get("/api/downloads/:entitlementId", async (req, res) => {
    try {
      const buyerUserId = await requireActorUserId(req, res);
      const ent = await storage.getEntitlementByEntitlementId(req.params.entitlementId);
      if (!ent || ent.buyerUserId !== buyerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const bundle = await storage.getBundle(ent.bundleId);
      if (!bundle) return res.status(500).json({ message: "Bundle missing" });

      // Track download.
      const listing = await storage.getListingById(ent.listingId);
      if (listing) {
        await trackEvent({
          req,
          res,
          eventName: "download_started",
          subjectType: "listing",
          subjectId: listing.publicId,
          properties: { listingId: listing.publicId, entitlementId: ent.entitlementId },
        });
      }

      if (!bundle.bundlePath) {
        return res.status(409).json({ message: "Bundle is stored in object storage; use signed-download instead." });
      }

      const abs = path.join(process.cwd(), bundle.bundlePath);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      const titleSlug = listing?.title ? slugifyForFilename(listing.title) : "bundle";
      const downloadName = listing
        ? `${listing.publicId}__${titleSlug}__${listing.datasetVersion}.zip`
        : `${titleSlug}.zip`;

      return res.download(abs, downloadName);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Marketplace (stub, Phase I design iteration)
  app.get("/api/marketplace/listings", async (_req, res) => {
    const listings = await listPublishedDatasetListings();
    return res.json({ listings, robots: CANONICAL_ROBOTS });
  });

  app.get("/api/marketplace/listings/:listingId", async (req, res) => {
    const listing = await getDatasetListingByPublicId(req.params.listingId);
    if (!listing) return res.status(404).json({ message: "Not found" });

    // Best-effort view tracking. Buyer can be anonymous.
    await trackEvent({
      req,
      res,
      eventName: "listing_view",
      subjectType: "listing",
      subjectId: listing.id,
      properties: { listingId: listing.id },
    });

    return res.json({ listing });
  });

  app.get("/api/marketplace/listings/:listingId/bundle", async (req, res) => {
    const bundle = await getBundleManifestForListing(req.params.listingId);
    if (!bundle) return res.status(404).json({ message: "Not found" });
    return res.json({ bundle });
  });

  // Marketplace: serve preview video artifacts when available.
  // This powers the Buyer preview viewer.
  app.get("/api/marketplace/listings/:listingId/preview/replay.mp4", async (req, res) => {
    try {
      const listing = await storage.getListingByPublicId(req.params.listingId);
      if (!listing) return res.status(404).json({ message: "Not found" });
      const bundle = await storage.getBundle(listing.bundleId);
      if (!bundle) return res.status(404).json({ message: "Not found" });
      const run = await storage.getProcessingRun(bundle.runId);
      if (!run) return res.status(404).json({ message: "Not found" });

      const abs = path.join(process.cwd(), "runs", run.runId, "preview", "replay.mp4");
      if (!fs.existsSync(abs)) return res.status(404).json({ message: "File not found" });
      res.setHeader("Content-Type", "video/mp4");
      return res.sendFile(abs);
    } catch (error) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/marketplace/listings/:listingId/episodes", async (req, res) => {
    const listingId = String(req.params.listingId ?? "");
    const episodes = await getEpisodesForListing(listingId);
    if (!episodes) return res.status(404).json({ message: "Not found" });

    // Best-effort preview tracking (buyer can be anonymous).
    await trackEvent({
      req,
      res,
      eventName: "preview_open",
      subjectType: "listing",
      subjectId: listingId,
      properties: { listingId },
    });

    return res.json({ episodes, robots: CANONICAL_ROBOTS });
  });

  app.get("/api/marketplace/listings/:listingId/analytics", async (req, res) => {
    const listingId = req.params.listingId;

    // Minimal analytics series derived from stored analytics events.
    // Phase I: only event-based metrics (revenue comes from orders in seller overview).
    const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 30);
    const events = await listAnalyticsEvents({
      subjectType: "listing",
      subjectIds: [listingId],
      since,
      eventNames: ["listing_view", "preview_open", "checkout_started", "purchase_completed"],
      limit: 5000,
    });

    const dayMap = new Map<
      string,
      { views: number; previewOpens: number; checkoutStarts: number; purchases: number; revenueCents: number }
    >();
    for (let i = 0; i < 30; i++) {
      const d = new Date(Date.now() - 1000 * 60 * 60 * 24 * (29 - i));
      const day = d.toISOString().slice(0, 10);
      dayMap.set(day, { views: 0, previewOpens: 0, checkoutStarts: 0, purchases: 0, revenueCents: 0 });
    }

    for (const e of events) {
      const day = e.occurredAt.toISOString().slice(0, 10);
      const bucket = dayMap.get(day);
      if (!bucket) continue;
      if (e.eventName === "listing_view") bucket.views += 1;
      if (e.eventName === "preview_open") bucket.previewOpens += 1;
      if (e.eventName === "checkout_started") bucket.checkoutStarts += 1;
      if (e.eventName === "purchase_completed") bucket.purchases += 1;
    }

    const last30Days = Array.from(dayMap.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, v]) => ({ date, ...v }));

    return res.json({ analytics: { listingId, last30Days } });
  });
  
  // Upload video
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
        } catch (e) {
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
      let blobKey: string | null = null;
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
          blobKey = plannedKey;

          const blobStore = getBlobStore();
          const body = fs.readFileSync(storedAbsPath);
          await blobStore.putObject({ key: plannedKey, body, contentType: inferredMime });

          const updated = await storage.updateVideoById(created.id, {
            blobKey: plannedKey,
            // Canonicalize DB filename; local cache keeps the multer name.
            filename: "original.mp4",
          } as any);

          if (!updated) {
            return res.status(500).json({ message: "Failed to update video record after uploading to object storage" });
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

      res.json(video);
      } catch (error) {
        res.status(500).json({ message: "Failed to upload video", error: getErrorMessage(error) });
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
      res.json(videos);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch videos", error: getErrorMessage(error) });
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
      res.json({ message: "Video deleted successfully" });
    } catch (error) {
      res.status(500).json({ message: "Failed to delete video", error: getErrorMessage(error) });
    }
  });

  // Create processing job (synthetic generation)
  app.post("/api/jobs/synthetic", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const jobData = {
        ownerUserId: sellerUserId,
        videoId: req.body.videoId,
        type: "synthetic",
        status: "pending",
        progress: 0,
        parameters: req.body.parameters,
      };

      const result = insertProcessingJobSchema.safeParse(jobData);
      if (!result.success) {
        return res.status(400).json({ message: "Invalid job data", errors: result.error.issues });
      }

      const job = await storage.createProcessingJob(result.data);

      await trackEvent({
        req,
        res,
        eventName: "job_created",
        subjectType: "processing_job",
        subjectId: String(job.id),
        properties: { type: job.type, videoId: job.videoId },
      });
      
      // Start processing simulation
      // In test/e2e mode, start immediately to keep tests fast.
      const startDelayMs = process.env.NODE_ENV === "test" || process.env.NODE_ENV === "e2e" ? 0 : 1000;
      setTimeout(async () => {
        await simulateSyntheticProcessing(job.id);
      }, startDelayMs);

      res.json(job);
    } catch (error) {
      res.status(500).json({ message: "Failed to create synthetic job", error: getErrorMessage(error) });
    }
  });

  // Create processing job (VLA conversion)
  app.post("/api/jobs/vla", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const jobData = {
        ownerUserId: sellerUserId,
        videoId: req.body.videoId,
        type: "vla",
        status: "pending",
        progress: 0,
        parameters: req.body.parameters,
      };

      const result = insertProcessingJobSchema.safeParse(jobData);
      if (!result.success) {
        return res.status(400).json({ message: "Invalid job data", errors: result.error.issues });
      }

      const job = await storage.createProcessingJob(result.data);

      await trackEvent({
        req,
        res,
        eventName: "job_created",
        subjectType: "processing_job",
        subjectId: String(job.id),
        properties: { type: job.type, videoId: job.videoId },
      });
      
      // Start processing simulation
      setTimeout(async () => {
        await simulateVlaProcessing(job.id);
      }, 1000);

      res.json(job);
    } catch (error) {
      res.status(500).json({ message: "Failed to create VLA job", error: getErrorMessage(error) });
    }
  });

  // Get all processing jobs
  app.get("/api/jobs", async (req, res) => {
    try {
      const actorUserId = process.env.NODE_ENV === "test" ? "seller-user-1" : await requireActorUserId(req, res);
      const jobs = await storage.listJobsByOwner(actorUserId);
      res.json(jobs);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch jobs", error: getErrorMessage(error) });
    }
  });

  // Get synthetic variations by job ID
  app.get("/api/jobs/:id/variations", async (req, res) => {
    try {
      const jobId = parseInt(req.params.id);
      const variations = await storage.getVariationsByJobId(jobId);
      res.json(variations);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch variations", error: getErrorMessage(error) });
    }
  });

  // Get VLA outputs by job ID
  app.get("/api/jobs/:id/vla-outputs", async (req, res) => {
    try {
      const jobId = parseInt(req.params.id);
      const outputs = await storage.getVlaOutputsByJobId(jobId);
      res.json(outputs);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch VLA outputs", error: getErrorMessage(error) });
    }
  });

  // Simulate synthetic processing
  async function simulateSyntheticProcessing(jobId: number) {
    const intervals = [25, 50, 75, 100];
    const delay = process.env.NODE_ENV === "test" || process.env.NODE_ENV === "e2e" ? 10 : 2000;
    
    for (const progress of intervals) {
      await new Promise(resolve => setTimeout(resolve, delay));
      
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing"
      });

      if (progress === 100) {
        // Phase II: Use robust processor service that enforces bundle contract
        const job = await storage.getProcessingJob(jobId);
        if (job && job.ownerUserId) {
          const video = await storage.getVideo(job.videoId);
          if (video && video.path) {
            await runProcessor({
              jobId: job.id,
              sourceVideoPath: path.join(process.cwd(), video.path), // video.path is relative "uploads/..."
              ownerUserId: job.ownerUserId,
            });
          }
        }

        // Create some synthetic variations
        const variations = [
          {
            jobId,
            name: "Enhanced Lighting",
            description: "Improved lighting conditions with natural shadows",
            filename: `variation_lighting_${jobId}.mp4`,
            path: `/uploads/variation_lighting_${jobId}.mp4`,
            size: 15234567
          },
          {
            jobId,
            name: "Different Angles",
            description: "Multiple camera angles and perspectives",
            filename: `variation_angles_${jobId}.mp4`,
            path: `/uploads/variation_angles_${jobId}.mp4`,
            size: 18456789
          },
          {
            jobId,
            name: "Motion Variation",
            description: "Varied robot movement speeds and patterns",
            filename: `variation_motion_${jobId}.mp4`,
            path: `/uploads/variation_motion_${jobId}.mp4`,
            size: 16789123
          }
        ];

        for (const variation of variations) {
          await storage.createSyntheticVariation(variation);
        }
      }
    }
  }

  // Simulate VLA processing
  async function simulateVlaProcessing(jobId: number) {
    const intervals = [30, 60, 90, 100];
    const delay = process.env.NODE_ENV === "test" || process.env.NODE_ENV === "e2e" ? 10 : 2500;
    
    for (const progress of intervals) {
      await new Promise(resolve => setTimeout(resolve, delay));
      
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing"
      });

      if (progress === 100) {
        // Phase II: Use robust processor service
        const job = await storage.getProcessingJob(jobId);
        if (job && job.ownerUserId) {
          const video = await storage.getVideo(job.videoId);
          if (video && video.path) {
            await runProcessor({
              jobId: job.id,
              sourceVideoPath: path.join(process.cwd(), video.path),
              ownerUserId: job.ownerUserId,
            });
          }
        }

        // Create VLA output
        await storage.createVlaOutput({
          jobId,
          filename: `robot_demo_vla_${jobId}.tfrecord`,
          path: `/uploads/robot_demo_vla_${jobId}.tfrecord`,
          size: 130678901,
          format: "TensorFlow Dataset",
          episodes: 1247,
          actions: 8432,
          duration: "28.5 min"
        });
      }
    }
  }

  const httpServer = createServer(app);
  return httpServer;
}
