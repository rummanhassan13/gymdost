import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FakeDevice } from "../scripts/fake-device";
import { Client, newGym } from "./helpers/client";
import { newSerial } from "./helpers/door";
import { form, payCode, picture, samples, settled } from "./helpers/receipts";

/**
 * The file somebody puts on ordinary hosting, unpacked far away from this repository and started with nothing but the settings
 * in docs/DEPLOY.md. Making it takes a build, so this only runs when asked:
 *   scripts/package-server.sh && SERVER_PACKAGE=gymdost-server.tar.gz TEST_NO_APP=1 npx vitest run tests/server-package.test.ts
 */
const file = process.env.SERVER_PACKAGE;
describe.skipIf(!file)("the packaged server", () => {
  let app: ChildProcess, dir = "", log = "";
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "gymdost-"));
    execFileSync("mkdir", ["app", "files"], { cwd: dir }); execFileSync("tar", ["-xzf", join(process.cwd(), file!), "-C", join(dir, "app")]);
    const url = new URL(process.env.APP_URL!);
    app = spawn(process.execPath, ["server.js"], {
      cwd: join(dir, "app"), stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: dir, NODE_ENV: "production", PORT: url.port, HOSTNAME: "127.0.0.1", DATABASE_URL: process.env.DATABASE_URL, APP_URL: url.origin, APP_SECRET: process.env.APP_SECRET, GATEWAY_SECRET: process.env.GATEWAY_SECRET, FILES_DIR: join(dir, "files"), DOOR_DIRECT: "1" } as unknown as NodeJS.ProcessEnv,
    });
    for (const s of [app.stdout!, app.stderr!]) s.on("data", (d) => { log += d; });
    for (let i = 0; i < 60; i++) { if (await fetch(`${url.origin}/api/health`).then((r) => r.ok, () => false)) return; await new Promise((ok) => setTimeout(ok, 250)); }
    throw new Error(`It didn't start:\n${log}`);
  });
  afterAll(() => { app?.kill(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  it("shows its pages with their styles, fonts and pictures", async () => {
    const c = new Client();
    for (const path of ["/", "/pricing", "/security", "/privacy", "/terms", "/login", "/signup", "/forgot"]) {
      const r = await c.raw("GET", path), html = await r.text(); expect(r.status, path).toBe(200);
      const parts = [...new Set([...html.matchAll(/(?:src|href)="(\/[^"?]+\.(?:js|css|woff2|svg|png|ico|webmanifest))[^"]*"/g)].map((m) => m[1]))];
      expect(parts.length, path).toBeGreaterThan(2);
      for (const p of parts) expect((await c.raw("GET", p)).status, `${path} needs ${p}`).toBe(200);
    }
  });
  it("reads a receipt sent from a member's link, and shows the picture to the desk", async () => {
    const g = await newGym("Own Hosting Gym"), today = (await g.owner.ok("GET", "/api/me")).today;
    const m = await g.owner.ok("POST", "/api/members", { name: "Kashif Nawaz", phone: "0300 0004001", planId: g.planId, dueDate: today, joinDate: "2026-01-01", optIn: true });
    const phone = new Client(), t = samples().find((s) => s.file === "held-jc.jpg")!.truth!;
    expect((await phone.raw("GET", `/p/${payCode(m.id)}`)).status).toBe(200);
    await phone.ok("POST", `/api/pay/${payCode(m.id)}`, form(picture("held-jc.jpg")));
    const { items } = await g.owner.ok("GET", "/api/inbox"), item = await settled(g.owner, items[0].id);
    expect(item, log).toMatchObject({ readStatus: "done", amount: t.amount, txnId: t.txn });
    const pic = await g.owner.raw("GET", `/api/files/${item.fileId}`); expect(pic.status).toBe(200); expect((await pic.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
    expect(readdirSync(join(dir, "files"), { recursive: true }).length).toBeGreaterThan(1);
  });
  it("answers a door machine that calls it directly, and the clock", async () => {
    const g = await newGym("Direct Door Gym"), today = (await g.owner.ok("GET", "/api/me")).today;
    const add = (name: string, n: number, dueDate: string) => g.owner.ok("POST", "/api/members", { name, phone: `0300 000500${n}`, planId: g.planId, dueDate, joinDate: "2026-01-01", optIn: false });
    const ok = await add("Paid", 1, today), no = await add("Not Paid", 2, "2026-01-01"), serial = newSerial();
    await g.owner.ok("POST", "/api/devices", { serial, name: "Door" });
    const [d] = await g.owner.ok("GET", "/api/devices"); expect(d.address, "the address to type on the machine").toContain(new URL(process.env.APP_URL!).host);
    const door = new FakeDevice({ url: d.address, serial });
    await door.start(); expect(door.registered).toBe(true); await door.settle();
    door.enrol(ok.code); door.enrol(no.code);
    expect([door.scan(ok.code), door.scan(no.code)]).toEqual([true, false]);
    await door.upload();
    expect((await g.owner.ok("GET", "/api/checkins")).counts).toMatchObject({ allowed: 1, blocked: 1 });
    const r = await fetch(`${process.env.APP_URL}/api/jobs/tick`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } }); expect(r.status).toBe(200); expect(JSON.stringify(await r.json())).not.toMatch(/"failed":[^0]|error/);
    expect((await fetch(`${process.env.APP_URL}/api/test/clock`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET!, "content-type": "application/json" }, body: '{"at":null}' })).status).toBe(404); // a real server has no test clock
  });
});
