import type { DatasetListing } from "@shared/marketplace";
import type { IStorage } from "../storage";
import { storage } from "../storage";
import { getBundleManifest, LISTINGS } from "./mockMarketplace";

// Phase I: seed in-memory storage with a few demo listings.
// This makes the Marketplace usable immediately in local dev.
//
// For DB mode (STORAGE_BACKEND=db), we intentionally avoid mutating the DB from
// server startup; use `npm run db:push` + a dedicated seed command later.

let seeded = false;

function stableListingRowId(index: number) {
  return `seed_${String(index + 1).padStart(3, "0")}`;
}

export async function ensureMarketplaceSeeded(input?: { storage?: IStorage }) {
  if (seeded) return;

  // Only seed for memory storage.
  if (process.env.STORAGE_BACKEND === "db") {
    seeded = true;
    return;
  }

  const s = input?.storage ?? storage;

  // If any published listings exist, do nothing.
  const existingPublished = await s.listPublishedListings();
  if (existingPublished.length) {
    seeded = true;
    return;
  }

  // Seed a handful of listings from the legacy mock marketplace.
  // Avoid relying on iterator helpers in TS configs that may not enable downlevelIteration.
  for (let i = 0; i < LISTINGS.length; i++) {
    const listing = LISTINGS[i];
    await seedListing(s, listing, i);
  }

  seeded = true;
}

async function seedListing(s: IStorage, listing: DatasetListing, index: number) {
  // Create a tiny placeholder video record so the ProcessingRun references a source.
  // In the demo, this video doesn't have to exist on disk.
  const video = await s.createVideo({
    ownerUserId: listing.sellerUserId,
    filename: `seed_video_${index + 1}.mp4`,
    originalName: `seed_video_${index + 1}.mp4`,
    size: 0,
    mimetype: "video/mp4",
    path: `uploads/seed_video_${index + 1}.mp4`,
  });

  const runId = `run_${stableListingRowId(index)}`;
  const run = await s.createProcessingRun({
    runId,
    ownerUserId: listing.sellerUserId,
    sourceVideoId: video.id,
    status: "completed",
    qcTier: listing.qcTier,
  });

  const bundleManifest = getBundleManifest(listing.id);
  if (!bundleManifest) {
    throw new Error(`Missing seed bundle manifest for listing ${listing.id}`);
  }

  const bundle = await s.createBundle({
    runId: run.id,
    version: listing.datasetVersion,
    manifest: bundleManifest,
    bundlePath: `runs/${runId}/bundle/bundle.zip`,
    totalBytes: bundleManifest.totalBytes,
  });

  await s.createListing({
    publicId: listing.id,
    sellerUserId: listing.sellerUserId,
    bundleId: bundle.id,
    kind: "dataset",
    status: "published",
    title: listing.title,
    subtitle: listing.subtitle,
    description: listing.description,
    priceCents: listing.priceCents,
    currency: "USD",
    qcTier: listing.qcTier,
    robotsSupported: listing.robotsSupported,
    tags: listing.tags,
    skills: listing.skills,
    thumbnailKey: listing.thumbnailKey,
    datasetVersion: listing.datasetVersion,
  });
}
