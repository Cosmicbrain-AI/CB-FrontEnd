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
    exclude: ["node_modules", "dist", "backend/**"],
    reporters: ["default"],
  },
});
