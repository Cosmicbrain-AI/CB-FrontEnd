import { defineConfig } from "vitest/config";
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

// E2E (auth + db) test config.
// This is intentionally separate from `vitest.config.ts` so unit tests can continue
// to run without Postgres / SuperTokens.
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
    include: ["**/*.e2e.test.ts"],
    exclude: ["node_modules", "dist", "backend/**"],
    reporters: ["default"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});

