import type { Request, Response } from "express";

import { requireActorUserId } from "./actor";
import { storage } from "../storage";

/**
 * Require an approved seller.
 *
 * - Uses the same actor resolution rules as `requireActorUserId` (SuperTokens session,
 *   or DEV_AUTH_BYPASS / test headers).
 * - Ensures the user exists in our DB and has sellerStatus=approved.
 */
export async function requireApprovedSeller(req: Request, res: Response): Promise<{ sellerUserId: string }> {
  const actorUserId = await requireActorUserId(req, res);
  const user = await storage.getUserBySuperTokensId(actorUserId);

  if (!user) {
    throw Object.assign(new Error("Unauthorized"), { status: 401 });
  }

  if (user.role !== "seller" && user.role !== "admin") {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  if (user.sellerStatus !== "approved") {
    throw Object.assign(new Error("Seller not approved"), { status: 403 });
  }

  return { sellerUserId: actorUserId };
}
