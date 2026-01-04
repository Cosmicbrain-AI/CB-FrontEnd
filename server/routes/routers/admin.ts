import type { Express } from "express";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { requireAdminActor } from "../../auth/admin";
import { trackEvent } from "../../observability/analytics";
import type { QcTier } from "@shared/marketplace";

/**
 * Admin APIs (Phase I).
 */
export function registerAdminRoutes(app: Express) {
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
}
