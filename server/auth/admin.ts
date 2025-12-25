import type { Request, Response } from "express";
import Session from "supertokens-node/recipe/session";

import { storage } from "../storage";
import { isSuperTokensEnabled } from "./supertokens";

/**
 * Require an admin actor.
 *
 * - In normal runtime with SuperTokens enabled: requires a valid session and `users.role=admin`.
 * - In unit tests (NODE_ENV=test): accepts `X-Test-User-Id` and `X-Test-User-Role=admin`.
 */
export async function requireAdminActor(req: Request, res: Response): Promise<{ userId: string }> {
  if (isSuperTokensEnabled()) {
    const session = await Session.getSession(req, res, { sessionRequired: true });
    const supertokensUserId = session.getUserId();

    const user = await storage.getUserBySuperTokensId(supertokensUserId);
    if (!user || user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }

    return { userId: supertokensUserId };
  }

  // Dev-only escape hatch for UI development BEFORE SuperTokens web auth is wired.
  // This must be explicitly enabled.
  if (process.env.DEV_AUTH_BYPASS === "true") {
    const testUserId = req.header("x-test-user-id");
    const testRole = req.header("x-test-user-role");
    if (!testUserId) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }
    if (testRole !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    return { userId: testUserId };
  }

  if (process.env.NODE_ENV === "test") {
    const testUserId = req.header("x-test-user-id");
    const testRole = req.header("x-test-user-role");
    if (!testUserId) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }
    if (testRole !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    return { userId: testUserId };
  }

  throw Object.assign(
    new Error("SuperTokens is not enabled (configure SUPERTOKENS_CONNECTION_URI)"),
    { status: 501 },
  );
}
