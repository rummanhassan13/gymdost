import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Approval, Member, Plan } from "../src/lib/types";
import { withGym } from "../src/server/db";
import { recordPayment, reversePayment } from "../src/server/services/payments";
import { type Client, newGym, newPhone, setClock, sql, type TestGym } from "./helpers/client";

const add = (c: Client, g: TestGym, over: Record<string, unknown> = {}) => c.ok<Member>("POST", "/api/members", { name: "Bilal Ahmed", planId: g.planId, phone: newPhone(), optIn: true, ...over });
const get = async (c: Client, id: string) => (await c.ok("GET", `/api/members/${id}`)).member as Member;
const action = (c: Client, id: string, body: object) => c.post(`/api/members/${id}/action`, body);
const audits = async (g: TestGym) => (await sql()`select action, detail, actor from gymdost.audit where gym_id = ${g.gymId} order by id desc`).map((r) => ({ ...r })) as { action: string; detail: string; actor: string }[];
const userOf = async (g: TestGym, role: string) => (await sql()`select id, user_id from gymdost.staff where gym_id = ${g.gymId} and role = ${role} order by created_at desc limit 1`)[0] as unknown as { id: string; user_id: string };
/** Records a payment the way the payments part does, as this role. */
const pay = async (g: TestGym, role: "owner" | "manager" | "receptionist", today: string, memberId: string, amount: number) => {
  const { user_id } = await userOf(g, role);
  return withGym({ userId: user_id, gymId: g.gymId }, (tx) => recordPayment({ tx, gymId: g.gymId, userId: user_id, role, actor: role, today }, { memberId, amount, method: "cash", source: "desk" }));
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

let g: TestGym, other: TestGym, manager: Client, desk: Client, desk2: Client, trainer: Client, trainerId: string;
beforeAll(async () => {
  g = await newGym("People Gym"); other = await newGym("Other Gym");
  manager = await g.staff("manager", "Mina Manager"); desk = await g.staff("receptionist", "Dua Desk"); desk2 = await g.staff("receptionist", "Second Desk"); trainer = await g.staff("trainer", "Tariq Trainer");
  trainerId = (await userOf(g, "trainer")).id;
});
afterEach(() => setClock(null));

describe("adding and changing members", () => {
  it("adds one with the fee due today, a number, and a cleaned-up phone", async () => {
    const phone = newPhone();
    const m = await add(desk, g, { name: "  Ayesha Khan ", phone: `${phone.slice(0, 4)}-${phone.slice(4)}`, notes: "Knee injury" });
    expect(m).toMatchObject({ name: "Ayesha Khan", phone: `+92${phone.slice(1)}`, dueDate: today(), status: "due_today", access: true, price: 5000, optIn: true, lang: "roman" });
    expect(m.code).toBeGreaterThan(1000);
    const [row] = await sql()`select opt_in_at, anchor_day from gymdost.members where id = ${m.id}`;
    expect(row.opt_in_at).toBeTruthy();
    expect(row.anchor_day).toBe(Number(today().slice(8)));
    expect((await audits(g))[0]).toMatchObject({ action: "Added member", actor: "Dua Desk" });
  });
  it("refuses bad input with a clear message", async () => {
    const bad = async (over: object, status: number, re: RegExp) => {
      const r = await desk.post("/api/members", { name: "Bad Input", planId: g.planId, ...over });
      expect([r.status, r.error?.message]).toEqual([status, expect.stringMatching(re)]);
    };
    await bad({ phone: "12345" }, 422, /Pakistani mobile/);
    await bad({ name: " " }, 422, /name/);
    await bad({ joinDate: "2026-02-30" }, 422, /real date/);
    await bad({ joinDate: "1026-02-20" }, 400, /start date/);
    await bad({ planId: other.planId }, 400, /plans/);
    await bad({ planId: "nope" }, 422, /plan/);
    await bad({ trainerId: (await userOf(other, "owner")).id }, 400, /trainer/);
    await bad({ trainerId: (await userOf(g, "manager")).id }, 400, /trainer/);
    await bad({ customPrice: 12.5 }, 422, /whole rupees/);
  });
  it("adds only one when Add is pressed twice at once, but lets a family share a phone", async () => {
    const phone = newPhone();
    const rs = await Promise.all([1, 2, 3].map(() => desk.post("/api/members", { name: "Double Press", planId: g.planId, phone })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(rs.find((r) => r.status === 409)!.error!.data.memberId).toBe(rs.find((r) => r.status === 200)!.data.id);
    expect((await desk.post("/api/members", { name: "Their Sister", planId: g.planId, phone })).status).toBe(200);
    const none = await Promise.all([1, 2].map(() => desk.post("/api/members", { name: "No Phone", planId: g.planId })));
    expect(none.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("doesn't let the desk give free days or a cheaper fee while adding, in the app or the database", async () => {
    const r1 = await desk.post("/api/members", { name: "Free Month", planId: g.planId, dueDate: shift(today(), 30) });
    expect([r1.status, r1.error?.message]).toEqual([403, expect.stringMatching(/already paid/)]);
    expect((await desk.post("/api/members", { name: "Cheap", planId: g.planId, customPrice: 1 })).status).toBe(403);
    const m = await add(manager, g, { dueDate: shift(today(), 30), customPrice: 3000 });
    expect(m).toMatchObject({ dueDate: shift(today(), 30), price: 3000, customPrice: 3000, status: "active" });
    const { user_id } = await userOf(g, "receptionist");
    const insert = (over: Record<string, unknown>) => withGym({ userId: user_id, gymId: g.gymId }, (tx) => tx`insert into members ${tx({ gymId: g.gymId, code: 9_000_000 + Math.floor(Math.random() * 1e6), name: "x", planId: g.planId, joinDate: today(), dueDate: today(), anchorDay: 1, ...over })} returning id`);
    await expect(insert({})).resolves.toHaveLength(1);
    for (const over of [{ dueDate: shift(today(), 1) }, { customPrice: 1 }, { credit: 5000 }, { overrideUntil: "2030-01-01T00:00:00Z" }]) await expect(insert(over)).rejects.toThrow(/owner or manager/);
  });
  it("changes details, keeps the opt-in time, and leaves the due date alone", async () => {
    const m = await add(desk, g, { optIn: false });
    const phone = newPhone();
    const u = await desk.ok<Member>("PATCH", `/api/members/${m.id}`, { name: "New Name", phone, gender: "F", lang: "ur", notes: "Mornings", optIn: true, trainerId, joinDate: "2024-05-01" });
    expect(u).toMatchObject({ name: "New Name", phone: `+92${phone.slice(1)}`, gender: "F", lang: "ur", notes: "Mornings", optIn: true, trainerId, joinDate: "2024-05-01", dueDate: m.dueDate });
    const at = async () => (await sql()`select opt_in_at from gymdost.members where id = ${m.id}`)[0].opt_in_at as Date | null;
    const first = await at();
    expect(first).toBeTruthy();
    await desk.ok("PATCH", `/api/members/${m.id}`, { optIn: true, notes: "Evenings" });
    expect(await at()).toEqual(first);
    await desk.ok("PATCH", `/api/members/${m.id}`, { optIn: false });
    expect(await at()).toBeNull();
    expect((await desk.patch(`/api/members/${m.id}`, { dueDate: "2030-01-01" })).status).toBe(422);
    expect((await desk.patch(`/api/members/${m.id}`, { customPrice: 1 })).status).toBe(403);
    expect((await desk.patch(`/api/members/${m.id}`, { planId: other.planId })).status).toBe(400);
    const n = (await audits(g)).length;
    await desk.ok("PATCH", `/api/members/${m.id}`, { name: "New Name" });
    expect((await audits(g)).length).toBe(n); // nothing changed, nothing recorded
  });
  it("won't change someone into a copy of another member", async () => {
    const a = await add(desk, g, { name: "Same Person" });
    const b = await add(desk, g, { name: "Someone Else" });
    expect((await desk.patch(`/api/members/${b.id}`, { name: "same person", phone: a.phone })).status).toBe(409);
  });
  it("starts a new plan with the next fee, and a special price doesn't follow to the new plan", async () => {
    const { id: yearly } = await g.owner.ok("POST", "/api/plans", { name: "Yearly", price: 48000, months: 12 });
    const m = await add(desk, g);
    await pay(g, "receptionist", today(), m.id, 5000);
    const before = await get(desk, m.id);
    await desk.ok("PATCH", `/api/members/${m.id}`, { planId: yearly });
    const after = await get(desk, m.id);
    expect(after).toMatchObject({ planName: "Yearly", price: 48000, planMonths: 12, dueDate: before.dueDate });
    const d = await desk.ok("GET", `/api/members/${m.id}`);
    expect(d.payments[0]).toMatchObject({ planName: "Monthly", price: 5000, amount: 5000, memberName: m.name });
    expect(d.events[0]).toMatchObject({ kind: "plan", detail: "Monthly → Yearly" });
    const r = await pay(g, "receptionist", today(), m.id, 48000);
    expect(r.dueDate.slice(0, 4)).toBe(String(Number(before.dueDate.slice(0, 4)) + 1));

    const s = await add(manager, g, { customPrice: 3000 });
    const no = await desk.patch(`/api/members/${s.id}`, { planId: yearly });
    expect([no.status, no.error?.message]).toEqual([403, expect.stringMatching(/special price/)]);
    expect(await manager.ok("PATCH", `/api/members/${s.id}`, { planId: yearly })).toMatchObject({ customPrice: null, price: 48000 });
    expect(await manager.ok("PATCH", `/api/members/${s.id}`, { planId: g.planId, customPrice: 2500 })).toMatchObject({ customPrice: 2500, price: 2500 });
    expect(await manager.ok("PATCH", `/api/members/${s.id}`, { customPrice: null })).toMatchObject({ customPrice: null, price: 5000 });
  });
});

describe("other gyms and trainers", () => {
  it("answers 'not found' for another gym's member, plan and request", async () => {
    const m = await add(desk, g);
    const { id: req } = await desk.ok("POST", "/api/approvals", { memberId: m.id, kind: "extend", payload: { days: 3 }, reason: "Eid closing" });
    const o = other.owner;
    expect((await o.get(`/api/members/${m.id}`)).status).toBe(404);
    expect((await o.patch(`/api/members/${m.id}`, { name: "Stolen" })).status).toBe(404);
    for (const a of ["freeze", "extend", "override", "unfreeze", "archive", "restore"]) expect((await action(o, m.id, { action: a, days: 3, reason: "stolen" })).status, a).toBe(404);
    expect((await o.post(`/api/approvals/${req}`, { decision: "approve" })).status).toBe(404);
    expect((await o.post("/api/approvals", { memberId: m.id, kind: "override", reason: "let me in" })).status).toBe(404);
    expect((await o.patch(`/api/plans/${g.planId}`, { price: 1 })).status).toBe(404);
    expect(await o.ok("GET", "/api/approvals")).toEqual([]);
    expect((await o.ok<Member[]>("GET", "/api/members?archived=1")).length).toBe(0);
    expect(await get(desk, m.id)).toMatchObject({ name: m.name, dueDate: m.dueDate });
  });
  it("shows a trainer only their own clients, with nothing about phones or money", async () => {
    const mine = await add(manager, g, { name: "My Client", trainerId, customPrice: 4321, dueDate: shift(today(), -10), notes: "Bad shoulder" });
    const theirs = await add(desk, g, { name: "Not Mine" });
    await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result, reason) values (${g.gymId}, ${mine.id}, now(), 'desk', 'blocked', 'Fee overdue beyond grace period')`;
    const list = await trainer.ok<Member[]>("GET", "/api/members");
    expect(list.map((x) => x.id)).toContain(mine.id);
    expect(list.map((x) => x.id)).not.toContain(theirs.id);
    const d = await trainer.ok("GET", `/api/members/${mine.id}`);
    expect(d.member).toMatchObject({ name: "My Client", notes: "Bad shoulder", access: false, status: "active", accessReason: "Ask the front desk" });
    expect(d.payments).toEqual([]);
    expect(d.checkins).toHaveLength(1);
    const text = JSON.stringify([list, d]);
    for (const secret of ["phone", mine.phone!.slice(3), "4321", "price", "dueDate", "credit", "anchorDay", "overdue", "Fee", "lastReminder"]) expect(text, secret).not.toContain(secret);
    expect((await trainer.get(`/api/members/${theirs.id}`)).status).toBe(404);
    expect((await trainer.patch(`/api/members/${mine.id}`, { notes: "x" })).status).toBe(403);
    expect((await trainer.post("/api/members", { name: "Friend", planId: g.planId })).status).toBe(403);
    expect((await action(trainer, mine.id, { action: "override" })).status).toBe(403);
    for (const p of ["/api/plans", "/api/approvals"]) expect((await trainer.get(p)).status, p).toBe(403);
    expect((await trainer.post("/api/approvals", { memberId: mine.id, kind: "override", reason: "my client" })).status).toBe(403);
  });
});

describe("freeze, extend, let in, leave", () => {
  it("freezes for whole days and gives unused days back", async () => {
    await setClock("2027-01-10T07:00:00Z");
    const m = await add(manager, g, { dueDate: "2027-01-20" });
    await expect(action(manager, m.id, { action: "freeze", days: 0 })).resolves.toMatchObject({ status: 400 });
    await expect(action(manager, m.id, { action: "freeze", days: 181 })).resolves.toMatchObject({ status: 400 });
    const f = (await action(manager, m.id, { action: "freeze", days: 10, reason: "Travelling" })).data as Member;
    expect(f).toMatchObject({ status: "frozen", access: false, frozenUntil: "2027-01-19", dueDate: "2027-01-30" });
    expect((await action(manager, m.id, { action: "freeze", days: 5 })).status).toBe(409);
    await setClock("2027-01-13T07:00:00Z"); // 3 days used, 7 left
    expect((await action(manager, m.id, { action: "unfreeze" })).data).toMatchObject({ status: "active", access: true, dueDate: "2027-01-23", frozenUntil: null });
    expect((await action(manager, m.id, { action: "unfreeze" })).status).toBe(409);
  });
  it("ends a freeze by itself after its last day, on the gym's own calendar", async () => {
    await setClock("2027-02-01T07:00:00Z");
    const m = await add(manager, g, { dueDate: "2027-02-20" });
    await action(manager, m.id, { action: "freeze", days: 3 }); // 1, 2, 3 February
    await setClock("2027-02-03T18:30:00Z"); // still 3 February in Lahore
    expect((await get(manager, m.id)).status).toBe("frozen");
    await setClock("2027-02-03T19:30:00Z"); // 4 February in Lahore, still the 3rd in London
    expect(await get(manager, m.id)).toMatchObject({ status: "active", dueDate: "2027-02-23" });
  });
  it("keeps someone's own day when a freeze is taken back at once, also around the end of a month", async () => {
    await setClock("2027-02-10T07:00:00Z");
    const m = await add(manager, g, { dueDate: "2027-01-31" });
    await pay(g, "owner", "2027-02-10", m.id, 5000);
    expect((await get(manager, m.id)).dueDate).toBe("2027-02-28");
    await action(manager, m.id, { action: "freeze", days: 10 });
    expect((await action(manager, m.id, { action: "unfreeze" })).data).toMatchObject({ dueDate: "2027-02-28", anchorDay: 31 });
    expect((await pay(g, "owner", "2027-02-10", m.id, 5000)).dueDate).toBe("2027-03-31");
    // Paid while frozen, then the freeze is taken back the same day
    await action(manager, m.id, { action: "freeze", days: 30 });
    await pay(g, "owner", "2027-02-10", m.id, 5000);
    expect((await action(manager, m.id, { action: "unfreeze" })).data).toMatchObject({ dueDate: "2027-04-30", anchorDay: 31 });
    // An extension given during the freeze is not lost
    await action(manager, m.id, { action: "freeze", days: 10 });
    await action(manager, m.id, { action: "extend", days: 5, reason: "Eid closing" });
    expect((await action(manager, m.id, { action: "unfreeze" })).data).toMatchObject({ dueDate: "2027-05-05", anchorDay: 5 });
  });
  it("won't freeze a lapsed member, and asks for a reason to extend", async () => {
    const m = await add(manager, g, { dueDate: shift(today(), -40) });
    expect((await action(manager, m.id, { action: "freeze", days: 7 })).error?.message).toMatch(/lapsed/);
    expect((await action(manager, m.id, { action: "extend", days: 7 })).error?.message).toMatch(/reason/);
    expect((await action(manager, m.id, { action: "extend", days: 20, reason: "Was ill" })).data).toMatchObject({ dueDate: shift(today(), -20), status: "overdue" });
  });
  it("opens the door for exactly 24 hours", async () => {
    await setClock("2027-03-10T07:00:00Z");
    const m = await add(manager, g, { dueDate: "2027-03-01" });
    expect(m.access).toBe(false);
    expect((await action(manager, m.id, { action: "override", reason: "Pays tomorrow" })).data).toMatchObject({ access: true, accessReason: "Opened by staff", status: "overdue" });
    await setClock("2027-03-11T06:58:00Z"); expect((await get(manager, m.id)).access).toBe(true);
    await setClock("2027-03-11T07:02:00Z"); expect((await get(manager, m.id)).access).toBe(false);
  });
  it("keeps someone who left findable, closes the door, drops unsent reminders, and brings them back", async () => {
    const m = await add(desk, g, { name: "Going Away" });
    await sql()`insert into gymdost.messages (gym_id, member_id, template, phone, channel, status) values (${g.gymId}, ${m.id}, 'today', ${m.phone}, 'click', 'todo')`;
    for (const a of ["archive", "restore", "unfreeze"]) expect((await action(desk, m.id, { action: a })).error?.code).toBe("forbidden");
    expect((await action(manager, m.id, { action: "archive", reason: "Moved" })).data).toMatchObject({ status: "archived", access: false });
    expect((await sql()`select status from gymdost.messages where member_id = ${m.id}`)[0].status).toBe("skipped");
    expect((await desk.ok<Member[]>("GET", "/api/members")).some((x) => x.id === m.id)).toBe(false);
    expect((await desk.ok<Member[]>("GET", "/api/members?archived=1")).find((x) => x.id === m.id)?.status).toBe("archived");
    expect((await desk.patch(`/api/members/${m.id}`, { notes: "x" })).error?.code).toBe("archived");
    expect((await action(manager, m.id, { action: "freeze", days: 3 })).error?.code).toBe("archived");
    const again = await desk.post("/api/members", { name: "going away", planId: g.planId, phone: m.phone });
    expect([again.status, again.error?.code, again.error?.data.memberId]).toEqual([409, "was_member", m.id]);
    const twice = await Promise.all([action(manager, m.id, { action: "restore" }), action(g.owner, m.id, { action: "restore" })]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await get(desk, m.id)).status).toBe("due_today");
    expect((await desk.ok("GET", `/api/members/${m.id}`)).events.map((e: any) => e.kind)).toEqual(["restore", "archive", "joined"]);
  });
});

describe("requests from the desk", () => {
  const ask = (c: Client, memberId: string, kind: string, payload: object = {}, reason = "They asked nicely") => c.post("/api/approvals", { memberId, kind, payload, reason });
  const mine = async (c: Client) => c.ok<Approval[]>("GET", "/api/approvals");

  it("turns a direct attempt into an offer to ask, and changes nothing", async () => {
    const m = await add(desk, g);
    for (const [a, days] of [["freeze", 7], ["extend", 3], ["override", undefined]] as const) {
      const r = await action(desk, m.id, { action: a, days, reason: "please" });
      expect([r.status, r.error?.code, r.error?.data.kind]).toEqual([403, "needs_approval", a]);
    }
    expect(await get(desk, m.id)).toMatchObject({ dueDate: m.dueDate, frozenUntil: null, overrideUntil: null });
  });
  it("runs the action under the approver's name, once, even when two people approve together", async () => {
    const m = await add(manager, g, { name: "Freeze Me", dueDate: shift(today(), 10) });
    const { data } = await ask(desk, m.id, "freeze", { days: 7 }, "Hajj trip");
    const rs = await Promise.all([manager.post(`/api/approvals/${data.id}`, { decision: "approve" }), g.owner.post(`/api/approvals/${data.id}`, { decision: "approve" })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.error?.message).toMatch(/already approved/);
    expect(await get(manager, m.id)).toMatchObject({ status: "frozen", dueDate: shift(today(), 17) });
    const a = (await audits(g))[0];
    expect(a.action).toBe("Froze membership");
    expect(["Mina Manager", "Owner of People Gym"]).toContain(a.actor);
    expect(a.detail).toContain("Hajj trip (asked by Dua Desk)");
    expect((await mine(desk)).find((x) => x.id === data.id)).toMatchObject({ status: "approved", decidedName: a.actor, memberName: "Freeze Me" });
  });
  it("can't be approved by the desk, not even by whoever asked", async () => {
    const m = await add(desk, g);
    const { data } = await ask(desk, m.id, "override");
    expect((await desk.post(`/api/approvals/${data.id}`, { decision: "approve" })).status).toBe(403);
    const { user_id } = await userOf(g, "receptionist"); // the second receptionist
    const upd = await withGym({ userId: user_id, gymId: g.gymId }, (tx) => tx`update approvals set status = 'approved' where id = ${data.id} returning id`);
    expect(upd).toHaveLength(0);
    // nor filed as already approved, or in the owner's name
    const owner = (await userOf(g, "owner")).user_id;
    for (const o of [{ status: "approved", requestedBy: user_id }, { status: "pending", requestedBy: owner }])
      await expect(withGym({ userId: user_id, gymId: g.gymId }, (tx) => tx`insert into approvals ${tx({ gymId: g.gymId, memberId: m.id, kind: "extend", requestedName: "x", ...o })}`)).rejects.toThrow(/row-level security/);
    expect((await get(desk, m.id)).overrideUntil).toBeNull();
  });
  it("shows a receptionist only their own requests, but knows when a colleague already asked", async () => {
    const m = await add(desk, g);
    const [a, b] = await Promise.all([ask(desk, m.id, "extend", { days: 2 }), ask(desk, m.id, "extend", { days: 2 })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const r = await ask(desk2, m.id, "extend", { days: 5 });
    expect([r.status, r.error?.code]).toEqual([409, "already_asked"]);
    expect((await ask(desk2, m.id, "override")).status).toBe(200); // a different thing is fine
    expect((await mine(desk2)).filter((x) => x.memberId === m.id).map((x) => x.kind)).toEqual(["override"]);
    expect((await mine(manager)).filter((x) => x.memberId === m.id)).toHaveLength(2);
    // Once answered, it can be asked again
    const id = (await mine(desk)).find((x) => x.memberId === m.id)!.id;
    await manager.ok("POST", `/api/approvals/${id}`, { decision: "reject", note: "Only for Eid" });
    expect((await mine(desk)).find((x) => x.id === id)).toMatchObject({ status: "rejected", decisionNote: "Only for Eid", decidedName: "Mina Manager" });
    expect((await get(desk, m.id)).dueDate).toBe(m.dueDate);
    expect((await ask(desk2, m.id, "extend", { days: 5 })).status).toBe(200);
  });
  it("keeps the request open when it can't be done any more", async () => {
    const m = await add(desk, g);
    const { data } = await ask(desk, m.id, "extend", { days: 3 });
    await action(manager, m.id, { action: "archive" });
    const r = await manager.post(`/api/approvals/${data.id}`, { decision: "approve" });
    expect([r.status, r.error?.code]).toEqual([400, "archived"]);
    expect((await mine(manager)).find((x) => x.id === data.id)).toMatchObject({ status: "pending", memberStatus: "archived" });
    expect((await ask(desk, m.id, "override")).error?.code).toBe("archived");
    await manager.ok("POST", `/api/approvals/${data.id}`, { decision: "reject" });
    expect((await manager.post(`/api/approvals/${data.id}`, { decision: "approve" })).status).toBe(409);
  });
  it("checks requests before the owner has to", async () => {
    const m = await add(desk, g);
    const code = async (kind: string, payload: object, reason?: string) => (await ask(desk, m.id, kind, payload, reason)).error?.code;
    expect(await code("extend", { days: 91 })).toBe("bad_days");
    expect(await code("freeze", {})).toBe("bad_days");
    expect(await code("extend", { days: 3 }, " ")).toBe("reason");
    expect(await code("accept_short", { amount: 5000, method: "cash" })).toBe("not_short");
    expect(await code("accept_short", { amount: 4000 })).toBe("bad_method");
    expect(await code("accept_short", { amount: 4000, method: "raast" })).toBe("ref_needed");
    expect(await code("delete", {})).toBe("invalid");
  });
  it("accepts a short payment: records it, renews in full, and dates it to when it was taken", async () => {
    await setClock("2027-05-10T07:00:00Z");
    const m = await add(desk, g);
    const { data } = await ask(desk, m.id, "accept_short", { amount: 4000, method: "raast", ref: "tx-99 ab" }, "Student");
    await setClock("2027-05-11T09:00:00Z");
    const r = await manager.ok("POST", `/api/approvals/${data.id}`, { decision: "approve" });
    expect(r.payment).toMatchObject({ renewed: true, dueDate: "2027-06-10", creditAfter: 0 });
    const d = await desk.ok("GET", `/api/members/${m.id}`);
    expect(d.payments[0]).toMatchObject({ amount: 4000, discount: 1000, ref: "tx-99 ab", recordedName: "Mina Manager", paidAt: expect.stringContaining("2027-05-10") });
    const used = await ask(desk, (await add(desk, g)).id, "accept_short", { amount: 4000, method: "bank", ref: "TX99AB" });
    expect([used.status, used.error?.code]).toEqual([409, "duplicate_ref"]);
  });
  it("won't count the same cash twice when the desk also recorded it as a part payment", async () => {
    const m = await add(desk, g);
    const { data } = await ask(desk, m.id, "accept_short", { amount: 4000, method: "cash" });
    const p = await pay(g, "receptionist", today(), m.id, 4000);
    const r = await manager.post(`/api/approvals/${data.id}`, { decision: "approve" });
    expect([r.status, r.error?.code]).toEqual([409, "paid_twice"]);
    const owner = await userOf(g, "owner");
    await withGym({ userId: owner.user_id, gymId: g.gymId }, (tx) => reversePayment({ tx, gymId: g.gymId, userId: owner.user_id, role: "owner", actor: "owner", today: today() }, p.paymentId, "Entered twice"));
    expect((await manager.post(`/api/approvals/${data.id}`, { decision: "approve" })).status).toBe(200);
    expect((await get(desk, m.id)).credit).toBe(0);
  });
});

describe("plans", () => {
  let p: TestGym, boss: Client, front: Client;
  beforeAll(async () => { p = await newGym("Plans Gym"); boss = await p.staff("manager"); front = await p.staff("receptionist"); });
  const plans = () => front.ok<Plan[]>("GET", "/api/plans");

  it("lists plans with their members, and only owner and manager change them", async () => {
    await add(front, p); const gone = await add(front, p, { name: "Leaver" });
    await action(boss, gone.id, { action: "archive" });
    expect((await plans())[0]).toMatchObject({ name: "Monthly", price: 5000, months: 1, active: true, members: 1 });
    expect((await front.post("/api/plans", { name: "Free", price: 0, months: 1 })).status).toBe(403);
    expect((await front.patch(`/api/plans/${p.planId}`, { price: 1 })).status).toBe(403);
    expect((await boss.post("/api/plans", { name: "monthly", price: 1, months: 1 })).status).toBe(409);
    expect((await boss.post("/api/plans", { name: "Bad", price: 1, months: 0 })).status).toBe(422);
    expect((await boss.post("/api/plans", { name: "Bad", price: -5, months: 1 })).status).toBe(422);
    expect((await boss.post("/api/plans", { name: "Bad", price: 10.5, months: 1 })).status).toBe(422);
  });
  it("changes the next fee, never a past payment", async () => {
    const m = await add(front, p);
    await pay(p, "receptionist", today(), m.id, 5000);
    await boss.ok("PATCH", `/api/plans/${p.planId}`, { price: 6000 });
    const d = await front.ok("GET", `/api/members/${m.id}`);
    expect(d.member.price).toBe(6000);
    expect(d.payments[0]).toMatchObject({ price: 5000, amount: 5000 });
    expect((await audits(p))[0]).toMatchObject({ action: "Changed plan", detail: "Monthly · PKR 5,000 → PKR 6,000" });
    expect((await pay(p, "receptionist", today(), m.id, 5000)).renewed).toBe(false);
  });
  it("retires and brings back, but never the last one, even when two are retired at once", async () => {
    expect((await boss.patch(`/api/plans/${p.planId}`, { active: false })).error?.code).toBe("last_plan");
    const { id } = await boss.ok("POST", "/api/plans", { name: "Three months", price: 14000, months: 3 });
    const m = await add(front, p, { planId: id });
    const rs = await Promise.all([boss.patch(`/api/plans/${id}`, { active: false }), p.owner.patch(`/api/plans/${p.planId}`, { active: false })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    for (const x of [id, p.planId]) await boss.ok("PATCH", `/api/plans/${x}`, { active: true });
    await boss.ok("PATCH", `/api/plans/${id}`, { active: false });
    expect((await plans()).at(-1)).toMatchObject({ id, active: false, members: 1 });
    expect(await get(front, m.id)).toMatchObject({ planName: "Three months", price: 14000 }); // members on it stay
    expect((await front.post("/api/members", { name: "Too late", planId: id })).status).toBe(400);
    await boss.ok("POST", "/api/plans", { name: "Three Months", price: 15000, months: 3 });
    expect((await boss.patch(`/api/plans/${id}`, { active: true })).error?.code).toBe("duplicate_plan");
  });
});

describe("with 1,500 members", () => {
  const db = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  afterAll(() => db.end());
  it("lists them quickly", async () => {
    const big = await newGym("Big Gym");
    await db.unsafe(`set search_path = gymdost, pg_temp;
      insert into gymdost.members (gym_id, code, name, phone, plan_id, join_date, due_date, anchor_day, opt_in)
        select '${big.gymId}', 1000 + i, 'Member ' || i, '+92300' || lpad(i::text, 7, '0'), '${big.planId}', current_date - 300, current_date - 40 + (i % 75), 1 + i % 28, true from generate_series(1, 1500) i;
      insert into gymdost.checkins (gym_id, member_id, at, method, result)
        select m.gym_id, m.id, now() - (n || ' days')::interval - random() * interval '1 hour', 'fingerprint', case when n % 20 = 0 then 'blocked' else 'allowed' end from gymdost.members m, generate_series(1, 180) n where m.gym_id = '${big.gymId}';
      insert into gymdost.messages (gym_id, member_id, template, phone, channel, status, created_at)
        select m.gym_id, m.id, (array['before','today','overdue','confirmed'])[1 + n % 4], m.phone, 'click', 'opened', now() - (n * 8 || ' days')::interval from gymdost.members m, generate_series(1, 24) n where m.gym_id = '${big.gymId}';
      `);
    for (const t of ["members", "checkins", "messages"]) await db.unsafe(`vacuum analyze gymdost.${t}`); // autovacuum does this in real life
    await big.owner.ok("GET", "/api/members"); // the dev server compiles on the first call
    const times: number[] = [];
    let bytes = 0;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      const list = await big.owner.ok<Member[]>("GET", "/api/members");
      times.push(performance.now() - t);
      bytes = JSON.stringify(list).length;
      expect(list).toHaveLength(1500);
      expect(list[0]).toMatchObject({ visits30: expect.any(Number), lastReminder: { template: "today", status: "opened" } });
    }
    const median = times.sort((a, b) => a - b)[2];
    console.log(`GET /api/members with 1,500 members: ${times.map(Math.round).join(", ")} ms, ${Math.round(bytes / 1024)} KB before compression`);
    expect(median).toBeLessThan(1500); // generous, the machine is shared; see the report for real numbers
  });
});
