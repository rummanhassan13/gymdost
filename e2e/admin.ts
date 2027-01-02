import type { APIRequestContext, Browser, BrowserContext } from "@playwright/test";
import { makeAdmin } from "../scripts/make-admin";

/** The same database as the app's (playwright.config.ts). */
export const DATABASE = process.env.E2E_DATABASE_URL ?? process.env.PG_ADMIN_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
let signedIn: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;

/** A browser window signed in as Nafaro's own admin. */
export async function adminWindow(browser: Browser, baseURL: string, options: object = {}) {
  if (!signedIn) {
    const r = await makeAdmin(DATABASE, { who: `team${Date.now()}@example.com`, name: "Team Member", appUrl: baseURL });
    const c = await browser.newContext({ baseURL });
    const done = await c.request.post("/api/auth/link", { data: { token: r.link!.split("/link/")[1], password: "strong horse 42" } });
    if (!done.ok()) throw new Error(await done.text());
    signedIn = await c.storageState();
    await c.close();
  }
  return browser.newContext({ baseURL, storageState: signedIn, timezoneId: "Asia/Karachi", ...options });
}
/** Activates the gym this person signed up, the way the admin screen does. */
export async function activateFor(browser: Browser, baseURL: string, person: APIRequestContext) {
  const me = await (await person.get("/api/me")).json(), c = await adminWindow(browser, baseURL);
  const { waiting } = await (await c.request.get("/api/admin/signups")).json();
  const r = await c.request.post(`/api/admin/signups/${waiting.find((s: { name: string }) => s.name === me.waiting.gym).id}`, { data: { action: "activate" } });
  if (!r.ok()) throw new Error(await r.text());
  await c.close();
}
