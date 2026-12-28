import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates";
import { reversePayment } from "../src/server/services/payments";
import { freeze } from "../src/server/services/members";
import { type Client, newGym, sql, type TestGym } from "./helpers/client";
import { addMember, clock, inGym, messagesOf, pay, phoneOf, setGym, TZ } from "./helpers/messages";

const today = todayIn(TZ);
const act = (c: Client, id: string, action: string, shown?: string) => c.post(`/api/messages/${id}`, { action, ...(shown ? { shown } : {}) });
const next = async (c: Client) => (await c.ok("POST", "/api/messages/next")) as { item: any; left: number };
const list = async (c: Client) => (await c.ok("GET", "/api/messages")).items as any[];
const remind = (c: Client, memberIds: string[], template?: string) => c.post("/api/messages/remind", { memberIds, template });
const row = async (id: string) => (await sql()`select * from gymdost.messages where id = ${id}`)[0];

describe("sending with one tap", () => {
  let g: TestGym, desk: Client, manager: Client, trainer: Client;
  beforeAll(async () => {
    g = await newGym("One Tap Gym");
    await setGym(g, { raast_id: "03000000000", account_title: "One Tap", auto_reminders: false });
    [desk, manager, trainer] = [await g.staff("receptionist", "Sana"), await g.staff("manager", "Bilal"), await g.staff("trainer", "Coach")];
  });
  beforeEach(async () => { await sql()`update gymdost.messages set status = 'skipped', claimed_until = null where gym_id = ${g.gymId} and status = 'todo'`; });

  it("shows receipts first, newest on top, then the longest overdue, worded in each member's language", async () => {
    const [soon, late, later, ur] = [await addMember(g, { name: "Soon Khan", due: addDays(today, 3) }), await addMember(g, { name: "Late Khan", due: addDays(today, -1) }), await addMember(g, { name: "Later Khan", due: addDays(today, -9), lang: "roman" }), await addMember(g, { name: "علی رضا", due: today, lang: "ur" })];
    expect((await remind(desk, [soon, late, later, ur])).data).toMatchObject({ added: 4, already: 0, skipped: 0 });
    await pay(g, today, await addMember(g, { name: "First Payer", due: today })); await pay(g, today, await addMember(g, { name: "Second Payer", due: today }), 2000);
    const items = await list(desk);
    expect(items.map((i) => [i.memberName, i.template])).toEqual([["Second Payer", "partial"], ["First Payer", "confirmed"], ["Later Khan", "overdue"], ["Late Khan", "overdue"], ["علی رضا", "today"], ["Soon Khan", "before"]]);
    expect(items[0].body).toMatch(/PKR 2,000.*PKR 3,000 is still needed/);
    expect(items[4].body.startsWith("\u200fعلی، آج")).toBe(true);
    for (const i of items) {
      const u = new URL(i.url);
      expect(u.href.startsWith(`https://wa.me/${i.phone.slice(1)}?text=`)).toBe(true);
      expect(u.searchParams.get("text")).toBe(i.body);
      expect(i.body).not.toMatch(/[{}]/);
    }
    expect((await desk.ok("GET", "/api/messages/counts")).toSend).toBe(6);
    expect((await desk.ok("GET", "/api/me")).toSend).toBe(6);
  });

  it("goes through the list, remembers who did what, and undoes", async () => {
    const ids = [await addMember(g, { name: "Aa", due: addDays(today, -3) }), await addMember(g, { name: "Bb", due: addDays(today, -2) }), await addMember(g, { name: "Cc", due: addDays(today, -1) })];
    await remind(desk, ids);
    const a = await next(desk);
    expect([a.item.memberName, a.left]).toEqual(["Aa", 3]);
    expect((await act(desk, a.item.id, "open", a.item.rev)).status).toBe(200);
    expect(await row(a.item.id)).toMatchObject({ status: "opened", acted_name: "Sana", body: a.item.body });
    expect((await row(a.item.id)).sent_at).toBeTruthy();
    expect((await act(desk, a.item.id, "open", a.item.rev)).status).toBe(200); // the first answer got lost, so the phone asked again
    const b = await next(desk);
    expect((await act(desk, b.item.id, "skip")).status).toBe(200);
    expect((await act(desk, a.item.id, "failed")).status).toBe(200); // found out in WhatsApp
    expect(await row(a.item.id)).toMatchObject({ status: "failed", error: "Not on WhatsApp", sent_at: null });
    const c = await next(desk);
    expect([c.item.memberName, c.left]).toEqual(["Cc", 1]);
    await act(desk, c.item.id, "open", c.item.rev);
    expect(await next(desk)).toEqual({ item: null, left: 0 });
    // undo brings back the skipped one, on top of nothing else
    expect((await act(manager, b.item.id, "undo")).status).toBe(200);
    expect((await list(desk)).map((i) => i.memberName)).toEqual(["Bb"]);
    const h = await desk.ok("GET", "/api/messages?view=history&status=failed&q=aa");
    expect(h.items.map((x: any) => [x.memberName, x.error, x.actedName])).toEqual([["Aa", "Not on WhatsApp", "Sana"]]);
    const audit = (await sql()`select action from gymdost.audit where gym_id = ${g.gymId} and entity = 'message' and entity_id = ${a.item.id} order by id`).map((x) => x.action);
    expect(audit).toEqual(["Opened a WhatsApp message", "Marked a number as not on WhatsApp"]);
    // the number is flagged next time
    await sql()`update gymdost.messages set dedupe_key = null where gym_id = ${g.gymId}`;
    await remind(desk, [ids[0]]);
    expect((await list(desk)).find((i) => i.memberName === "Aa").badNumber).toBe(true);
  });

  it("two people at once never get the same message, however fast they are", async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => addMember(g, { name: `Race ${String(i).padStart(2, "0")}`, due: addDays(today, -1) })));
    await remind(desk, ids);
    const seen: string[] = [];
    const work = async (c: Client) => { for (;;) { const { item } = await next(c); if (!item) return; seen.push(item.id); expect((await act(c, item.id, "open", item.rev)).status).toBe(200); } };
    await Promise.all([work(desk), work(manager), work(g.owner)]);
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
  });
  it("keeps a message for the person who has it on screen, until they leave or the hold runs out", async () => {
    await remind(desk, [await addMember(g, { name: "Held", due: today })]);
    const { item } = await next(desk);
    expect((await next(desk)).item.id).toBe(item.id); // a refresh shows the same one
    expect(await next(manager)).toEqual({ item: null, left: 0 });
    expect((await list(manager))[0].takenBy).toBe("Sana");
    expect((await list(desk))[0].takenBy).toBeNull();
    for (const [action, shown] of [["open", item.rev], ["claim"], ["skip"], ["failed"]] as const) {
      const r = await act(manager, item.id, action, shown);
      expect([action, r.status, r.error?.code]).toEqual([action, 409, "taken"]);
    }
    await act(manager, item.id, "release"); // not theirs to release
    expect((await next(manager)).item).toBeNull();
    await act(desk, item.id, "release");
    expect((await next(manager)).item.id).toBe(item.id);
    await sql()`update gymdost.messages set claimed_until = now() - interval '1 second' where id = ${item.id}`;
    expect((await next(desk)).item.id).toBe(item.id);
    expect((await act(desk, item.id, "open", item.rev)).status).toBe(200);
    expect((await act(manager, item.id, "open", item.rev)).error).toMatchObject({ code: "done", message: "Sana already handled this one." });
  });
  it("two taps on the same message at the same moment: one wins", async () => {
    await remind(desk, [await addMember(g, { name: "Double", due: today })]);
    const [item] = await list(desk);
    const r = await Promise.all([act(desk, item.id, "open", item.rev), act(manager, item.id, "open", item.rev), act(g.owner, item.id, "skip")]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
  });

  it("warns before sending when the fee, date, number or wording changed after it was shown", async () => {
    const id = await addMember(g, { name: "Changing", due: today });
    await remind(desk, [id]);
    const { item } = await next(desk);
    expect(item.body).toContain("PKR 5,000");
    await sql()`update gymdost.plans set price = 6000 where id = ${g.planId}`;
    try {
      const r = await act(desk, item.id, "open", item.rev);
      expect([r.status, r.error?.code]).toEqual([409, "changed"]);
      expect(r.error?.data.body).toContain("PKR 6,000");
      expect((await row(item.id)).status).toBe("todo");
      await inGym(g, today, (c) => c.tx`update members set phone = ${phoneOf()} where id = ${id}`);
      const again = await act(desk, item.id, "open", r.error?.data.rev);
      expect(again.error?.code).toBe("changed");
      expect((await act(desk, item.id, "open", again.error?.data.rev)).status).toBe(200);
      expect(await row(item.id)).toMatchObject({ status: "opened", body: again.error?.data.body, phone: again.error?.data.phone });
    } finally { await sql()`update gymdost.plans set price = 5000 where id = ${g.planId}`; }
  });
  it("stops a message that shouldn't go any more, and says why", async () => {
    const mk = async (name: string) => { const id = await addMember(g, { name, due: today }); await remind(desk, [id]); return { id, item: (await list(desk)).find((i) => i.memberName === name) }; };
    const paid = await mk("Paid"), stop = await mk("Stop"), ice = await mk("Ice");
    await inGym(g, today, (c) => c.tx`update members set due_date = ${addDays(today, 30)} where id = ${paid.id}`);
    await inGym(g, today, (c) => c.tx`update members set opt_in = false where id = ${stop.id}`);
    await inGym(g, today, (c) => freeze(c, ice.id, 5, ""));
    expect(await list(desk)).toEqual([]); // off the list without waiting for the clock
    for (const [m, why] of [[paid, /paid, or the due date changed/], [stop, /doesn't agree/], [ice, /frozen/]] as const) {
      const r = await act(desk, m.item.id, "open", m.item.rev);
      expect(r.error).toMatchObject({ code: "gone", message: expect.stringMatching(why) });
      expect((await row(m.item.id)).status).toBe("skipped");
    }
    expect((await act(desk, stop.item.id, "undo")).status).toBe(409);
    const p = await pay(g, today, await addMember(g, { name: "Refund", due: today }));
    const [receipt] = await list(desk);
    await inGym(g, today, (c) => reversePayment({ ...c, role: "owner" }, p.paymentId, "Wrong member"));
    expect((await act(desk, receipt.id, "open", receipt.rev)).error?.message).toMatch(/reversed/);
  });
  it("can't undo into a second reminder, or after a day", async () => {
    const id = await addMember(g, { name: "Twice", due: today });
    await remind(desk, [id]);
    const [first] = await list(desk);
    await act(desk, first.id, "open", first.rev);
    await remind(desk, [id]);
    expect((await act(desk, first.id, "undo")).error?.code).toBe("newer");
    await sql()`update gymdost.messages set acted_at = now() - interval '25 hours' where id = ${first.id}`;
    expect((await act(desk, first.id, "undo")).error?.code).toBe("too_late");
  });

  it("previews and adds reminders, leaving out who shouldn't get one and saying how many", async () => {
    const m = {
      late: await addMember(g, { name: "P Late", due: addDays(today, -40), lang: "ur" }), soon: await addMember(g, { name: "P Soon", due: addDays(today, 20) }),
      no: await addMember(g, { name: "P No", due: today, optIn: false }), phone: await addMember(g, { name: "P Phone", due: today, phone: null }),
      ice: await addMember(g, { name: "P Ice", due: today, frozen: [today, today] }), left: await addMember(g, { name: "P Left", due: today, archived: true }), free: await addMember(g, { name: "P Free", due: today, price: 0 }),
    };
    const all = Object.values(m);
    const p = await desk.ok("POST", "/api/messages/preview", { memberIds: all });
    expect(p.items.map((i: any) => [i.name, i.template, i.lang])).toEqual([["P Late", "overdue", "ur"], ["P Soon", "before", "en"]]);
    expect(Object.fromEntries(p.skipped.map((s: any) => [s.name, s.reason]))).toEqual({ "P No": "not_agreed", "P Phone": "no_phone", "P Ice": "frozen", "P Left": "left", "P Free": "nothing_due" });
    const only = await desk.ok("POST", "/api/messages/preview", { memberIds: [m.late, m.soon], template: "overdue" });
    expect([only.items.length, only.skipped]).toEqual([1, [{ memberId: m.soon, name: "P Soon", reason: "doesnt_fit" }]]);
    expect(await list(desk)).toEqual([]); // a preview changes nothing
    expect((await remind(desk, all)).data).toMatchObject({ added: 2, already: 0, skipped: 5 });
    const twice = await Promise.all([remind(desk, all), remind(manager, all)]);
    expect(twice.map((r) => [r.status, r.data.added])).toEqual([[200, 0], [200, 0]]);
    expect(await list(desk)).toHaveLength(2);
  });
  it("two people reminding the same members at the same moment add each once", async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, (_, i) => addMember(g, { name: `Both ${i}`, due: today })));
    const r = await Promise.all([remind(desk, ids), remind(manager, [...ids].reverse()), remind(g.owner, ids)]);
    expect(r.filter((x) => x.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(r.every((x) => [200, 409].includes(x.status))).toBe(true);
    expect(await list(desk)).toHaveLength(8);
  });
  it("records a reminder opened straight from the preview, and refuses one that went out of date", async () => {
    const id = await addMember(g, { name: "Direct", due: today });
    const { items: [i] } = await desk.ok("POST", "/api/messages/preview", { memberIds: [id] });
    const r = await desk.post("/api/messages/remind", { memberId: id, template: i.template, shown: i.rev });
    expect(r.status).toBe(200);
    expect(await row(r.data.id)).toMatchObject({ status: "opened", acted_name: "Sana", automatic: false, body: i.body });
    expect((await desk.ok("POST", "/api/messages/preview", { memberIds: [id] })).items[0].lastReminderAt).toBeTruthy();
    expect((await desk.post("/api/messages/remind", { memberId: id, template: "today", shown: "old" })).error?.code).toBe("changed");
    await pay(g, today, id);
    expect((await desk.post("/api/messages/remind", { memberId: id, template: "today", shown: i.rev })).error?.code).toBe("gone");
  });

  it("serves the page", async () => {
    const r = await desk.raw("GET", "/app/whatsapp"), html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain("ready to send from your gym");
  });
  it("limits each role", async () => {
    const id = await addMember(g, { name: "Roles", due: today });
    await remind(manager, [id]);
    const [item] = await list(manager);
    for (const c of [trainer]) {
      expect((await c.get("/api/messages")).status).toBe(403);
      expect((await c.get("/api/templates")).status).toBe(403);
      expect((await c.post("/api/messages/next")).status).toBe(403);
      expect((await remind(c, [id])).status).toBe(403);
      expect((await act(c, item.id, "open", item.rev)).status).toBe(403);
    }
    const wording = { key: "before", lang: "en", body: "Hi {name}, please pay {amount}. {link}" };
    for (const c of [desk, manager, trainer]) expect((await c.patch("/api/templates", wording)).status).toBe(403);
    for (const c of [desk, manager]) expect((await c.patch("/api/gym", { remindTime: "09:00" })).status).toBe(403);
    expect((await g.owner.patch("/api/templates", wording)).status).toBe(200);
    expect((await g.owner.patch("/api/templates", { ...wording, body: null })).status).toBe(200);
  });
  it("doesn't count a message in the menu that the page no longer lists", async () => {
    const id = await addMember(g, { name: "Changed Mind", due: today });
    await remind(desk, [id]);
    expect((await desk.ok("GET", "/api/me")).toSend).toBe(1);
    await sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set due_date = ${addDays(today, 40)} where id = ${id}`; }); // as if the day had passed: nothing told the message
    expect(await list(desk)).toEqual([]);
    expect((await desk.ok("GET", "/api/me")).toSend).toBe(0); expect((await desk.ok("GET", "/api/messages/counts")).toSend).toBe(0);
  });
  it("prepares no evening summary once the owner's number is cleared", async () => {
    const b = await newGym("No Phone Gym");
    await b.owner.ok("PATCH", "/api/gym", { ownerPhone: "" });
    expect((await sql()`select owner_phone from gymdost.gyms where id = ${b.gymId}`)[0].owner_phone).toBeNull();
    expect((await b.owner.ok("GET", "/api/audit")).rows[0].detail).toMatch(/empty|removed/i);
  });
  it("shows the evening summary to the owner only, also in the database", async () => {
    const [s] = await sql()`insert into gymdost.messages (gym_id, template, lang, about_date, phone, channel, status, automatic, body) select id, 'summary', 'en', ${today}, owner_phone, 'click', 'todo', true, 'secret takings' from gymdost.gyms where id = ${g.gymId} returning id`;
    for (const c of [desk, manager]) {
      const r = await c.ok("GET", "/api/messages");
      expect([r.summary, r.items]).toEqual([null, []]);
      expect((await c.ok("GET", "/api/me")).toSend).toBe(0);
      expect((await act(c, s.id, "claim")).status).toBe(404);
      expect((await act(c, s.id, "skip")).status).toBe(404);
      expect((await c.ok("GET", "/api/messages?view=history&template=summary")).items).toEqual([]);
    }
    expect((await g.owner.ok("GET", "/api/me")).toSend).toBe(1);
    expect((await next(g.owner)).item).toBeNull(); // not mixed in with the members' messages
    const { summary } = await g.owner.ok("GET", "/api/messages");
    expect(summary).toMatchObject({ id: s.id, memberId: null, phone: `+92${g.phone.slice(1)}` });
    expect(summary.body).toContain("Collected:");
    expect((await act(g.owner, s.id, "open", summary.rev)).status).toBe(200);
    expect((await g.owner.ok("GET", "/api/messages?view=history&template=summary")).items[0].body).toBe(summary.body);
  });
  it("keeps the other gym out", async () => {
    const other = await newGym("Other Gym");
    const id = await addMember(g, { name: "Mine", due: today });
    await remind(desk, [id]);
    const [item] = await list(desk);
    expect(await list(other.owner)).toEqual([]);
    expect((await other.owner.ok("GET", "/api/messages?view=history")).items).toEqual([]);
    for (const a of ["claim", "release", "skip", "failed", "undo"]) expect([a, (await act(other.owner, item.id, a)).status]).toEqual([a, a === "release" ? 200 : 404]);
    expect((await act(other.owner, item.id, "open", item.rev)).status).toBe(404);
    expect((await other.owner.ok("POST", "/api/messages/preview", { memberIds: [id] }))).toEqual({ items: [], skipped: [] });
    expect((await remind(other.owner, [id])).data).toMatchObject({ added: 0, ids: [] });
    expect((await other.owner.post("/api/messages/remind", { memberId: id, template: "today", shown: item.rev })).status).toBe(409);
    await other.owner.ok("PATCH", "/api/templates", { key: "today", lang: "en", body: "Other gym says {amount} {link}" });
    expect((await list(desk))[0].body).toBe(item.body);
    expect((await row(item.id))).toMatchObject({ status: "todo", claimed_until: null });
    expect((await other.owner.get(`/api/messages?view=history&before=${item.id}`)).data.items).toEqual([]);
  });
  it("turns away bad input", async () => {
    expect((await desk.post("/api/messages/not-an-id", { action: "skip" })).status).toBe(404);
    expect((await desk.post(`/api/messages/${g.gymId}`, { action: "skip" })).status).toBe(404);
    expect((await desk.post(`/api/messages/${g.gymId}`, { action: "delete" })).status).toBe(422);
    expect((await desk.post(`/api/messages/${g.gymId}`, { action: "open" })).status).toBe(422);
    expect((await remind(desk, [])).status).toBe(422);
    expect((await remind(desk, ["x"])).status).toBe(422);
    expect((await desk.post("/api/messages/remind", { memberIds: [g.gymId], template: "confirmed" })).status).toBe(422);
    expect((await desk.get("/api/messages?view=history&status=evil")).status).toBe(422);
    expect((await desk.get("/api/messages?view=history&q=%00'%25_")).status).toBe(200);
  });
  it("stops sending when the gym's plan has ended", async () => {
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${g.gymId}`;
    try {
      expect((await desk.post("/api/messages/next")).status).toBe(402);
      expect((await desk.get("/api/messages")).status).toBe(200);
    } finally { await sql()`update gymdost.subscriptions set status = 'trialing' where gym_id = ${g.gymId}`; }
  });
  it("lists who hasn't agreed, and pages through the history", async () => {
    const h = await newGym("History Gym");
    await addMember(h, { name: "No", due: today, optIn: false }); await addMember(h, { name: "Nophone", due: today, phone: null }); await addMember(h, { name: "Gone", due: today, optIn: false, archived: true });
    const m = await addMember(h, { name: "Yes", due: today });
    const r = await h.owner.ok("GET", "/api/messages/reach");
    expect([r.agreed, r.notAgreed.map((x: any) => x.name), r.noPhone.map((x: any) => x.name)]).toEqual([1, ["No"], ["Nophone"]]);
    await sql()`insert into gymdost.messages (gym_id, member_id, template, lang, phone, channel, status, created_at) select ${h.gymId}, ${m}, 'before', 'en', '+923000000000', 'click', 'opened', now() - make_interval(hours => i / 3) from generate_series(1, 95) i`;
    const seen: string[] = []; let before = "";
    do { const p = await h.owner.ok("GET", `/api/messages?view=history${before && `&before=${before}`}`); seen.push(...p.items.map((x: any) => x.id)); before = p.next ?? ""; } while (before);
    expect([seen.length, new Set(seen).size]).toEqual([95, 95]);
  });
});

describe("wording and time zones", () => {
  let g: TestGym;
  beforeAll(async () => { g = await newGym("Wording Gym"); });
  afterAll(() => clock(null));
  it("uses the gym's own wording at once, also for messages already waiting, and goes back to standard", async () => {
    const id = await addMember(g, { name: "Hina Tariq", due: today });
    await g.owner.ok("POST", "/api/messages/remind", { memberIds: [id] });
    await g.owner.ok("PATCH", "/api/templates", { key: "today", lang: "en", body: "Dear {name},\r\nPKR {amount} is due.\r\n\r\n{link}" });
    const [i] = (await g.owner.ok("GET", "/api/messages")).items;
    expect(i.body).toMatch(/^Dear Hina,\nPKR 5,000 is due\.\n\nhttp.*\/p\/[\w-]{43}$/);
    expect(i.url).toContain("%0A%0Ahttp");
    expect((await g.owner.ok("GET", "/api/templates")).filter((t: any) => t.custom)).toHaveLength(1);
    await g.owner.ok("PATCH", "/api/templates", { key: "today", lang: "en", body: null });
    expect((await g.owner.ok("GET", "/api/templates")).filter((t: any) => t.custom)).toHaveLength(0);
    expect((await g.owner.ok("GET", "/api/messages")).items[0].body).toMatch(/^Hi Hina/);
    expect((await sql()`select action from gymdost.audit where gym_id = ${g.gymId} and entity = 'template' order by id`).map((x) => x.action)).toEqual(["Changed message wording", "Went back to the standard message wording"]);
  });
  it("refuses wording that would go out broken, on the server too", async () => {
    for (const body of ["Hi {nme} {amount}", "Hi {name", "Pay {amount} {link}.", "", "ف".repeat(990)]) {
      const r = await g.owner.patch("/api/templates", { key: "before", lang: "ur", body });
      expect([body.slice(0, 12), r.status, r.error?.code]).toEqual([body.slice(0, 12), 422, "bad_wording"]);
    }
    expect((await g.owner.patch("/api/templates", { key: "secret", lang: "en", body: "Hello there" })).status).toBe(422);
    expect((await g.owner.patch("/api/templates", { key: "before", lang: "en", body: "Hello\u0000 {name} {amount} {link}" })).status).toBe(200);
  });
  it("counts 'today' on the gym's own calendar", async () => {
    const ny = await newGym("NY Wording Gym");
    await setGym(ny, { timezone: "America/New_York" });
    const id = await addMember(ny, { name: "Edge", due: "2027-02-28" });
    await clock("2027-02-28", "23:30", "America/New_York"); // already 1 March in Karachi and in UTC
    expect((await ny.owner.ok("POST", "/api/messages/preview", { memberIds: [id] })).items[0].template).toBe("today");
    const r = await ny.owner.ok("POST", "/api/messages/remind", { memberIds: [id] });
    await clock("2027-03-01", "00:01", "America/New_York");
    expect((await ny.owner.ok("GET", "/api/messages")).items).toEqual([]); // "due today" is no longer true
    expect((await ny.owner.ok("POST", "/api/messages/preview", { memberIds: [id] })).items[0].template).toBe("overdue");
    expect(r.added).toBe(1);
    expect(await messagesOf(ny)).toHaveLength(1);
  });
});
