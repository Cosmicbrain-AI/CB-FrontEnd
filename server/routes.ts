import type { Express } from "express";
import { createServer, type Server } from "http";

import { ensureMarketplaceSeeded } from "./marketplace/seed";
import { registerAllRoutes } from "./routes/index";

/**
 * API registration entrypoint.
 *
 * NOTE: We keep this file name (`routes.ts`) stable because the rest of the codebase
 * (server startup + tests) imports it. Internally, PR0027 refactors the endpoints
 * into domain routers under `server/routes/`.
 */
export async function registerRoutes(app: Express): Promise<Server> {
  // Seed canonical marketplace entities (Phase I demo data).
  // This is idempotent and safe in both MemStorage and DB-backed modes.
  await ensureMarketplaceSeeded();

  await registerAllRoutes(app);

  return createServer(app);
}

