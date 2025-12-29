import { spawn } from "node:child_process";

/**
 * Transcode an input video to a browser-friendly MP4:
 * - H.264 video (yuv420p)
 * - AAC audio (optional)
 *
 * We use this to ensure preview artifacts (replay.mp4, pose_overlay.mp4)
 * are actually playable by the browser and by Viser viewers.
 */
export async function transcodeToMp4(inputAbsPath: string, outputAbsPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    // Notes:
    // - `-movflags +faststart` improves progressive playback.
    // - `-pix_fmt yuv420p` maximizes browser compatibility.
    // - We try to include audio if present; ffmpeg will handle no-audio inputs.
    const args = [
      "-y",
      "-i",
      inputAbsPath,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      outputAbsPath,
    ];

    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });

    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) return resolve();
      return reject(new Error(`ffmpeg failed (code=${code}): ${stderr}`));
    });
  });
}

