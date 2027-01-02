import { defineConfig } from "@playwright/test";

/** Clicks through the built app in a real browser. Run "npx next build" first. Needs an empty database at E2E_DATABASE_URL. */
const env = {
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? process.env.PG_ADMIN_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres",
  APP_URL: "http://127.0.0.1:4300", APP_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e", GATEWAY_SECRET: "e2e-gateway", ALLOW_TEST_CLOCK: "1", ADMIN_2STEP_OPTIONAL: "1", FILES_DIR: "/tmp/gymdost-e2e-files",
};
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "test-results",
  use: { baseURL: env.APP_URL, trace: "retain-on-failure", screenshot: "only-on-failure", timezoneId: "Asia/Karachi" },
  webServer: { command: "npm run db:migrate && npx next start -H 127.0.0.1 -p 4300", url: `${env.APP_URL}/api/health`, env, timeout: 60_000 },
});
