import type {
  BundleManifest,
  DatasetListing,
  EpisodeSummary,
  ListingAnalytics,
  RobotSpec,
} from "@shared/marketplace";

export type MarketplaceListResponse = {
  listings: DatasetListing[];
  robots: RobotSpec[];
};

export type MarketplaceListingResponse = { listing: DatasetListing };
export type MarketplaceBundleResponse = { bundle: BundleManifest };
export type MarketplaceEpisodesResponse = { episodes: EpisodeSummary[]; robots: RobotSpec[] };
export type MarketplaceAnalyticsResponse = { analytics: ListingAnalytics };

export function usdFromCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

