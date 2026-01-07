import type { Express } from "express";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { trackEvent } from "../../observability/analytics";
import { listAnalyticsEvents } from "../../observability/analyticsStore";
import { ROBOTS as CANONICAL_ROBOTS } from "../../marketplace/robots";
import { getBlobStore } from "../../blobstore";
import { runArtifactObjectKey } from "../../blobstore/keys";
import {
  getBundleManifestForListing,
  getDatasetListingByPublicId,
  listPublishedDatasetListings,
} from "../../marketplace/dbMarketplace";
import { getEpisodesForListing } from "../../marketplace/episodes";
import { isKnownCaptureViewTag } from "@shared/taxonomy";

export function registerMarketplaceRoutes(app: Express) {
  // Marketplace listing browse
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
      const requestedViewTagRaw = req.query.viewTag;
      const requestedViewTag =
        typeof requestedViewTagRaw === "string" && requestedViewTagRaw.trim()
          ? requestedViewTagRaw.trim()
          : null;

      const listing = await storage.getListingByPublicId(req.params.listingId);
      if (!listing) return res.status(404).json({ message: "Not found" });
      const bundle = await storage.getBundle(listing.bundleId);
      if (!bundle) return res.status(404).json({ message: "Not found" });

      // Capture raw listing: redirect to the seller raw video stream (best-effort).
      if ((bundle as any).sourceType === "capture_raw") {
        // For Phase I, we don't store a dedicated preview artifact for capture bundles.
        // We redirect to the first available capture video (POV preferred).
        if (!(bundle as any).captureId) return res.status(404).json({ message: "Not found" });
        const capture = await storage.getCaptureById((bundle as any).captureId);
        if (!capture) return res.status(404).json({ message: "Not found" });
        const cvs = await storage.listCaptureVideos(capture.id);
        const preferredByView =
          requestedViewTag && isKnownCaptureViewTag(requestedViewTag)
            ? cvs.find((v) => v.viewTag === requestedViewTag) ?? null
            : null;
        const preferred = preferredByView ?? cvs.find((v) => v.viewTag === "pov") ?? cvs[0] ?? null;
        if (!preferred) return res.status(404).json({ message: "No videos" });

        const video = await storage.getVideo(preferred.videoId);
        if (!video?.blobKey) return res.status(404).json({ message: "Video missing" });
        const url = await getBlobStore().getSignedGetUrl({
          key: video.blobKey,
          expiresInSeconds: 60 * 10,
          responseContentType: "video/mp4",
        });
        return res.redirect(url);
      }

      // Processed run listing (existing)
      if (!bundle.runId) return res.status(404).json({ message: "Not found" });
      const run = await storage.getProcessingRun(bundle.runId);
      if (!run) return res.status(404).json({ message: "Not found" });

      const key = runArtifactObjectKey({ sellerUserId: run.ownerUserId, runId: run.runId, relPath: "preview/replay.mp4" });

      const url = await getBlobStore().getSignedGetUrl({
        key,
        expiresInSeconds: 60 * 10,
        responseContentType: "video/mp4",
      });
      return res.redirect(url);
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
}
