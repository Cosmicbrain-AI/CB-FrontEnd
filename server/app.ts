import express from "express";
import { log } from "./vite";
import { ensureSuperTokensInit, isSuperTokensEnabled } from "./auth/supertokens";
import { middleware as superTokensMiddleware, errorHandler as superTokensErrorHandler } from "supertokens-node/framework/express";
import { requestIdMiddleware } from "./observability/requestId";

/**
 * Create an Express app instance without binding a port.
 *
 * This exists so we can:
 * - unit/integration test the API without starting a real server
 * - keep server startup concerns isolated to `server/index.ts`
 */
export function createExpressApp() {
  // Ensure SuperTokens is ready before we build the app.
  // In tests/dev without SuperTokens configured, we still want the server to boot,
  // so we only init when env vars exist.
  ensureSuperTokensInit();

  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  // SuperTokens core middleware must come before routes.
  if (isSuperTokensEnabled()) {
    app.use(superTokensMiddleware());
  }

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
        const reqId = req.requestId ?? "-";
        let logLine = `[${reqId}] ${req.method} ${path} ${res.statusCode} in ${duration}ms`;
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

export function attachSuperTokensErrorHandler(app: ReturnType<typeof createExpressApp>) {
  if (isSuperTokensEnabled()) {
    app.use(superTokensErrorHandler());
  }
}
