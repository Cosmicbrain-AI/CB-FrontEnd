import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { getErrorMessage } from "./errors";
import multer from "multer";
import path from "path";
import fs from "fs";
import {
  insertProcessingJobSchema,
  insertSellerApplicationSchema,
  insertVideoSchema,
} from "@shared/schema";
import Session from "supertokens-node/recipe/session";
import { isSuperTokensEnabled } from "./auth/supertokens";
import { trackEvent } from "./observability/analytics";
import { requireActorUserId } from "./auth/actor";
import { requireAdminActor } from "./auth/admin";
import { getSellerDashboardSummary } from "./analytics/sellerAnalytics";
import { getSellerMarketplaceOverview } from "./analytics/sellerMarketplaceOverview";
import {
  LISTINGS,
  ROBOTS,
  getBundleManifest,
  getEpisodes,
  getListingAnalytics,
  getListingById,
} from "./marketplace/mockMarketplace";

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

const upload = multer({ 
  storage: storage_config,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['video/mp4', 'video/avi', 'video/quicktime', 'video/x-msvideo'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only MP4, AVI, and MOV files are allowed.'));
    }
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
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
      return res.json(null);
    }

    const session = await Session.getSession(_req, res, { sessionRequired: false });
    if (!session) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Best-effort user upsert so marketplace can attach roles and seller status.
    const userId = session.getUserId();
    const user = await storage.upsertUserBySuperTokensId({
      supertokensUserId: userId,
      role: "buyer",
      sellerStatus: "unapproved",
    });

    return res.json({
      userId: user.supertokensUserId,
      role: user.role,
      sellerStatus: user.sellerStatus,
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

  app.get("/api/seller/marketplace/overview", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const overview = getSellerMarketplaceOverview(actorUserId);
      return res.json(overview);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Marketplace (stub, Phase I design iteration)
  app.get("/api/marketplace/listings", async (_req, res) => {
    return res.json({ listings: LISTINGS, robots: ROBOTS });
  });

  app.get("/api/marketplace/listings/:listingId", async (req, res) => {
    const listing = getListingById(req.params.listingId);
    if (!listing) return res.status(404).json({ message: "Not found" });
    return res.json({ listing });
  });

  app.get("/api/marketplace/listings/:listingId/bundle", async (req, res) => {
    const bundle = getBundleManifest(req.params.listingId);
    if (!bundle) return res.status(404).json({ message: "Not found" });
    return res.json({ bundle });
  });

  app.get("/api/marketplace/listings/:listingId/episodes", async (req, res) => {
    const episodes = getEpisodes(req.params.listingId);
    if (!episodes) return res.status(404).json({ message: "Not found" });
    return res.json({ episodes, robots: ROBOTS });
  });

  app.get("/api/marketplace/listings/:listingId/analytics", async (req, res) => {
    const analytics = getListingAnalytics(req.params.listingId);
    if (!analytics) return res.status(404).json({ message: "Not found" });
    return res.json({ analytics });
  });
  
  // Upload video
  app.post("/api/videos/upload", upload.single("video"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const videoData = {
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        path: req.file.path,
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

  // Get all videos
  app.get("/api/videos", async (req, res) => {
    try {
      const videos = await storage.getAllVideos();
      res.json(videos);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch videos", error: getErrorMessage(error) });
    }
  });

  // Delete video
  app.delete("/api/videos/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const video = await storage.getVideo(id);
      
      if (!video) {
        return res.status(404).json({ message: "Video not found" });
      }

      // Delete file from disk
      if (fs.existsSync(video.path)) {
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
      const jobData = {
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
      setTimeout(async () => {
        await simulateSyntheticProcessing(job.id);
      }, 1000);

      res.json(job);
    } catch (error) {
      res.status(500).json({ message: "Failed to create synthetic job", error: getErrorMessage(error) });
    }
  });

  // Create processing job (VLA conversion)
  app.post("/api/jobs/vla", async (req, res) => {
    try {
      const jobData = {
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
      const jobs = await storage.getAllProcessingJobs();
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
    
    for (const progress of intervals) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing"
      });

      if (progress === 100) {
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
    
    for (const progress of intervals) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing"
      });

      if (progress === 100) {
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
