import type { Express } from "express";

import { registerAdminRoutes } from "./routers/admin";
import { registerAuthRoutes } from "./routers/auth";
import { registerHealthRoutes } from "./routers/health";
import { registerJobsRoutes } from "./routers/jobs";
import { registerMarketplaceRoutes } from "./routers/marketplace";
import { registerCommerceRoutes } from "./routers/commerce";
import { registerCaptureRoutes } from "./routers/captures";
import { registerSellerRoutes } from "./routers/seller";
import { registerUploadsRoutes } from "./routers/uploads";

/**
 * PR0027 refactor entrypoint: register domain routers.
 *
 * This keeps `server/routes.ts` from becoming a god-file and makes it easier
 * to evolve to the Capture model (multi-video + modalities).
 */
export async function registerAllRoutes(app: Express): Promise<void> {
  registerHealthRoutes(app);
  registerAuthRoutes(app);
  await registerUploadsRoutes(app);
  registerCaptureRoutes(app);
  registerSellerRoutes(app);
  registerJobsRoutes(app);
  registerAdminRoutes(app);
  registerMarketplaceRoutes(app);
  registerCommerceRoutes(app);
}
