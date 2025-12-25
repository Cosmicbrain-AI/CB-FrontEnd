import type { Request, Response } from "express";
import { createHash, randomUUID } from "crypto";
import type { InsertAnalyticsEvent } from "@shared/schema";
import { analyticsEvents } from "@shared/schema";
import { getDb } from "../db";
import { isSuperTokensEnabled } from "../auth/supertokens";
import Session from "supertokens-node/recipe/session";

export type TrackEventInput = Omit<
  InsertAnalyticsEvent,
  "requestId" | "ipHash" | "userAgent" | "actorUserId" | "actorRole" | "sessionId"
> & {
  req?: Request;
  res?: Response;
};

function hashIp(ip: string | undefined) {
  if (!ip) return null;
  const secret = process.env.ANALYTICS_IP_HASH_SECRET ?? "dev";
  return createHash("sha256").update(secret + ":" + ip).digest("hex");
}

/**
 * Track a domain event.
 *
 * - In `STORAGE_BACKEND=db`, persists to Postgres (analytics_events table).
 * - Otherwise logs to console (dev/test).
 */
export async function trackEvent(input: TrackEventInput) {
  const request = input.req;
  const response = input.res;

  let actorUserId: string | null = null;
  let actorRole: string | null = null;
  let sessionId: string | null = null;

  if (request && response && isSuperTokensEnabled()) {
    const session = await Session.getSession(request, response, { sessionRequired: false }).catch(
      () => undefined,
    );
    if (session) {
      actorUserId = session.getUserId();
      // we don't have roles wired yet; default buyer.
      actorRole = "buyer";
      sessionId = session.getHandle();
    }
  }

  const event: InsertAnalyticsEvent = {
    eventName: input.eventName,
    actorUserId,
    actorRole,
    sessionId,
    requestId: request?.requestId ?? null,
    subjectType: input.subjectType ?? null,
    subjectId: input.subjectId ?? null,
    ipHash: request ? hashIp(request.ip) : null,
    userAgent: request?.header("user-agent") ?? null,
    properties: input.properties ?? null,
  };

  if (process.env.STORAGE_BACKEND === "db") {
    const db = getDb();
    await db.insert(analyticsEvents).values(event);
  } else {
    // Dev/test sink
    console.info("[analytics]", JSON.stringify({ id: randomUUID(), ...event }));
  }
}
