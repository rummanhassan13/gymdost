import { execFileSync } from "node:child_process";
import { onHostinger } from "../scripts/build.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { blanksIn, launchCheck } from "../scripts/launch-check";
import { setupUrl } from "../scripts/migrate";
import { missingSettings, onDeploy } from "../scripts/on-deploy";
import { isLaunchAddress } from "../src/lib/site";

const SETTINGS = { DATABASE_URL: "x", APP_URL: "x", APP_SECRET: "x", GATEWAY_SECRET: "x", R2_ACCOUNT_ID: "x", R2_BUCKET: "x", R2_ACCESS_KEY_ID: "x", R2_SECRET_ACCESS_KEY: "x" };

describe("putting Nafaro on Hostinger", () => {
  it("names every missing setting at once, before it touches anything", async () => {
    expect(missingSettings({})).toEqual(Object.keys(SETTINGS));
    expect(missingSettings(SETTINGS)).toEqual([]);
    expect(missingSettings({ ...SETTINGS, APP_SECRET: " " })).toEqual(["APP_SECRET"]);
    expect(missingSettings({ ...SETTINGS, R2_ACCOUNT_ID: "", R2_ENDPOINT: "https://x.storage.supabase.co/storage/v1/s3" })).toEqual([]);
    const keep = { ...process.env };
    try {
      process.env.LIVE_SITE = "1"; delete process.env.R2_BUCKET;
      await expect(onDeploy(() => {})).rejects.toThrow(/missing: .*R2_BUCKET.*HOSTINGER\.md/);
      Object.assign(process.env, SETTINGS, { APP_URL: "https://nafaro.app/" });
      await expect(onDeploy(() => {})).rejects.toThrow(/APP_URL has to look like/);
    } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
  });
  it("sets the database up through Supabase's other door, from one address", () => {
    const at = (port: number) => `postgresql://postgres.abc:pw6543@aws-1-ap-south-1.pooler.supabase.com:${port}/postgres?sslmode=require`;
    expect(setupUrl({ DATABASE_URL: at(6543) })).toBe(at(5432));
    expect(setupUrl({ DATABASE_URL: at(5432) })).toBe(at(5432));
    expect(setupUrl({ DATABASE_URL: "postgres://u:p@localhost:6543/x" })).toBe("postgres://u:p@localhost:6543/x");
    expect(setupUrl({ DATABASE_URL: at(6543), MIGRATION_DATABASE_URL: "postgres://other" })).toBe("postgres://other");
    expect(setupUrl({})).toBeUndefined();
  });
  it("doesn't let blanks out on nafaro.app without somebody knowing", () => {
    const dir = mkdtempSync(join(tmpdir(), "pages-")), said: string[] = [], log = (s: string) => { said.push(s); };
    try {
      for (const f of ["index", "pricing", "security", "privacy", "terms", "get-app"]) writeFileSync(join(dir, `${f}.html`), "<p>All filled in</p><script>var a=[\"not a blank\"]</script>");
      launchCheck({ dir, url: "https://nafaro.app", allow: false, log }); expect(said.pop()).toMatch(/no blanks/);
      writeFileSync(join(dir, "terms.html"), "<p>Contact: <!-- -->[registered address]<!-- -->, phone [contact phone]</p>");
      expect(() => launchCheck({ dir, url: "https://nafaro.app", allow: false, log })).toThrow(/build stops/);
      expect(said.pop()).toMatch(/\/terms: \[registered address\]\n {2}\/terms: \[contact phone\]/);
      launchCheck({ dir, url: "https://nafaro.app", allow: true, log }); launchCheck({ dir, url: "https://x.hostingersite.com", allow: false, log });
      rmSync(join(dir, "privacy.html")); expect(() => launchCheck({ dir, url: "https://x.example", log })).toThrow(/no page for \/privacy/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    expect(blanksIn("<a>[Lawyer to confirm.]</a> [1] [x]")).toEqual(["[Lawyer to confirm.]"]);
  });
  it("does the whole live build when Hostinger picks the usual script", () => {
    expect(["/home/u123456789/domains/nafaro.app/hbuilds/source", "/home/u1/domains/x.hostingersite.com/nodejs", "/srv/hbuilds/source"].map(onHostinger)).toEqual([true, true, true]);
    expect(["/home/user/gymdost", "/home/runner/work/gymdost/gymdost", "/app", "/home/ubuntu/domains/x"].map(onHostinger)).toEqual([false, false, false, false]);
  });
  it("knows the launch address from a trial address", () => {
    expect(["https://nafaro.app", "https://www.nafaro.app", "https://nafaro.app.example.com", "https://green-cat.hostingersite.com", "nonsense"].map(isLaunchAddress)).toEqual([true, true, false, false, false]);
  });
  it("sends nothing over FTP when a secret is missing", () => {
    const run = () => execFileSync("python3", ["scripts/hostinger_ftp.py", "check"], { env: { PATH: process.env.PATH } as unknown as NodeJS.ProcessEnv, encoding: "utf8", stdio: "pipe" });
    try { run(); throw new Error("it went on"); } catch (e) { expect((e as { stdout?: string }).stdout).toContain("The secret FTP_SERVER is empty."); }
  });
});
