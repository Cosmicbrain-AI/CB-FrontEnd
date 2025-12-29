import SuperTokens from "supertokens-node";
import type { Request, Response } from "express";
import Session from "supertokens-node/recipe/session";

import { storage } from "../storage";
import { isSuperTokensEnabled } from "./supertokens";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function getAdminAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAIL_ALLOWLIST ?? "";
  const emails = raw
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)
    .map(normalizeEmail);
  return new Set(emails);
}

/**
 * Opportunistic admin bootstrap.
 *
 * If a signed-in user has an email on `ADMIN_EMAIL_ALLOWLIST`, we upsert them
 * as role=admin in our DB. This avoids requiring a separate seeding tool for MVP.
 */
export async function maybeBootstrapAdmin(req: Request, res: Response): Promise<void> {
  if (!isSuperTokensEnabled()) return;

  const allowlist = getAdminAllowlist();
  if (allowlist.size === 0) return;

  const session = await Session.getSession(req, res, { sessionRequired: false });
  if (!session) return;

  const userId = session.getUserId();
  const stUser = await SuperTokens.getUser(userId);
  const email = stUser?.emails?.[0] ?? null;
  if (!email) return;

  if (!allowlist.has(normalizeEmail(email))) return;

  await storage.upsertUserBySuperTokensId({
    supertokensUserId: userId,
    email,
    role: "admin",
    sellerStatus: "approved", // admins can act as sellers for internal demos
  });
}

