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

async function signUp(agent: request.SuperAgentTest, input: SignUpInput) {
  const res = await agent
    .post("/auth/signup")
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

async function signIn(agent: request.SuperAgentTest, input: SignUpInput) {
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

function isS3E2eEnabled(): boolean {
  return process.env.BLOB_BACKEND === "s3";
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
    const adminCreds = { email: "admin@example.com", password: "password123" };
    const sellerCreds = { email: "seller@example.com", password: "password123" };
    const buyerCreds = { email: "buyer@example.com", password: "password123" };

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

    // 6) Seller uploads a video (in e2e mode we allow a tiny fake mp4 payload)
    let videoId: number;
    {
      const res = await seller
        .post("/api/videos/upload")
        .set(ST_HEADERS)
        .attach("video", Buffer.from("fake video content"), {
          filename: "kitchen_pov.mp4",
          contentType: "video/mp4",
        });
      expect(res.status).toBe(200);
      videoId = Number(res.body.id);
      expect(Number.isFinite(videoId)).toBe(true);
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

      if (isS3E2eEnabled()) {
        // S3/MinIO path should return a presigned URL.
        expect(res.body.url).toMatch(/^https?:\/\//);
        expect(res.body.url).toMatch(/X-Amz-Signature=/);
      } else {
        // Local dev path returns internal API url.
        expect(res.body.url).toContain(`/api/downloads/${entitlementId}`);
      }
    }

    if (!isS3E2eEnabled()) {
      const res = await buyer.get(`/api/downloads/${entitlementId}`).set(ST_HEADERS);
      expect(res.status).toBe(200);
      expect(String(res.headers["content-type"] ?? "")).toContain("zip");
    }
    },
    120_000,
  );
});
