import type { Express } from "express";

export function registerHealthRoutes(app: Express) {
  // Health (used by smoke tests and hosting readiness checks)
  app.get("/api/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });
}

