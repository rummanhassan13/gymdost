// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RequestsPage from "../src/app/app/approvals/page";
import TodayPage from "../src/app/app/page";
import RenewalsPage from "../src/app/app/renewals/page";
import { BowlGauge } from "../src/components/phone/Bowl";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import { addDays } from "../src/lib/dates";
import type { Dashboard, NudgeMember } from "../src/lib/money";
import { useToasts } from "../src/lib/toast";
import type { Approval, Me, Member, Role } from "../src/lib/types";

/** Today, Renewals and Requests as the phone app draws them. */
const nav = vi.hoisted(() => ({ path: "/app" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
// Other parts own these; here it only matters who they open for.
vi.mock("@/components/payments", () => ({ RecordPaymentModal: ({ open, memberId }: { open: boolean; memberId?: string }) => (open ? <div role="dialog" aria-label="Record a payment">pay {memberId}</div> : null), ReversePaymentModal: () => null }));
vi.mock("@/components/messages", () => ({ ReminderModal: ({ memberIds }: { memberIds: string[] }) => <div role="dialog" aria-label="Remind">remind {memberIds.join(",")}</div> }));

const TODAY = "2026-12-22", LONG = "Muhammad Abdul-Rehman Chaudhry";
const me = (role: Role | "support", over: Partial<Me> = {}): Me => ({
  user: { id: "u1", name: "Sample Owner", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, role, staffId: "s1", today: TODAY, gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0,
  gym: { id: "g1", slug: "g", name: "Sample Gym", area: "", city: "", timezone: "Asia/Karachi", ownerPhone: null, raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" },
  ...over,
});
const late = (i: number, over: Partial<NudgeMember> = {}): NudgeMember => ({ id: `n${i}`, name: `Late ${i}`, status: "overdue", dueDate: addDays(TODAY, -i), owed: 5000, access: true, canMessage: true, lastReminder: null, ...over });
const board = (over: Partial<Dashboard> = {}): Dashboard => ({
  money: { collected: 417_500, outstanding: 250_500, outstandingCount: 42, expected: 668_000 }, paidToday: 3,
  inbox: { pending: 0, clean: 0, flagged: 0, amount: 0 }, members: { active: 120, frozen: 4, dueWeek: 9, dueToday: 2, overdue: 14, paused: 6, quiet: 11 },
  nudge: { rows: [], total: 0 }, checkins: { today: 41, blocked: 2, hour: 18, counts: Array.from({ length: 24 }, (_, h) => (h === 7 ? 30 : h === 18 ? 11 : 0)), usual: Array.from({ length: 24 }, (_, h) => (h > 5 ? 8 : 0)) },
  summary: { text: "Sample Gym, Tue\nCollected: nothing today", time: "22:00", on: true }, requests: [], audit: [], setup: null, ...over,
});
const request = (over: Partial<Approval> = {}): Approval => ({ id: "r1", kind: "extend", memberId: "x", memberName: "Ali Khan", payload: { days: 5 }, reason: "Was in hospital", requestedName: "Dua", status: "pending", decidedName: null, createdAt: "2026-12-22T05:00:00Z", decidedAt: null, memberStatus: "active", memberDue: "2026-12-30", memberFee: 5000, ...over });
let n = 0;
const member = (name: string, over: Partial<Member> = {}): Member => ({
  id: `m${++n}`, code: 1000 + n, name, phone: "+923001000001", gender: null, planId: "p1", planName: "Monthly", planMonths: 1, price: 5000, customPrice: null, trainerId: null, joinDate: "2026-01-05", dueDate: "2027-01-15", anchorDay: 15, credit: 0,
  frozenFrom: null, frozenUntil: null, overrideUntil: null, optIn: true, lang: "roman", notes: "", status: "active", access: true, accessReason: null, visits30: 12, lastVisit: null, lastReminder: null, createdAt: "2026-01-05T10:00:00Z", ...over,
});

let routes: Record<string, unknown>, sent: { path: string; body: any }[];
class Fail { constructor(public message: string) {} }
beforeEach(() => {
  routes = {}; sent = [];
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("1023.98px"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    if (init.method !== "GET") sent.push({ path, body: JSON.parse(String(init.body)) });
    const r = routes[`${init.method} ${path}`] ?? new Fail(`No answer for ${path}`);
    return r instanceof Fail ? Response.json({ error: { code: "x", message: r.message } }, { status: 500 }) : Response.json(r);
  });
});
afterEach(async () => { cleanup(); useToasts.setState({ items: [] }); await mutate(() => true, undefined, { revalidate: false }); vi.unstubAllGlobals(); });
const show = (path: string, ui: ReactNode, who: Me) => { nav.path = path; routes["GET /api/me"] = who; render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={who}><main>{ui}</main><Toaster /></SessionProvider></SWRConfig>); return userEvent.setup(); };
const today = (d: Dashboard, who = me("owner")) => { routes["GET /api/dashboard"] = d; return show("/app", <TodayPage />, who); };
const link = (name: RegExp | string) => screen.getByRole("link", { name }).getAttribute("href");
const text = () => document.querySelector("main")!.textContent!;

describe("Today", () => {
  it("shows the month as one figure with the gauge, and the logo where the opening animation puts it down", async () => {
    today(board());
    const gauge = await screen.findByRole("meter", { name: "Collected against expected" });
    expect(gauge.getAttribute("aria-valuenow")).toBe("63");
    expect(document.querySelector("main h1")!.textContent).toMatch(/^Today at Sample Gym/);
    expect(document.querySelectorAll("[data-intro-home]")).toHaveLength(1);
    for (const t of ["Tuesday 22 December", "Fees collected in December", "PKR 417,500", "63% of PKR 668,000 expected", "PKR 250,500 still to collect from 42 members", "41 check-ins today", "2 turned away at the door", "Ready to send to the owner on WhatsApp at 10:00 PM"]) expect(text()).toContain(t);
    expect(link("Your account")).toBe("/app/account");
    expect(link(/^Overdue14/)).toBe("/app/renewals");
    expect(text()).toContain("All caught up. Nothing is waiting for you.");
  });
  it("is right with nothing expected and with everything paid", async () => {
    today(board({ money: { collected: 0, outstanding: 0, outstandingCount: 0, expected: 0 } }));
    await screen.findByText("Nothing is due this month yet.");
    expect(screen.queryByRole("meter")).toBeNull(); expect(text()).not.toMatch(/NaN|%/);
    cleanup(); await mutate(() => true, undefined, { revalidate: false });
    today(board({ money: { collected: 1_250_000, outstanding: 0, outstandingCount: 0, expected: 1_250_000 } }));
    expect((await screen.findByRole("meter")).getAttribute("aria-valuenow")).toBe("100");
    expect(text()).toContain("PKR 1,250,000"); expect(text()).toContain("Everyone due this month has paid.");
  });
  it("puts what needs an answer first, each one a tap away", async () => {
    today(board({ inbox: { pending: 3, clean: 2, flagged: 1, amount: 15_000 }, requests: [request(), request({ id: "r2" })] }), me("owner", { toSend: 8, pendingApprovals: 2 }));
    await screen.findByText("2 requests to answer");
    expect(link(/^3receipts to check.*2 look clean, 1 needs a closer look. PKR 15,000 in total./)).toBe("/app/inbox");
    expect(link(/2 requests to answer.*Add 5 days for Ali Khan, asked by Dua, and 1 more/)).toBe("/app/approvals");
    expect(link(/8 messages to send/)).toBe("/app/whatsapp");
    expect(text()).not.toContain("All caught up");
  });
  it("reminds one or all, opens the member, and leaves the rest to Renewals", async () => {
    const rows = [late(12, { name: LONG, access: false, lastReminder: { template: "overdue", status: "read", at: "2026-12-20T05:00:00Z" } }), ...[7, 6, 5, 4, 3].map((i) => late(i)), late(0, { status: "due_today", canMessage: false })];
    routes["GET /api/members/n7"] = new Fail("Not here");
    const u = today(board({ nudge: { rows, total: 7 } }));
    const list = await screen.findByRole("list", { name: /Due today and overdue/ });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(list.textContent).toContain(`${LONG}12 days overdue · PKR 5,000door paused · reminded 20 Dec`);
    expect(link(/See all 7 under Renewals/)).toBe("/app/renewals");
    await u.click(screen.getByRole("button", { name: "Remind Late 7" }));
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toBe("remind n7");
    await u.click(screen.getByRole("button", { name: "Remind 6" })); // one of the seven can't be messaged
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toBe("remind n12,n7,n6,n5,n4,n3");
    await u.click(screen.getByRole("button", { name: /Late 7.*7 days overdue/ }));
    expect(await screen.findByText("This member couldn't be opened")).toBeTruthy();
  });
  it("shows a receptionist the work but no totals", async () => {
    today(board({ money: null, summary: null, audit: null, requests: [request()], inbox: { pending: 1, clean: 1, flagged: 0, amount: null } }), me("receptionist"));
    await screen.findByText("Totals are for the owner and manager.");
    expect(text()).toContain("3 payments"); expect(text()).toContain("The owner or manager answers."); expect(text()).not.toMatch(/collected|expected|summary|Audit/);
    expect(screen.queryByRole("meter")).toBeNull();
  });
  it("leads a new gym through its first steps", async () => {
    today(board({ money: { collected: 0, outstanding: 0, outstandingCount: 0, expected: 0 }, members: { active: 0, frozen: 0, dueWeek: 0, dueToday: 0, overdue: 0, paused: 0, quiet: null }, setup: [{ key: "raast", done: true }, { key: "members", done: false }] }));
    await screen.findByText("Getting started");
    expect(text()).toContain("1 of 2 done"); expect(link(/Bring in your members/)).toBe("/app/import"); expect(text()).toContain("No members yet"); expect(text()).not.toContain("All caught up");
  });
  it("lets support look without buttons that change anything", async () => {
    today(board({ nudge: { rows: [late(3), late(2)], total: 2 } }), me("support"));
    await screen.findByText("Late 3");
    expect(screen.queryByRole("button", { name: /Remind/ })).toBeNull();
  });
  it("says so when it can't load, and tries again", async () => {
    routes["GET /api/dashboard"] = new Fail("No connection.");
    const u = show("/app", <TodayPage />, me("owner"));
    await screen.findByText("Today's numbers couldn't be loaded");
    routes["GET /api/dashboard"] = board();
    await u.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("meter");
  });
  it("sends a trainer to their clients", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => show("/app", <TodayPage />, me("trainer"))).toThrow("REDIRECT /app/members");
    vi.restoreAllMocks();
  });
  it("fills the bowl by the share collected", () => {
    const long = (share: number) => { const { container, unmount } = render(<BowlGauge share={share} />); const d = container.querySelector<SVGPathElement>("path.bowl")?.style.strokeDasharray; unmount(); return d ? parseFloat(d) : null; };
    expect(long(0)).toBeNull(); expect(long(0.03)).toBeCloseTo(0.01); expect(long(0.5)).toBeCloseTo(44.1, 1); expect(long(1)).toBeCloseTo(100);
  });
});

describe("Renewals", () => {
  it("groups people with what they owe, how late, and one tap to remind or take money", async () => {
    const lala = member(LONG, { status: "overdue", dueDate: "2026-12-19", credit: 2000, access: false, lastReminder: { template: "overdue", status: "read", at: new Date().toISOString() } });
    const none = member("No Optin", { status: "due_soon", dueDate: addDays(TODAY, 1), optIn: false }), soon = member("Soon Saad", { status: "due_soon", dueDate: addDays(TODAY, 4) });
    routes["GET /api/members"] = [soon, lala, none, member("Fine Farah")];
    const u = show("/app/renewals", <RenewalsPage />, me("receptionist"));
    const overdue = await screen.findByRole("list", { name: "Overdue" });
    expect(within(overdue).getAllByRole("img", { name: "Door paused" }).length).toBeGreaterThan(0);
    expect(overdue.textContent).toContain(`${LONG}PKR 3,000 left of PKR 5,000 · 3 days lateLast reminder: Read just now`);
    expect(within(screen.getByRole("list", { name: "Next 7 days" })).getAllByRole("listitem").map((x) => x.textContent)).toEqual(["No OptinPKR 5,000 · 23 Dec, tomorrowNo reminder yet · no WhatsApp opt-in", "Soon SaadPKR 5,000 · 26 Dec, in 4 daysNo reminder yet"]);
    expect(text()).toContain("PKR 13,000 to collect from 3 members"); expect(text()).toContain("Nobody here."); expect(text()).toContain("1 reminder tomorrow"); expect(text()).not.toContain("Fine Farah");
    expect((screen.getByRole("button", { name: "Remind No Optin" }) as HTMLButtonElement).disabled).toBe(true);
    await u.click(screen.getByRole("button", { name: `Record payment for ${LONG}` }));
    expect(screen.getByRole("dialog", { name: "Record a payment" }).textContent).toBe(`pay ${lala.id}`);
    await u.click(screen.getAllByRole("button", { name: "Remind all" })[1]);
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toBe(`remind ${none.id},${soon.id}`);
  });
  it("draws a few of a long list, reminds all of it, and changes nothing during a support visit", async () => {
    const many = Array.from({ length: 90 }, (_, i) => member(`Late ${i}`, { status: "overdue", dueDate: "2026-12-10" })); routes["GET /api/members"] = many;
    const u = show("/app/renewals", <RenewalsPage />, me("owner"));
    const count = () => within(screen.getByRole("list", { name: "Overdue" })).getAllByRole("listitem").length;
    await screen.findByRole("list", { name: "Overdue" }); expect(count()).toBe(8);
    await u.click(screen.getByRole("button", { name: "Show 60 more" })); expect(count()).toBe(68);
    await u.click(screen.getByRole("button", { name: "Show all 90" })); expect(count()).toBe(90);
    await u.click(screen.getByRole("button", { name: "Remind all" }));
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent!.split(",")).toHaveLength(90);
    cleanup(); await mutate(() => true, undefined, { revalidate: false }); // another person opens it, with nothing left of the first one's
    show("/app/renewals", <RenewalsPage />, me("support"));
    await screen.findByRole("list", { name: "Overdue" });
    expect(screen.queryByRole("button", { name: /^(Remind|Record)/ })).toBeNull();
  });
});

describe("Requests", () => {
  it("says what it means, and asks once more before approving", async () => {
    routes["GET /api/approvals"] = [request(), request({ id: "r2", kind: "accept_short", memberName: LONG, payload: { amount: 4000, method: "raast", ref: "T-9" } }), request({ id: "r3", memberName: "Gone Gul", memberStatus: "archived" })];
    routes["POST /api/approvals/r1"] = { status: "approved" }; routes["POST /api/approvals/r2"] = { status: "rejected" };
    const u = show("/app/approvals", <RequestsPage />, me("owner"));
    const first = await screen.findByRole("listitem", { name: "Add 5 days, Ali Khan" });
    for (const t of ["“Was in hospital”", "Asked by Dua", "The next fee moves from 30 Dec to 4 January 2027."]) expect(first.textContent).toContain(t);
    await u.click(within(first).getByRole("button", { name: "Approve" }));
    expect(sent).toEqual([]);
    await u.click(within(screen.getByRole("dialog", { name: "Add 5 days?" })).getByRole("button", { name: "Yes, approve" }));
    await screen.findByText("Approved for Ali Khan");
    const second = screen.getByRole("listitem", { name: /Accept PKR 4,000/ });
    expect(second.textContent).toContain("Fee PKR 5,000 · Raast · T-9");
    await u.click(within(second).getByRole("button", { name: "Reject" }));
    await u.type(await screen.findByLabelText(/Message back/), "Full fee please");
    await u.click(within(screen.getByRole("dialog", { name: "Reject this request" })).getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(sent).toEqual([{ path: "/api/approvals/r1", body: { decision: "approve", note: "" } }, { path: "/api/approvals/r2", body: { decision: "reject", note: "Full fee please" } }]));
    const gone = screen.getByRole("listitem", { name: /Gone Gul/ });
    expect(gone.textContent).toContain("They have left the gym since."); expect((within(gone).getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows a receptionist the answers, without buttons to decide", async () => {
    routes["GET /api/approvals"] = [request(), request({ id: "r2", status: "rejected", decidedName: "Mina", decidedAt: "2026-12-21T05:00:00Z", decisionNote: "Only for Eid" })];
    show("/app/approvals", <RequestsPage />, me("receptionist"));
    await screen.findByText("Mina: Only for Eid");
    expect(text()).toContain("Rejected"); expect(text()).toContain("Mina · 21 Dec, 10:00 AM"); expect(text()).not.toContain("If you approve");
    expect(screen.queryByRole("button", { name: /^(Approve|Reject)$/ })).toBeNull();
  });
});
