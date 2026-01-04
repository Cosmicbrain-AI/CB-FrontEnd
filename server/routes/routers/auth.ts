import type { Express } from "express";
import express from "express";
import Session from "supertokens-node/recipe/session";

import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { isSuperTokensEnabled } from "../../auth/supertokens";
import { maybeBootstrapAdmin } from "../../auth/adminBootstrap";
import { trackEvent } from "../../observability/analytics";

export function registerAuthRoutes(app: Express) {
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
  app.get("/api/auth/me", async (req, res) => {
    if (!isSuperTokensEnabled()) {
      // DEV_AUTH_BYPASS: treat X-Test headers as identity so the UI can work without SuperTokens.
      if (process.env.DEV_AUTH_BYPASS === "true") {
        try {
          const userId = req.header("x-test-user-id") ?? null;
          if (!userId) return res.status(401).json({ message: "Unauthorized" });
          const role = (req.header("x-test-user-role") as any) ?? "buyer";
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
    await maybeBootstrapAdmin(req, res);

    const session = await Session.getSession(req, res, { sessionRequired: false });
    if (!session) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Best-effort user upsert so marketplace can attach roles and seller status.
    const userId = session.getUserId();
    const existing = await storage.getUserBySuperTokensId(userId);
    const user =
      existing ??
      (await storage.upsertUserBySuperTokensId({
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
}
