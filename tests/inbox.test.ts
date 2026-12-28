import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FeePage, InboxItem, InboxList } from "../src/lib/inbox";
import { Client, newGym, setClock, sql, type TestGym } from "./helpers/client";
import { addMember, changeMember, form, NOW, payCode, picture, settled, tick } from "./helpers/receipts";

const visitor = () => new Client("member");
const upload = (code: string, bytes: Uint8Array, c = visitor()) => c.call<{ page: FeePage; repeat: boolean }>("POST", `/api/pay/${code}`, form(bytes));
const mine = async (g: TestGym, memberId: string) => (await sql()`select id from gymdost.inbox_items where gym_id = ${g.gymId} and member_id = ${memberId} order by received_at desc, id`).map((r) => r.id as string);
/** Puts an item straight into the database, already read, to test what happens next without waiting for the reader. */
async function item(g: TestGym, v: Record<string, unknown> = {}) {
  const f = await sql()`insert into gymdost.files (gym_id, storage_key, mime, size, sha256, kind) values (${g.gymId}, ${crypto.randomUUID()}, 'image/jpeg', 1, ${crypto.randomUUID()}, 'receipt') returning id`;
  const row = { gym_id: g.gymId, file_id: f[0].id, via: "desk", received_at: NOW, read_status: "done", read_by: "text", kind: "raast", amount: 5000, paid_on: "2026-12-22T05:00:00Z", txn_id: `RST-${crypto.randomUUID().slice(0, 8).toUpperCase()}99`, ...v } as any;
  row.txn_norm = row.txn_id?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? null;
  const [r] = await sql()`insert into gymdost.inbox_items ${sql()(row)} returning id`;
  return { id: r.id as string, txn: row.txn_id as string };
}
const look = (c: Client, id: string) => c.ok<InboxItem>("GET", `/api/inbox/${id}`);
const confirm = async (c: Client, id: string, more: Record<string, unknown> = {}) => {
  const i = await look(c, id);
  return c.post(`/api/inbox/${id}/confirm`, { memberId: i.member?.id, amount: i.amount, method: i.method, txnId: i.txnId, paidOn: i.paidOn, seen: i.flags, ...more });
};
const payments = (memberId: string) => sql()`select * from gymdost.payments where member_id = ${memberId} order by recorded_at`;

let g: TestGym, other: TestGym, desk: Client, manager: Client, trainer: Client;
beforeAll(async () => {
  g = await newGym("Iron House"); other = await newGym("Other Gym");
  [desk, manager, trainer] = [await g.staff("receptionist", "Front Desk"), await g.staff("manager"), await g.staff("trainer")];
  await sql()`update gymdost.gyms set raast_id = '03001112233', account_title = 'Iron House Fitness' where id = ${g.gymId}`;
  await setClock(NOW);
});
afterAll(() => setClock(null));

describe("the member's fee page", () => {
  it("shows the gym, a first name and the fee, and nothing else about the person", async () => {
    const id = await addMember(g, { name: "Bilal Ahmed Khan", phone: "+923450000001", credit: 1000, lang: "ur" });
    await changeMember(id, { notes: "secret note" });
    const r = await visitor().get<FeePage>(`/api/pay/${payCode(id)}`);
    expect(r.data).toEqual({ gym: "Iron House", firstName: "Bilal", lang: "ur", due: 4000, dueDate: "2026-12-22", state: "today", raastId: "03001112233", accountTitle: "Iron House Fitness", open: true, sent: [] });
    const html = await visitor().raw("GET", `/p/${payCode(id)}`);
    const text = await html.text();
    expect(html.status).toBe(200);
    expect(text).toContain("03001112233");
    expect(text).toContain('dir="rtl"');
    expect(text).toMatch(/name="robots" content="noindex/);
    for (const hidden of ["Khan", "3450000001", "secret note", id, g.gymId]) expect(text, hidden).not.toContain(hidden);
  });
  it("says the same gentle thing for a made-up code, a changed one, another purpose and someone who left", async () => {
    const id = await addMember(g, { name: "Gone Person", archived: true });
    const live = await addMember(g, { name: "Live Person" });
    const { idCode } = await import("../src/server/crypto");
    const code = payCode(live);
    const bad = ["nonsense", "x".repeat(43), `${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`, `${code}A`, idCode(live, "checkin"), payCode(id), payCode(crypto.randomUUID()), "%F0%9F%98%80"];
    for (const c of bad) {
      expect((await visitor().get(`/api/pay/${c}`)).status, c).toBe(404);
      const page = await visitor().raw("GET", `/p/${c}`);
      expect(page.status, c).toBe(404);
      expect(await page.text(), c).toContain("This link doesn");
      expect((await upload(c, picture("jc-1.jpg"))).status, c).toBe(404);
    }
  });
  it("takes a receipt, reads it by itself and shows the member how it went", async () => {
    const id = await addMember(g, { name: "Bilal Ahmed", phone: "+923451230987" });
    const t = Date.now();
    const r = await upload(payCode(id), picture("jc-1.jpg"));
    expect(r.status).toBe(200);
    expect(Date.now() - t).toBeLessThan(8000);
    expect(r.data.page.sent).toMatchObject([{ status: "received", reason: null }]);
    const [itemId] = await mine(g, id);
    const i = await settled(desk, itemId);
    expect(i).toMatchObject({ via: "link", readBy: "text", readStatus: "done", method: "wallet", amount: 5000, txnId: "031245778901", senderName: "BILAL AHMED", paidOn: "2026-12-22T05:42:00.000Z", member: { id, due: 5000 }, flags: [] });
    const paid = await confirm(desk, itemId);
    expect(paid.data).toMatchObject({ renewed: true, dueDate: "2027-01-22", short: 0 });
    const page = await visitor().get<FeePage>(`/api/pay/${payCode(id)}`);
    expect(page.data).toMatchObject({ state: "paid", dueDate: "2027-01-22", sent: [{ status: "confirmed" }] });
    const [p] = await payments(id);
    expect(p).toMatchObject({ amount: 5000, method: "wallet", ref: "031245778901", source: "inbox", recorded_name: "Front Desk" });
    expect((await sql()`select body from gymdost.messages where member_id = ${id}`)[0].body).toContain("5,000"); // the receipt waits for staff to send
  });
  it("counts the same picture once, and stops at five waiting pictures even when they come together", async () => {
    const id = await addMember(g, { name: "Eager Sender" });
    const same = picture("notreceipt.jpg", "same");
    await Promise.all([1, 2, 3].map(() => upload(payCode(id), same)));
    expect(await mine(g, id)).toHaveLength(1);
    expect((await upload(payCode(id), same)).data.repeat).toBe(true);
    const all = await Promise.all([1, 2, 3, 4, 5, 6].map(() => upload(payCode(id), picture("notreceipt.jpg"))));
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 429, 429]);
    expect(await mine(g, id)).toHaveLength(5);
    expect(all.find((r) => r.status === 429)!.error!.code).toBe("too_many_waiting");
    // A refused picture isn't kept: one member with a link could fill the storage of every gym.
    const [{ files }] = await sql()`select count(distinct f.id)::int as files from gymdost.files f where f.gym_id = ${g.gymId} and f.created_at > now() - interval '1 minute'
      and not exists (select 1 from gymdost.inbox_items i where i.file_id = f.id)`;
    expect(files).toBe(0);
    const more = [];
    for (let i = 0; i < 4; i++) more.push((await upload(payCode(id), same)).error?.code);
    expect(more).toContain("rate_limited");
  });
  it("closes the upload when the gym's plan has ended, but still shows the fee", async () => {
    const x = await newGym("Closed Gym");
    const id = await addMember(x, { name: "Some One" });
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${x.gymId}`;
    expect((await visitor().get(`/api/pay/${payCode(id)}`)).data).toMatchObject({ open: false, due: 5000 });
    expect((await upload(payCode(id), picture("jc-1.jpg"))).error?.code).toBe("closed");
  });
  it.each([["late", "2026-12-20"], ["today", "2026-12-22"], ["soon", "2026-12-29"], ["paid", "2026-12-30"]])("knows when it is %s", async (state, due) => {
    const id = await addMember(g, { name: `State ${state}`, due });
    expect((await visitor().get(`/api/pay/${payCode(id)}`)).data).toMatchObject({ state, dueDate: due });
  });
  it("uses the gym's own midnight", async () => {
    const id = await addMember(g, { name: "Night Owl", due: "2026-12-23" });
    await setClock("2026-12-22T18:59:00Z"); // 11:59 pm in Lahore
    expect((await visitor().get(`/api/pay/${payCode(id)}`)).data.state).toBe("soon");
    await setClock("2026-12-22T19:01:00Z");
    expect((await visitor().get(`/api/pay/${payCode(id)}`)).data.state).toBe("today");
    await setClock(NOW);
  });
});

describe("files", () => {
  it("refuses what isn't a picture, whatever it calls itself", async () => {
    const id = await addMember(g, { name: "Bad Files" });
    const cases: [string, Buffer, string, number][] = [
      ["svg", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "bad_image", 415], ["html", Buffer.from("<html><script>alert(1)</script></html>"), "bad_image", 415],
      ["pdf", Buffer.from("%PDF-1.7 ..."), "bad_image", 415], ["cut off", picture("jc-1.jpg").subarray(0, 40), "bad_image", 415], ["heic", Buffer.from("\0\0\0\x18ftypheic\0\0\0\0mif1heic", "latin1"), "heic", 415],
      ["empty", Buffer.alloc(0), "empty_file", 400], ["too big", Buffer.concat([picture("jc-1.jpg"), Buffer.alloc(6 * 1024 * 1024)]), "too_big", 413], ["far too big", Buffer.alloc(8 * 1024 * 1024), "too_big", 413],
    ];
    for (const [name, bytes, code, status] of cases) {
      const r = await desk.call("POST", "/api/inbox", form(bytes, "receipt.jpg", "image/jpeg"));
      expect([r.status, r.error?.code], name).toEqual([status, code]);
    }
    expect((await upload(payCode(id), cases[0][1])).error?.code).toBe("bad_image");
    expect((await desk.call("POST", "/api/inbox", { file: "x" })).status).toBe(400);
    const f = new FormData(); f.append("file", "just text");
    expect((await desk.call("POST", "/api/inbox", f)).status).toBe(400);
    expect(await mine(g, id)).toHaveLength(0);
  });
  it("only shows a picture to desk staff of its own gym, with headers that keep it from running or being cached for others", async () => {
    const bytes = picture("jc-2.jpg");
    const { id } = await desk.ok("POST", "/api/inbox", form(bytes, "../../evil.html", "text/html"));
    const { fileId } = await look(desk, id);
    const r = await desk.raw("GET", `/api/files/${fileId}`);
    expect(Buffer.from(await r.arrayBuffer()).equals(bytes)).toBe(true);
    expect(Object.fromEntries(["content-type", "x-content-type-options", "content-disposition"].map((k) => [k, r.headers.get(k)]))).toEqual({ "content-type": "image/jpeg", "x-content-type-options": "nosniff", "content-disposition": 'inline; filename="receipt.jpg"' });
    expect(r.headers.get("cache-control")).toMatch(/^private/);
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect((await manager.raw("GET", `/api/files/${fileId}`)).status).toBe(200);
    expect((await trainer.raw("GET", `/api/files/${fileId}`)).status).toBe(403);
    expect((await other.owner.raw("GET", `/api/files/${fileId}`)).status).toBe(404);
    expect((await visitor().raw("GET", `/api/files/${fileId}`)).status).toBe(401);
    expect((await desk.raw("GET", "/api/files/../../etc/passwd")).status).toBe(404);
    // On disk everything sits under the gym's own folder
    expect(readdirSync(process.env.FILES_DIR!)).toContain(g.gymId);
  });
  it("stores one copy of a picture that comes twice, per gym", async () => {
    const same = picture("jc-2.jpg", "twice");
    const a = await look(desk, (await desk.ok("POST", "/api/inbox", form(same))).id);
    const b = await look(desk, (await desk.ok("POST", "/api/inbox", form(same))).id);
    const c = await look(other.owner, (await other.owner.ok("POST", "/api/inbox", form(same))).id);
    expect(a.fileId).toBe(b.fileId);
    expect(b.flags).toContain("same_image");
    expect(c.fileId).not.toBe(a.fileId);
    expect(c.flags).not.toContain("same_image"); // one gym can't learn what another has
  });
});

describe("who may do what", () => {
  it("keeps trainers and other gyms out of the inbox", async () => {
    const m = await addMember(g, { name: "Private Payer" });
    const { id } = await item(g, { member_id: m });
    const theirs = await addMember(other, { name: "Their Member" });
    const body = { memberId: m, amount: 5000, method: "raast", txnId: "ABCDEF123456", seen: [] };
    for (const [c, code] of [[trainer, 403], [other.owner, 404], [visitor(), 401]] as const) {
      expect((await c.get(`/api/inbox/${id}`)).status).toBe(code);
      expect((await c.patch(`/api/inbox/${id}`, { amount: 1 })).status).toBe(code);
      expect((await c.post(`/api/inbox/${id}/confirm`, body)).status).toBe(code);
      expect((await c.post(`/api/inbox/${id}/reject`, { reason: "nope" })).status).toBe(code);
      expect((await c.post(`/api/inbox/${id}/reopen`)).status).toBe(code);
    }
    expect((await trainer.get("/api/inbox")).status).toBe(403);
    expect((await trainer.call("POST", "/api/inbox", form(picture("jc-1.jpg")))).status).toBe(403);
    expect((await other.owner.ok<InboxList>("GET", "/api/inbox")).items.map((i) => i.id)).not.toContain(id);
    // Our own item can't be pointed at another gym's member
    expect((await desk.patch(`/api/inbox/${id}`, { memberId: theirs })).status).toBe(404);
    expect((await desk.post(`/api/inbox/${id}/confirm`, { ...body, memberId: theirs })).status).toBe(404);
    expect(await payments(m)).toHaveLength(0);
  });
  it("lets support look but not touch, and stops changes when the plan has ended", async () => {
    const x = await newGym("Locked Inbox"), s = await newGym("Support Person");
    const m = await addMember(x, { name: "Waiting One" });
    const { id } = await item(x, { member_id: m });
    const [{ user_id }] = await sql()`update gymdost.users set is_platform_admin = true where id = (select user_id from gymdost.staff where gym_id = ${s.gymId}) returning id as user_id`;
    await sql()`update gymdost.sessions set gym_id = ${x.gymId} where user_id = ${user_id}`;
    expect((await s.owner.get(`/api/inbox/${id}`)).status).toBe(403); // no visit agreed yet
    await sql()`insert into gymdost.support_access (gym_id, admin_user_id, admin_name, reason, expires_at) values (${x.gymId}, ${user_id}, 'Support', 'testing', now() + interval '1 hour')`;
    expect((await s.owner.get(`/api/inbox/${id}`)).status).toBe(200);
    expect((await confirm(s.owner, id)).status).toBe(403);
    expect((await s.owner.post(`/api/inbox/${id}/reject`, { reason: "nope" })).status).toBe(403);
    expect((await s.owner.call("POST", "/api/inbox", form(picture("jc-1.jpg")))).status).toBe(403);
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${x.gymId}`;
    expect((await x.owner.get(`/api/inbox/${id}`)).status).toBe(200);
    expect((await confirm(x.owner, id)).status).toBe(402);
    expect((await x.owner.call("POST", "/api/inbox", form(picture("jc-1.jpg")))).status).toBe(402);
  });
  it("checks every value sent to it", async () => {
    const m = await addMember(g, { name: "Value Check" });
    const { id } = await item(g, { member_id: m });
    for (const b of [{ amount: 0 }, { amount: 10.5 }, { amount: "5000" }, { amount: 99_999_999 }, { method: "cash" }, { txnId: "" }, { txnId: "x".repeat(61) }, { memberId: "1" }, { paidOn: "yesterday" }, { surprise: 1 }]) expect((await confirm(desk, id, b)).status, JSON.stringify(b)).toBe(422);
    expect((await confirm(desk, id, { txnId: "no digits" })).status).toBe(400);
    expect((await confirm(desk, id, { paidOn: "2027-01-01T00:00:00Z" })).error?.code).toBe("future");
    expect((await desk.post(`/api/inbox/${id}/reject`, { reason: " " })).status).toBe(422);
    expect((await desk.get("/api/inbox?status=done&before=yesterday")).status).toBe(400);
    expect(await payments(m)).toHaveLength(0);
  });
});

describe("confirming", () => {
  it("records once when two people and a double tap confirm together", async () => {
    const m = await addMember(g, { name: "Race One" });
    const { id } = await item(g, { member_id: m });
    const all = await Promise.all([confirm(desk, id), confirm(desk, id), confirm(manager, id), confirm(g.owner, id)]);
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect(all.filter((r) => r.status === 409).every((r) => /already confirmed/.test(r.error!.message))).toBe(true);
    expect(await payments(m)).toHaveLength(1);
    expect((await sql()`select due_date::text from gymdost.members where id = ${m}`)[0].due_date).toBe("2027-01-22");
  });
  it("never does both when one confirms and another rejects", async () => {
    const m = await addMember(g, { name: "Race Two" });
    const { id } = await item(g, { member_id: m });
    const [a, b] = await Promise.all([confirm(desk, id), manager.post(`/api/inbox/${id}/reject`, { reason: "Not ours" })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await payments(m)).toHaveLength(a.status === 200 ? 1 : 0);
  });
  it("uses one transfer once, even through two screenshots at the same moment", async () => {
    const [m1, m2] = [await addMember(g, { name: "Share One" }), await addMember(g, { name: "Share Two" })];
    const a = await item(g, { member_id: m1, txn_id: "SHARED-ID-778899" });
    const b = await item(g, { member_id: m2, txn_id: "shared id 778899" });
    expect((await look(desk, a.id)).flags).toContain("sent_before");
    const r = await Promise.all([confirm(desk, a.id), confirm(manager, b.id)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    const loser = r[0].status === 409 ? a.id : b.id;
    const left = await look(desk, loser);
    expect(left).toMatchObject({ status: "pending", flags: expect.arrayContaining(["used"]) });
    expect(left.usedFor).toMatch(/^Share (One|Two), receipt \d+$/);
    expect((await confirm(desk, loser)).error?.code).toBe("duplicate_ref");
  });
  it("undoes everything when the payment can't be recorded", async () => {
    const m = await addMember(g, { name: "Leaves Soon" });
    const { id } = await item(g, { member_id: m });
    await changeMember(m, { archived_at: new Date() });
    expect((await confirm(desk, id, { amount: 4000 })).error?.code).toBe("archived");
    expect(await look(desk, id)).toMatchObject({ status: "pending", amount: 5000, edited: false });
  });
  it("keeps a short amount as part payment, and lets only owner or manager accept it as full", async () => {
    const m = await addMember(g, { name: "Short Payer" });
    const a = await item(g, { member_id: m, amount: 3000 });
    expect((await look(desk, a.id)).flags).toEqual(["short"]);
    expect((await confirm(desk, a.id, { acceptShort: true })).status).toBe(403);
    expect((await confirm(desk, a.id)).data).toMatchObject({ renewed: false, short: 2000, dueDate: "2026-12-22" });
    // The rest now counts as exactly right
    const b = await item(g, { member_id: m, amount: 2000 });
    expect((await look(desk, b.id)).flags).toEqual([]);
    expect((await confirm(desk, b.id)).data).toMatchObject({ renewed: true, dueDate: "2027-01-22" });
    const c = await item(g, { member_id: m, amount: 4500 });
    expect((await confirm(manager, c.id, { acceptShort: true })).error?.code).toBe("reason"); // the same rule as at the desk
    expect((await confirm(manager, c.id, { acceptShort: true, acceptReason: "Student" })).data).toMatchObject({ renewed: true, short: 0 });
    expect((await payments(m)).at(-1)).toMatchObject({ amount: 4500, discount: 500 });
  });
  it("saves corrections, remembers someone typed them, and records the corrected values", async () => {
    const m = await addMember(g, { name: "Corrected Person" });
    const { id } = await item(g, { amount: 500, txn_id: null, sender_name: null });
    expect((await look(desk, id)).flags).toEqual(expect.arrayContaining(["unknown_sender", "unreadable"]));
    const i = await desk.ok<InboxItem>("PATCH", `/api/inbox/${id}`, { memberId: m, amount: 5000, txnId: " FT-12345-ab ", method: "bank" });
    expect(i).toMatchObject({ edited: true, readBy: "hand", amount: 5000, txnId: "FT-12345-ab", member: { id: m }, matchReason: "Picked by Front Desk.", flags: [] });
    expect((await confirm(desk, id)).status).toBe(200);
    expect((await payments(m))[0]).toMatchObject({ amount: 5000, method: "bank", ref: "FT-12345-ab", ref_norm: "FT12345AB" });
    expect((await desk.patch(`/api/inbox/${id}`, { amount: 1 })).error?.code).toBe("already_done");
  });
  it("stops once when something changed since the person looked", async () => {
    const m = await addMember(g, { name: "Changed Since" });
    const { id, txn } = await item(g, { member_id: m });
    const before = await look(desk, id);
    expect(before.flags).toEqual([]);
    await item(g, { txn_id: txn }); // the same transfer arrives again meanwhile
    const r = await confirm(desk, id, { seen: before.flags });
    expect(r.error).toMatchObject({ code: "new_warning", data: { flags: ["sent_before"] } });
    expect(await payments(m)).toHaveLength(0);
    expect((await confirm(desk, id, { seen: ["sent_before"] })).status).toBe(200);
  });
});

describe("warnings", () => {
  const flags = async (v: Record<string, unknown>) => (await look(desk, (await item(g, v)).id)).flags;
  let m: string;
  beforeAll(async () => { m = await addMember(g, { name: "Hamza Tariq" }); });
  it("are quiet when everything fits", async () => expect(await flags({ member_id: m, sender_name: "HAMZA TARIQ", to_account: "IRON HOUSE FITNESS · 0300-1112233" })).toEqual([]));
  it.each([
    ["short", { amount: 4999 }], ["more", { amount: 5001 }], ["old", { paid_on: "2026-12-18T10:00:00Z" }], ["future", { paid_on: "2026-12-24T10:00:00Z" }], ["wrong_account", { to_account: "BILAL TRADERS · 03215556677" }],
    ["other_sender", { sender_name: "SANA IQBAL" }], ["failed", { receipt_failed: true }], ["unreadable", { txn_id: null }],
  ])("%s", async (f, v) => expect(await flags({ member_id: m, ...v })).toEqual([f]));
  it("count old in whole days on the gym's calendar", async () => {
    expect(await flags({ member_id: m, paid_on: "2026-12-18T19:30:00Z" })).toEqual([]); // 19 Dec in Lahore: three days
    expect(await flags({ member_id: m, paid_on: "2026-12-18T18:30:00Z" })).toEqual(["old"]);
  });
  it("notice an ID that was only changed a little, like O for 0", async () => {
    const a = await item(g, { member_id: m, txn_id: "TRX90817263544" });
    await confirm(desk, a.id);
    expect(await flags({ member_id: m, amount: 5000, txn_id: "TRX9O817263544" })).toContain("similar_id");
    expect(await flags({ member_id: m, txn_id: "trx-90817263544" })).toContain("used");
  });
  it("tell when the earlier payment was reversed, and let the screenshot be used again for the right person", async () => {
    const [wrong, right] = [await addMember(g, { name: "Wrong Person" }), await addMember(g, { name: "Right Person" })];
    const a = await item(g, { member_id: wrong });
    await confirm(desk, a.id);
    expect((await desk.post(`/api/inbox/${a.id}/reopen`)).error?.code).toBe("confirmed");
    const actor = { gymId: g.gymId, userId: null, actor: "Owner", role: "owner" as const, today: "2026-12-22" };
    const { withSystem } = await import("../src/server/db");
    const { reversePayment } = await import("../src/server/services/payments");
    await withSystem(async (tx) => reversePayment({ ...actor, tx }, (await payments(wrong))[0].id, "Wrong member"));
    expect(await look(desk, a.id)).toMatchObject({ status: "confirmed", payment: { reversed: true } });
    await desk.ok("POST", `/api/inbox/${a.id}/reopen`);
    expect((await look(desk, a.id)).flags).toEqual(["used_reversed"]);
    await desk.ok("PATCH", `/api/inbox/${a.id}`, { memberId: right });
    expect((await confirm(desk, a.id)).status).toBe(200);
    expect(await payments(right)).toHaveLength(1);
  });
});

describe("rejecting", () => {
  it("records nothing, tells the member why, writes it down, and can be undone", async () => {
    const m = await addMember(g, { name: "Rejected Person" });
    const { id } = await item(g, { member_id: m, via: "link" });
    await desk.ok("POST", `/api/inbox/${id}/reject`, { reason: "The money hasn't arrived" });
    expect((await visitor().get<FeePage>(`/api/pay/${payCode(m)}`)).data.sent).toMatchObject([{ status: "rejected", reason: "The money hasn't arrived" }]);
    expect(await payments(m)).toHaveLength(0);
    expect((await confirm(desk, id)).error).toMatchObject({ code: "already_done", message: "Front Desk already rejected this screenshot." });
    const [log] = await sql()`select actor, detail from gymdost.audit where gym_id = ${g.gymId} and action = 'Rejected a screenshot' and entity_id = ${id}`;
    expect(log).toEqual({ actor: "Front Desk", detail: "Rejected Person · PKR 5,000 · The money hasn't arrived" });
    await desk.ok("POST", `/api/inbox/${id}/reopen`);
    expect((await confirm(desk, id)).status).toBe(200);
  });
  it("lists handled ones page by page without repeats or gaps", async () => {
    const x = await newGym("Busy History");
    for (let i = 0; i < 45; i++) await item(x, { status: "rejected", reject_reason: "x", resolved_name: "O", resolved_at: new Date(Date.parse(NOW) - i * 60_000).toISOString() });
    const a = await x.owner.ok<InboxList>("GET", "/api/inbox?status=done");
    const b = await x.owner.ok<InboxList>("GET", `/api/inbox?status=done&before=${encodeURIComponent(a.next!)}`);
    expect([a.items.length, b.items.length, b.next]).toEqual([40, 5, null]);
    expect(new Set([...a.items, ...b.items].map((i) => i.id)).size).toBe(45);
  });
});

describe("the reader in the background", () => {
  it("matches a desk picture to the member by name, or suggests people when it isn't sure", async () => {
    const x = await newGym("Match Gym");
    const usman = await addMember(x, { name: "Usman Ghani" });
    await addMember(x, { name: "Adeel Hassan", price: 6500 });
    const a = await settled(x.owner, (await x.owner.ok("POST", "/api/inbox", form(picture("ra-1.jpg"), "a.jpg", "image/jpeg", { note: "Sent to my phone" }))).id);
    expect(a).toMatchObject({ via: "desk", note: "Sent to my phone", member: { id: usman }, amount: 5000, txnId: "RST20261222104233178", method: "raast", flags: [] });
    expect(a.matchReason).toContain("name matches");
    const b = await settled(x.owner, (await x.owner.ok("POST", "/api/inbox", form(picture("ra-2.jpg")))).id); // from "Adeel Khan", PKR 6,500
    expect(b.member).toBeNull();
    expect(b.suggestions[0]).toMatchObject({ name: "Adeel Hassan", due: 6500 });
    expect(b.flags).toContain("unknown_sender");
  });
  it("does nothing special for a picture that gives orders", async () => {
    const x = await newGym("Trick Gym");
    const m = await addMember(x, { name: "Test Sender" });
    const i = await settled(x.owner, (await x.owner.ok("POST", "/api/inbox", form(picture("trick.jpg")))).id);
    expect(i).toMatchObject({ status: "pending", amount: 100, txnId: "031200000077", member: { id: m }, flags: expect.arrayContaining(["short"]) });
    expect(await payments(m)).toHaveLength(0);
    expect((await sql()`select count(*)::int as n from gymdost.payments where gym_id = ${x.gymId}`)[0].n).toBe(0);
  });
  it("marks what it can't read, once, and leaves typing open", async () => {
    const i = await settled(desk, (await desk.ok("POST", "/api/inbox", form(picture("notreceipt.jpg")))).id);
    expect(i).toMatchObject({ readStatus: "failed", amount: null, flags: expect.arrayContaining(["unreadable"]) });
    const f = await settled(desk, (await desk.ok("POST", "/api/inbox", form(picture("failed.jpg")))).id);
    expect(f.flags).toContain("failed");
  });
  it("retries with a pause, gives up after three tries, and never loses the item", async () => {
    const { id } = await item(g, { read_status: "waiting", read_by: null, amount: null, txn_id: null, kind: null, paid_on: null, next_read_at: NOW }); // its stored picture doesn't exist
    const state = async () => (await sql()`select read_status, read_attempts, read_error from gymdost.inbox_items where id = ${id}`)[0];
    await tick("inbox");
    expect(await state()).toMatchObject({ read_status: "waiting", read_attempts: 1 });
    await tick("inbox");
    expect(await state()).toMatchObject({ read_attempts: 1 }); // not yet
    await setClock("2026-12-22T08:02:00Z"); await tick("inbox");
    await setClock("2026-12-22T08:10:00Z"); await tick("inbox");
    expect(await state()).toMatchObject({ read_status: "failed", read_attempts: 3 });
    expect((await look(desk, id)).status).toBe("pending");
    await setClock(NOW);
  });
  it("picks up pictures whose reader died, and doesn't touch ones being read or already typed in", async () => {
    const m = await addMember(g, { name: "Bilal Ahmed Stuck" });
    await upload(payCode(m), picture("jc-1.jpg"));
    const [id] = await mine(g, m);
    await settled(desk, id);
    const reset = (at: string, attempts: number) => sql()`update gymdost.inbox_items set read_status = 'reading', read_started_at = ${at}, read_attempts = ${attempts}, amount = null, txn_id = null, txn_norm = null where id = ${id}`;
    await reset("2026-12-22T07:59:00Z", 1);
    await tick("inbox");
    expect((await look(desk, id)).readStatus).toBe("reading"); // one minute is not stuck
    await reset("2026-12-22T07:50:00Z", 1);
    await tick("inbox");
    expect(await look(desk, id)).toMatchObject({ readStatus: "done", amount: 5000 });
    await reset("2026-12-22T07:50:00Z", 3);
    await tick("inbox");
    expect((await look(desk, id)).readStatus).toBe("failed");
    await reset("2026-12-22T07:59:00Z", 1);
    await desk.ok("PATCH", `/api/inbox/${id}`, { amount: 4321 });
    await setClock("2026-12-22T09:00:00Z"); await tick("inbox"); await setClock(NOW);
    expect(await look(desk, id)).toMatchObject({ amount: 4321, readBy: "hand" });
  });
  it("two runs at once read each picture once", async () => {
    const x = await newGym("Parallel Gym");
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) ids.push((await x.owner.ok("POST", "/api/inbox", form(picture("jc-1.jpg")))).id);
    await Promise.all([tick("inbox"), tick("inbox")]);
    for (const id of ids) await settled(x.owner, id);
    const n = await sql()`select read_attempts from gymdost.inbox_items where gym_id = ${x.gymId}`;
    expect(n.map((r) => r.read_attempts)).toEqual([1, 1, 1, 1]);
  });
});

it("stays quick with years of payments and a full inbox", async () => {
  const x = await newGym("Big Gym");
  const m = await addMember(x, { name: "Regular One" });
  await sql()`insert into gymdost.members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) select ${x.gymId}, 20000 + n, (array['Ali','Bilal','Hamza','Usman','Zain','Saad','Omer','Hira','Sana','Nida'])[1 + n % 10] || ' ' || (array['Khan','Ahmed','Raza','Malik','Tariq','Iqbal','Shah'])[1 + n % 7] || ' ' || chr(65 + n % 26) || 'a' || n % 90, ${x.planId}, '2026-01-01', '2026-12-22', 22 from generate_series(1, 2000) n`;
  await sql()`insert into gymdost.payments (gym_id, receipt_no, member_id, plan_name, price, amount, method, ref, ref_norm, paid_at, recorded_name, source, cycles, prev_due, prev_anchor, period_from, period_to, credit_before, credit_after)
    select ${x.gymId}, 100 + n, ${m}, 'Monthly', 5000, 5000, 'raast', 'T' || 7000000000 + n, 'T' || 7000000000 + n, now(), 'x', 'desk', 1, '2026-01-01', 1, '2026-01-01', '2026-02-01', 0, 0 from generate_series(1, 40000) n`;
  await sql()`insert into gymdost.inbox_items (gym_id, via, read_status, amount, txn_id, txn_norm, sender_name, received_at) select ${x.gymId}, 'desk', 'done', 5000, 'T' || 7000000000 + n * 400, 'T' || 7000000000 + n * 400, 'KASHIF NAWAZ', ${NOW} from generate_series(1, 200) n`;
  await sql()`analyze gymdost.payments, gymdost.inbox_items, gymdost.members`;
  await x.owner.get("/api/inbox");
  const t = Date.now();
  const r = await x.owner.ok<InboxList>("GET", "/api/inbox");
  const ms = Date.now() - t;
  console.log("[big inbox]", ms, "ms");
  expect(r.items).toHaveLength(200);
  expect(r.items.filter((i) => i.flags.includes("used"))).toHaveLength(100);
  expect(ms).toBeLessThan(4000);
});

it("keeps the promise that no page or service in this part imports the old demo", () => {
  for (const f of ["src/app/app/inbox/page.tsx", "src/app/p/[code]/FeeScreen.tsx", "src/server/services/inbox.ts"]) expect(readFileSync(f, "utf8")).not.toContain("@/demo");
});
