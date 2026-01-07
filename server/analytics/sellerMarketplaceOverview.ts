import type { DatasetListing, RobotSpec } from "@shared/marketplace";

import { getDb } from "../db";
import { listings, orders } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { subDays, format } from "date-fns";
import { listAnalyticsEvents } from "../observability/analyticsStore";
import { ROBOTS } from "../marketplace/robots";

export type SellerMarketplaceOverview = {
  sellerUserId: string;
  listings: DatasetListing[];
  robots: RobotSpec[];
  totals: {
    views: number;
    previewOpens: number;
    checkoutStarts: number;
    purchases: number;
    revenueCents: number;
    previewRate: number; // previews/views
    checkoutRate: number; // checkouts/previews
    purchaseRate: number; // purchases/checkouts
  };
  last30Days: {
    date: string;
    views: number;
    previewOpens: number;
    checkoutStarts: number;
    purchases: number;
    revenueCents: number;
  }[];
  topListings: {
    listingId: string;
    title: string;
    qcTier: string;
    views: number;
    purchases: number;
    revenueCents: number;
  }[];
  payouts: {
    availableCents: number;
    pendingCents: number;
    paidCents: number;
    nextPayoutDate: string;
  };
};

function safeRate(n: number, d: number) {
  if (d <= 0) return 0;
  return n / d;
}

export async function getSellerMarketplaceOverview(sellerUserId: string): Promise<SellerMarketplaceOverview> {
  // We support DB-backed listings (preferred) and fall back to the mock listings
  // if DB is not configured.
  const hasDb = process.env.STORAGE_BACKEND === "db" && !!process.env.DATABASE_URL;

  const sellerListings: DatasetListing[] = [];

  let listingIdsForAnalytics: string[] = [];
  if (hasDb) {
    const db = getDb();
    const rows = await db
      .select()
      .from(listings)
      .where(eq(listings.sellerUserId, sellerUserId));

    for (const r of rows) {
      sellerListings.push({
        id: r.publicId,
        title: r.title,
        subtitle: r.subtitle,
        description: r.description,
        sellerUserId: r.sellerUserId,
        sellerName: r.sellerUserId,
        priceCents: r.priceCents,
        currency: "USD",
        rating: 0,
        totalDownloads: 0,
        totalPurchases: 0,
        totalViews: 0,
        updatedAt: r.updatedAt.toISOString(),
        qcTier: (r.qcTier as any) ?? "Unverified",
        robotsSupported: (r.robotsSupported as any) ?? [],
        tags: (r.tags as any) ?? [],
        skills: (r.skills as any) ?? [],
        thumbnailKey: r.thumbnailKey,
        datasetVersion: r.datasetVersion,
        status: r.status as "draft" | "published" | "unlisted",
      });
    }
    listingIdsForAnalytics = rows.map((r) => r.publicId);
  } else {
    // Legacy mock fallback.
    const { LISTINGS } = await import("../marketplace/mockMarketplace");
    const listingsForSeller = LISTINGS.filter((l) => l.sellerUserId === sellerUserId);
    sellerListings.push(...listingsForSeller);
    listingIdsForAnalytics = listingsForSeller.map((l) => l.id);
  }

  // Initialize 30-day buckets.
  const dayMap = new Map<
    string,
    { views: number; previewOpens: number; checkoutStarts: number; purchases: number; revenueCents: number }
  >();
  for (let i = 0; i < 30; i++) {
    const d = subDays(new Date(), 29 - i);
    const key = format(d, "yyyy-MM-dd");
    dayMap.set(key, { views: 0, previewOpens: 0, checkoutStarts: 0, purchases: 0, revenueCents: 0 });
  }

  // Aggregate analytics events for these listings.
  if (listingIdsForAnalytics.length) {
    const events = await listAnalyticsEvents({
      subjectType: "listing",
      subjectIds: listingIdsForAnalytics,
      since: subDays(new Date(), 29),
      eventNames: ["listing_view", "preview_open", "checkout_started", "purchase_completed", "download_started"],
      limit: 5000,
    });

    for (const e of events) {
      const day = format(e.occurredAt, "yyyy-MM-dd");
      const bucket = dayMap.get(day);
      if (!bucket) continue;

      if (e.eventName === "listing_view") bucket.views += 1;
      if (e.eventName === "preview_open") bucket.previewOpens += 1;
      if (e.eventName === "checkout_started") bucket.checkoutStarts += 1;
      if (e.eventName === "purchase_completed") bucket.purchases += 1;
    }
  }

  // Add revenue/purchases from orders table if DB is enabled.
  if (hasDb && listingIdsForAnalytics.length) {
    const db = getDb();
    const listingRows = await db
      .select({ id: listings.id, publicId: listings.publicId })
      .from(listings)
      .where(inArray(listings.publicId, listingIdsForAnalytics));
    const idMap = new Map(listingRows.map((r) => [r.id, r.publicId] as const));

    if (listingRows.length) {
      const orderRows = await db
        .select()
        .from(orders)
        .where(inArray(orders.listingId, listingRows.map((r) => r.id)));

      for (const o of orderRows) {
        if (o.status !== "paid") continue;
        const publicId = idMap.get(o.listingId);
        if (!publicId) continue;

        const day = format(o.createdAt, "yyyy-MM-dd");
        const bucket = dayMap.get(day);
        if (!bucket) continue;
        bucket.revenueCents += o.amountCents;
      }
    }
  }

  const last30Days = Array.from(dayMap.entries())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, v]) => ({ date, ...v }));

  const totals = last30Days.reduce(
    (acc, d) => {
      acc.views += d.views;
      acc.previewOpens += d.previewOpens;
      acc.checkoutStarts += d.checkoutStarts;
      acc.purchases += d.purchases;
      acc.revenueCents += d.revenueCents;
      return acc;
    },
    { views: 0, previewOpens: 0, checkoutStarts: 0, purchases: 0, revenueCents: 0 },
  );

  const topListings = sellerListings
    .map((l) => ({
      listingId: l.id,
      title: l.title,
      qcTier: l.qcTier,
      views: totals.views,
      purchases: totals.purchases,
      revenueCents: totals.revenueCents,
    }))
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 5);

  const availableCents = Math.round(totals.revenueCents * 0.55);
  const pendingCents = Math.round(totals.revenueCents * 0.25);
  const paidCents = Math.max(0, totals.revenueCents - availableCents - pendingCents);
  const nextPayoutDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();

  return {
    sellerUserId,
    listings: sellerListings,
    robots: ROBOTS,
    totals: {
      ...totals,
      previewRate: safeRate(totals.previewOpens, totals.views),
      checkoutRate: safeRate(totals.checkoutStarts, totals.previewOpens),
      purchaseRate: safeRate(totals.purchases, totals.checkoutStarts),
    },
    last30Days,
    topListings,
    payouts: { availableCents, pendingCents, paidCents, nextPayoutDate },
  };
}
