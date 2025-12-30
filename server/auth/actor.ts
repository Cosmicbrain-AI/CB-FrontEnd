import type { Request, Response } from "express";
import Session from "supertokens-node/recipe/session";

import { isSuperTokensEnabled } from "./supertokens";

/**
 * Returns the acting SuperTokens userId.
 *
 * - In normal runtime with SuperTokens enabled: requires a valid session.
 * - In unit tests (NODE_ENV=test): accepts `X-Test-User-Id` to avoid
 *   requiring SuperTokens Core.
 */
export async function requireActorUserId(req: Request, res: Response): Promise<string> {
  if (isSuperTokensEnabled()) {
    const session = await Session.getSession(req, res, { sessionRequired: true });
    return session.getUserId();
  }

  // Dev-only escape hatch for UI development BEFORE SuperTokens web auth is wired.
  // This must be explicitly enabled.
  if (process.env.DEV_AUTH_BYPASS === "true") {
    // NOTE: <video> / <img> tags do NOT let us attach custom headers.
    // To support in-portal media previews in DEV_AUTH_BYPASS mode we also
    // accept the same values via query params.
    const queryFirst = (v: unknown): string | null => {
      if (typeof v === "string" && v) return v;
      if (Array.isArray(v) && typeof v[0] === "string" && v[0]) return v[0];
      return null;
    };

    const testUserId =
      req.header("x-test-user-id") ??
      queryFirst((req.query as any)["x-test-user-id"]) ??
      queryFirst((req.query as any)["x_test_user_id"]) ??
      queryFirst((req.query as any)["devUserId"]) ??
      null;

    const testRole =
      req.header("x-test-user-role") ??
      queryFirst((req.query as any)["x-test-user-role"]) ??
      queryFirst((req.query as any)["x_test_user_role"]) ??
      queryFirst((req.query as any)["devRole"]) ??
      null;
    if (!testUserId) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }

    // Ensure a user row exists so downstream seller/marketplace code can resolve role/status.
    // We treat x-test-user-role as the app-level role.
    // (This is dev-only; real auth uses SuperTokens sessions.)
    const role = (testRole as any) ?? "buyer";
    await (await import("../storage")).storage.upsertUserBySuperTokensId({
      supertokensUserId: testUserId,
      role,
      sellerStatus: role === "seller" || role === "admin" ? "approved" : "unapproved",
      minPublishQcTier: "Unverified",
    });
    return testUserId;
  }

  if (process.env.NODE_ENV === "test") {
    const testUserId = req.header("x-test-user-id");
    if (!testUserId) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }
    return testUserId;
  }

  throw Object.assign(
    new Error("SuperTokens is not enabled (configure SUPERTOKENS_CONNECTION_URI)"),
    { status: 501 },
  );
}
