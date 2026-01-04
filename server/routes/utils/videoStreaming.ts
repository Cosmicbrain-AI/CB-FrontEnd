import type express from "express";
import fs from "fs";
import path from "path";

export function guessVideoContentTypeFromPath(p: string): string {
  const ext = path.extname(p).toLowerCase();
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".avi") return "video/x-msvideo";
  return "application/octet-stream";
}

export function sendVideoFile(req: express.Request, res: express.Response, absPath: string) {
  // Basic Range support for <video> seeking.
  // This is important for Chrome/Safari playback stability.
  const stat = fs.statSync(absPath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", guessVideoContentTypeFromPath(absPath));

  if (!range) {
    res.setHeader("Content-Length", fileSize);
    return fs.createReadStream(absPath).pipe(res);
  }

  const match = /^bytes=(\d+)-(\d+)?$/.exec(range);
  if (!match) {
    res.status(416);
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.end();
  }

  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : fileSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
    res.status(416);
    res.setHeader("Content-Range", `bytes */${fileSize}`);
    return res.end();
  }

  res.status(206);
  res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
  res.setHeader("Content-Length", end - start + 1);

  return fs.createReadStream(absPath, { start, end }).pipe(res);
}

