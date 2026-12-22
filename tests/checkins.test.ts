import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Client, newGym, newPhone, setClock, sql, type TestGym } from "./helpers/client";
import { normalisePhone } from "../src/lib/format";
import { addMember, scansOf } from "./helpers/door";

afterEach(() => setClock(null));
const code = async (g: TestGym) => { const { url } = await g.owner.ok("GET", "/api/checkins/qr"); const u = new URL(url); return { path: u.pathname + u.search, slug: u.pathname.split("/")[2], k: u.searchParams.get("k")! }; };
const pay = (id: string, due: string) => sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set due_date = ${due} where id = ${id}`; });

describe("checking in with the printed code", () => {
  let g: TestGym, phone: string, ok: string;
  beforeAll(async () => {
    g = await newGym("Entrance"); phone = newPhone();
    ok = await addMember(g, { code: 1001, name: "Bilal Ahmed", due: "2027-01-05", phone: normalisePhone(phone) });
  });
  it("asks once, remembers the phone, and counts a visit once", async () => {
    await setClock("2026-12-22T13:00:00Z");
    const { slug, k, path } = await code(g); const p = new Client("phone");
    expect(await (await p.raw("GET", path)).text()).toContain("Member number");
    expect((await p.post("/api/checkins/entrance", { slug, k })).error?.code).toBe("who");
    const first = await p.ok("POST", "/api/checkins/entrance", { slug, k, phone, code: "1001" });
    expect(first).toMatchObject({ ok: true, name: "Bilal", gym: "Entrance", reason: null, repeat: false, timezone: "Asia/Karachi" });
    expect(JSON.stringify(first)).not.toContain("Ahmed"); // no more than a first name on the screen
    await setClock("2026-12-22T13:09:00Z");
    const again = await p.ok("POST", "/api/checkins/entrance", { slug, k });
    expect(again).toMatchObject({ ok: true, repeat: true, at: first.at }); // shows the real time of coming in
    await setClock("2026-12-22T13:11:00Z");
    expect(await p.ok("POST", "/api/checkins/entrance", { slug, k })).toMatchObject({ repeat: false });
    expect((await scansOf(g.gymId)).map((s) => [s.method, s.result])).toEqual([["qr", "allowed"], ["qr", "allowed"]]);
    expect((await g.owner.ok("GET", "/api/checkins")).counts).toMatchObject({ people: 1, allowed: 2 });
    // "Not you?" forgets the phone.
    expect((await p.call("DELETE", "/api/checkins/entrance", { slug, k })).status).toBe(200);
    expect((await p.post("/api/checkins/entrance", { slug, k })).status).toBe(401);
  });
  it("presses at the same moment store one visit", async () => {
    await setClock("2026-12-23T13:00:00Z");
    const { slug, k } = await code(g); const before = (await scansOf(g.gymId)).length;
    const r = await Promise.all(Array.from({ length: 5 }, () => new Client().post("/api/checkins/entrance", { slug, k, phone, code: "1001" })));
    expect(r.every((x) => x.status === 200)).toBe(true);
    expect((await scansOf(g.gymId)).length).toBe(before + 1);
  });
  it("shows red with the reason, and green right after paying", async () => {
    await setClock("2026-12-22T14:00:00Z");
    const ph = newPhone(); const late = await addMember(g, { code: 1002, name: "Late", due: "2026-12-10", phone: normalisePhone(ph) });
    const { slug, k } = await code(g); const p = new Client();
    expect(await p.ok("POST", "/api/checkins/entrance", { slug, k, phone: ph, code: "1002" })).toMatchObject({ ok: false, reason: "Fee overdue beyond grace period" });
    expect(await p.ok("POST", "/api/checkins/entrance", { slug, k })).toMatchObject({ ok: false, repeat: true });
    await pay(late, "2027-01-10"); await setClock("2026-12-22T14:01:00Z");
    expect(await p.ok("POST", "/api/checkins/entrance", { slug, k })).toMatchObject({ ok: true, repeat: false });
  });
  it("gives one answer for every wrong combination, and limits guessing", async () => {
    const { slug, k } = await code(g); const p = new Client();
    const tries = [{ phone, code: "1002" }, { phone: newPhone(), code: "1001" }, { phone: "abc", code: "1001" }, { phone, code: "99999999" }];
    const m = await Promise.all(tries.map((t) => p.post("/api/checkins/entrance", { slug, k, ...t })));
    expect(new Set(m.map((r) => `${r.status} ${r.error?.message}`)).size).toBe(1);
    let last = 0; for (let i = 0; i < 12; i++) last = (await p.post("/api/checkins/entrance", { slug, k, phone, code: String(2000 + i) })).status;
    expect(last).toBe(429);
    await sql()`delete from gymdost.rate_limits`;
  });
  it("a new code ends the old one, and only the owner makes one", async () => {
    const old = await code(g);
    for (const role of ["manager", "receptionist"] as const) { const s = await g.staff(role); expect((await s.post("/api/checkins/qr")).status).toBe(403); expect((await s.get("/api/checkins/qr")).status).toBe(200); }
    expect((await (await g.staff("trainer")).get("/api/checkins/qr")).status).toBe(403);
    const p = new Client(); await p.ok("POST", "/api/checkins/entrance", { ...pick(old), phone, code: "1001" });
    await g.owner.ok("POST", "/api/checkins/qr");
    expect((await p.post("/api/checkins/entrance", pick(old))).status).toBe(410);
    expect(await (await p.raw("GET", old.path)).text()).toContain("no longer works");
    expect((await p.post("/api/checkins/entrance", pick(await code(g)))).status).toBe(200); // the phone is still remembered
  });
  it("a phone remembered at one gym, or a forged cookie, is nobody at another", async () => {
    const other = await newGym("Other entrance"); const mine = await code(g), theirs = await code(other); const p = new Client();
    await p.ok("POST", "/api/checkins/entrance", { ...pick(mine), phone, code: "1001" });
    expect((await p.post("/api/checkins/entrance", pick(theirs))).status).toBe(401);
    expect((await p.post("/api/checkins/entrance", { ...pick(theirs), phone, code: "1001" })).status).toBe(404);
    const [name, value] = [...p.cookies].find(([n]) => n.startsWith("gd_visit_"))!;
    p.cookies.set(`gd_visit_${other.gymId.slice(0, 8)}`, value);
    expect((await p.post("/api/checkins/entrance", pick(theirs))).status).toBe(401);
    p.cookies.set(name, value.slice(0, -4) + "AAAA");
    expect((await p.post("/api/checkins/entrance", pick(mine))).status).toBe(401);
    p.cookies.set(name, "x.y"); expect((await p.post("/api/checkins/entrance", pick(mine))).status).toBe(401);
  });
  const pick = (c: { slug: string; k: string }) => ({ slug: c.slug, k: c.k });
  it("someone who left isn't let in", async () => {
    const ph = newPhone(); const id = await addMember(g, { code: 1050, due: "2099-01-01", phone: normalisePhone(ph) });
    await sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set archived_at = now() where id = ${id}`; });
    expect(await new Client().ok("POST", "/api/checkins/entrance", { ...pick(await code(g)), phone: ph, code: "1050" })).toMatchObject({ ok: false, reason: "No longer a member" });
    expect(ok).toBeTruthy();
  });
});

describe("the desk and the list", () => {
  it("a press that began first but got its turn last is the same visit", async () => {
    const g = await newGym("Turns"), id = await addMember(g, { code: 1001, name: "Quick", due: "2027-01-05" });
    await setClock("2026-12-23T13:00:00Z");
    await g.owner.ok("POST", "/api/checkins", { memberId: id });
    await setClock("2026-12-23T12:59:58Z");
    expect(await g.owner.ok("POST", "/api/checkins", { memberId: id })).toMatchObject({ repeat: true });
    expect(await scansOf(g.gymId)).toHaveLength(1);
  });
  it("staff check people in; trainers see only their own clients and change nothing", async () => {
    await setClock("2026-12-22T19:30:00Z"); // 00:30 on the 23rd in Lahore
    const g = await newGym("Desk"); const desk = await g.staff("receptionist"), trainer = await g.staff("trainer");
    const [t] = await sql()`select id from gymdost.staff where gym_id = ${g.gymId} and role = 'trainer'`;
    const client = await addMember(g, { code: 1001, name: "Client", due: "2027-01-01", trainer: t.id }), other = await addMember(g, { code: 1002, name: "Other", due: "2026-12-01" });
    expect(await desk.ok("POST", "/api/checkins", { memberId: client })).toMatchObject({ ok: true, repeat: false });
    expect(await desk.ok("POST", "/api/checkins", { memberId: client })).toMatchObject({ ok: true, repeat: true });
    expect(await desk.ok("POST", "/api/checkins", { memberId: other })).toMatchObject({ ok: false, reason: "Fee overdue beyond grace period" });
    expect((await trainer.post("/api/checkins", { memberId: client })).status).toBe(403);
    expect((await desk.post("/api/checkins", { memberId: "nope" })).status).toBe(422);
    const all = await desk.ok("GET", "/api/checkins");
    expect(all).toMatchObject({ date: "2026-12-23", counts: { people: 1, allowed: 1, blocked: 1, unknown: 0 }, more: false });
    expect(all.counts.hours[0]).toBe(1);
    expect((await desk.ok("GET", "/api/checkins?show=blocked")).items.map((i: any) => i.memberName)).toEqual(["Other"]);
    expect((await desk.ok("GET", "/api/checkins?date=2026-12-22")).items).toEqual([]);
    expect((await desk.ok("GET", "/api/checkins?date=2026-13-99&limit=-4")).date).toBe("2026-12-23");
    expect((await desk.ok("GET", "/api/checkins?limit=1")).more).toBe(true);
    const seen = await trainer.ok("GET", "/api/checkins");
    expect(seen.items.map((i: any) => i.memberName)).toEqual(["Client"]); expect(seen.counts.blocked).toBe(0);
  });
});
