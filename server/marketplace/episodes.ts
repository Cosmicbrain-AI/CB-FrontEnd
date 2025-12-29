import type { EpisodeSummary } from "@shared/marketplace";

import { storage } from "../storage";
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
  const run = await storage.getProcessingRun(bundle.runId);
  if (!run) return null;

  const episodes = await readEpisodesIndexFromRun(run.runId);
  if (episodes) return episodes;

  // Safety fallback: if episodes.json is missing, fallback to legacy mock episodes.
  // (This should disappear once all runs are regenerated.)
  const { getEpisodes } = await import("./mockMarketplace");
  return getEpisodes(listingId);
}
