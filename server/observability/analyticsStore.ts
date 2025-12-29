import { randomUUID } from "crypto";
import { and, desc, eq, gte, inArray } from "drizzle-orm";

import type { InsertAnalyticsEvent } from "@shared/schema";
import { analyticsEvents } from "@shared/schema";
import { getDb } from "../db";

export type StoredAnalyticsEvent = InsertAnalyticsEvent & {
  id: string;
  occurredAt: Date;
};

const MAX_IN_MEMORY_EVENTS = 5000;
const inMemoryEvents: StoredAnalyticsEvent[] = [];

function pushInMemory(event: InsertAnalyticsEvent): StoredAnalyticsEvent {
  const stored: StoredAnalyticsEvent = {
    id: randomUUID(),
    occurredAt: new Date(),
    ...event,
  };

  inMemoryEvents.push(stored);
  if (inMemoryEvents.length > MAX_IN_MEMORY_EVENTS) {
    inMemoryEvents.splice(0, inMemoryEvents.length - MAX_IN_MEMORY_EVENTS);
  }
  return stored;
}

export async function storeAnalyticsEvent(event: InsertAnalyticsEvent): Promise<void> {
  if (process.env.STORAGE_BACKEND === "db") {
    const db = getDb();
    await db.insert(analyticsEvents).values(event);
    return;
  }

  pushInMemory(event);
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

  if (process.env.STORAGE_BACKEND === "db") {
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

  let events = inMemoryEvents;
  if (input.actorUserId) events = events.filter((e) => e.actorUserId === input.actorUserId);
  if (input.subjectType) events = events.filter((e) => e.subjectType === input.subjectType);
  if (input.subjectIds?.length) {
    const set = new Set(input.subjectIds);
    events = events.filter((e) => (e.subjectId ? set.has(e.subjectId) : false));
  }
  if (input.since) events = events.filter((e) => e.occurredAt >= input.since!);
  if (input.eventNames?.length) {
    const set = new Set(input.eventNames);
    events = events.filter((e) => set.has(e.eventName));
  }

  return events.slice(-limit).reverse();
}
