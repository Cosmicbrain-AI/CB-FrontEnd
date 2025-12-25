import type { DatasetListing, RobotSpec } from "@shared/marketplace";

import { LISTINGS, ROBOTS, getListingAnalytics } from "../marketplace/mockMarketplace";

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

export function getSellerMarketplaceOverview(sellerUserId: string): SellerMarketplaceOverview {
  const listings = LISTINGS.filter((l) => l.sellerUserId === sellerUserId);

  // Aggregate 30-day timeseries across seller listings.
  const dayMap = new Map<
    string,
    {
      views: number;
      previewOpens: number;
      checkoutStarts: number;
      purchases: number;
      revenueCents: number;
    }
  >();

  for (const listing of listings) {
    const analytics = getListingAnalytics(listing.id);
    if (!analytics) continue;
    for (const day of analytics.last30Days) {
      const existing = dayMap.get(day.date) ?? {
        views: 0,
        previewOpens: 0,
        checkoutStarts: 0,
        purchases: 0,
        revenueCents: 0,
      };
      existing.views += day.views;
      existing.previewOpens += day.previewOpens;
      existing.checkoutStarts += day.checkoutStarts;
      existing.purchases += day.purchases;
      existing.revenueCents += day.revenueCents;
      dayMap.set(day.date, existing);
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

  const topListings = listings
    .map((l) => {
      const analytics = getListingAnalytics(l.id);
      const listingTotals = analytics?.last30Days.reduce(
        (acc, d) => {
          acc.views += d.views;
          acc.purchases += d.purchases;
          acc.revenueCents += d.revenueCents;
          return acc;
        },
        { views: 0, purchases: 0, revenueCents: 0 },
      ) ?? { views: 0, purchases: 0, revenueCents: 0 };

      return {
        listingId: l.id,
        title: l.title,
        qcTier: l.qcTier,
        views: listingTotals.views,
        purchases: listingTotals.purchases,
        revenueCents: listingTotals.revenueCents,
      };
    })
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 5);

  // Placeholder payout numbers.
  const availableCents = Math.round(totals.revenueCents * 0.55);
  const pendingCents = Math.round(totals.revenueCents * 0.25);
  const paidCents = Math.max(0, totals.revenueCents - availableCents - pendingCents);
  const nextPayoutDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();

  return {
    sellerUserId,
    listings,
    robots: ROBOTS,
    totals: {
      ...totals,
      previewRate: safeRate(totals.previewOpens, totals.views),
      checkoutRate: safeRate(totals.checkoutStarts, totals.previewOpens),
      purchaseRate: safeRate(totals.purchases, totals.checkoutStarts),
    },
    last30Days,
    topListings,
    payouts: {
      availableCents,
      pendingCents,
      paidCents,
      nextPayoutDate,
    },
  };
}

