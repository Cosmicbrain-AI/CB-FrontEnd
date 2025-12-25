import { subDays, format } from "date-fns";
import type {
  BundleFile,
  BundleManifest,
  DatasetListing,
  EpisodeSummary,
  ListingAnalytics,
  RobotSpec,
} from "@shared/marketplace";

function fakeChecksum(path: string) {
  // deterministic-ish placeholder
  return Buffer.from(path).toString("base64").slice(0, 32).padEnd(32, "0");
}

export const ROBOTS: RobotSpec[] = [
  { id: "ur5e", name: "UR5e", thumbnailKey: "Robot_assembling_PCB_electronics_de1d7aac", dof: 6 },
  { id: "franka", name: "Franka Panda", thumbnailKey: "Robot_cutting_onions_chef_7f1761b6", dof: 7 },
  { id: "kuka", name: "KUKA KR3", thumbnailKey: "Warehouse_robot_on_wheels_7ded1ae9", dof: 6 },
  { id: "fetch", name: "Fetch Mobile Manipulator", thumbnailKey: "Robot_cleaning_floor_home_efd3621f", dof: 7 },
];

export const LISTINGS: DatasetListing[] = [
  {
    id: "ds_001",
    title: "POV Hand-to-EE Retargeting: Kitchen Pick+Place",
    subtitle: "Supplier POV video → MANO → EE intent → IK trajectories (Validated)",
    description:
      "A curated set of POV videos processed into MANO hand pose, calibration tiers, canonical end-effector intent, and robot joint trajectories with replay validation artifacts.",
    sellerUserId: "seller-user-1",
    sellerName: "RoboTech Labs",
    priceCents: 9900,
    currency: "USD",
    rating: 4.8,
    totalDownloads: 340,
    totalPurchases: 96,
    totalViews: 4800,
    updatedAt: new Date().toISOString(),
    qcTier: "Validated",
    robotsSupported: ["ur5e", "franka", "kuka"],
    tags: ["pov", "mano", "retargeting", "ik", "calibration"],
    skills: ["pick", "place", "handoff"],
    thumbnailKey: "Robot_cutting_onions_chef_7f1761b6",
    datasetVersion: "v0.1.0",
  },
  {
    id: "ds_002",
    title: "Warehouse Tote Sort (Unverified)",
    subtitle: "Video-first dataset bundle with tiered calibration outputs", 
    description:
      "A larger raw+processed bundle focused on tote sorting. Includes calibration tier outputs and partial validation; marked Unverified until replay passes thresholds.",
    sellerUserId: "seller-user-2",
    sellerName: "LogiBot Solutions",
    priceCents: 14900,
    currency: "USD",
    rating: 4.5,
    totalDownloads: 120,
    totalPurchases: 34,
    totalViews: 2600,
    updatedAt: subDays(new Date(), 3).toISOString(),
    qcTier: "Unverified",
    robotsSupported: ["fetch", "ur5e"],
    tags: ["warehouse", "sorting", "pov"],
    skills: ["grasp", "place", "scan"],
    thumbnailKey: "Warehouse_robot_on_wheels_7ded1ae9",
    datasetVersion: "v0.1.0",
  },
];

export function getListingById(listingId: string) {
  return LISTINGS.find((l) => l.id === listingId) ?? null;
}

export function getBundleManifest(listingId: string): BundleManifest | null {
  const listing = getListingById(listingId);
  if (!listing) return null;

  const files: BundleFile[] = [
    { path: `bundle/${listing.id}/${listing.datasetVersion}/manifest.json`, bytes: 12_340, kind: "json", checksumSha256: fakeChecksum("manifest") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/checksums.txt`, bytes: 3_210, kind: "txt", checksumSha256: fakeChecksum("checksums") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/raw/video/original.mp4`, bytes: 412_000_000, kind: "video", checksumSha256: fakeChecksum("video") },

    // Core pipeline outputs (MANO-first MVP)
    { path: `bundle/${listing.id}/${listing.datasetVersion}/processed/mano/hand_pose.npz`, bytes: 82_000_000, kind: "npz", checksumSha256: fakeChecksum("mano") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/processed/calibration/intrinsics.json`, bytes: 9_800, kind: "json", checksumSha256: fakeChecksum("intrinsics") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/processed/calibration/extrinsics.json`, bytes: 31_000, kind: "json", checksumSha256: fakeChecksum("extrinsics") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/processed/frames/transforms_world_camera.jsonl`, bytes: 6_700_000, kind: "other", checksumSha256: fakeChecksum("xf") },

    // Robot behaviors track
    { path: `bundle/${listing.id}/${listing.datasetVersion}/robot/intent/end_effector_intent.hdf5`, bytes: 54_000_000, kind: "hdf5", checksumSha256: fakeChecksum("ee") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/robot/ik/joint_trajectories.hdf5`, bytes: 110_000_000, kind: "hdf5", checksumSha256: fakeChecksum("ik") },

    // Validation + preview artifacts
    { path: `bundle/${listing.id}/${listing.datasetVersion}/qc/report.json`, bytes: 18_500, kind: "json", checksumSha256: fakeChecksum("qc") },
    { path: `bundle/${listing.id}/${listing.datasetVersion}/qc/replay/replay_preview.mp4`, bytes: 52_000_000, kind: "video", checksumSha256: fakeChecksum("replay") },
  ];

  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  return {
    listingId: listing.id,
    version: listing.datasetVersion,
    totalBytes,
    files,
  };
}

export function getEpisodes(listingId: string): EpisodeSummary[] | null {
  const listing = getListingById(listingId);
  if (!listing) return null;

  const robots = listing.robotsSupported;
  const episodes: EpisodeSummary[] = Array.from({ length: 18 }).map((_, i) => {
    const baseFrames = 600 + i * 30;
    const durationSec = Math.round((baseFrames / 30) * 10) / 10;
    return {
      id: `${listing.id}_ep_${String(i + 1).padStart(3, "0")}`,
      index: i + 1,
      durationSec,
      fps: 30,
      frames: baseFrames,
      scene: i % 2 === 0 ? "kitchen" : "workbench",
      skillTags: listing.skills,
      validations: robots.map((robotId, r) => ({
        robotId,
        ikSuccessRate: Math.max(0.82, 0.98 - i * 0.003 - r * 0.01),
        hardViolations: listing.qcTier === "Validated" ? 0 : i % 7 === 0 ? 2 : 0,
        maxJointJump: 0.09 + r * 0.02,
        maxEeJump: 0.04 + r * 0.01,
      })),
    };
  });

  return episodes;
}

export function getListingAnalytics(listingId: string): ListingAnalytics | null {
  const listing = getListingById(listingId);
  if (!listing) return null;

  const series = Array.from({ length: 30 }).map((_, i) => {
    const d = subDays(new Date(), 29 - i);
    const day = format(d, "yyyy-MM-dd");

    // Deterministic-ish “realistic” funnel curves
    const views = Math.round(80 + 25 * Math.sin(i / 3) + i * 2);
    const previewOpens = Math.round(views * 0.55);
    const checkoutStarts = Math.round(previewOpens * 0.18);
    const purchases = Math.round(checkoutStarts * 0.42);
    const revenueCents = purchases * listing.priceCents;

    return { date: day, views, previewOpens, checkoutStarts, purchases, revenueCents };
  });

  return { listingId, last30Days: series };
}
