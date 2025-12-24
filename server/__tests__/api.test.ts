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
});

