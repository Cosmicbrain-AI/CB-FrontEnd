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
    const testUserId = req.header("x-test-user-id");
    if (!testUserId) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }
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
