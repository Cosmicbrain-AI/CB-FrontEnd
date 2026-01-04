import type { Express } from "express";
import fs from "fs";
import path from "path";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { requireActorUserId } from "../../auth/actor";
import { trackEvent } from "../../observability/analytics";
import { makeEntitlementId, makeOrderId } from "../../marketplace/publicIds";
import { getBlobStore } from "../../blobstore";
import { slugifyForFilename } from "@shared/taxonomy";
import { isBlobBackendS3 } from "../utils/blobBackend";

/**
 * Commerce APIs: checkout, orders, entitlements and downloads.
 */
export function registerCommerceRoutes(app: Express) {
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
        // eslint-disable-next-line no-await-in-loop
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
}
