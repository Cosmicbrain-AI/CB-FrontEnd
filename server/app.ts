import express from "express";
import { log } from "./vite";

/**
 * Create an Express app instance without binding a port.
 *
 * This exists so we can:
 * - unit/integration test the API without starting a real server
 * - keep server startup concerns isolated to `server/index.ts`
 */
export function createExpressApp() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  // Request logging (API only)
  app.use((req, res, next) => {
    const start = Date.now();
    const path = req.path;
    let capturedJsonResponse: Record<string, unknown> | undefined = undefined;

    const originalResJson = res.json.bind(res) as unknown as (bodyJson: unknown) => Response;
    res.json = function (bodyJson: unknown) {
      capturedJsonResponse = bodyJson as Record<string, unknown>;
      return originalResJson(bodyJson);
    } as any;

    res.on("finish", () => {
      const duration = Date.now() - start;
      if (path.startsWith("/api")) {
        let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
        if (capturedJsonResponse) {
          logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
        }
        if (logLine.length > 120) {
          logLine = logLine.slice(0, 119) + "…";
        }
        log(logLine);
      }
    });

    next();
  });

  return app;
}
