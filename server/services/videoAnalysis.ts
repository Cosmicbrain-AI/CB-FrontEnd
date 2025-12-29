import { spawn } from "node:child_process";

export type VideoAnalysis = {
  formatName: string | null;
  durationSec: number | null;
  bitrate: number | null;
  video: {
    codecName: string | null;
    width: number | null;
    height: number | null;
    fps: number | null;
    pixFmt: string | null;
  };
  audio: {
    codecName: string | null;
    sampleRate: number | null;
    channels: number | null;
  };
};

function parseFps(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw) return null;
  // raw often looks like "30000/1001".
  const parts = raw.split("/").map((p) => Number(p));
  if (parts.length === 1) return Number.isFinite(parts[0]) ? parts[0] : null;
  const [n, d] = parts;
  if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return null;
  return n / d;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function runFfprobeJson(absPath: string): Promise<any> {
  return await new Promise((resolve, reject) => {
    const child = spawn(
      "ffprobe",
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        absPath,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));

    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`ffprobe failed (code=${code}): ${stderr || stdout}`));
      }
      try {
        return resolve(JSON.parse(stdout));
      } catch (e) {
        return reject(new Error(`ffprobe JSON parse failed: ${(e as Error).message}`));
      }
    });
  });
}

/**
 * Extract a lightweight set of video properties via ffprobe.
 *
 * This is used to:
 * - auto-suggest reasonable defaults for processing settings
 * - attach provenance to inputs/metadata.json
 */
export async function analyzeVideo(absPath: string): Promise<VideoAnalysis> {
  const json = await runFfprobeJson(absPath);
  const streams = Array.isArray(json?.streams) ? json.streams : [];
  const format = json?.format ?? {};

  const videoStream = streams.find((s: any) => s?.codec_type === "video") ?? null;
  const audioStream = streams.find((s: any) => s?.codec_type === "audio") ?? null;

  return {
    formatName: typeof format?.format_name === "string" ? format.format_name : null,
    durationSec: toNumber(format?.duration),
    bitrate: toNumber(format?.bit_rate),
    video: {
      codecName: typeof videoStream?.codec_name === "string" ? videoStream.codec_name : null,
      width: toNumber(videoStream?.width),
      height: toNumber(videoStream?.height),
      fps: parseFps(videoStream?.avg_frame_rate) ?? parseFps(videoStream?.r_frame_rate),
      pixFmt: typeof videoStream?.pix_fmt === "string" ? videoStream.pix_fmt : null,
    },
    audio: {
      codecName: typeof audioStream?.codec_name === "string" ? audioStream.codec_name : null,
      sampleRate: toNumber(audioStream?.sample_rate),
      channels: toNumber(audioStream?.channels),
    },
  };
}

