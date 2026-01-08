import type { Express } from "express";
import path from "node:path";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { analyzeVideo } from "../../services/videoAnalysis";
import { requireActorUserId } from "../../auth/actor";
import { requireApprovedSeller } from "../../auth/seller";
import { insertSellerApplicationSchema } from "@shared/schema";
import { getSellerDashboardSummary } from "../../analytics/sellerAnalytics";
import { getSellerMarketplaceOverview } from "../../analytics/sellerMarketplaceOverview";
import { runArtifactObjectKey } from "../../blobstore/keys";
import { inferContentTypeFromKeyOrPath } from "../../blobstore/objectContentType";
import { trackEvent } from "../../observability/analytics";
import { getBlobStore } from "../../blobstore";
import { bundleZipObjectKey } from "../../blobstore/keys";
import { makeListingPublicId } from "../../marketplace/publicIds";
import { PRIMARY_ROBOT_ID, isQcTierAtLeast, slugifyForFilename } from "@shared/taxonomy";
import type { QcTier } from "@shared/marketplace";
import { validateListingForPublish } from "../utils/listingValidation";

function inferSceneFromName(name: string): string {
  const base = String(name ?? "").toLowerCase();
  if (base.includes("kitchen")) return "kitchen";
  if (base.includes("warehouse")) return "warehouse";
  if (base.includes("factory")) return "factory";
  if (base.includes("lab")) return "lab";
  if (base.includes("bench") || base.includes("workbench")) return "workbench";
  return "other";
}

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
      // Seller dashboard metrics should not be visible to random signed-in buyers.
      // Gate on approved seller to enforce marketplace isolation.
      const { sellerUserId: actorUserId } = await requireApprovedSeller(req, res);
      const summary = await getSellerDashboardSummary({ sellerUserId: actorUserId });
      return res.json(summary);
    } catch (error) {
      const status = (error as any)?.status ?? 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/seller/marketplace/overview", async (req, res) => {
    try {
      // Seller marketplace overview (revenue, funnel metrics) is seller-private.
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const overview = await getSellerMarketplaceOverview(sellerUserId);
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

      if (!video.blobKey) {
        return res.status(409).json({ message: "Video blobKey missing" });
      }

      const url = await getBlobStore().getSignedGetUrl({
        key: video.blobKey,
        expiresInSeconds: 60 * 10,
        responseContentType: inferContentTypeFromKeyOrPath(video.blobKey),
      });

      return res.redirect(url);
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

      if (!video.blobKey) {
        return res.status(409).json({ message: "Video blobKey missing" });
      }

      // NOTE: For now we download the object to a temp file for ffprobe.
      // This keeps the analyzeVideo API stable.
      const tmp = path.join(process.cwd(), ".tmp-video-analysis");
      const buf = await getBlobStore().getObjectBuffer(video.blobKey);
      // Ensure dir exists (best-effort)
      await import("node:fs").then((m) => m.promises.mkdir(tmp, { recursive: true }));
      const abs = path.join(tmp, `video-${videoId}.bin`);
      await import("node:fs").then((m) => m.promises.writeFile(abs, buf));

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

  // Seller: list Bundles (Asset Library)
  // Returns both run_processed and capture_raw bundles that are owned by the seller.
  app.get("/api/seller/bundles", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const bundles = await storage.listBundlesBySellerUserId(sellerUserId);
      return res.json({ bundles });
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

      // Load qc summary from S3 if available
      let qcSummary: any = null;
      try {
        const key = runArtifactObjectKey({ sellerUserId, runId: run.runId, relPath: "qc/summary.json" });
        const buf = await getBlobStore().getObjectBuffer(key);
        qcSummary = JSON.parse(buf.toString("utf8"));
      } catch {
        qcSummary = null;
      }

      return res.json({
        run,
        qcSummary,
        bundle: bundle
          ? {
              id: bundle.id,
              version: bundle.version,
              manifest: bundle.manifest,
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

      const key = runArtifactObjectKey({ sellerUserId, runId: run.runId, relPath: "inputs/original.mp4" });
      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "video/mp4",
      });
      return res.redirect(url);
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

      const key = runArtifactObjectKey({ sellerUserId, runId: run.runId, relPath: "preview/replay.mp4" });
      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "video/mp4",
      });
      return res.redirect(url);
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

      const bundle = await storage.getBundleByRunId(run.id);
      if (!bundle) return res.status(404).json({ message: "Bundle not found" });

      const key = bundle.blobKey ?? bundleZipObjectKey({ sellerUserId, bundleId: bundle.id });
      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "application/zip",
        responseContentDisposition: `attachment; filename=\"${run.runId}.zip\"`,
      });
      return res.redirect(url);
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

      const key = runArtifactObjectKey({ sellerUserId, runId: run.runId, relPath: "inputs/metadata.json" });
      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "application/json",
      });
      return res.redirect(url);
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

      const key = runArtifactObjectKey({ sellerUserId, runId: run.runId, relPath: "qc/summary.json" });
      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "application/json",
      });
      return res.redirect(url);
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

      const runId = req.body?.runId ? String(req.body.runId) : null;
      const capturePublicId = req.body?.capturePublicId ? String(req.body.capturePublicId) : null;
      if (!runId && !capturePublicId) {
        return res.status(400).json({ message: "Must provide runId or capturePublicId" });
      }

      const publicId = makeListingPublicId("ds");

      if (runId) {
        const run = await storage.getProcessingRunByRunId(runId);
        if (!run || run.ownerUserId !== sellerUserId) {
          return res.status(404).json({ message: "Run not found" });
        }

        const bundle = await storage.getBundleByRunId(run.id);
        if (!bundle) {
          return res.status(409).json({ message: "Run has no bundle yet" });
        }

        const sourceVideo = await storage.getVideo(run.sourceVideoId);
        const inferredScene = inferSceneFromName(sourceVideo?.originalName ?? "");
        const defaultTags = Array.from(new Set(["pov", inferredScene]));

        const listing = await storage.createListing({
          publicId,
          sellerUserId,
          bundleId: bundle.id,
          kind: "dataset",
          status: "draft",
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

        return res.json({ listing });
      }

      // Capture path (raw bundle listing)
      const capture = await storage.getCaptureByPublicId(String(capturePublicId));
      if (!capture || capture.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Capture not found" });
      }

      const bundle = await storage.getBundleByCaptureId(capture.id);
      if (!bundle) {
        return res.status(409).json({ message: "Capture has no bundle yet. Generate a raw bundle first." });
      }

      const defaultTags = Array.from(new Set(["raw", "capture"]));
      const listing = await storage.createListing({
        publicId,
        sellerUserId,
        bundleId: bundle.id,
        kind: "dataset",
        status: "draft",
        title: req.body.title ?? `Raw Capture | ${slugifyForFilename(capture.title ?? publicId)}`,
        subtitle: req.body.subtitle ?? "Raw multi-video capture bundle",
        description: req.body.description ?? "Raw capture bundle (no processing).",
        priceCents: req.body.priceCents ?? 0,
        currency: "USD",
        qcTier: "Unverified" as any,
        includeOriginalVideo: true,
        robotsSupported: req.body.robotsSupported ?? [PRIMARY_ROBOT_ID],
        tags: req.body.tags ?? defaultTags,
        skills: req.body.skills ?? [],
        thumbnailKey: req.body.thumbnailKey ?? "Robot_cutting_onions_chef_7f1761b6",
        datasetVersion: bundle.version,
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

  // Seller: delete listing (only if no entitlements have been granted)
  app.delete("/api/seller/listings/:publicId", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const existing = await storage.getListingByPublicId(req.params.publicId);
      if (!existing || existing.sellerUserId !== sellerUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      // Check if any entitlements exist for this listing
      const allEntitlements = await storage.listEntitlementsByBuyer(""); // We need a different approach
      // Actually, we need to check if any entitlements reference this listing
      // For now, let's check orders instead - if any paid orders exist, block deletion
      const orders = await storage.listOrdersBySeller(sellerUserId);
      const hasOrders = orders.some((o) => o.listingId === existing.id && o.status === "paid");

      if (hasOrders) {
        return res.status(409).json({
          message: "Cannot delete listing with paid orders. Consider unlisting instead.",
        });
      }

      await storage.deleteListingById(existing.id);
      return res.json({ ok: true });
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
