import { type Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
// NOTE: Explicit extension avoids module-resolution ambiguity now that we have
// a `server/routes/` directory as part of PR0027 refactor work.
import { registerRoutes } from "./routes.ts";
import { attachSuperTokensErrorHandler, createExpressApp } from "./app";
import { setupVite, serveStatic, log } from "./vite";

// Lightweight .env loader (we avoid adding a dotenv dependency).
// Only loads when running locally and a .env file exists.
//
// NOTE: our `npm run dev` script intentionally sets some defaults (like DEV_AUTH_BYPASS)
// in the shell environment. This loader only fills missing vars; it does not overwrite.
function loadLocalEnv() {
  if (process.env.NODE_ENV === "production") return;
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadLocalEnv();

const app = createExpressApp();

(async () => {
  const server = await registerRoutes(app);

  // Must come before any other error middleware.
  attachSuperTokensErrorHandler(app);

  // Global error handler.
  // IMPORTANT: do NOT re-throw after writing the response.
  // Throwing here can crash the Node process and kill the dev server (observed as
  // “terminal terminated”), causing connection-refused for subsequent requests.
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    const status = err?.status ?? err?.statusCode ?? 500;
    const message = err?.message ?? "Internal Server Error";

    // If headers were already sent, delegate to the default Express handler.
    if (res.headersSent) {
      return next(err);
    }

    const reqId = (req as any).requestId ?? "-";
    // Log full error details server-side, but only send a safe message to clients.
    console.error(`[${reqId}] Unhandled error for ${req.method} ${req.path}:`, err);

    res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);

  // Avoid crashing on listen errors (e.g. EADDRINUSE when a previous dev server is still running).
  // Without this handler, Node throws an “Unhandled 'error' event” and the process dies abruptly.
  server.on("error", (err: any) => {
    console.error(`[server] Failed to listen on ${port}:`, err);
    // Fail fast. In dev, the fix is to stop the other server or pick a different PORT.
    process.exitCode = 1;
  });

  server.listen({
    port,
    host: "0.0.0.0",
    // Never allow port sharing in development. It can result in inconsistent
    // responses if multiple dev servers are running.
    reusePort: process.env.NODE_ENV === "production",
  }, () => {
    log(`serving on port ${port}`);
  });
})();
