import { spawn, type ChildProcess } from "node:child_process";
import postgres from "postgres";
import { migrate } from "../../scripts/migrate";

/**
 * Makes an empty database, applies the migrations and starts the real app against it.
 *   PG_ADMIN_URL   a server where we may create databases (default: local, port 5544)
 *   TEST_PORT      port for the app (default 4100). The database is named after it, so runs side by side don't clash.
 *   TEST_BUILT=1   test the production build (run "npm run build" first) instead of the dev server
 */
const admin = process.env.PG_ADMIN_URL ?? "postgres://gd_owner@127.0.0.1:5544/postgres";
const port = Number(process.env.TEST_PORT ?? 4100);
const db = `gymdost_test_${port}`;
export const testEnv = {
  DATABASE_URL: admin.replace(/\/[^/]*$/, `/${db}`),
  APP_URL: `http://127.0.0.1:${port}`,
  APP_SECRET: "test-secret-test-secret-test-secret-test",
  GATEWAY_SECRET: "test-gateway-secret",
  ALLOW_TEST_CLOCK: "1",
  FILES_DIR: `/tmp/${db}-files`,
};
let app: ChildProcess | undefined;

export async function setup() {
  Object.assign(process.env, testEnv);
  const sql = postgres(admin, { max: 1, onnotice: () => {} });
  await sql.unsafe(`drop database if exists ${db} with (force)`);
  await sql.unsafe(`create database ${db}`);
  await sql.end();
  await migrate(testEnv.DATABASE_URL, () => {});
  if (process.env.TEST_NO_APP === "1") return;
  const args = process.env.TEST_BUILT === "1" ? ["start"] : ["dev"];
  app = spawn("npx", ["next", ...args, "-H", "127.0.0.1", "-p", String(port)], { env: { ...process.env, ...testEnv }, stdio: process.env.TEST_LOG ? "inherit" : ["ignore", "ignore", "inherit"], detached: true });
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${testEnv.APP_URL}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The app didn't start");
}
export async function teardown() {
  if (app?.pid) try { process.kill(-app.pid, "SIGTERM"); } catch { /* already gone */ }
}
