import path from "node:path";

/**
 * Conservative content-type inference for our canonical artifact paths.
 *
 * We only use this for nicer browser behavior (video playback, JSON download).
 */
export function inferContentTypeFromKeyOrPath(keyOrPath: string): string {
  const ext = path.extname(keyOrPath).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".json") return "application/json";
  if (ext === ".jsonl") return "application/x-ndjson";
  if (ext === ".txt") return "text/plain";
  if (ext === ".zip") return "application/zip";
  if (ext === ".npz") return "application/octet-stream";
  if (ext === ".hdf5" || ext === ".h5") return "application/octet-stream";
  return "application/octet-stream";
}

