import { and, desc, eq, gte, inArray } from "drizzle-orm";

import type { InsertAnalyticsEvent } from "@shared/schema";
import { analyticsEvents } from "@shared/schema";
import { getDb } from "../db";

export type StoredAnalyticsEvent = InsertAnalyticsEvent & {
  id: string;
  occurredAt: Date;
};

export async function storeAnalyticsEvent(event: InsertAnalyticsEvent): Promise<void> {
  const db = getDb();
  await db.insert(analyticsEvents).values(event);
}

export async function listAnalyticsEvents(input: {
  actorUserId?: string;
  subjectType?: string;
  subjectIds?: string[];
  since?: Date;
  eventNames?: string[];
  limit?: number;
}): Promise<StoredAnalyticsEvent[]> {
  const limit = input.limit ?? 1000;

  const db = getDb();

  const whereClauses = [] as any[];
  if (input.actorUserId) whereClauses.push(eq(analyticsEvents.actorUserId, input.actorUserId));
  if (input.subjectType) whereClauses.push(eq(analyticsEvents.subjectType, input.subjectType));
  if (input.since) whereClauses.push(gte(analyticsEvents.occurredAt, input.since));
  if (input.eventNames?.length) {
    whereClauses.push(inArray(analyticsEvents.eventName, input.eventNames));
  }
  if (input.subjectIds?.length) {
    whereClauses.push(inArray(analyticsEvents.subjectId, input.subjectIds));
  }

  const rows = await db
    .select()
    .from(analyticsEvents)
    .where(whereClauses.length ? and(...whereClauses) : undefined)
    .orderBy(desc(analyticsEvents.occurredAt))
    .limit(limit);

  return rows.map((r) => {
    const properties = r.properties as InsertAnalyticsEvent["properties"];
    return {
      id: String(r.id),
      occurredAt: r.occurredAt,
      eventName: r.eventName,
      actorUserId: r.actorUserId,
      actorRole: r.actorRole,
      sessionId: r.sessionId,
      requestId: r.requestId,
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      ipHash: r.ipHash,
      userAgent: r.userAgent,
      properties,
    };
  });
}
