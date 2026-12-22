import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FakeDevice } from "../scripts/fake-device";
import worker, { clock, handle, type Env } from "../gateway/src/index";
import { BASE, newGym, sql, type TestGym } from "./helpers/client";
import { addMachine, addMember, scansOf } from "./helpers/door";

/** The Worker's own code behind an ordinary plain-HTTP server, in front of the running app. */
let env: Env, server: Server, url: string, g: TestGym, forwarded = 0;
beforeAll(async () => {
  env = { APP_URL: BASE() + "/", GATEWAY_SECRET: process.env.GATEWAY_SECRET! };
  server = createServer(async (q, s) => {
    const parts: Buffer[] = []; for await (const p of q) parts.push(p as Buffer);
    const r = await handle(new Request(`http://${q.headers.host}${q.url}`, { method: q.method, headers: { ...(q.headers as Record<string, string>), "cf-connecting-ip": "203.0.113.50" }, body: q.method === "POST" ? Buffer.concat(parts) : undefined }), env,
      ((u: string, i: RequestInit) => { forwarded++; return fetch(u, i); }) as typeof fetch);
    s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text());
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${(server.address() as any).port}`;
  g = await newGym("Gateway");
});
afterAll(() => { server.close(); });
const ask = (path: string, init: RequestInit = {}, f = vi.fn(async () => new Response("OK"))) => handle(new Request(`http://door.example${path}`, init), env, f as any).then((r) => ({ r, f }));

describe("the Cloudflare gateway", () => {
  it("carries a machine's whole day over plain HTTP", async () => {
    const m = await addMachine(g);
    await addMember(g, { code: 1001, name: "Ayesha", due: "2099-01-01" });
    // The address as somebody might really type it: with a slash at the end.
    const d = new FakeDevice({ url: `${url}/d/${m.key}/`, serial: m.serial });
    await d.start(); expect(d.registered).toBe(true);
    await d.settle(); d.enrol(1001); expect(d.scan(1001)).toBe(true); await d.poll();
    expect((await scansOf(g.gymId)).map((s) => s.result)).toEqual(["allowed"]);
    expect((await sql()`select last_ip from gymdost.devices where id = ${m.id}`)[0].last_ip).toBe("203.0.113.50");
  });
  it("passes on door calls only, and only its own headers", async () => {
    for (const p of ["/", "/api/jobs/tick?SN=ABCD1", "/iclock/../api/me?SN=ABCD1", "/iclock/other?SN=ABCD1", "/iclock/cdata", "/iclock/cdata?SN=a%0Ab", "/d/abc/iclock/cdata?SN=ABCD1", "/x/iclock/cdata?SN=ABCD1"]) {
      const { r, f } = await ask(p); expect(r.status, p).toBe(404); expect(f).not.toHaveBeenCalled();
    }
    expect((await ask("/iclock/cdata?SN=ABCD1", { method: "DELETE" })).r.status).toBe(405);
    const { r, f } = await ask("/iclock/getrequest?SN=ABCD1&INFO=x", { headers: { "x-gateway-secret": "guess", "x-device-ip": "1.1.1.1", "cf-connecting-ip": "203.0.113.7", cookie: "a=b" } });
    const [to, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(to).toBe(`${BASE()}/iclock/getrequest?SN=ABCD1&INFO=x`);
    expect(init.headers).toEqual({ "x-gateway-secret": env.GATEWAY_SECRET, "x-device-ip": "203.0.113.7", "content-type": "text/plain", "user-agent": "gymdost-gateway" });
    expect(await r.text()).toBe("OK"); expect(r.headers.get("content-length")).toBe("2");
  });
  it("never forwards fingerprints, faces or photos", async () => {
    for (const t of ["BIODATA", "ATTPHOTO", "biophoto"]) { const { r, f } = await ask(`/iclock/cdata?SN=ABCD1&table=${t}`, { method: "POST", body: "Tmp=secret" }); expect(await r.text()).toBe("OK"); expect(f).not.toHaveBeenCalled(); }
    expect((await ask("/iclock/cdata?SN=ABCD1&table=ATTLOG", { method: "POST", body: "x".repeat(4_000_001) })).r.status).toBe(413);
  });
  it("tells the machine to keep its scans when the app is away or misconfigured", async () => {
    expect((await ask("/iclock/cdata?SN=ABCD1&table=ATTLOG", { method: "POST", body: "x" }, vi.fn(async () => { throw new Error("down"); }) as any)).r.status).toBe(503);
    expect((await ask("/iclock/getrequest?SN=ABCD1", {}, vi.fn(async () => new Response(null, { status: 307, headers: { location: "https://elsewhere.example" } })))).r.status).toBe(503);
  });
  it("answers a refused machine itself for a minute", async () => {
    const f = vi.fn(async () => new Response("REFUSED", { status: 403 }));
    const go = (now: number) => handle(new Request("http://door.example/iclock/getrequest?SN=STRANGER1"), env, f as any, now);
    for (let i = 0; i < 5; i++) expect((await go(1000 + i)).status).toBe(403);
    expect(f).toHaveBeenCalledTimes(1);
    await go(70_000); expect(f).toHaveBeenCalledTimes(2);
  });
  it("starts the app's clock, and shows when that fails", async () => {
    await clock(env);
    expect((await sql()`select count(*)::int as n from gymdost.job_runs`)[0].n).toBeGreaterThan(0);
    await expect(clock({ ...env, GATEWAY_SECRET: "wrong" })).rejects.toThrow(/404/);
    const waits: Promise<unknown>[] = [];
    worker.scheduled(null, env, { waitUntil: (p) => { waits.push(p); } });
    await Promise.all(waits); expect(waits.length).toBe(1);
  });
});
