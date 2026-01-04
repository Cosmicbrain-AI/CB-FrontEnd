import request from "supertest";
import { describe, expect, test, vi, beforeAll, afterAll } from "vitest";
import { createExpressApp } from "../app";
// Explicit extension avoids module-resolution ambiguity after PR0027 introduces `server/routes/`.
import { registerRoutes } from "../routes.ts";
import { storage } from "../storage";
import fs from "fs";
import path from "path";
import type { Server } from "http";

// Explicitly enable dev auth bypass for tests so that X-Test-User-Id headers work
process.env.DEV_AUTH_BYPASS = "true";

const app = createExpressApp();
let server: Server;

// Mock console.log/error to keep test output clean
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

beforeAll(async () => {
  server = await registerRoutes(app);
});

afterAll(async () => {
  // We do NOT call `listen()` in these tests (Supertest can hit the Express app directly),
  // so `server.close()` would throw `ERR_SERVER_NOT_RUNNING`.
  // Keep this defensive close in case future tests start listening.
  if (!server) return;
  const isListening = (server as any).listening === true;
  if (!isListening) return;

  await new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (!err) return resolve();
      // If Node reports it's not running, ignore.
      if ((err as any).code === "ERR_SERVER_NOT_RUNNING") return resolve();
      return reject(err);
    });
  });
});

// Ensure uploads dir exists for tests
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

describe("Phase I: Supplier-to-Buyer Loop", () => {
  const sellerId = "test-seller-1";
  const buyerId = "test-buyer-1";

  // Headers for simulating auth
  const sellerAuth = {
    "x-test-user-id": sellerId,
    "x-test-user-role": "seller",
  };
  const buyerAuth = {
    "x-test-user-id": buyerId,
    "x-test-user-role": "buyer",
  };

  let videoId: number;
  let runId: string;
  let publicListingId: string;
  let orderId: string;
  let entitlementId: string;

  test("1. Seller applies and gets approved (auto-approved in dev/test mode)", async () => {
    // In dev mode (DEV_AUTH_BYPASS=true), sending x-test-user-role="seller" auto-approves
    // the user if they don't exist. We verify this by checking the user storage.
    // First, hit an endpoint that requires auth to trigger the auto-upsert.
    const res = await request(app)
      .get("/api/auth/me")
      .set(sellerAuth);
    
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("seller");
    expect(res.body.sellerStatus).toBe("approved");
  });

  test("2. Seller uploads a video", async () => {
    const testFilePath = path.join(uploadDir, "test-upload.mp4");
    fs.writeFileSync(testFilePath, "fake video content");

    const res = await request(app)
      .post("/api/videos/upload")
      .set(sellerAuth)
      .attach("video", testFilePath);

    expect(res.status).toBe(200);
    expect(res.body.originalName).toBe("test-upload.mp4");
    videoId = res.body.id;

    // Cleanup
    fs.unlinkSync(testFilePath);
  });

  test("3. Seller creates a processing job (which auto-completes and creates a run)", async () => {
    const res = await request(app)
      .post("/api/jobs/synthetic")
      .set(sellerAuth)
      .send({
        videoId,
        parameters: { prompt: "test" },
      });

    expect(res.status).toBe(200);
    const jobId = res.body.id;

    // Wait for the simulated processing to finish and the run to be created.
    // The simulation takes ~9s total (1s start delay + 4 * 2s intervals).
    // We poll for up to 15s.
    let attempts = 0;
    while (attempts < 30) {
      await new Promise((r) => setTimeout(r, 500));
      const runsRes = await request(app)
        .get("/api/seller/runs")
        .set(sellerAuth);
      
      if (runsRes.body.runs && runsRes.body.runs.length > 0) {
        // Find the run associated with our video (if multiple exist from other tests)
        const run = runsRes.body.runs.find((r: any) => r.sourceVideoId === videoId);
        if (run) {
          runId = run.runId;
          break;
        }
      }
      attempts++;
    }
    
    expect(runId).toBeDefined();
  }, 20000); // Increased timeout for simulation

  test("4. Seller creates a listing from the run", async () => {
    const res = await request(app)
      .post("/api/seller/listings")
      .set(sellerAuth)
      .send({
        runId,
        title: "G1 | Pick & place | kitchen | pov | integration_test",
        priceCents: 1000,
        description: "Integration test listing with enough detail to satisfy publish requirements.",
        robotsSupported: ["g1"],
        tags: ["pov", "kitchen"],
        skills: ["pick_place"],
      });

    expect(res.status).toBe(200);
    expect(res.body.listing.title).toBe("G1 | Pick & place | kitchen | pov | integration_test");
    publicListingId = res.body.listing.publicId;
  });

  test("5. Seller publishes the listing", async () => {
    const res = await request(app)
      .post(`/api/seller/listings/${publicListingId}/publish`)
      .set(sellerAuth);

    expect(res.status).toBe(200);
    expect(res.body.listing.status).toBe("published");
  });

  test("6. Buyer views the listing in marketplace", async () => {
    const res = await request(app)
      .get(`/api/marketplace/listings/${publicListingId}`)
      .set(buyerAuth); // Optional, public endpoint

    expect(res.status).toBe(200);
    expect(res.body.listing.title).toBe("G1 | Pick & place | kitchen | pov | integration_test");
  });

  test("6b. Listing episodes reflect the bundle (not synthetic placeholders)", async () => {
    const res = await request(app)
      .get(`/api/marketplace/listings/${publicListingId}/episodes`)
      .set(buyerAuth);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.episodes)).toBe(true);
    // MVP: processor currently emits 1 episode per run.
    expect(res.body.episodes.length).toBe(1);
    expect(res.body.episodes[0].id).toContain("run_");
    expect(res.body.episodes[0].index).toBe(1);
  });

  test("7. Buyer starts checkout", async () => {
    const res = await request(app)
      .post(`/api/checkout/${publicListingId}`)
      .set(buyerAuth);

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("created");
    orderId = res.body.order.orderId;
  });

  test("8. Buyer pays for the order", async () => {
    const res = await request(app)
      .post(`/api/checkout/${orderId}/pay`)
      .set(buyerAuth)
      .send({ listingPublicId: publicListingId }); // Pass context if needed by mock payment

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("paid");
    expect(res.body.entitlement).toBeDefined();
    entitlementId = res.body.entitlement.entitlementId;
  });

  test("9. Buyer can see purchase in 'My Purchases'", async () => {
    const res = await request(app)
      .get("/api/me/purchases")
      .set(buyerAuth);

    expect(res.status).toBe(200);
    const myPurchase = res.body.entitlements.find((e: any) => e.entitlement.entitlementId === entitlementId);
    expect(myPurchase).toBeDefined();
    expect(myPurchase.listing.publicId).toBe(publicListingId);
  });

  test("10. Buyer gets a signed download URL", async () => {
    const res = await request(app)
      .post(`/api/entitlements/${entitlementId}/signed-download`)
      .set(buyerAuth);

    expect(res.status).toBe(200);
    expect(res.body.url).toContain(`/api/downloads/${entitlementId}`);
  });

  test("11. Buyer downloads the bundle", async () => {
    // The download URL is internal in this mock setup
    const res = await request(app)
      .get(`/api/downloads/${entitlementId}`)
      .set(buyerAuth);

    expect(res.status).toBe(200);
    // Should be a zip file
    expect(res.headers["content-type"]).toContain("zip");
  });
});
