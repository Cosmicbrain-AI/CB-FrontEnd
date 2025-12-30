import fs from "fs";
import path from "path";
import crypto from "crypto";
import archiver from "archiver";

import type { BundleManifest, BundleFile } from "@shared/marketplace";

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (d) => hash.update(d));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function kindForPath(p: string): BundleFile["kind"] {
  const ext = path.extname(p).toLowerCase();
  if (ext === ".mp4" || ext === ".mov" || ext === ".avi") return "video";
  if (ext === ".json" || ext === ".jsonl") return "json";
  if (ext === ".npz") return "npz";
  if (ext === ".hdf5" || ext === ".h5") return "hdf5";
  if (ext === ".txt") return "txt";
  return "other";
}

export type GenerateBundleInput = {
  runId: string;
  listingId: string;
  version: string;
  includeOriginalVideo: boolean;
  sourceVideoPathOnDisk: string | null;
};

/**
 * Phase I bundler.
 *
 * For now we generate a minimal, contract-shaped run folder, then package
 * `bundle.zip` containing:
 * - manifest.json
 * - checksums.txt
 * - inputs/original.mp4 (optional)
 * - qc/summary.json (placeholder)
 *
 * Phase II will extend this to include calibration/MANO/robot/qc/replay artifacts.
 */
export async function generateBundleZip(input: GenerateBundleInput): Promise<{
  bundleZipPath: string;
  manifestPath: string;
  checksumsPath: string;
  manifest: BundleManifest;
}> {
  const runRoot = path.join(process.cwd(), "runs", input.runId);
  const bundleDir = path.join(runRoot, "bundle");
  const inputsDir = path.join(runRoot, "inputs");
  const qcDir = path.join(runRoot, "qc");

  fs.mkdirSync(bundleDir, { recursive: true });
  fs.mkdirSync(inputsDir, { recursive: true });
  fs.mkdirSync(qcDir, { recursive: true });

  // Copy original.mp4 into run folder if requested and available.
  let originalRelPath: string | null = null;
  if (input.includeOriginalVideo && input.sourceVideoPathOnDisk && fs.existsSync(input.sourceVideoPathOnDisk)) {
    const dest = path.join(inputsDir, "original.mp4");
    fs.copyFileSync(input.sourceVideoPathOnDisk, dest);
    originalRelPath = "inputs/original.mp4";
  }

  // Placeholder QC summary (Phase II will replace with real report).
  const qcSummaryRel = "qc/summary.json";
  const qcSummaryAbs = path.join(runRoot, qcSummaryRel);
  if (!fs.existsSync(qcSummaryAbs)) {
    fs.writeFileSync(
      qcSummaryAbs,
      JSON.stringify(
        {
          qcTier: "Unverified",
          notes: "Phase I placeholder QC summary. Phase II will include validation + replay.",
        },
        null,
        2,
      ),
    );
  }

  const filesToBundle: { abs: string; rel: string }[] = [];
  if (originalRelPath) filesToBundle.push({ abs: path.join(runRoot, originalRelPath), rel: originalRelPath });
  filesToBundle.push({ abs: qcSummaryAbs, rel: qcSummaryRel });

  // Include additional Phase II-style artifacts when present.
  // This makes the demo download bundle feel “real” even though the processor
  // is simulated.
  const optionalRelPaths = [
    "inputs/metadata.json",
    "dataset/episodes.json",
    "calibration/tier.json",
    "calibration/intrinsics.json",
    "calibration/extrinsics.json",
    "pose/pose_landmarks.npz",
    "pose/hands_landmarks.npz",
    "retarget/end_effector_intent.jsonl",
    "robot/g1/joint_trajectory.jsonl",
    "robot/g1/diagnostics.json",
    "qc/report.json",
    "preview/replay.mp4",
    "preview/pose_overlay.mp4",
  ];
  for (const rel of optionalRelPaths) {
    const abs = path.join(runRoot, rel);
    if (fs.existsSync(abs)) {
      filesToBundle.push({ abs, rel });
    }
  }

  // Create manifest.json + checksums.txt based on actual file bytes.
  const bundleFiles: BundleFile[] = [];
  let totalBytes = 0;
  for (const f of filesToBundle) {
    const stat = fs.statSync(f.abs);
    const checksumSha256 = await sha256File(f.abs);
    bundleFiles.push({
      path: f.rel,
      bytes: stat.size,
      kind: kindForPath(f.rel),
      checksumSha256,
    });
    totalBytes += stat.size;
  }

  const manifest: BundleManifest = {
    listingId: input.listingId,
    version: input.version,
    totalBytes,
    files: bundleFiles,
  };

  const manifestPath = path.join(bundleDir, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  const checksumsPath = path.join(bundleDir, "checksums.txt");
  const checksumsTxt = bundleFiles.map((f) => `${f.checksumSha256}  ${f.path}`).join("\n") + "\n";
  fs.writeFileSync(checksumsPath, checksumsTxt);

  const bundleZipPath = path.join(bundleDir, "bundle.zip");
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(bundleZipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);

    archive.pipe(output);

    archive.file(manifestPath, { name: "manifest.json" });
    archive.file(checksumsPath, { name: "checksums.txt" });
    for (const f of filesToBundle) {
      archive.file(f.abs, { name: f.rel });
    }

    archive.finalize();
  });

  return { bundleZipPath, manifestPath, checksumsPath, manifest };
}
