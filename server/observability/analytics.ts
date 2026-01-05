import type { Request, Response } from "express";
import { createHash } from "crypto";
import type { InsertAnalyticsEvent } from "@shared/schema";
import { storeAnalyticsEvent } from "./analyticsStore";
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

  // Dev fallback: if we don't have a SuperTokens session, use the explicit headers.
  // This is only safe when the server has enabled DEV_AUTH_BYPASS.
  if (
    request &&
    !actorUserId &&
    process.env.DEV_AUTH_BYPASS === "true"
  ) {
    const headerUserId = request.header("x-test-user-id");
    const headerRole = request.header("x-test-user-role");
    if (headerUserId) {
      actorUserId = headerUserId;
      actorRole = headerRole ?? "anonymous";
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

  await storeAnalyticsEvent(event);
}
