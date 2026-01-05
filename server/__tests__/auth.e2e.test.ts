import request from "supertest";
import { describe, expect, test, beforeAll, afterAll } from "vitest";
import type { Server } from "http";

import { createExpressApp } from "../app";
// Explicit extension avoids module-resolution ambiguity after PR0027 introduces `server/routes/`.
import { registerRoutes } from "../routes.ts";
import { closeDb } from "../db";

// IMPORTANT:
// - This file is run via `NODE_ENV=e2e` and uses real SuperTokens sessions.
// - It expects Docker services to be running (Postgres + SuperTokens).

const ST_HEADERS = {
  // Recipe id: required by SuperTokens web SDKs; safe to include.
  rid: "emailpassword",
  // Tell SuperTokens to use cookie-based auth.
  "st-auth-mode": "cookie",
} as const;

type SignUpInput = { email: string; password: string };
type Agent = ReturnType<typeof request.agent>;

async function httpPutPresigned(input: { url: string; body: Buffer; contentType: string }) {
  const res = await fetch(input.url, {
    method: "PUT",
    headers: { "Content-Type": input.contentType },
    body: input.body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Presigned PUT failed: ${res.status} ${text || res.statusText}`);
  }
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitForTruthy<T>(opts: {
  name: string;
  timeoutMs: number;
  intervalMs: number;
  getValue: () => Promise<T | null | undefined>;
}): Promise<T> {
  const deadline = Date.now() + opts.timeoutMs;
  let last: T | null | undefined = null;
  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    last = await opts.getValue();
    if (last) return last as T;
    // eslint-disable-next-line no-await-in-loop
    await sleep(opts.intervalMs);
  }
  throw new Error(`Timed out waiting for ${opts.name}`);
}

async function signUp(agent: Agent, input: SignUpInput) {
  const res = await agent
    .post("/auth/signup")
    .set(ST_HEADERS)
    .send({
      formFields: [
        { id: "email", value: input.email },
        { id: "password", value: input.password },
      ],
    });

  // SuperTokens returns 200 even on validation issues, with status=FIELD_ERROR.
  // Since our e2e stack uses persistent docker volumes, the user may already exist
  // from a previous run. In that case we fall back to sign-in.
  expect(res.status).toBe(200);
  if (res.body?.status === "OK") return res;

  const signInRes = await signIn(agent, input);
  if (signInRes.body?.status === "OK") return signInRes;

  throw new Error(
    `Failed to create or sign-in user. signup=${JSON.stringify(res.body)} signin=${JSON.stringify(signInRes.body)}`,
  );
}

async function signIn(agent: Agent, input: SignUpInput) {
  const res = await agent
    .post("/auth/signin")
    .set(ST_HEADERS)
    .send({
      formFields: [
        { id: "email", value: input.email },
        { id: "password", value: input.password },
      ],
    });
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("OK");
  return res;
}

describe("E2E (SuperTokens session + DB): supplier-to-buyer loop", () => {
  const app = createExpressApp();
  let server: Server;

  beforeAll(async () => {
    server = await registerRoutes(app);
  });

  afterAll(async () => {
    // registerRoutes returns an httpServer, but we never listen().
    // Still close DB pool so Vitest can exit cleanly.
    await closeDb();
    void server;
  });

  test(
    "seller -> apply -> admin approves -> upload -> run -> listing -> buyer checkout -> download",
    async () => {
    // Make seller/buyer accounts unique per run to avoid cross-test contamination
    // when docker volumes persist between runs.
    const runSuffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

    const adminCreds = { email: "admin@example.com", password: "password123" };
    const sellerCreds = { email: `seller+${runSuffix}@example.com`, password: "password123" };
    const buyerCreds = { email: `buyer+${runSuffix}@example.com`, password: "password123" };

    const admin = request.agent(app);
    const seller = request.agent(app);
    const buyer = request.agent(app);

    // 1) Create accounts + sessions
    await signUp(admin, adminCreds);
    await signUp(seller, sellerCreds);
    await signUp(buyer, buyerCreds);

    // 2) Admin hits /api/auth/me to bootstrap role=admin via allowlist
    {
      const res = await admin.get("/api/auth/me").set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(res.body.role).toBe("admin");
    }

    // 3) Seller hits /api/auth/me (creates DB user row as buyer/unapproved)
    let sellerUserId: string;
    {
      const res = await seller.get("/api/auth/me").set(ST_HEADERS);
      expect(res.status).toBe(200);
      sellerUserId = res.body.userId;
      expect(typeof sellerUserId).toBe("string");
    }

    // 4) Seller applies
    {
      const res = await seller
        .post("/api/seller/apply")
        .set(ST_HEADERS)
        .send({ companyName: "E2E Seller", website: "https://example.com", notes: "please approve" });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("pending");
    }

    // 5) Admin approves the seller application
    let applicationId: number;
    {
      const res = await admin.get("/api/admin/seller-applications").set(ST_HEADERS);
      expect(res.status).toBe(200);
      const appRow = (res.body as any[]).find((a) => a.userId === sellerUserId);
      expect(appRow).toBeTruthy();
      applicationId = Number(appRow.id);
      expect(Number.isFinite(applicationId)).toBe(true);
    }
    {
      const res = await admin
        .post(`/api/admin/seller-applications/${applicationId}/approve`)
        .set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe("seller");
      expect(res.body.user.sellerStatus).toBe("approved");
    }

    // 6) Seller uploads a video (we generate a tiny valid MP4 via ffmpeg)
    let videoId: number;
    {
      const { spawnSync } = await import("node:child_process");
      const { mkdtempSync, readFileSync } = await import("node:fs");
      const { tmpdir } = await import("node:os");
      const { join } = await import("node:path");

      const workDir = mkdtempSync(join(tmpdir(), "cb-e2e-video-"));
      const videoPath = join(workDir, "e2e.mp4");

      const ff = spawnSync(
        "ffmpeg",
        [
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
          videoPath,
        ],
        { encoding: "utf8" },
      );
      expect(ff.status).toBe(0);

      const mp4Bytes = readFileSync(videoPath);
      const res = await seller
        .post("/api/videos/upload")
        .set(ST_HEADERS)
        .attach("video", mp4Bytes, {
          filename: "kitchen_pov.mp4",
          contentType: "video/mp4",
        });
      expect(res.status).toBe(200);
      videoId = Number(res.body.id);
      expect(Number.isFinite(videoId)).toBe(true);
    }

    // 6b) Seller creates a Capture, attaches the video, and uploads a glove CSV modality.
    let capturePublicId: string;
    let modalityId: number;
    {
      const res = await seller
        .post("/api/seller/captures")
        .set(ST_HEADERS)
        .send({ title: "E2E Capture", description: "Multi-video capture with modalities" });
      expect(res.status).toBe(200);
      capturePublicId = String(res.body.capture.publicId);
      expect(capturePublicId).toMatch(/^cap_/);
    }
    {
      const res = await seller
        .post(`/api/seller/captures/${capturePublicId}/videos`)
        .set(ST_HEADERS)
        .send({ videoId, viewTag: "pov", orderIndex: 0 });
      expect(res.status).toBe(200);
      expect(Number(res.body.captureVideo.videoId)).toBe(videoId);
      expect(res.body.captureVideo.viewTag).toBe("pov");
    }
    {
      const res = await seller
        .post(`/api/seller/captures/${capturePublicId}/modalities/presign`)
        .set(ST_HEADERS)
        .send({ kind: "glove_csv", originalName: "glove.csv", contentType: "text/csv" });
      expect(res.status).toBe(200);
      modalityId = Number(res.body.modalityId);
      expect(Number.isFinite(modalityId)).toBe(true);

      // Use native fetch to PUT to MinIO presigned URL.
      const csv = Buffer.from("t,thumb,index\n0.0,0.1,0.2\n", "utf8");
      await httpPutPresigned({ url: String(res.body.putUrl), body: csv, contentType: "text/csv" });
    }
    {
      const res = await seller
        .post(`/api/seller/captures/${capturePublicId}/modalities/${modalityId}/complete`)
        .set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(res.body.modality.id).toBe(modalityId);
      expect(res.body.modality.kind).toBe("glove_csv");
      expect(res.body.modality.bytes).toBeGreaterThan(0);
    }

    // 7) Seller creates a processing job and waits for run
    let runId: string;
    {
      const res = await seller
        .post("/api/jobs/synthetic")
        .set(ST_HEADERS)
        .send({ videoId, parameters: { prompt: "e2e" } });
      expect(res.status).toBe(200);
    }
    {
      runId = await waitForTruthy({
        name: "processing run",
        timeoutMs: 30_000,
        intervalMs: 250,
        getValue: async () => {
          const runsRes = await seller.get("/api/seller/runs").set(ST_HEADERS);
          expect(runsRes.status).toBe(200);
          const runs = runsRes.body?.runs ?? [];
          const run = runs.find((r: any) => r.sourceVideoId === videoId);
          return run?.runId ? String(run.runId) : null;
        },
      });
    }

    // IMPORTANT: the run can exist before the bundle row is committed.
    // The listing-creation endpoint requires the bundle to exist.
    await waitForTruthy({
      name: "run bundle",
      timeoutMs: 30_000,
      intervalMs: 250,
      getValue: async () => {
        const res = await seller.get(`/api/seller/runs/${runId}`).set(ST_HEADERS);
        expect(res.status).toBe(200);
        return res.body?.bundle ? res.body.bundle : null;
      },
    });

    // 8) Seller creates + publishes listing
    let listingPublicId: string;
    {
      const res = await seller
        .post("/api/seller/listings")
        .set(ST_HEADERS)
        .send({
          runId,
          title: "G1 | Pick & place | kitchen | pov | e2e",
          priceCents: 1000,
          description: "E2E listing description long enough to satisfy publish requirements.",
          robotsSupported: ["g1"],
          tags: ["pov", "kitchen"],
          skills: ["pick_place"],
        });
      expect(res.status).toBe(200);
      listingPublicId = res.body.listing.publicId;
      expect(typeof listingPublicId).toBe("string");
    }
    {
      const res = await seller
        .post(`/api/seller/listings/${listingPublicId}/publish`)
        .set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(res.body.listing.status).toBe("published");
    }

    // 9) Buyer starts checkout + pays
    let entitlementId: string;
    let orderId: string;
    {
      const res = await buyer
        .post(`/api/checkout/${listingPublicId}`)
        .set(ST_HEADERS);
      expect(res.status).toBe(200);
      orderId = res.body.order.orderId;
    }
    {
      const res = await buyer
        .post(`/api/checkout/${orderId}/pay`)
        .set(ST_HEADERS)
        .send({ listingPublicId });
      expect(res.status).toBe(200);
      entitlementId = res.body.entitlement.entitlementId;
      expect(typeof entitlementId).toBe("string");
    }

    // 10) Buyer can download
    {
      const res = await buyer
        .post(`/api/entitlements/${entitlementId}/signed-download`)
        .set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(typeof res.body.url).toBe("string");

      // Production-like only: we always return a presigned URL.
      expect(res.body.url).toMatch(/^https?:\/\//);
      expect(res.body.url).toMatch(/X-Amz-Signature=/);
    }
    },
    120_000,
  );
});
