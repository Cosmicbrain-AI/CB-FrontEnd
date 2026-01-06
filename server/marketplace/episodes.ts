import type { EpisodeSummary } from "@shared/marketplace";

import { storage } from "../storage";
import { getBlobStore } from "../blobstore";
import { runArtifactObjectKey } from "../blobstore/keys";
import { bundleEpisodesObjectKey } from "../blobstore/keys";
import fs from "fs";
import path from "path";

async function readEpisodesIndexFromRun(runId: string): Promise<EpisodeSummary[] | null> {
  const abs = path.join(process.cwd(), "runs", runId, "dataset", "episodes.json");
  if (!fs.existsSync(abs)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8")) as any;
    const episodes = Array.isArray(parsed?.episodes) ? parsed.episodes : null;
    if (!episodes) return null;
    return episodes as EpisodeSummary[];
  } catch {
    return null;
  }
}

async function readEpisodesIndexFromBlobStore(input: {
  sellerUserId: string;
  runId: string;
}): Promise<EpisodeSummary[] | null> {
  try {
    const key = runArtifactObjectKey({
      sellerUserId: input.sellerUserId,
      runId: input.runId,
      relPath: "dataset/episodes.json",
    });
    const buf = await getBlobStore().getObjectBuffer(key);
    const parsed = JSON.parse(buf.toString("utf8")) as any;
    const episodes = Array.isArray(parsed?.episodes) ? parsed.episodes : null;
    if (!episodes) return null;
    return episodes as EpisodeSummary[];
  } catch {
    return null;
  }
}

/**
 * Provide episode summaries for any listing id.
 *
 * Source of truth for DB-backed listings is the run artifact:
 * `runs/<runId>/dataset/episodes.json`.
 *
 * We keep a backwards compatible fallback for older seeded/mock listings.
 */
export async function getEpisodesForListing(listingId: string): Promise<EpisodeSummary[] | null> {
  const listing = await storage.getListingByPublicId(listingId);
  if (!listing) {
    // Backwards compatibility: older seed IDs may exist only in mock marketplace.
    const { getEpisodes } = await import("./mockMarketplace");
    return getEpisodes(listingId);
  }

  // New behavior: episodes must reflect what is actually inside the bundle.
  // Source of truth for Phase I+ is `runs/<runId>/dataset/episodes.json`.
  const bundle = await storage.getBundle(listing.bundleId);
  if (!bundle) return null;

  // Capture raw bundle path: load episodes from bundle-sidecar.
  if ((bundle as any).sourceType === "capture_raw") {
    try {
      const key = bundleEpisodesObjectKey({ sellerUserId: listing.sellerUserId, bundleId: bundle.id });
      const buf = await getBlobStore().getObjectBuffer(key);
      const parsed = JSON.parse(buf.toString("utf8")) as any;
      const episodes = Array.isArray(parsed?.episodes) ? parsed.episodes : null;
      if (episodes) return episodes as EpisodeSummary[];
    } catch {
      return null;
    }
    return null;
  }

  // Processed run bundle path (legacy): load episodes from run artifacts.
  if (!bundle.runId) return null;
  const run = await storage.getProcessingRun(bundle.runId);
  if (!run) return null;

  // Prefer blobstore source-of-truth (works for S3 + unit tests).
  const episodesFromBlob = await readEpisodesIndexFromBlobStore({
    sellerUserId: run.ownerUserId,
    runId: run.runId,
  });
  if (episodesFromBlob) return episodesFromBlob;

  // Backwards compatible local disk fallback.
  const episodes = await readEpisodesIndexFromRun(run.runId);
  if (episodes) return episodes;

  // Safety fallback: if episodes.json is missing, fallback to legacy mock episodes.
  // (This should disappear once all runs are regenerated.)
  const { getEpisodes } = await import("./mockMarketplace");
  return getEpisodes(listingId);
}
