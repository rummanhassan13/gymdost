import { createServer, type Server } from "node:http";
import Papa from "papaparse";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import worker, { handle, type Env } from "../gateway/src/index";
import { FakeDevice } from "../scripts/fake-device";
import { deleteGym } from "../scripts/delete-gym";
import { makeAdmin } from "../scripts/make-admin";
import { guessColumns, pickRows, readTable } from "../src/lib/import";
import { looksClean, type InboxItem } from "../src/lib/inbox";
import { comingLess } from "../src/lib/members";
import type { SendItem } from "../src/lib/messages";
import type { Member } from "../src/lib/types";
import { totpAt } from "../src/server/crypto";
import { Book, gap, later, localDay, moment, plus, total, type Method, type Person } from "./helpers/book";
import { BASE, Client, newGym, PASSWORD, setClock, sql, type TestGym } from "./helpers/client";
import { newSerial } from "./helpers/door";
import { form, payCode, picture, samples, settled } from "./helpers/receipts";

/**
 * Two gyms, side by side, for seven weeks: 20 November to 7 January, over two month ends and a 31st.
 *
 * Everything goes over HTTP, as the browser, the members' phones, the Cloudflare gateway and the door machines would do it.
 * tests/helpers/book.ts keeps each gym's books by hand. Every morning and every evening what the app says is compared with
 * those books: members, door machines, ledger, exports, Today, summary, reminders, and the numbers in the menu.
 */
const FIRST = "2026-11-20", DAYS = 49, LAST = plus(FIRST, DAYS - 1);
const [GET, POST, PATCH] = ["GET", "POST", "PATCH"] as const;
const NAMES: Record<Method, string> = { cash: "Cash", raast: "Raast", wallet: "Mobile wallet", bank: "Bank transfer", card: "Card" };
const STATUS: Record<string, string> = { active: "Active", due_soon: "Due soon", due_today: "Due today", overdue: "Overdue", frozen: "Frozen", lapsed: "Lapsed", archived: "Left" };
const sorted = <T,>(l: T[]) => [...l].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
const rupees = (s: string | undefined) => (s === undefined ? 0 : Number(s.replace(/,/g, "")));

let clockAt = 0, today = FIRST;
const go = async (time: string, day = today) => { today = day; clockAt = moment(day, time); await setClock(new Date(clockAt).toISOString()); };

/* ---------- the Cloudflare Worker, on an ordinary plain-HTTP server ---------- */
let env: Env, server: Server, gateway: string;
const workerClock = async () => { const w: Promise<unknown>[] = []; worker.scheduled(null, env, { waitUntil: (p) => { w.push(p); } }); await Promise.all(w); };

/* ---------- one gym with its people, machine and books ---------- */
interface House { g: TestGym; book: Book; desks: { c: Client; name: string }[]; owner: Client; manager?: Client; trainer?: Client; door: FakeDevice; doorId: string; qr: { slug: string; k: string }; phones: Map<string, Client>; ref: number }
let A: House, B: House, admin: Client;
const ownerName = (h: House) => `Owner of ${h === A ? "Iron House Fitness" : "Power Zone Gym"}`;

async function record(h: House, p: Person, amount: number, o: { method?: Method; by?: { c: Client; name: string }; asFull?: string } = {}) {
  const by = o.by ?? h.desks[p.desk % h.desks.length], method = o.method ?? p.how;
  const r = await by.c.ok(POST, "/api/payments", { memberId: p.id, amount, method, ref: method === "cash" ? null : `${method} ${++h.ref}-XY`, ...(o.asFull ? { acceptShort: true, acceptReason: o.asFull } : {}), idempotencyKey: `key-${h.ref}-${p.code}-${clockAt}` });
  const x = h.book.pay(p, { no: r.receiptNo, id: r.paymentId, amount, method, at: clockAt, by: by.name, asFull: !!o.asFull });
  expect(r.dueDate, `${today} ${p.name}: due date on the receipt`).toBe(p.due);
  expect(!!r.messageId, `${today} ${p.name}: a WhatsApp receipt`).toBe(!x.told);
  return x;
}
/** Everybody whose habit says so comes to the desk. */
async function takeFees(h: House) {
  for (const p of h.book.people) {
    const { status, owes } = h.book;
    if (p.late === null || p.left || status(p, today) === "frozen") continue;
    if (p.restOn ? today < p.restOn : gap(today, p.due) < p.late) continue;
    const owed = h.book.owes(p);
    if (p.half && !p.restOn && owed > 2000) { await record(h, p, 2000); p.restOn = plus(today, 3); } else { await record(h, p, owed); p.restOn = null; }
  }
}
async function act(h: House, name: string, body: object, c = h.owner) { return c.ok(POST, `/api/members/${h.book.find(name).id}/action`, body); }
/** The desk asks, somebody else says yes. */
async function ask(h: House, name: string, kind: string, payload: object, yes: Client) {
  const p = h.book.find(name);
  const { id } = await h.desks[0].c.ok(POST, "/api/approvals", { memberId: p.id, kind, payload, reason: "Asked at the desk" });
  await menuAgrees(h);
  return yes.ok(POST, `/api/approvals/${id}`, { decision: "approve" });
}

/* ---------- a receipt picture through the member's own link ---------- */
const truth = Object.fromEntries(samples().filter((s) => s.truth).map((s) => [s.file, s.truth!]));
const reads: string[] = [];
async function sendsPicture(h: House, name: string, file: string, bytes = picture(file)): Promise<InboxItem> {
  const p = h.book.find(name);
  expect(p.link ?? payCode(p.id), "the link in their last reminder").toBe(payCode(p.id));
  const phone = new Client(name);
  const page = await phone.ok(GET, `/api/pay/${p.link ?? payCode(p.id)}`);
  expect(page).toMatchObject({ due: h.book.owes(p), dueDate: p.due, open: true });
  await phone.ok(POST, `/api/pay/${p.link ?? payCode(p.id)}`, form(bytes));
  const { items } = await h.desks[0].c.ok(GET, "/api/inbox");
  await menuAgrees(h);
  const item = await settled(h.desks[0].c, items.find((i: InboxItem) => i.member?.id === p.id)!.id);
  reads.push(`${file} ${item.amount === truth[file].amount ? "read" : "typed"}`);
  return item;
}
async function confirms(h: House, name: string, item: InboxItem, by: { c: Client; name: string }) {
  const p = h.book.find(name), t = truth[fileOf.get(item.id)!];
  const owed = h.book.owes(p);
  // What the reader got wrong the desk types in from the picture, like on the screen.
  const paidOn = new Date(moment(t.paid.slice(0, 10), t.paid.slice(11) || "12:00")).toISOString(), method = t.method as Method;
  const seen = await by.c.ok<InboxItem>(PATCH, `/api/inbox/${item.id}`, { amount: t.amount, txnId: t.txn, method, paidOn });
  expect(seen.flags.includes("short"), `${name}: short`).toBe(t.amount < owed);
  expect(seen.flags.includes("more"), `${name}: more`).toBe(t.amount > owed);
  const r = await by.c.ok(POST, `/api/inbox/${item.id}/confirm`, { memberId: p.id, amount: t.amount, method, txnId: t.txn, paidOn, seen: seen.flags });
  h.book.pay(p, { no: r.receiptNo, id: r.paymentId, amount: t.amount, method, at: Date.parse(paidOn), entered: clockAt, by: by.name });
  expect(r.dueDate, name).toBe(p.due);
}
const fileOf = new Map<string, string>();

/* ---------- at the door ---------- */
async function doorCatchesUp(h: House) {
  await h.door.settle();
  for (const p of h.book.people) if (!p.left && !p.finger && h.door.users.has(p.code)) { h.door.enrol(p.code); p.finger = true; }
}
/** The machine's own list against the books: who is on it, and for whom it opens. */
function machineAgrees(h: House, when: string) {
  const says = sorted([...h.door.users].map(([code, u]) => [code, h.door.o.kind === "access" ? h.door.allowed.has(code) : u.group === 1]));
  const should = sorted(h.book.people.filter((p) => !p.left).map((p) => [p.code, h.book.open(p, clockAt)]));
  expect(says, `${today} ${when}: the machine's list`).toEqual(should);
}
/** A few people a day put their finger on the reader. */
async function scans(h: House, people: Person[]) {
  for (const p of people) {
    const opens = h.book.open(p, clockAt);
    expect(h.door.scan(p.code), `${today} ${p.name}: the door`).toBe(opens);
    if (opens) p.visits.push(clockAt); else h.book.turned.push(clockAt);
  }
  await h.door.upload();
}
async function byQr(h: House, p: Person) {
  let phone = h.phones.get(p.id);
  const who = phone ? {} : { phone: p.phone, code: String(p.code) };
  if (!phone) h.phones.set(p.id, (phone = new Client(p.name)));
  const r = await phone.ok(POST, "/api/checkins/entrance", { ...h.qr, ...who });
  expect(r.ok, `${today} ${p.name}: the QR code`).toBe(h.book.open(p, clockAt));
  if (r.ok) p.visits.push(clockAt); else h.book.turned.push(clockAt);
}

/* ---------- WhatsApp ---------- */
const waiting = (h: House) => h.book.paid.filter((x) => !x.told && x.reversed === null && !x.who.left);
/** Two people go through the list together until it is empty. */
async function sendAll(h: House, mustBe: string[] | null) {
  const list = await h.owner.ok(GET, "/api/messages");
  if (mustBe) expect(sorted(list.items.map((i: SendItem) => `${i.memberName} ${i.template}`)), `${today}: messages to send`).toEqual(sorted(mustBe));
  await menuAgrees(h);
  const desks = h.desks.length > 1 ? h.desks : [h.desks[0], h.desks[0]];
  let n = 0;
  for (; ; n++) {
    const { c, name } = desks[n % 2], { item } = await c.ok<{ item: SendItem | null }>(POST, "/api/messages/next");
    if (!item) break;
    const p = h.book.people.find((x) => x.id === item.memberId)!;
    expect(item.phone).toBe(p.phone);
    expect(item.url.startsWith(`https://wa.me/${p.phone!.slice(1)}?text=`)).toBe(true);
    if (["before", "today", "overdue"].includes(item.template)) {
      expect(item.body, `${p.name}: what they owe`).toContain(h.book.owes(p).toLocaleString("en-PK"));
      p.link = /\/p\/([\w-]{43})(\s|$)/.exec(item.body)![1];
    }
    const how = n % 11 === 7 ? "skip" : n % 13 === 9 ? "failed" : "open";
    await c.ok(POST, `/api/messages/${item.id}`, how === "open" ? { action: how, shown: item.rev } : { action: how });
    expect(name).toBeTruthy();
  }
  if (mustBe) expect(n, `${today}: messages sent`).toBe(mustBe.length);
  for (const x of h.book.paid) x.told = true;
  expect((await h.desks[0].c.ok(GET, "/api/messages/counts")).toSend).toBe(0);
}

/* ---------- the comparisons ---------- */
/** The numbers in the menu are the numbers on the pages they lead to, for everybody who sees them. */
async function menuAgrees(h: House) {
  for (const c of [h.owner, ...(h.manager ? [h.manager] : []), h.desks[0].c]) {
    const [me, inbox, requests, messages, counts] = await Promise.all([c.ok(GET, "/api/me"), c.ok(GET, "/api/inbox"), c.ok(GET, "/api/approvals"), c.ok(GET, "/api/messages"), c.ok(GET, "/api/messages/counts")]);
    const said = `${today} ${c.name}`, dash = await c.ok(GET, "/api/dashboard"), clean = inbox.items.filter(looksClean).length;
    expect(dash.inbox, `${said}: Today, screenshots`).toMatchObject({ pending: inbox.items.length, clean, flagged: inbox.items.length - clean });
    expect(dash.requests.length, `${said}: Today, requests`).toBe(me.pendingApprovals);
    expect(me.pendingInbox, `${said}: inbox`).toBe(inbox.items.length);
    expect(inbox.pending, `${said}: inbox`).toBe(inbox.items.length);
    expect(me.pendingApprovals, `${said}: requests`).toBe(requests.filter((r: any) => r.status === "pending").length);
    expect(me.toSend, `${said}: WhatsApp`).toBe(messages.items.length + (messages.summary ? 1 : 0));
    expect(counts.toSend, `${said}: WhatsApp`).toBe(messages.items.length);
  }
}
const csv = async (h: House, what: string) => Papa.parse<Record<string, string>>((await (await h.owner.raw(GET, `/api/export/${what}`)).text()).replace(/^\ufeff/, ""), { header: true, skipEmptyLines: true }).data;

async function membersAgree(h: House, when: string) {
  const { book } = h;
  const list = await h.owner.ok<Member[]>(GET, "/api/members?archived=1");
  const row = (name: string, due: string, day: number, credit: number, status: string, open: boolean, price: number, seen: number) => `${name} · due ${due} (${day}) · credit ${credit} · ${status} · door ${open ? "on" : "off"} · fee ${price} · ${seen} visits`;
  expect(sorted(list.map((m) => row(m.name, m.dueDate, m.anchorDay, m.credit, m.status, m.access, m.price, m.visits30))), `${today} ${when}: members`)
    .toEqual(sorted(book.people.map((p) => row(p.name, p.due, p.day, p.credit, book.status(p, today), book.open(p, clockAt), book.fee(p), p.visits.filter((v) => v > clockAt - 30 * 86_400_000).length))));
}
async function eveningAgrees(h: House, locked: boolean) {
  const { book, owner } = h, month = today.slice(0, 7), m = (x: { at: number }) => localDay(x.at).slice(0, 7) === month, d = (x: { at: number }) => localDay(x.at) === today;
  await membersAgree(h, "evening");
  const [dash, all, thisMonth, day, people, payments, visits, bill, machines, attendance] = await Promise.all([
    owner.ok(GET, "/api/dashboard"), owner.ok(GET, "/api/payments?month=all"), owner.ok(GET, "/api/payments"), owner.ok(GET, `/api/payments?day=${today}`),
    csv(h, "members"), csv(h, "payments"), csv(h, "checkins"), owner.ok(GET, "/api/billing"), owner.ok(GET, "/api/devices"), owner.ok(GET, "/api/checkins"),
  ]);
  const say = (what: string) => `${today} evening: ${what}`;

  /* money */
  const good = book.good(), back = book.paid.filter((x) => x.reversed !== null);
  expect(all.totals, say("ledger, all months")).toMatchObject({ amount: total(good), count: good.length, reversedAmount: total(back), reversedCount: back.length });
  expect(thisMonth.totals, say("ledger, this month")).toMatchObject({ amount: total(book.good(m)), count: book.good(m).length });
  expect(day.totals, say("ledger, today")).toMatchObject({ amount: total(book.good(d)), count: book.good(d).length });
  expect(dash.money.collected, say("Today, collected")).toBe(total(book.good(m)));
  const open = book.outstanding(today);
  expect([dash.money.outstanding, dash.money.outstandingCount], say("Today, still to collect")).toEqual([open.amount, open.people]);
  expect(dash.paidToday).toBe(book.good(d).length);
  const cash = new Map<string, number>();
  for (const x of book.good((x) => x.method === "cash" && x.amount > 0)) { const k = `${localDay(x.at)} ${x.by}`; cash.set(k, (cash.get(k) ?? 0) + x.amount); }
  expect(Object.fromEntries(all.totals.cash.filter((c: any) => c.count).map((c: any) => [`${c.date} ${c.staff}`, c.amount])), say("cash by day and person")).toEqual(Object.fromEntries(cash));
  expect(sorted(payments.map((r) => [Number(r.Receipt), r["Paid on"], Number(r["Amount (PKR)"]), r.Method, r["Recorded by"], r.Status, r.Member])), say("payments export"))
    .toEqual(sorted(book.paid.map((x) => [x.no, localDay(x.at), x.amount, NAMES[x.method], x.by, x.reversed === null ? "Confirmed" : "Reversed", x.who.name])));

  /* people */
  expect(sorted(people.map((r) => [Number(r.Number), r["Next due"], Number(r["Fee (PKR)"]), r.Status, Number(r["Paid ahead (PKR)"]) - Number(r["Owes from before (PKR)"])])), say("members export"))
    .toEqual(sorted(book.people.map((p) => [p.code, p.due, book.fee(p), STATUS[book.status(p, today)], p.credit])));
  const n = (...s: Parameters<Book["count"]> extends [string, ...infer R] ? R : never) => book.count(today, ...s);
  const paused = book.people.filter((p) => book.status(p, today) === "overdue" && !book.open(p, clockAt)).length;
  expect(dash.members, say("Today, members")).toMatchObject({ active: n("active", "due_soon", "due_today"), frozen: n("frozen"), dueWeek: n("due_soon", "due_today"), dueToday: n("due_today"), overdue: n("overdue"), paused });
  const list = await owner.ok<Member[]>(GET, "/api/members"), first = Math.min(...book.people.flatMap((p) => p.visits), ...book.turned);
  expect(dash.members.quiet, say("coming less often")).toBe(gap(today, localDay(first)) >= 30 ? list.filter((m) => comingLess(m, today)).length : null);
  expect(dash.nudge.total, say("needs a nudge")).toBe(n("due_today", "overdue"));
  expect(bill.activeMembers, say("members Nafaro bills for")).toBe(n("active", "due_soon", "due_today", "overdue"));

  /* door */
  const inToday = book.people.flatMap((p) => p.visits.filter((v) => localDay(v) === today)).length, stopped = book.turned.filter((v) => localDay(v) === today).length;
  expect([dash.checkins.today, dash.checkins.blocked], say("Today, check-ins")).toEqual([inToday, stopped]);
  expect([attendance.counts.allowed, attendance.counts.blocked], say("door page")).toEqual([inToday, stopped]);
  expect(visits.length, say("check-ins export")).toBe(book.people.reduce((a, p) => a + p.visits.length, 0) + book.turned.length);
  machineAgrees(h, "evening");
  const shut = book.people.filter((p) => !p.left && !book.open(p, clockAt)).length;
  expect(machines[0], say("door page, machine")).toMatchObject({ online: true, members: h.door.users.size, paused: shut, waiting: 0, failing: 0, alert: null });

  /* the summary: the same day in words, on Today and as the message to the owner */
  const { summary } = await owner.ok(GET, "/api/messages");
  expect(!!summary, say("there is a summary to send")).toBe(!locked);
  if (summary) expect(summary.body).toBe(dash.summary.text);
  const text: string = dash.summary.text, line = (re: RegExp) => re.exec(text)?.[1];
  expect(rupees(line(/^Collected: PKR ([\d,]+) from/m)), say("summary, collected")).toBe(total(book.good(d)));
  for (const [k, label] of Object.entries(NAMES)) expect(rupees(line(new RegExp(`^- ${label}: PKR ([\\d,]+)$`, "m"))), say(`summary, ${label}`)).toBe(total(book.good((x) => d(x) && x.method === k)));
  expect(rupees(line(/^Entered today for earlier days: PKR ([\d,]+)/m)), say("summary, entered late")).toBe(total(book.good((x) => localDay(x.entered) === today && !d(x))));
  expect(rupees(line(/^Reversed: PKR ([\d,]+)/m)), say("summary, reversed")).toBe(total(book.paid.filter((x) => x.reversed !== null && localDay(x.reversed) === today)));
  expect(text).toContain(`Check-ins: ${inToday}${stopped ? `, turned away ${stopped}` : ""}`);
  const tomorrow = book.people.filter((p) => p.due === plus(today, 1) && !["archived", "frozen"].includes(book.status(p, today)));
  expect(text, say("summary, due tomorrow")).toContain(tomorrow.length ? `Due tomorrow: ${tomorrow.length} member${tomorrow.length > 1 ? "s" : ""}, PKR ${tomorrow.reduce((a, p) => a + book.owes(p), 0).toLocaleString("en-PK")}` : "Due tomorrow: nobody");
  await menuAgrees(h);
  if (summary) await owner.ok(POST, `/api/messages/${summary.id}`, { action: "open", shown: summary.rev });
}

/* ---------- a register as gyms really keep them ---------- */
const HABITS: { late: number | null; how: Method }[] = [
  { late: 0, how: "cash" }, { late: 1, how: "cash" }, { late: 0, how: "raast" }, { late: 3, how: "cash" }, { late: 5, how: "wallet" }, { late: 2, how: "cash" }, { late: -2, how: "bank" },
  { late: 0, how: "card" }, { late: 8, how: "cash" }, { late: 1, how: "raast" }, { late: 33, how: "cash" }, { late: null, how: "cash" },
];
const SCRIPT = { late: null } as const; // these only do what the story says
const dmy = (d: string) => d.split("-").reverse().join("/");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const typed = [dmy, (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`, (d: string) => String(gap(d, "1899-12-30")), (d: string) => dmy(d).replaceAll("/", "-"), (d: string) => d];
const phones = [(n: string) => `0300-${n}`, (n: string) => `+92 300 ${n}`, (n: string) => `300${n}`, (n: string) => `0300 ${n} / 0300 0009999`, (n: string) => `92300${n}`];
type Row = Pick<Person, "name" | "due" | "plan"> & Partial<Person>;
/** 60 people as they should come out. */
function register(): Row[] {
  const plans = ["Monthly", "Monthly", "Ladies", "Gym + Cardio", "3 Months"];
  const out: Row[] = Array.from({ length: 44 }, (_, i) => ({
    name: `Member ${String(i + 1).padStart(2, "0")}`, plan: plans[i % 5], due: plus(FIRST, ((i * 7) % 50) - 20), ...HABITS[i % 12], half: i % 17 === 5, desk: i % 2, own: i % 19 === 3 ? 4000 : null,
  }));
  return [...out,
    { name: "Thirty First", plan: "Monthly", due: "2026-11-30", day: 31, late: 0, how: "cash" }, // the sheet only has the joining day: 31 October 2025
    { name: "Long Gone", plan: "Monthly", due: "2026-09-10", late: null }, { name: "Gone And Back", plan: "Ladies", due: "2026-10-05", ...SCRIPT },
    { name: "Free Trainer", plan: "Monthly", own: 0, due: "2026-12-10", late: 0, how: "cash" }, { name: "Old Debt", plan: "Monthly", due: "2026-12-02", credit: -1500, late: 1, how: "cash" },
    { name: "Kashif Nawaz", plan: "Monthly", own: 4000, due: "2026-11-24", ...SCRIPT }, { name: "Rabia Shah", plan: "Monthly", own: 2800, due: "2026-11-30", ...SCRIPT },
    { name: "Maryam Yousaf", plan: "3 Months", due: "2026-12-05", ...SCRIPT }, { name: "Talha Siddiqui", plan: "Monthly", due: "2026-12-08", ...SCRIPT },
    { name: "Hira Javed", plan: "Monthly", own: 3250, due: "2026-12-11", ...SCRIPT }, { name: "Omer Farooq", plan: "Monthly", due: "2026-12-14", ...SCRIPT },
    { name: "Nida Hassan", plan: "Ladies", due: "2026-12-18", ...SCRIPT }, { name: "Faizan Raza", plan: "Gym + Cardio", due: "2026-12-20", ...SCRIPT }, { name: "Bilal Ahmed", plan: "Monthly", due: "2026-12-22", ...SCRIPT },
    { name: "Sharif Copy", plan: "Monthly", due: "2026-12-22", ...SCRIPT }, { name: "محمد علی", plan: "Monthly", due: "2026-12-01", late: 0, how: "cash" },
  ];
}
const spelled: Record<string, string[]> = { Monthly: ["Monthly", "monthly ", "MONTHLY"], Ladies: ["Ladies", "ladies"], "Gym + Cardio": ["Gym + Cardio", "gym+cardio"], "3 Months": ["3 Months", "3 months"] };
const FEES: Record<string, number> = { Monthly: 5000, Ladies: 4500, "Gym + Cardio": 6500, "3 Months": 13500 };
function sheet(rows: Row[]) {
  const line = (r: Row, i: number) => {
    const n = String(1000 + i), fee = r.own ?? FEES[r.plan];
    r.phone = i % 13 === 12 ? null : `+92300000${n}`; r.agreed = !!r.phone;
    return [i < 25 ? String(101 + i) : "", ` ${r.name.replace(" ", "  ")} `, r.phone ? phones[i % 5](`000${n}`) : ["", "-", "N/A"][i % 3], spelled[r.plan][Math.floor(i / 5) % spelled[r.plan].length],
      fee === 0 ? "Free" : [String(fee), fee.toLocaleString("en-US"), `Rs. ${fee}/-`][i % 3], r.name === "Thirty First" ? "" : typed[i % 5](r.due), r.name === "Thirty First" ? "31/10/2025" : "14/03/2025", r.credit ? `Rs. ${-r.credit}` : ""];
  };
  const lines = rows.map(line);
  const junk = [["", "", "", "", "", "", "", ""], ["", "Member 01", phones[1](`000${1000}`), "Monthly", "5000", dmy(plus(FIRST, -20)), "", ""], ["", "Bad Phone", "0300000010", "Monthly", "5000", dmy(FIRST), "", ""], ["", "Bad Date", "", "Monthly", "5000", "31/11/2026", "", ""], ["", "", "0300-0001999", "Monthly", "5000", dmy(FIRST), "", ""]];
  return Papa.unparse([["Iron House register", "", "", "", "", "", "", ""], [], ["Machine ID", "Name of member", "Mobile No", "Package", "Fees", "Expiry", "Joining date", "Balance"], ...lines.slice(0, 30), ...junk, ...lines.slice(30)]);
}

/* ---------- setting up ---------- */
async function openDoor(h: House, kind: "attendance" | "access", by: Client) {
  const serial = newSerial();
  h.doorId = (await by.ok(POST, "/api/devices", { serial, name: "Main door" })).id;
  const address = (await by.ok(GET, "/api/devices"))[0];
  const [{ door_key }] = await sql()`select door_key from gymdost.devices where id = ${h.doorId}`;
  expect(address).toMatchObject({ pairedAt: null, online: false });
  h.door = new FakeDevice({ url: `${gateway}/d/${door_key}`, serial, kind, now: () => new Date(clockAt) });
  for (const p of h.book.people) if (p.finger) h.door.enrol(p.code, "OLD NAME");
  await h.door.start(); expect(h.door.registered).toBe(true);
  const { url } = await by.ok(GET, "/api/checkins/qr"), q = new URL(url);
  h.qr = { slug: q.pathname.split("/")[2], k: q.searchParams.get("k")! };
}
const house = (g: TestGym): House => ({ g, book: new Book(), owner: g.owner, desks: [], door: null as never, doorId: "", qr: null as never, phones: new Map(), ref: 0 });

beforeAll(async () => {
  env = { APP_URL: BASE(), GATEWAY_SECRET: process.env.GATEWAY_SECRET! };
  server = createServer(async (q, s) => {
    const parts: Buffer[] = []; for await (const p of q) parts.push(p as Buffer);
    const r = await handle(new Request(`http://${q.headers.host}${q.url}`, { method: q.method, headers: { ...(q.headers as Record<string, string>), "cf-connecting-ip": "203.0.113.60" }, body: q.method === "POST" ? Buffer.concat(parts) : undefined }), env);
    s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text());
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  gateway = `http://127.0.0.1:${(server.address() as any).port}`;
  await go("08:00", FIRST);
  A = house(await newGym("Iron House Fitness")); B = house(await newGym("Power Zone Gym"));
  // Our team gave both 11 more free days, so their first invoice comes on 4 December
  await sql()`update gymdost.subscriptions set trial_ends_at = trial_ends_at + interval '11 days' where gym_id in (${A.g.gymId}, ${B.g.gymId})`;
  const link = (await makeAdmin(process.env.DATABASE_URL!, { who: `clerk${Date.now()}@example.com`, name: "Clerk", appUrl: BASE() })).link!;
  admin = new Client("admin");
  await admin.ok(POST, "/api/auth/link", { token: link.split("/link/")[1], password: PASSWORD });
  const { secret } = await admin.ok(POST, "/api/account/totp", { password: PASSWORD });
  await admin.ok(PATCH, "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
});
afterAll(async () => { server?.close(); await setClock(null); });

/* ---------- the story ---------- */
type Story = Record<string, () => Promise<void>>;
const shot = async (name: string, file: string, desk: number, bytes = picture(file)) => { const i = await sendsPicture(A, name, file, bytes); fileOf.set(i.id, file); return () => confirms(A, name, i, A.desks[desk]); };
const story: Story = {
  "2026-11-22": async () => {
    await ask(A, "Member 08", "freeze", { days: 10 }, A.manager!); A.book.freeze(A.book.find("Member 08"), today, 10);
    await act(A, "Member 16", { action: "freeze", days: 20 }); A.book.freeze(A.book.find("Member 16"), today, 20);
  },
  "2026-11-24": async () => { await (await shot("Kashif Nawaz", "held-jc.jpg", 0))(); },
  "2026-11-25": async () => {
    const m = await A.desks[1].c.ok(POST, "/api/members", { name: "New Face", phone: "0300 0002001", planId: (await A.owner.ok(GET, "/api/plans"))[0].id, optIn: false });
    const p = A.book.add({ id: m.id, code: m.code, name: "New Face", phone: "+923000002001", plan: "Monthly", due: today, late: 0, desk: 1 });
    await record(A, p, 5000); // first fee on the first day
  },
  "2026-11-27": async () => { await act(A, "Member 16", { action: "unfreeze" }, A.manager); A.book.thaw(A.book.find("Member 16"), today); },
  "2026-11-28": async () => { await ask(A, "Member 03", "extend", { days: 5 }, A.owner); A.book.shift(A.book.find("Member 03"), 5); },
  // Paid at 11 at night on the last of November, uploaded and confirmed in December: it is November's money.
  "2026-12-01": async () => { const before = total(A.book.good((x) => localDay(x.at) < "2026-12-01")); await (await shot("Rabia Shah", "held-ep.jpg", 1))(); expect((await A.owner.ok(GET, "/api/payments?month=2026-11")).totals.amount).toBe(before + 2800); },
  "2026-12-03": async () => {
    // The desk took PKR 4,000 of 4,500 and asks for it to be enough. It is the desk's cash, whoever says yes.
    const p = A.book.find("Gone And Back"); await act(A, p.name, { action: "archive", reason: "Moved" }); p.left = true; p.finger = false;
    const q = A.book.find("Member 12"), r = await ask(A, q.name, "accept_short", { amount: 4000, method: "cash" }, A.owner);
    A.book.pay(q, { no: r.payment.receiptNo, id: r.payment.paymentId, amount: 4000, method: "cash", at: clockAt, by: A.desks[0].name, asFull: true });
    expect(r.payment.dueDate).toBe(q.due);
  },
  "2026-12-04": async () => {
    for (const h of [A, B]) {
      const { invoices } = await h.owner.ok(GET, "/api/billing");
      expect(invoices).toEqual([expect.objectContaining({ status: "open", periodStart: "2026-12-04", periodEnd: "2027-01-04", dueDate: "2026-12-11", amount: 4500 })]);
    }
  },
  "2026-12-06": async () => { await (await shot("Maryam Yousaf", "ep-2.jpg", 0))(); }, // 12,000 of 13,500: a part payment
  "2026-12-08": async () => {
    await (await shot("Talha Siddiqui", "held-ra.jpg", 1))(); // three months at once
    await record(A, A.book.find("Maryam Yousaf"), 1500, { method: "cash" });
    const [i] = (await A.owner.ok(GET, "/api/billing")).invoices;
    await A.owner.ok(POST, `/api/billing/invoices/${i.id}/submit`, { ref: "HBL 7781-22", method: "bank" });
  },
  "2026-12-09": async () => {
    const { invoices } = await admin.ok(GET, "/api/admin/invoices");
    expect(invoices.map((i: any) => [i.gym, i.ref])).toEqual([["Iron House Fitness", "HBL 7781-22"]]);
    await admin.ok(POST, `/api/admin/invoices/${invoices[0].id}`, { action: "paid", note: "Seen in the account" });
    expect((await A.owner.ok(GET, "/api/me")).subscription.status).toBe("active");
  },
  "2026-12-10": async () => {
    // A cash payment from days ago turns out to be somebody else's; the days added since stay added.
    const x = A.book.good((x) => x.method === "cash" && x.who.name === "Member 12").at(-1)!;
    await act(A, "Member 12", { action: "extend", days: 3, reason: "Gym was closed" }); A.book.shift(x.who, 3);
    const r = await A.owner.ok(POST, `/api/payments/${x.id}/reverse`, { reason: "Wrong member" });
    A.book.reverse(x, clockAt);
    expect(r).toMatchObject({ dueDate: x.who.due, credit: x.who.credit });
  },
  "2026-12-12": async () => { await (await shot("Hira Javed", "held-sp.webp", 0))(); await record(A, A.book.find("Member 12"), 4500, { by: { c: A.owner, name: ownerName(A) } }); },
  "2026-12-13": async () => {
    // Back after ten days away: over 30 days late by now, so they start again from the day they pay.
    const p = A.book.find("Gone And Back"); await act(A, p.name, { action: "restore" }); p.left = false;
    await doorCatchesUp(A);
    await record(A, p, 4500, { method: "cash" }); expect(p.due).toBe("2027-01-13");
  },
  "2026-12-15": async () => {
    await (await shot("Omer Farooq", "held-np.jpg", 1))(); // PKR 500 too much
    const ladies = (await A.owner.ok(GET, "/api/plans")).find((x: any) => x.name === "Ladies");
    await A.manager!.ok(PATCH, `/api/plans/${ladies.id}`, { price: 5000 }); A.book.plans.get("Ladies")!.price = 5000;
  },
  "2026-12-17": async () => {
    await A.desks[0].c.ok(PATCH, `/api/members/${A.book.find("Member 05").id}`, { optIn: false }); A.book.find("Member 05").agreed = false;
    await A.owner.ok(PATCH, `/api/members/${A.book.find("Member 19").id}`, { customPrice: 4200 }); A.book.find("Member 19").own = 4200;
  },
  "2026-12-19": async () => { await (await shot("Nida Hassan", "bk-2.jpg", 0))(); }, // twice the old fee is once the new one, and 4,000 over
  "2026-12-20": async () => { const p = A.book.find("Long Gone"); await ask(A, p.name, "override", {}, A.manager!); p.pass = clockAt + 86_400_000; },
  "2026-12-21": async () => { await (await shot("Faizan Raza", "np-1.png", 1))(); },
  "2026-12-22": async () => {
    const same = picture("jc-1.jpg");
    await (await shot("Bilal Ahmed", "jc-1.jpg", 0, same))();
    // The same picture from somebody else's link is stopped, whatever anybody clicks.
    const copy = await sendsPicture(A, "Sharif Copy", "jc-1.jpg", same), p = A.book.find("Sharif Copy");
    const seen = await A.desks[1].c.ok<InboxItem>(PATCH, `/api/inbox/${copy.id}`, { amount: 5000, txnId: truth["jc-1.jpg"].txn, method: "wallet" });
    expect(seen.flags).toEqual(expect.arrayContaining(["used", "same_image"]));
    expect((await A.owner.post(`/api/inbox/${copy.id}/confirm`, { memberId: p.id, amount: 5000, method: "wallet", txnId: truth["jc-1.jpg"].txn, seen: seen.flags })).error?.code).toBe("duplicate_ref");
    await A.desks[1].c.ok(POST, `/api/inbox/${copy.id}/reject`, { reason: "This screenshot was already used" });
    expect((await new Client().ok(GET, `/api/pay/${payCode(p.id)}`)).sent[0]).toMatchObject({ status: "rejected" });
  },
  "2026-12-26": async () => { await A.owner.ok(PATCH, "/api/gym", { graceDays: 0 }); A.book.grace = 0; },
  "2026-12-31": async () => {
    const m = await A.owner.ok(POST, "/api/members", { name: "New Year", phone: "0300 0002002", planId: (await A.owner.ok(GET, "/api/plans"))[0].id, optIn: true });
    const p = A.book.add({ id: m.id, code: m.code, name: "New Year", phone: "+923000002002", agreed: true, plan: "Monthly", due: today, late: 0 });
    await record(A, p, 5000, { method: "cash" }); expect(p.due).toBe("2027-01-31");
    expect(A.book.find("Thirty First").due).toBe("2026-12-31"); // pays this evening
  },
};
/** The other gym's plan: never paid, stopped, then paid and opened again. */
const STOPS = "2026-12-22", PAYS = "2026-12-27", OPENS = "2026-12-29";
const locked = () => today >= STOPS && today < OPENS || (today === OPENS && !B.book.hold?.until);
const other: Story = {
  "2026-12-12": async () => { expect((await B.owner.ok(GET, "/api/me")).subscription.status).toBe("past_due"); },
  [STOPS]: async () => {
    expect(await B.owner.ok(GET, "/api/me")).toMatchObject({ subscription: { status: "suspended" }, locked: expect.stringContaining("Billing") });
    const p = B.book.people[0];
    for (const [m, path, body] of [[POST, "/api/payments", { memberId: p.id, amount: 1, method: "cash" }], [POST, "/api/checkins", { memberId: p.id }], [POST, "/api/messages/next", {}], [PATCH, `/api/members/${p.id}`, { notes: "x" }], [PATCH, "/api/gym", { graceDays: 9 }]] as const)
      expect((await B.owner.call(m, path, body)).status, path).toBe(402);
    expect((await new Client().call(POST, `/api/pay/${payCode(p.id)}`, form(picture("jc-2.jpg")))).error?.code).toBe("closed");
    // Nafaro's own people can still look, and nothing else.
    await admin.ok(POST, `/api/admin/gyms/${B.g.gymId}/visit`, { reason: "Owner asked for help" });
    for (const path of ["/api/me", "/api/dashboard", "/api/members", "/api/payments", "/api/inbox", "/api/approvals", "/api/messages", "/api/devices", "/api/checkins", "/api/billing", "/api/staff", "/api/plans", "/api/audit", "/api/checkins/qr"]) expect((await admin.get(path)).status, `support ${path}`).toBe(200);
    expect((await admin.post("/api/checkins", { memberId: p.id })).status).toBe(403);
    await admin.ok("DELETE", "/api/admin/visit");
  },
  [PAYS]: async () => {
    const [i] = (await B.owner.ok(GET, "/api/billing")).invoices;
    await B.owner.ok(POST, `/api/billing/invoices/${i.id}/submit`, { ref: "RAAST-55120", method: "raast" });
    expect((await B.owner.ok(GET, "/api/me")).locked).toBeTruthy(); // not before Nafaro has seen the money
  },
  [OPENS]: async () => {
    const { invoices } = await admin.ok(GET, "/api/admin/invoices"); expect(invoices).toHaveLength(1);
    await admin.ok(POST, `/api/admin/invoices/${invoices[0].id}`, { action: "paid", note: "Seen" });
    expect(await B.owner.ok(GET, "/api/me")).toMatchObject({ subscription: { status: "active" }, locked: null });
    B.book.hold!.until = plus(today, 7);
  },
};

describe("seven weeks in two gyms", () => {
  it("starts with a messy register, a team, a door and a second gym next door", async () => {
    await go("08:30");
    /* gym A: the owner's settings, then the register */
    await A.owner.ok(PATCH, "/api/gym", { raastId: "0300-0000000", accountTitle: "Iron House Fitness", remindTime: "10:00", dailySummaryTime: "22:00" });
    const rows = register(), text = sheet(rows), table = readTable(Papa.parse<string[]>(text).data)!;
    const body = { fileName: "register.csv", rows: pickRows(table, guessColumns(table)), plans: {}, optIn: true };
    const look = await A.owner.ok(POST, "/api/import", { ...body, dryRun: true });
    const bad = look.rows.filter((r: any) => r.errors.length);
    expect(bad.map((r: any) => [r.name, r.errors[0]])).toEqual([["Member 01", "Same name and phone as row 4"], ["Bad Phone", "Phone number isn't a Pakistani mobile"], ["Bad Date", 'Due date "31/11/2026": There\'s no such date'], ["", "Name missing"]]);
    expect(look).toMatchObject({ ready: rows.length, dates: { ask: null } });
    expect((await A.owner.post("/api/import", { ...body, dryRun: false })).status).toBe(422); // all or nothing
    const done = await A.owner.ok(POST, "/api/import", { ...body, leaveOut: bad.map((r: any) => r.row), dryRun: false });
    expect(done.saved.members).toBe(rows.length);
    for (const p of await A.owner.ok(GET, "/api/plans")) A.book.plans.set(p.name, { price: p.price, months: p.months });
    expect(Object.fromEntries([...A.book.plans].map(([k, v]) => [k, v.price]))).toEqual(FEES); expect(A.book.plans.get("3 Months")!.months).toBe(3);
    const list = await A.owner.ok<Member[]>(GET, "/api/members");
    rows.forEach((r, i) => { const m = list.find((x) => x.name === r.name)!; expect(m.phone, r.name).toBe(r.phone); if (i < 25) expect(m.code).toBe(101 + i); A.book.add({ ...r, id: m.id, code: m.code, finger: i < 25 }); });
    await membersAgree(A, "after the import");

    A.manager = await A.g.staff("manager", "Mona Manager"); A.trainer = await A.g.staff("trainer", "Tariq Trainer");
    A.desks = [{ c: await A.g.staff("receptionist", "Rida Desk"), name: "Rida Desk" }, { c: await A.g.staff("receptionist", "Rafay Desk"), name: "Rafay Desk" }];
    const t = (await A.owner.ok(GET, "/api/staff")).find((s: any) => s.role === "trainer");
    for (const n of ["Member 01", "Member 02", "Member 03", "Gone And Back"]) await A.manager.ok(PATCH, `/api/members/${A.book.find(n).id}`, { trainerId: t.id });
    await openDoor(A, "attendance", A.manager);

    /* gym B: a dozen people typed in by hand, some of them the very same people */
    const [monthly] = await B.owner.ok(GET, "/api/plans"); B.book.plans.set("Monthly", { price: monthly.price, months: 1 });
    await B.owner.ok(PATCH, "/api/gym", { graceDays: 5, remindDaysBefore: 5, remindDaysAfter: 3, dailySummaryTime: "21:30" }); B.book.grace = 5; B.book.remind = { before: 5, after: 3 };
    B.desks = [{ c: await B.g.staff("receptionist", "Desk B"), name: "Desk B" }];
    for (let i = 0; i < 14; i++) {
      const name = `Member ${String(i + 1).padStart(2, "0")}`, phone = `+92300000${1000 + i}`, due = plus(FIRST, i * 3 - 8);
      const m = await B.owner.ok(POST, "/api/members", { name, phone, planId: monthly.id, dueDate: due, joinDate: "2026-06-01", optIn: i % 5 !== 4, customPrice: i === 6 ? 3500 : null });
      B.book.add({ id: m.id, code: m.code, name, phone, agreed: i % 5 !== 4, plan: "Monthly", own: i === 6 ? 3500 : null, due, ...HABITS[(i * 5) % 12] });
    }
    await openDoor(B, "access", B.owner);
    for (const h of [A, B]) { await doorCatchesUp(h); machineAgrees(h, "first morning"); }
  });

  it("agrees with the books every morning and every evening", async () => {
    for (let i = 0; i < DAYS; i++) {
      await sql()`delete from gymdost.rate_limits`; // limits count real minutes, and seven weeks pass in two of them
      /* just after midnight: grace periods, freezes and passes ran out while nobody touched anything */
      await go("00:01", plus(FIRST, i));
      if (i) for (const h of [A, B]) { await h.door.settle(); machineAgrees(h, "after midnight"); }
      await go("09:00"); await workerClock();
      if (today === STOPS) B.book.hold = { from: today, until: null };
      await go("10:05"); await workerClock();
      const wanted = [...waiting(A).map((x) => `${x.who.name} ${x.renewed ? "confirmed" : "partial"}`), ...A.book.morning(today).map((r) => `${r.p.name} ${r.kind}`)];
      await sendAll(A, wanted);
      if (!locked() && i % 3 === 0) await sendAll(B, null); // this gym only gets round to it now and then

      await go("17:00");
      if (today !== FIRST) await story[today]?.();
      await other[today]?.();
      await go("17:30"); await takeFees(A); if (!locked()) await takeFees(B);
      await go("18:00");
      for (const h of [A, B]) {
        await doorCatchesUp(h);
        const l = h.book.people.filter((p) => !p.left && p.finger), pick = (n: number, k: number) => Array.from({ length: n }, (_, j) => l[(i * 5 + j * k) % l.length]).filter((p, j, a) => a.indexOf(p) === j);
        await scans(h, pick(h === A ? 12 : 4, h === A ? 5 : 3));
      }
      await go("18:40");
      for (const h of [A, B]) { const l = h.book.people.filter((p) => !p.left && p.phone); await byQr(h, l[(i * 3) % l.length]); await byQr(h, l[(i * 3 + 7) % l.length]); }
      await go("18:45");
      const guest = A.book.people.filter((p) => !p.left)[(i * 11) % 50], r = await A.desks[i % 2].c.ok(POST, "/api/checkins", { memberId: guest.id });
      if (!r.repeat) { expect(r.ok).toBe(A.book.open(guest, clockAt)); if (r.ok) guest.visits.push(clockAt); else A.book.turned.push(clockAt); }
      if (i % 7 === 2) {
        const mine = await A.trainer!.ok(GET, "/api/members");
        expect(mine.map((m: any) => m.name).sort()).toEqual(["Gone And Back", "Member 01", "Member 02", "Member 03"].filter((n) => !A.book.find(n).left));
        expect(JSON.stringify(mine)).not.toMatch(/phone|dueDate|credit|price/);
        expect((await A.trainer!.get("/api/payments")).status).toBe(403);
      }
      await go("22:05"); await workerClock();
      for (const h of [A, B]) await h.door.poll(); // the machines never stop calling
      await eveningAgrees(A, false); await eveningAgrees(B, locked());
    }
    expect(today).toBe(LAST);
    process.stderr.write(`Receipt pictures: ${reads.join(", ")}\n`);
  }, 420_000);

  it("adds up to the same money wherever it is counted", async () => {
    for (const h of [A, B]) {
      const all = total(h.book.good()), months = ["2026-11", "2026-12", "2027-01"];
      expect(h.book.good().length).toBeGreaterThan(h === A ? 80 : 15);
      const [ledger, file, ...each] = await Promise.all([h.owner.ok(GET, "/api/payments?month=all"), csv(h, "payments"), ...months.map((m) => h.owner.ok(GET, `/api/payments?month=${m}`))]);
      expect(ledger.totals.amount).toBe(all);
      expect(each.reduce((a, l) => a + l.totals.amount, 0)).toBe(all);
      expect(file.filter((r) => r.Status === "Confirmed").reduce((a, r) => a + Number(r["Amount (PKR)"]), 0)).toBe(all);
      expect((await h.owner.ok(GET, "/api/dashboard")).money.collected).toBe(each[2].totals.amount);
      const cash = total(h.book.good((x) => x.method === "cash"));
      expect(ledger.totals.cash.reduce((a: number, c: any) => a + c.amount, 0)).toBe(cash);
      expect(ledger.totals.byMethod.find((x: any) => x.method === "cash").amount).toBe(cash);
      for (const who of new Set(h.book.paid.map((x) => x.by))) expect(ledger.totals.cash.filter((c: any) => c.staff === who).reduce((a: number, c: any) => a + c.amount, 0), who).toBe(total(h.book.good((x) => x.method === "cash" && x.by === who)));
      const [db] = await sql()`select sum(amount)::int as n from gymdost.payments where gym_id = ${h.g.gymId} and status = 'confirmed'`; expect(db.n).toBe(all);
      // Page by page, the ledger shows every payment once.
      const nos: number[] = []; for (let p = 1; p <= ledger.pages; p++) nos.push(...(await h.owner.ok(GET, `/api/payments?month=all&page=${p}`)).rows.map((r: any) => r.receiptNo));
      expect(nos.sort((a, b) => a - b)).toEqual(h.book.paid.map((x) => x.no).sort((a, b) => a - b));
    }
  });

  it("leaves the plans, jobs and records in order, and nothing of one gym in the other", async () => {
    for (const h of [A, B]) {
      const { invoices, status } = await h.owner.ok(GET, "/api/billing");
      expect(status).toBe("active");
      expect(invoices.map((i: any) => [i.periodStart, i.status])).toEqual([["2027-01-04", "open"], ["2026-12-04", "paid"]]);
      const log = await csv(h, "audit"), texts = log.map((r) => r.Details).join("\n");
      expect(log.filter((r) => r.What === "Reversed a payment")).toHaveLength(h === A ? 1 : 0);
      expect(texts.includes("Rida Desk") || log.some((r) => r.Who === "Rida Desk")).toBe(h === A);
      expect(log.some((r) => r.What === "Nafaro plan stopped")).toBe(h === B);
      expect(log.some((r) => r.What === "Started a support visit")).toBe(h === B);
    }
    const o = await admin.ok(GET, "/api/admin/overview");
    expect(o.health).toMatchObject({ clockStopped: false }); expect(o.health.jobs.map((j: any) => [j.job, j.ok, j.failures24])).toEqual(["inbox", "reminders", "summary", "billing", "cleanup"].map((j) => [j, true, 0]));
    expect((await sql()`select count(*)::int as n from gymdost.job_runs where not ok`)[0].n).toBe(0);
    // The 31st came round as the 30th, the 31st and the 31st.
    expect(A.book.find("Thirty First").due).toBe("2027-01-31"); expect(later("2027-01-31", 1, 31)).toBe("2027-02-28");
    // The second gym leaves and asks for its data to be deleted. The first one doesn't notice.
    await deleteGym(process.env.DATABASE_URL!, B.g.slug, B.g.slug);
    expect((await B.owner.get("/api/members")).status).toBeGreaterThanOrEqual(400);
    await membersAgree(A, "after the other gym was deleted"); await menuAgrees(A);
    expect((await A.owner.ok(GET, "/api/payments?month=all")).totals.amount).toBe(total(A.book.good()));
  });
});
