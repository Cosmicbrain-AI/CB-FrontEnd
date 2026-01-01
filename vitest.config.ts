import { defineConfig } from "vitest/config";
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

// Keep this config minimal and Node-first.
// Frontend tests (if added later) can use a separate config or per-project setup.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "client", "src"),
      "@shared": path.resolve(projectRoot, "shared"),
      "@assets": path.resolve(projectRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    // IMPORTANT: E2E tests require docker services (Postgres + SuperTokens)
    // and are run via `vitest.e2e.config.ts` / `npm run e2e`.
    exclude: ["node_modules", "dist", "backend/**", "**/*.e2e.test.ts"],
    reporters: ["default"],
  },
});
