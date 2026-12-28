import Papa from "papaparse";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { csvCell } from "../src/lib/csv";
import { looksClean, type InboxItem } from "../src/lib/inbox";
import { comingLess } from "../src/lib/members";
import type { Member } from "../src/lib/types";
import { type Client, newGym, setClock, type TestGym } from "./helpers/client";
import { sql } from "./helpers/gymdb";

let code = 100;
async function member(g: TestGym, due: string, o: Record<string, unknown> = {}) {
  const row = { gym_id: g.gymId, code: ++code, name: `M${code}`, phone: "+923000000002", plan_id: g.planId, join_date: "2026-01-01", due_date: due, anchor_day: Number(due.slice(8)), opt_in: true, ...o };
  return (await sql()`insert into gymdost.members ${sql()(row as any)} returning id`)[0].id as string;
}
const pay = (c: Client, memberId: string, amount: number, extra: object = {}) => c.ok("POST", "/api/payments", { memberId, amount, method: "cash", ...extra });
const money = async (g: TestGym) => (await g.owner.ok("GET", "/api/dashboard")).money;
afterAll(() => setClock(null));

describe("collected, outstanding and expected", () => {
  beforeEach(() => setClock("2026-12-22T10:00:00Z"));
  it("counts exactly who still has to pay this month", async () => {
    const g = await newGym("Sums");
    expect(await money(g)).toEqual({ collected: 0, outstanding: 0, outstandingCount: 0, expected: 0 });
    const [q] = await sql()`insert into gymdost.plans (gym_id, name, price, months) values (${g.gymId}, 'Quarter', 12000, 3) returning id`;
    await member(g, "2026-12-31"); //                                        5,000  last day of the month
    await member(g, "2027-01-01"); //                                            0  next month
    await member(g, "2026-12-10", { custom_price: 3000 }); //                3,000  own price
    await member(g, "2026-12-28", { credit: 2000 }); //                      3,000  part paid
    await member(g, "2026-11-25"); //                                       10,000  late since November, and December's falls due on the 25th
    await member(g, "2026-11-25", { plan_id: q.id }); //                    12,000  quarterly: one fee only
    await member(g, "2027-01-15", { credit: -1500 }); //                     1,500  nothing due yet, but owes from before
    await member(g, "2027-01-15", { credit: 700 }); //                           0
    await member(g, "2026-12-15", { custom_price: 0 }); //                       0  free
    await member(g, "2026-11-20"); //                                            0  32 days late: lapsed
    await member(g, "2026-12-29", { frozen_from: "2026-12-20", frozen_until: "2026-12-26" }); // 0  frozen today
    await member(g, "2026-12-20", { archived_at: "2026-12-21T00:00:00Z" }); //   0  left
    expect(await money(g)).toEqual({ collected: 0, outstanding: 34500, outstandingCount: 6, expected: 34500 });
    await setClock("2026-12-26T19:30:00Z"); // half past midnight on the 27th: the freeze is over, and 25 Nov has lapsed
    expect((await money(g)).outstanding).toBe(34500 + 5000 - 22000);
  });
  it("moves money from outstanding to collected as it arrives, and back when it's reversed", async () => {
    const g = await newGym("Moves");
    const m = await member(g, "2026-12-20");
    await pay(g.owner, m, 2000);
    expect(await money(g)).toEqual({ collected: 2000, outstanding: 3000, outstandingCount: 1, expected: 5000 });
    const p = await pay(g.owner, m, 3000);
    expect(await money(g)).toEqual({ collected: 5000, outstanding: 0, outstandingCount: 0, expected: 5000 });
    await g.owner.ok("POST", `/api/payments/${p.paymentId}/reverse`, { reason: "Bounced" });
    expect(await money(g)).toEqual({ collected: 2000, outstanding: 3000, outstandingCount: 1, expected: 5000 });
  });
  it("starts the month at midnight in the gym's city", async () => {
    const g = await newGym("Edges");
    await setClock("2026-11-30T18:59:00Z"); await pay(g.owner, await member(g, "2026-11-30"), 5000);
    expect((await money(g)).collected).toBe(5000);
    await setClock("2026-11-30T19:01:00Z");
    expect((await money(g)).collected).toBe(0);
    await sql()`update gymdost.gyms set timezone = 'Europe/London' where id = ${g.gymId}`;
    expect((await money(g)).collected).toBe(5000); // still November there
  });
});

describe("Today", () => {
  let g: TestGym, desk: Client;
  beforeAll(async () => {
    await setClock("2026-12-22T10:00:00Z"); // 3 pm in Karachi
    g = await newGym("Today Gym"); desk = await g.staff("receptionist");
  });
  it("shows a new gym what to do first, ticked from what is really there", async () => {
    const steps = async () => Object.fromEntries(((await g.owner.ok("GET", "/api/dashboard")).setup ?? []).map((s: any) => [s.key, s.done]));
    expect(await steps()).toEqual({ raast: false, plans: false, members: false, door: false, qr: false });
    await g.owner.ok("PATCH", "/api/gym", { raastId: "gym@example" });
    await sql()`update gymdost.plans set price = 4500 where id = ${g.planId}`;
    expect(await steps()).toMatchObject({ raast: true, plans: true, members: false });
    const m = await member(g, "2026-12-22");
    await sql()`insert into gymdost.devices (gym_id, name, serial) values (${g.gymId}, 'Door', ${"T" + Date.now()})`;
    expect(await steps()).toMatchObject({ members: true, door: false }); // added, but it has never called in
    await sql()`update gymdost.devices set last_seen_at = now() where gym_id = ${g.gymId}`;
    expect(await steps()).toMatchObject({ door: true, qr: false });
    await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) values (${g.gymId}, ${m}, '2026-12-22T01:10:00Z', 'qr', 'allowed')`;
    expect((await g.owner.ok("GET", "/api/dashboard")).setup).toBeNull();
    expect((await desk.ok("GET", "/api/dashboard")).setup).toBeNull();
  });
  it("doesn't send a manager to do what only the owner can", async () => {
    const b = await newGym("Two Bosses"), mgr = await b.staff("manager");
    const keys = async (c: Client) => (await c.ok("GET", "/api/dashboard")).setup.map((s: any) => s.key);
    expect(await keys(b.owner)).toEqual(["raast", "plans", "members", "door", "qr"]);
    expect(await keys(mgr)).toEqual(["plans", "members", "door", "qr"]);
  });
  it("says how many screenshots look clean by the same rule as the inbox", async () => {
    const b = await newGym("Clean Gym"), m = await member(b, "2026-12-22");
    const item = (o: object) => sql()`insert into gymdost.inbox_items ${sql()({ gym_id: b.gymId, via: "link", read_status: "done", amount: 5000, member_id: m, received_at: "2026-12-22T09:00:00Z", ...o } as any)}`;
    await item({ txn_id: "AAA111", txn_norm: "AAA111", paid_on: "2026-12-22T05:00:00Z" });
    await item({ txn_id: "AAA222", txn_norm: "AAA222", paid_on: "2026-12-22T05:00:00Z", amount: 100 }); // short
    await item({ txn_id: "AAA333", txn_norm: "AAA333", paid_on: "2026-12-22T05:00:00Z", member_id: null }); // nobody picked
    const { items } = await b.owner.ok("GET", "/api/inbox"), { inbox } = await b.owner.ok("GET", "/api/dashboard");
    expect(items.map((i: InboxItem) => looksClean(i)).filter(Boolean)).toHaveLength(1);
    expect(inbox).toMatchObject({ pending: 3, clean: 1, flagged: 2 });
  });
  it("counts members, nudges and check-ins by hour on the gym's clock", async () => {
    await member(g, "2026-12-21", { name: "One late" }); await member(g, "2026-12-10", { name: "Long late", opt_in: false });
    await member(g, "2026-12-29", { name: "Soon" }); await member(g, "2027-01-20", { name: "Fine" }); await member(g, "2026-11-01", { name: "Lapsed" });
    const who = await member(g, "2027-01-20", { name: "Visitor" });
    const visit = (at: string, result = "allowed") => sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) values (${g.gymId}, ${who}, ${at}, 'fingerprint', ${result})`;
    await visit("2026-12-21T18:59:00Z"); // 11:59 pm yesterday
    await visit("2026-12-21T19:05:00Z"); // 12:05 am today
    await visit("2026-12-22T03:00:00Z", "blocked");
    for (const d of ["18", "19", "20"]) await visit(`2026-12-${d}T13:30:00Z`); // 6 pm
    const d = await g.owner.ok("GET", "/api/dashboard");
    expect(d.members).toEqual({ active: 4, frozen: 0, dueWeek: 2, dueToday: 1, overdue: 2, paused: 1, quiet: null });
    expect(d.nudge.rows.map((r: any) => [r.name, r.owed, r.access, r.canMessage])).toEqual([["Long late", 4500, false, false], ["One late", 4500, true, true], [expect.any(String), 4500, true, true]]);
    expect(d.nudge.total).toBe(3);
    expect(d.checkins).toMatchObject({ today: 2, blocked: 1, hour: 15 });
    expect(d.checkins.counts[0]).toBe(1); expect(d.checkins.counts[6]).toBe(1);
    expect(d.checkins.usual[18]).toBeCloseTo(3 / 4); expect(d.checkins.usual[23]).toBeCloseTo(1 / 4); // four earlier days so far
  });
  it("counts people coming less often once there are 30 days to look at", async () => {
    await sql()`insert into gymdost.checkins (gym_id, at, method, result) values (${g.gymId}, '2026-11-20T10:00:00Z', 'fingerprint', 'allowed')`;
    await member(g, "2026-12-15", { name: "Late too" });
    await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) select gym_id, id, '2026-10-01T10:00:00Z', 'qr', 'allowed' from gymdost.members where gym_id = ${g.gymId} and name in ('Soon', 'Fine', 'Late too')`; // long ago
    expect((await g.owner.ok("GET", "/api/dashboard")).members.quiet).toBe(3); // "Soon", "Fine" and the first member; "Visitor" came 5 times, "Late too" isn't paying, and the rest never came at all
    const list: Member[] = await g.owner.ok("GET", "/api/members"); // the filter on the Members page counts the same people
    expect(list.filter((m) => comingLess(m, "2026-12-22")).map((m) => m.name).sort()).toEqual(["Fine", expect.stringMatching(/^M\d+$/), "Soon"]);
  });
  it("lists open requests", async () => {
    const [{ user_id: u }] = await sql()`select user_id from gymdost.staff where gym_id = ${g.gymId} and role = 'receptionist'`;
    const m = await member(g, "2027-01-01", { name: "Asker" });
    await sql()`insert into gymdost.approvals (gym_id, member_id, kind, payload, reason, requested_by, requested_name) values (${g.gymId}, ${m}, 'extend', '{"days":3}', 'Was ill', ${u}, 'Desk')`;
    expect((await g.owner.ok("GET", "/api/dashboard")).requests).toEqual([expect.objectContaining({ memberName: "Asker", kind: "extend", payload: { days: 3 }, requestedName: "Desk" })]);
  });
  it("keeps every total away from a receptionist, and the page away from a trainer", async () => {
    await pay(desk, await member(g, "2026-12-22"), 4500);
    const d = await desk.ok("GET", "/api/dashboard");
    expect(d).toMatchObject({ money: null, summary: null, audit: null, setup: null, paidToday: 1, inbox: { amount: null } });
    const o = await g.owner.ok("GET", "/api/dashboard");
    expect(o.money.collected).toBe(4500); expect(o.summary.text).toContain("4,500"); expect(o.audit.length).toBeGreaterThan(1);
    expect((await (await g.staff("trainer")).get("/api/dashboard")).status).toBe(403);
    expect((await desk.get("/api/audit")).status).toBe(403);
  });
  it("shows the audit trail page by page, and searches it", async () => {
    const mgr = await g.staff("manager");
    await sql()`insert into gymdost.audit (gym_id, actor, action, detail) select ${g.gymId}, 'Robot', 'Tested', 'Line ' || i from generate_series(1, 120) i`;
    const one = await mgr.ok("GET", "/api/audit"), two = await mgr.ok("GET", `/api/audit?before=${one.next}`);
    expect(one.rows[0].detail).toBe("Line 120"); expect(one.rows).toHaveLength(50); expect(two.rows[0].detail).toBe("Line 70");
    expect((await mgr.ok("GET", "/api/audit?q=line%201")).rows).toHaveLength(32);
    const b = await newGym("Nosy Gym");
    expect((await b.owner.ok("GET", "/api/audit?q=Tested")).rows).toHaveLength(0);
  });
});

describe("exports", () => {
  let g: TestGym;
  const read = async (c: Client, what: string) => {
    const r = await c.raw("GET", `/api/export/${what}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    return { status: r.status, headers: r.headers, csv, rows: Papa.parse<Record<string, string>>(csv.replace(/^\ufeff/, ""), { header: true, skipEmptyLines: true }).data };
  };
  beforeAll(async () => {
    await setClock("2026-12-22T20:30:00Z"); // 01:30 on the 23rd
    g = await newGym("Export Gym");
    const evil = await member(g, "2026-12-20", { code: 7, name: '=HYPERLINK("http://x","Ali"), "Jr"', notes: "line one\nline two; end", credit: -500 });
    await member(g, "2026-12-20", { code: 8, name: "محمد علی", phone: null, archived_at: "2026-12-01T00:00:00Z" });
    await pay(g.owner, evil, 6000, { method: "raast", ref: "1234567890123456789" });
    await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) values (${g.gymId}, ${evil}, now(), 'qr', 'allowed')`;
  });
  it("quotes properly, opens Urdu in Excel and never starts a formula", async () => {
    const m = await read(g.owner, "members");
    expect(m.csv.startsWith("\ufeffNumber,Name,Phone")).toBe(true);
    expect(m.headers.get("content-disposition")).toBe('attachment; filename="members-2026-12-23.csv"');
    expect(m.rows).toHaveLength(2);
    expect(m.rows[0]).toMatchObject({ Number: "7", Name: `'=HYPERLINK("http://x","Ali"), "Jr"`, Phone: "0300 0000002", Notes: "line one\nline two; end", "Next due": "2027-01-20", "Paid ahead (PKR)": "500" });
    expect(m.rows[1]).toMatchObject({ Name: "محمد علی", Status: "Left", Phone: "" });
    const p = await read(g.owner, "payments");
    expect(p.rows[0]).toMatchObject({ Receipt: "1", "Paid on": "2026-12-23", Time: "01:30", "Amount (PKR)": "6000", "Transaction ID": "'1234567890123456789", Status: "Confirmed" });
    expect((await read(g.owner, "checkins")).rows[0]).toMatchObject({ "Member number": "7", How: "QR code", Result: "Let in" });
    expect((await read(g.owner, "audit")).rows.map((r) => r.What)).toContain("Downloaded records");
    expect((await read(g.owner, "payments?month=2026-11")).rows).toHaveLength(0);
    expect((await read(g.owner, "users")).status).toBe(404);
  });
  it("is only for the owner and manager, and only their own gym", async () => {
    expect((await read(await g.staff("manager"), "payments")).status).toBe(200);
    for (const r of ["receptionist", "trainer"] as const) { const c = await g.staff(r); for (const w of ["members", "payments", "checkins", "audit"]) expect((await read(c, w)).status, `${r} ${w}`).toBe(403); }
    const other = await newGym("Curious Gym");
    expect((await read(other.owner, "members")).rows).toHaveLength(0);
  });
  it("still works after the plan has ended, when nothing can be changed", async () => {
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${g.gymId}`;
    expect((await read(g.owner, "members")).rows).toHaveLength(2);
    expect((await g.owner.post("/api/payments", { memberId: g.planId, amount: 1, method: "cash" })).status).toBe(402);
    expect((await g.owner.post("/api/import", { fileName: "x", rows: [], dryRun: true })).status).toBe(402);
  });
  it("sends a big list in pieces without losing a row", async () => {
    const b = await newGym("Big Gym");
    await sql()`insert into gymdost.checkins (gym_id, code, at, method, result) select ${b.gymId}, i::text, now() - i * interval '1 minute', 'fingerprint', 'unknown' from generate_series(1, 7001) i`;
    expect((await read(b.owner, "checkins")).rows).toHaveLength(7001);
  });
  it("guards single cells", () => {
    for (const bad of ["=1+1", "+92300", "-5", "@SUM(A1)", "\t=1", " =1", "＝1", "\r=1"]) expect(csvCell(bad), JSON.stringify(bad)).toMatch(/^"?'/);
    expect(csvCell(-5)).toBe("-5"); expect(csvCell("A-1")).toBe("A-1"); expect(csvCell(null)).toBe(""); expect(csvCell('a"b')).toBe('"a""b"');
  });
});
