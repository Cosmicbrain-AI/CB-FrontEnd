import type { DatasetListing } from "@shared/marketplace";
import type { Listing } from "@shared/schema";
import { storage } from "../storage";
import { listAnalyticsEvents } from "../observability/analyticsStore";
import { getBundleManifest } from "./mockMarketplace";

function toDatasetListing(row: Listing, sellerName: string): DatasetListing {
  return {
    id: row.publicId,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    sellerUserId: row.sellerUserId,
    sellerName,
    priceCents: row.priceCents,
    currency: "USD",
    rating: 0,
    totalDownloads: 0,
    totalPurchases: 0,
    totalViews: 0,
    updatedAt: row.updatedAt.toISOString(),
    qcTier: row.qcTier as any,
    robotsSupported: (row.robotsSupported as any) ?? [],
    tags: (row.tags as any) ?? [],
    skills: (row.skills as any) ?? [],
    thumbnailKey: row.thumbnailKey,
    datasetVersion: row.datasetVersion,
  };
}

async function computeCounts(publicId: string) {
  const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 365);
  const events = await listAnalyticsEvents({
    subjectType: "listing",
    subjectIds: [publicId],
    since,
    eventNames: ["listing_view", "purchase_completed", "download_started"],
    limit: 5000,
  });

  let totalViews = 0;
  let totalPurchases = 0;
  let totalDownloads = 0;

  for (const e of events) {
    if (e.eventName === "listing_view") totalViews += 1;
    if (e.eventName === "purchase_completed") totalPurchases += 1;
    if (e.eventName === "download_started") totalDownloads += 1;
  }

  return { totalViews, totalPurchases, totalDownloads };
}

export async function listPublishedDatasetListings(): Promise<DatasetListing[]> {
  const rows = await storage.listPublishedListings();
  const listings = rows.filter((l) => l.kind === "dataset");
  const result: DatasetListing[] = [];
  for (const row of listings) {
    const counts = await computeCounts(row.publicId);
    // TODO: map seller profile to display name; for demo use sellerUserId
    const sellerName = row.sellerUserId;
    result.push({ ...toDatasetListing(row, sellerName), ...counts });
  }
  return result;
}

export async function getDatasetListingByPublicId(publicId: string): Promise<DatasetListing | null> {
  const row = await storage.getListingByPublicId(publicId);
  if (!row) return null;
  const sellerName = row.sellerUserId;
  const counts = await computeCounts(row.publicId);
  return { ...toDatasetListing(row, sellerName), ...counts };
}

export async function getBundleManifestForListing(publicId: string) {
  const row = await storage.getListingByPublicId(publicId);
  if (!row) return null;

  const bundle = await storage.getBundle(row.bundleId);
  if (!bundle) return null;

  // Prefer DB manifest when present.
  // Note: Drizzle returns jsonb as unknown; assume it matches BundleManifest.
  if (bundle.manifest) {
    return bundle.manifest as any;
  }

  // Safety fallback (should not happen once bundler is wired): use mock manifest.
  return getBundleManifest(publicId);
}

