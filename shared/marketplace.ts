export type QcTier = "Unverified" | "Validated";

export type RobotSpec = {
  id: string;
  name: string;
  thumbnailKey: string;
  dof: number;
};

export type ListingStatus = "draft" | "published" | "unlisted";

export type DatasetListing = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  sellerUserId: string;
  sellerName: string;
  priceCents: number;
  currency: "USD";
  rating: number;
  totalDownloads: number;
  totalPurchases: number;
  totalViews: number;
  updatedAt: string;
  qcTier: QcTier;
  robotsSupported: string[];
  tags: string[];
  skills: string[];
  thumbnailKey: string;
  datasetVersion: string;
  status: ListingStatus;
};

export type BundleFile = {
  path: string;
  bytes: number;
  kind: "video" | "json" | "npz" | "hdf5" | "txt" | "other";
  checksumSha256: string;
};

export type BundleManifest = {
  listingId: string;
  version: string;
  totalBytes: number;
  files: BundleFile[];
};

export type EpisodeRobotValidation = {
  robotId: string;
  ikSuccessRate: number;
  hardViolations: number;
  maxJointJump: number;
  maxEeJump: number;
};

export type EpisodeSummary = {
  id: string;
  index: number;
  durationSec: number;
  fps: number;
  frames: number;
  skillTags: string[];
  scene: string;
  validations: EpisodeRobotValidation[];
};

/**
 * On-disk index file written into a run and bundled into bundle.zip.
 *
 * Path (recommended): `runs/<runId>/dataset/episodes.json`
 */
export type EpisodeIndexFile = {
  contractVersion: "v0";
  runId: string;
  createdAt: string;
  episodes: EpisodeSummary[];
};

export type ListingAnalytics = {
  listingId: string;
  last30Days: {
    date: string;
    views: number;
    previewOpens: number;
    checkoutStarts: number;
    purchases: number;
    revenueCents: number;
  }[];
};
