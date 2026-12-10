import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // the linked block editor and this project share one copy of pixi.js
  resolve: { alias: { "pixi.js": path.resolve("node_modules/pixi.js") } },
  test: {
    setupFiles: ["tests/helpers/setup.ts"],
    testTimeout: 120_000,
    coverage: {
      provider: "v8",
      include: ["src/cadfly/**/*.ts"],
      exclude: ["src/cadfly/**/*.bundle.ts", "src/cadfly/**/*.d.ts"],
      reporter: ["text-summary", "html", "json-summary"],
      reportsDirectory: "coverage",
    },
  },
});
