import request from "supertest";
import { describe, expect, it } from "vitest";

import { createExpressApp } from "../app";
import { registerRoutes } from "../routes";

describe("API smoke", () => {
  it("GET /api/healthz returns ok", async () => {
    const app = createExpressApp();
    await registerRoutes(app);

    const res = await request(app).get("/api/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("GET /api/videos returns array", async () => {
    const app = createExpressApp();
    await registerRoutes(app);

    const res = await request(app).get("/api/videos");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("propagates X-Request-Id", async () => {
    const app = createExpressApp();
    await registerRoutes(app);

    const res = await request(app)
      .get("/api/healthz")
      .set("X-Request-Id", "test-request-id");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe("test-request-id");
  });

  it("seller apply works in tests via X-Test-User-Id", async () => {
    const app = createExpressApp();
    await registerRoutes(app);

    const res = await request(app)
      .post("/api/seller/apply")
      .set("X-Test-User-Id", "test-user-1")
      .send({ companyName: "Acme Robotics", website: "https://acme.example" });

    expect(res.status).toBe(200);
    expect(res.body.userId).toBe("test-user-1");
    expect(res.body.status).toBe("pending");
  });

  it("seller application fetch returns 404 if none", async () => {
    const app = createExpressApp();
    await registerRoutes(app);

    const res = await request(app)
      .get("/api/seller/application")
      .set("X-Test-User-Id", "test-user-2");

    expect(res.status).toBe(404);
  });
});
