import type { Express } from "express";
import fs from "fs";
import path from "path";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { analyzeVideo } from "../../services/videoAnalysis";
import { requireActorUserId } from "../../auth/actor";
import { requireApprovedSeller } from "../../auth/seller";
import { insertSellerApplicationSchema } from "@shared/schema";
import { getSellerDashboardSummary } from "../../analytics/sellerAnalytics";
import { getSellerMarketplaceOverview } from "../../analytics/sellerMarketplaceOverview";
import { sendVideoFile } from "../utils/videoStreaming";
import { trackEvent } from "../../observability/analytics";
import { getBlobStoreEnv } from "../../blobstore/env";
import { getBlobStore } from "../../blobstore";
import { bundleZipObjectKey } from "../../blobstore/keys";
import { generateBundleZip } from "../../marketplace/bundler";
import { makeListingPublicId } from "../../marketplace/publicIds";
import { PRIMARY_ROBOT_ID, isQcTierAtLeast, slugifyForFilename } from "@shared/taxonomy";
import type { QcTier } from "@shared/marketplace";
import { validateListingForPublish } from "../utils/listingValidation";

export function registerSellerRoutes(app: Express) {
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
        properties: { userId: actorUserId },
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
      const overview = await getSellerMarketplaceOverview(actorUserId);
      return res.json(overview);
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
        return res
          .status(409)
          .json({ message: "Video is stored in object storage; direct streaming is not available yet." });
      }

      const abs = path.join(process.cwd(), video.path);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ message: "File not found" });
      }

      return sendVideoFile(req as any, res as any, abs);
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

      return sendVideoFile(req as any, res as any, abs);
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
}
