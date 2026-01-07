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
    status: row.status as "draft" | "published" | "unlisted",
  };
}

/**
 * Derives a friendly display name from a seller user ID.
 * Uses email if available, otherwise formats the user ID to be presentable.
 */
async function getSellerDisplayName(sellerUserId: string): Promise<string> {
  const user = await storage.getUserBySuperTokensId(sellerUserId);
  if (user?.email) {
    // Extract local part from email (e.g., "john@example.com" → "john")
    const localPart = user.email.split("@")[0];
    return localPart || sellerUserId;
  }
  // Make user ID more presentable (e.g., "seller-user-1" → "Seller User 1")
  return sellerUserId
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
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
    const sellerName = await getSellerDisplayName(row.sellerUserId);
    result.push({ ...toDatasetListing(row, sellerName), ...counts });
  }
  return result;
}

export async function getDatasetListingByPublicId(publicId: string): Promise<DatasetListing | null> {
  const row = await storage.getListingByPublicId(publicId);
  if (!row) return null;
  const sellerName = await getSellerDisplayName(row.sellerUserId);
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

