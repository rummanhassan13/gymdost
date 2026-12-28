import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/helpers/empty.ts") } },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    globalSetup: ["tests/helpers/global.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false, // the test clock is shared by the whole server
  },
});
