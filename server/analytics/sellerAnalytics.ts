import { subDays, format } from "date-fns";

import { listAnalyticsEvents } from "../observability/analyticsStore";

export type SellerDashboardSummary = {
  uploadsCompleted: number;
  jobsCreated: number;
  sellerApplied: number;
  sellerApproved: number;
  last30Days: {
    date: string; // YYYY-MM-DD
    uploadsCompleted: number;
    jobsCreated: number;
  }[];
};

export async function getSellerDashboardSummary(input: {
  sellerUserId: string;
}): Promise<SellerDashboardSummary> {
  const since = subDays(new Date(), 29);

  const events = await listAnalyticsEvents({
    actorUserId: input.sellerUserId,
    since,
    eventNames: ["upload_completed", "job_created", "seller_applied", "seller_approved"],
    limit: 5000,
  });

  const byDay = new Map<string, { uploadsCompleted: number; jobsCreated: number }>();
  for (let i = 0; i < 30; i++) {
    const d = subDays(new Date(), 29 - i);
    const key = format(d, "yyyy-MM-dd");
    byDay.set(key, { uploadsCompleted: 0, jobsCreated: 0 });
  }

  let uploadsCompleted = 0;
  let jobsCreated = 0;
  let sellerApplied = 0;
  let sellerApproved = 0;

  for (const e of events) {
    const day = format(e.occurredAt, "yyyy-MM-dd");
    const bucket = byDay.get(day);

    if (e.eventName === "upload_completed") {
      uploadsCompleted++;
      if (bucket) bucket.uploadsCompleted++;
    }
    if (e.eventName === "job_created") {
      jobsCreated++;
      if (bucket) bucket.jobsCreated++;
    }
    if (e.eventName === "seller_applied") sellerApplied++;
    if (e.eventName === "seller_approved") sellerApproved++;
  }

  return {
    uploadsCompleted,
    jobsCreated,
    sellerApplied,
    sellerApproved,
    last30Days: Array.from(byDay.entries()).map(([date, v]) => ({ date, ...v })),
  };
}

