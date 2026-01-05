import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { nanoid } from "nanoid";
import { generateBundleZip } from "../marketplace/bundler";
import type { EpisodeIndexFile, EpisodeSummary } from "@shared/marketplace";
import { storage } from "../storage";
import { getBlobStore } from "../blobstore";
import { bundleChecksumsObjectKey, bundleManifestObjectKey, bundleZipObjectKey, runArtifactObjectKey } from "../blobstore/keys";
import { inferContentTypeFromKeyOrPath } from "../blobstore/objectContentType";
import { analyzeVideo } from "./videoAnalysis";
import { transcodeToMp4 } from "./videoTranscode";

// NOTE: object key helpers live in server/blobstore/keys.ts

export type PipelineJobConfig = {
  jobId: number;
  sourceVideoBlobKey: string;
  ownerUserId: string;
};

/**
 * Simulates the MuJoCo processing pipeline by generating
 * a valid directory structure and artifacts that match the contract.
 */
export async function runProcessor(config: PipelineJobConfig) {
  const { jobId, sourceVideoBlobKey, ownerUserId } = config;

  console.log(`[Processor] Starting job ${jobId} for user ${ownerUserId}`);

  const blobStore = getBlobStore();

  // 1. Setup ephemeral Run Directory (never persisted to repo)
  const runId = `run_${nanoid(10)}`;
  const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), `cb-run-${runId}-`));
  const dirs = [
    "inputs",
    "calibration",
    "calibration/debug",
    "pose",
    "retarget",
    "robot/g1",
    "qc",
    "preview",
    "dataset",
    "bundle",
  ];
  
  for (const d of dirs) {
    fs.mkdirSync(path.join(runRoot, d), { recursive: true });
  }

  // 2. Stage Input
  const inputDest = path.join(runRoot, "inputs", "original.mp4");
  // Ensure the staged video is browser-playable MP4.
  // Even if the source is mp4/mov/etc, we normalize so sellers can preview inputs/original.mp4 reliably.
  const sourceTmpAbs = path.join(runRoot, "inputs", "source.bin");
  try {
    const buf = await blobStore.getObjectBuffer(sourceVideoBlobKey);
    fs.writeFileSync(sourceTmpAbs, buf);

    try {
      await transcodeToMp4(sourceTmpAbs, inputDest);
    } catch {
      // If the source video is somehow invalid/corrupt, still emit a playable placeholder.
      await writeTinyPlayableMp4(inputDest);
    }
  } catch {
    // Fallback if object missing.
    await writeTinyPlayableMp4(inputDest);
  }

  // 3. Generate artifacts (contract compliance)

  // Metadata (inputs/metadata.json)
  const job = await storage.getProcessingJob(jobId);
  const sourceVideo = job ? await storage.getVideo(job.videoId) : undefined;

  // Best-effort video analysis. This is used for auto defaults + provenance.
  let analysis: any = null;
  try {
    analysis = await analyzeVideo(inputDest);
  } catch {
    analysis = null;
  }

  const metadata = {
    contract: "cb-run-mvp",
    runId,
    jobId,
    ownerUserId,
    createdAt: new Date().toISOString(),
    sourceVideo: sourceVideo
      ? {
          id: sourceVideo.id,
          originalName: sourceVideo.originalName,
          mimetype: sourceVideo.mimetype,
          size: sourceVideo.size,
        }
      : null,
    analysis,
    // Pipeline control knobs.
    // We persist these in the run for provenance so that:
    // - the exact processing settings are auditable
    // - export/library indexing can reason about camera streams / capture IDs
    // - future distributed workers can resume based on artifacts alone
    pipeline: job?.parameters ?? null,
  };
  fs.writeFileSync(path.join(runRoot, "inputs", "metadata.json"), JSON.stringify(metadata, null, 2));

  // Calibration artifacts.
  // For Phase I, we accept either auto calibration (no seller-supplied JSON)
  // or provided calibration from the processing dialog.
  // We always emit contract-shaped files so downstream stages can rely on them.
  const pipelineParams: any = job?.parameters ?? {};
  const calibMode = String(pipelineParams?.calibration?.mode ?? "auto");
  const tier = {
    mode: calibMode === "provided" ? "provided" : "auto",
    source: calibMode === "provided" ? "seller" : "pipeline",
    generatedAt: new Date().toISOString(),
    confidence: calibMode === "provided" ? 1.0 : 0.5,
  };
  fs.writeFileSync(path.join(runRoot, "calibration", "tier.json"), JSON.stringify(tier, null, 2));

  const intrinsics =
    calibMode === "provided" && pipelineParams?.calibration?.intrinsics
      ? pipelineParams.calibration.intrinsics
      : {
          fx: 0,
          fy: 0,
          cx: 0,
          cy: 0,
          distortion: [],
          note: "Phase I placeholder (auto calibration not implemented yet)",
        };

  const extrinsics =
    calibMode === "provided" && pipelineParams?.calibration?.extrinsics
      ? pipelineParams.calibration.extrinsics
      : {
          T_world_camera: [
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, 0],
            [0, 0, 0, 1],
          ],
          note: "Phase I placeholder (auto extrinsics not implemented yet)",
        };

  fs.writeFileSync(path.join(runRoot, "calibration", "intrinsics.json"), JSON.stringify(intrinsics, null, 2));
  fs.writeFileSync(path.join(runRoot, "calibration", "extrinsics.json"), JSON.stringify(extrinsics, null, 2));
  
  // Pose
  fs.writeFileSync(path.join(runRoot, "pose", "pose_landmarks.npz"), "dummy npz content");
  fs.writeFileSync(path.join(runRoot, "pose", "hands_landmarks.npz"), "dummy npz content");

  // Retarget + robot artifacts (placeholder).
  // These are emitted so the run folder matches the contract and downstream tooling
  // (QC, replay, exports) can assume a stable set of paths.
  fs.writeFileSync(
    path.join(runRoot, "retarget", "end_effector_intent.jsonl"),
    JSON.stringify({ note: "Phase I placeholder end-effector intent" }) + "\n",
  );
  fs.writeFileSync(
    path.join(runRoot, "robot", "g1", "joint_trajectory.jsonl"),
    JSON.stringify({ note: "Phase I placeholder joint trajectory" }) + "\n",
  );
  fs.writeFileSync(
    path.join(runRoot, "robot", "g1", "diagnostics.json"),
    JSON.stringify({ ikSuccessRate: 0.98, hardViolations: 0, note: "Phase I placeholder diagnostics" }, null, 2),
  );

  // QC Summary
  const qcSummary = {
    qcTier: "Unverified",
    notes: "Automated processing completed. Manual review recommended.",
    generatedAt: new Date().toISOString(),
    metrics: {
      frame_count: 1200,
      drop_rate: 0.0,
      ik_success: 0.98
    }
  };
  fs.writeFileSync(path.join(runRoot, "qc", "summary.json"), JSON.stringify(qcSummary, null, 2));

  // QC Report (placeholder)
  const qcReport = {
    runId,
    generatedAt: new Date().toISOString(),
    issues: [],
    total: 1,
    valid: 1,
    invalid: 0,
  };
  fs.writeFileSync(path.join(runRoot, "qc", "report.json"), JSON.stringify(qcReport, null, 2));

  // Preview Replay
  // For MVP, reuse the staged input as the replay preview.
  // (Phase II will generate a proper sim replay.)
  if (fs.existsSync(inputDest)) {
    const replayAbs = path.join(runRoot, "preview", "replay.mp4");
    const overlayAbs = path.join(runRoot, "preview", "pose_overlay.mp4");
    fs.copyFileSync(inputDest, replayAbs);
    fs.copyFileSync(inputDest, overlayAbs);
  }

  // 4. Auto-Tagging
  const tags = inferTagsFromFilename(sourceVideo?.originalName ?? "video");

  // Dataset episodes index (dataset/episodes.json)
  // For MVP we treat each processed run as a single episode.
  // Later we will support segmentation + variations producing many episodes per run.
  const fps = analysis?.video?.fps && Number.isFinite(analysis.video.fps) ? Number(analysis.video.fps) : 30;
  const durationSec = analysis?.durationSec && Number.isFinite(analysis.durationSec) ? Number(analysis.durationSec) : 10;
  const frames = Math.max(1, Math.round(durationSec * fps));
  const episode: EpisodeSummary = {
    id: `${runId}_ep_001`,
    index: 1,
    durationSec: Math.round(durationSec * 10) / 10,
    fps,
    frames,
    scene: tags[0] ?? "uncategorized",
    // Listing editor can later set true semantic skills; for now default to inferred tags.
    skillTags: tags,
    validations: [
      {
        robotId: "g1",
        ikSuccessRate: qcSummary.metrics.ik_success,
        hardViolations: 0,
        maxJointJump: 0.1,
        maxEeJump: 0.05,
      },
    ],
  };

  const episodeIndex: EpisodeIndexFile = {
    contractVersion: "v0",
    runId,
    createdAt: new Date().toISOString(),
    episodes: [episode],
  };

  fs.writeFileSync(
    path.join(runRoot, "dataset", "episodes.json"),
    JSON.stringify(episodeIndex, null, 2),
  );
  
  // 5. Create Database Records
  const run = await storage.createProcessingRun({
    runId,
    ownerUserId,
    sourceVideoId: job?.videoId ?? 0,
    status: "completed",
    qcTier: "Unverified",
  });

  // 6. Bundle It
  // We use a placeholder listing ID for the initial bundle.
  const listingId = `ds_${nanoid(6)}`;
  const includeOriginalVideo =
    typeof (job as any)?.parameters?.includeOriginalVideo === "boolean"
      ? Boolean((job as any).parameters.includeOriginalVideo)
      : true;

  const bundleGen = await generateBundleZip({
    runRootAbs: runRoot,
    runId,
    listingId,
    version: "v0.1.0",
    includeOriginalVideo,
  });

  // Create the DB row first so we have a stable bundleId for canonical object keys.
  const createdBundle = await storage.createBundle({
    runId: run.id,
    version: "v0.1.0",
    manifest: bundleGen.manifest,
    totalBytes: bundleGen.manifest.totalBytes,
  });

  // Upload run artifacts to S3 under tenants/<seller>/runs/<runId>/...
  const artifactRelPaths = [
    "inputs/original.mp4",
    "inputs/metadata.json",
    "calibration/tier.json",
    "calibration/intrinsics.json",
    "calibration/extrinsics.json",
    "pose/pose_landmarks.npz",
    "pose/hands_landmarks.npz",
    "retarget/end_effector_intent.jsonl",
    "robot/g1/joint_trajectory.jsonl",
    "robot/g1/diagnostics.json",
    "qc/summary.json",
    "qc/report.json",
    "preview/replay.mp4",
    "preview/pose_overlay.mp4",
    "dataset/episodes.json",
  ];

  for (const relPath of artifactRelPaths) {
    const absPath = path.join(runRoot, relPath);
    if (!fs.existsSync(absPath)) continue;
    const key = runArtifactObjectKey({ sellerUserId: ownerUserId, runId, relPath });
    await blobStore.putObject({
      key,
      body: fs.createReadStream(absPath),
      contentType: inferContentTypeFromKeyOrPath(key),
    });
  }

  // Upload bundle artifacts to S3 under tenants/<seller>/bundles/<bundleId>/...
  const bundleZipKey = bundleZipObjectKey({ sellerUserId: ownerUserId, bundleId: createdBundle.id });
  await blobStore.putObject({
    key: bundleZipKey,
    body: fs.createReadStream(bundleGen.bundleZipPath),
    contentType: "application/zip",
  });

  const bundleManifestKey = bundleManifestObjectKey({ sellerUserId: ownerUserId, bundleId: createdBundle.id });
  await blobStore.putObject({
    key: bundleManifestKey,
    body: fs.createReadStream(bundleGen.manifestPath),
    contentType: "application/json",
  });

  const bundleChecksumsKey = bundleChecksumsObjectKey({ sellerUserId: ownerUserId, bundleId: createdBundle.id });
  await blobStore.putObject({
    key: bundleChecksumsKey,
    body: fs.createReadStream(bundleGen.checksumsPath),
    contentType: "text/plain",
  });

  await storage.updateBundleById(createdBundle.id, { blobKey: bundleZipKey } as any);

  // Cleanup temp workspace (best-effort)
  try {
    fs.rmSync(runRoot, { recursive: true, force: true });
  } catch {
    // ignore
  }

  console.log(`[Processor] Completed run ${runId}`);
  return { runId, listingId, tags };
}

async function writeTinyPlayableMp4(outputAbsPath: string) {
  // 1-second black video, H.264, yuv420p.
  // We deliberately avoid audio to keep it universally decodable.
  await new Promise<void>((resolve, reject) => {
    const args = [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=640x360:d=1:r=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outputAbsPath,
    ];
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: any) => (stderr += d.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code: number) => {
      if (code === 0) return resolve();
      return reject(new Error(`ffmpeg placeholder failed (code=${code}): ${stderr}`));
    });
  });
}

function inferTagsFromFilename(filename: string): string[] {
  const lower = filename.toLowerCase();
  const tags = new Set<string>();
  
  if (lower.includes("kitchen")) tags.add("kitchen");
  if (lower.includes("cook")) tags.add("cooking");
  if (lower.includes("assembly")) tags.add("assembly");
  if (lower.includes("fold")) tags.add("folding");
  if (lower.includes("pick")) tags.add("pick-place");
  
  // Default tag if none found
  if (tags.size === 0) tags.add("uncategorized");
  
  return Array.from(tags);
}
