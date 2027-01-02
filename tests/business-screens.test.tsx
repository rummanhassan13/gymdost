// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminGym from "../src/app/admin/gyms/[id]/page";
import AdminHealth from "../src/app/admin/health/page";
import AdminInvoices from "../src/app/admin/invoices/page";
import AdminLeads from "../src/app/admin/leads/page";
import AdminSignUpsPage from "../src/app/admin/signups/page";
import AdminUsagePage from "../src/app/admin/usage/page";
import AdminGyms from "../src/app/admin/page";
import BillingPage from "../src/app/app/billing/page";
import InvoicePage from "../src/app/app/billing/invoice/[id]/page";
import { TestPayment } from "../src/app/app/billing/test-payment/TestPayment";
import SettingsPage from "../src/app/app/settings/page";
import { AdminShell } from "../src/components/AdminShell";
import { ContactForm } from "../src/components/ContactForm";
import { SessionProvider } from "../src/components/session";
import type { BillingView, Invoice } from "../src/lib/billing-types";
import type { Me } from "../src/lib/types";

const nav = vi.hoisted(() => ({ path: "/app", params: { id: "g1" }, search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useParams: () => nav.params, useSearchParams: () => new URLSearchParams(nav.search) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));

type Reply = unknown | ((body: any) => unknown);
let routes: Record<string, Reply> = {};
let sent: { method: string; path: string; body: any }[] = [];
beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") sent.push({ method, path, body });
    const key = `${method} ${path}`;
    if (!(key in routes)) return Response.json({ error: { code: "x", message: `No reply for ${key}` } }, { status: 500 });
    const r = routes[key];
    const v = typeof r === "function" ? (r as any)(body) : r;
    return v instanceof Response ? v : Response.json(v ?? { ok: true });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const gym = { id: "g1", slug: "g", name: "Iron Gym", area: "Johar Town", city: "Lahore", timezone: "Asia/Karachi", ownerPhone: null, raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" } as const;
const me = (over: Partial<Me> = {}): Me => ({ user: { id: "u1", name: "Olive Owner", email: null, phone: "+923001234567", totpEnabled: true, isPlatformAdmin: false }, gym: { ...gym }, role: "owner", staffId: "s1", today: "2027-01-20", gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0, ...over });
function show(ui: React.ReactNode, m = me()) {
  routes["GET /api/me"] = m;
  return render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><SessionProvider initial={m}>{ui}</SessionProvider></SWRConfig>);
}
const inv = (over: Partial<Invoice> = {}): Invoice => ({ id: "i1", number: "GD-2027-000001", plan: "standard", periodStart: "2027-01-10", periodEnd: "2027-02-10", activeMembers: 180, amount: 8500, status: "open", issuedAt: "2027-01-10T05:00:00Z", dueDate: "2027-01-17", method: null, ref: null, submittedAt: null, sentBackReason: "", paidAt: null, note: "", testMoney: false, ...over });
const bill = (over: Partial<BillingView> = {}): BillingView => ({ plan: "standard", status: "past_due", pausedReason: null, trialEndsAt: "2027-01-10T05:00:00Z", trialDaysLeft: null, periodStart: "2027-01-10", periodEnd: "2027-02-10", cancelAtPeriodEnd: false, activeMembers: 180, estimate: { plan: "standard", amount: 8500, on: "2027-02-10" }, invoices: [inv()], payTo: { configured: true, title: "Nafaro Test", raast: "test-raast", bank: "", account: "", iban: "" }, online: null, ...over });

describe("Billing", () => {
  beforeEach(() => { routes = { "GET /api/billing": bill() }; });
  it("shows what is owed and sends a transaction ID", async () => {
    routes["POST /api/billing/invoices/i1/submit"] = {};
    show(<BillingPage />);
    expect(await screen.findByText("An invoice is overdue")).toBeTruthy();
    expect(screen.getByText(/Pay it by 27 January 2027/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Pay" }));
    const box = within(screen.getByRole("dialog"));
    expect(box.getByText("test-raast")).toBeTruthy();
    expect((box.getByRole("button", { name: "I've paid" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(box.getByLabelText(/Transaction ID/), "FT12345");
    await userEvent.click(box.getByRole("button", { name: "I've paid" }));
    await waitFor(() => expect(sent).toContainEqual({ method: "POST", path: "/api/billing/invoices/i1/submit", body: { ref: "FT12345", method: "raast" } }));
  });
  it("tells the owner not to send money while the account isn't set up", async () => {
    routes["GET /api/billing"] = bill({ payTo: { configured: false, title: "", raast: "", bank: "", account: "", iban: "" } });
    show(<BillingPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Pay" }));
    expect(screen.getByRole("alert").textContent).toContain("Don't send money");
  });
  it("explains a stopped plan, a trial and an ended plan", async () => {
    routes["GET /api/billing"] = bill({ status: "suspended" });
    const a = show(<BillingPage />); expect(await a.findByText("Your plan has stopped")).toBeTruthy(); cleanup();
    routes["GET /api/billing"] = bill({ status: "trialing", trialDaysLeft: 1, invoices: [], periodStart: null, periodEnd: null });
    const b = show(<BillingPage />); expect(await b.findByText("1 day left in your free trial")).toBeTruthy(); cleanup();
    routes["GET /api/billing"] = bill({ status: "cancelled", estimate: null }); routes["POST /api/billing/restart"] = { payFirst: true };
    const c = show(<BillingPage />);
    await userEvent.click(await c.findByRole("button", { name: "Start again" }));
    expect(await c.findByRole("dialog", { name: "Pay PKR 8,500" })).toBeTruthy(); // the old invoice first
  });
  it("cancels only after a second look that names the last day", async () => {
    routes["POST /api/billing/cancel"] = {};
    show(<BillingPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel my plan" }));
    expect(sent).toHaveLength(0);
    expect(screen.getByRole("dialog").textContent).toMatch(/until 9 February 2027/);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel my plan" }));
    await waitFor(() => expect(sent[0].path).toBe("/api/billing/cancel"));
  });
  it("gives support visits nothing to press", async () => {
    show(<BillingPage />, me({ role: "support" }));
    await screen.findByText("An invoice is overdue");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
  it("prints an invoice, and labels test money", async () => {
    nav.params = { id: "i1" };
    routes["GET /api/billing/invoices/i1"] = { ...inv({ status: "paid", paidAt: "2027-01-12T05:00:00Z", method: "raast", ref: "FT1", testMoney: true }), gym: "Iron Gym", area: "", city: "Lahore" };
    const print = vi.fn(); vi.stubGlobal("print", print);
    show(<InvoicePage />);
    expect(await screen.findByText("GD-2027-000001", { exact: false })).toBeTruthy();
    expect(screen.getByText("10 January 2027 to 9 February 2027")).toBeTruthy();
    expect(screen.getByText(/Test money/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Print/ }));
    expect(print).toHaveBeenCalled();
    cleanup(); nav.search = "invoice=i1"; routes["GET /api/billing/invoices/i1"] = inv();
    show(<TestPayment />);
    expect(await screen.findByText(/TEST MONEY/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Pretend to pay" })).toBeTruthy();
  });
});

describe("Settings", () => {
  const plan = { id: "p1", name: "Monthly", price: 5000, months: 1, active: true, sort: 0 };
  const person = { id: "s2", userId: "u2", name: "Usman", role: "receptionist", phone: "+923007654321", email: null, active: true, twoStep: true, joined: true, lastActive: null };
  beforeEach(() => { routes = { "GET /api/plans": [plan], "GET /api/staff": [person], "GET /api/support-visits": [{ id: "v1", adminName: "Platform Person", reason: "Asked about a member", startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3e6).toISOString(), endedAt: null }] }; });
  it("saves only what changed", async () => {
    routes["PATCH /api/gym"] = {};
    show(<SettingsPage />);
    const raast = await screen.findByLabelText(/Raast ID/);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(raast, "0300-gym");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent[0]).toEqual({ method: "PATCH", path: "/api/gym", body: { raastId: "0300-gym" } }));
  });
  it("adds and changes a plan", async () => {
    routes["POST /api/plans"] = {}; routes["PATCH /api/plans/p1"] = {};
    show(<SettingsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Change Monthly" }));
    const fee = screen.getByLabelText("Fee (PKR)");
    await userEvent.clear(fee); await userEvent.type(fee, "5,500");
    expect(screen.getByText(/pay PKR 5,500 from their next fee/)).toBeTruthy();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent[0]).toEqual({ method: "PATCH", path: "/api/plans/p1", body: { name: "Monthly", price: 5500, months: 1, active: true } }));
  });
  it("invites someone and gives a link to pass on", async () => {
    routes["POST /api/staff"] = { staffId: "s9", url: "https://app.test/link/abc" };
    show(<SettingsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Invite staff" }));
    const box = within(screen.getByRole("dialog"));
    await userEvent.type(box.getByLabelText("Name"), "Sara"); await userEvent.type(box.getByLabelText(/Mobile number/), "0300 7654321");
    await userEvent.click(box.getByRole("button", { name: "Make the invitation" }));
    const wa = await screen.findByRole("link", { name: "Send on WhatsApp" });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/923007654321\?text=/);
    expect(decodeURIComponent(wa.getAttribute("href")!)).toContain("https://app.test/link/abc");
    expect((screen.getByLabelText("Link") as HTMLInputElement).value).toBe("https://app.test/link/abc");
  });
  it("manages one person: role, 2-step reset, access", async () => {
    routes["PATCH /api/staff/s2"] = {}; routes["POST /api/staff/s2/link"] = { url: "https://app.test/link/new" };
    show(<SettingsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Manage Usman" }));
    await userEvent.click(screen.getByRole("button", { name: /Lost phone/ }));
    await waitFor(() => expect(sent[0]).toMatchObject({ path: "/api/staff/s2/link", body: { resetTwoStep: true } }));
    await userEvent.click(await screen.findByRole("button", { name: "Done" }));
    await userEvent.click(screen.getByRole("button", { name: "Manage Usman" }));
    await userEvent.click(screen.getByRole("button", { name: "Switch off access" }));
    await waitFor(() => expect(sent[1]).toMatchObject({ method: "PATCH", body: { active: false } }));
  });
  it("shows support visits, lets the owner end one, and links every export", async () => {
    routes["POST /api/support-visits/v1/end"] = {};
    show(<SettingsPage />);
    expect(await screen.findByText("Asked about a member")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "End visit" }));
    await waitFor(() => expect(sent[0].path).toBe("/api/support-visits/v1/end"));
    for (const x of ["members", "payments", "checkins", "audit"]) expect(document.querySelector(`a[href="/api/export/${x}"]`), x).toBeTruthy();
  });
  it("shows a manager the plans and nothing else", async () => {
    show(<SettingsPage />, me({ role: "manager" }));
    expect(await screen.findByText("Monthly")).toBeTruthy();
    expect(screen.queryByText("Staff and access")).toBeNull(); expect(screen.queryByLabelText(/Raast ID/)).toBeNull();
  });
  it("lets a stopped gym download but not change", async () => {
    show(<SettingsPage />, me({ locked: "Your plan has stopped" }));
    await screen.findByText("Usman");
    for (const b of ["Save", "Invite staff", "Manage Usman", "Add"]) expect(screen.queryByRole("button", { name: b }), b).toBeNull();
    expect(document.querySelector('a[href="/api/export/members"]')).toBeTruthy();
  });
});

describe("Admin", () => {
  const health = { lastTick: null, clockStopped: true, jobs: [{ job: "billing", startedAt: "2027-01-01T00:00:00Z", finishedAt: null, ok: false, lastOk: null, failures24: 2, error: "boom" }] };
  const over = { gyms: 1, trials: 1, trialsEnding: 0, paying: 0, pastDue: 0, stopped: 0, paused: 0, mrr: 0, waitingInvoices: 1, newLeads: 1, waitingSignUps: 1, paymentProblems: 0, health,
    services: [{ id: "chat", on: true, last: { at: "2027-01-01T00:00:00Z", ok: false, why: "answered 401" } }, { id: "receipts", on: true, last: null }, { id: "email", on: false, last: null }] };
  const g = { id: "g1", name: "Iron Gym", area: "", city: "Lahore", createdAt: "2027-01-01T00:00:00Z", paused: false, plan: "standard", status: "trialing", trialEndsAt: "2027-01-15T00:00:00Z", currentPeriodEnd: null, cancelAtPeriodEnd: false, members: 5, activeMembers: 4, ownerName: "Olive", ownerPhone: "+923001234567", ownerEmail: null, lastActivity: null, owed: 0, lastAmount: null, paidEver: false };
  const detail = { ...g, slug: "g", timezone: "Asia/Karachi", suspendedReason: "", cancelReason: "", currentPeriodStart: null, activeNow: 4, emailReady: false, staff: [{ id: "s1", name: "Olive", role: "owner", active: true, joined: true, phone: "+923001234567", email: null, twoStep: false, lastActive: null }], invoices: [], visits: [], log: [], devices: [] };
  const admin = me({ gym: null, role: null, user: { ...me().user, isPlatformAdmin: true } });
  beforeEach(() => { nav.path = "/admin"; nav.params = { id: "g1" }; routes = { "GET /api/admin/overview": over, "GET /api/admin/gyms?status=all&q=": [g] }; });
  it("lists gyms and warns when the clock has stopped", async () => {
    show(<AdminShell needsTwoStep={false}><AdminGyms /></AdminShell>, admin);
    expect((await screen.findByRole("alert")).textContent).toContain("The clock has stopped");
    expect(await screen.findByText("Iron Gym")).toBeTruthy();
    routes["GET /api/admin/gyms?status=trialing&q="] = [];
    await userEvent.click(screen.getByRole("button", { name: "Free trial" }));
    expect(await screen.findByText("No gyms match")).toBeTruthy();
  });
  it("activates a new gym only after asking, and then offers the words to tell them", async () => {
    const s = { id: "s1", name: "Fresh Gym", area: "", city: "Lahore", createdAt: "2027-01-02T00:00:00Z", approval: "waiting", approvedAt: null, declinedReason: "", ownerName: "Sara", ownerPhone: "+923001234567", ownerEmail: null, source: "", askedDemoAt: null };
    routes["GET /api/admin/signups"] = { waiting: [s], declined: [], opened: [], emailReady: false }; routes["POST /api/admin/signups/s1"] = {};
    show(<AdminSignUpsPage />, admin);
    await userEvent.click(await screen.findByRole("button", { name: "Activate Fresh Gym" }));
    expect(sent).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Start the free days" }));
    await waitFor(() => expect(sent[0]).toMatchObject({ path: "/api/admin/signups/s1", body: { action: "activate" } }));
    expect(decodeURIComponent((await screen.findByRole("link", { name: "Send on WhatsApp" })).getAttribute("href")!)).toContain("Your 3 free days start today");
  });
  it("shows visits, sign-ups and use, also before there is any", async () => {
    const u = { days: 7, since: { site: null, gyms: null }, byDay: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ day: `2027-01-0${i + 1}`, visits: 0, views: 0, signUps: 0, demos: 0 })), activated: 0, firstPaid: 0, phoneShare: null, openedToday: 0, openedThisWeek: 0, sources: [], pages: [], gyms: [] };
    routes["GET /api/admin/usage?days=30"] = u;
    show(<AdminUsagePage />, admin);
    expect(await screen.findAllByText("No visits yet")).toHaveLength(2); expect(document.body.textContent).not.toMatch(/NaN|null|undefined/);
    routes["GET /api/admin/usage?days=7"] = { ...u, since: { site: "2027-01-03", gyms: "2027-01-03" }, byDay: u.byDay.map((d) => ({ ...d, visits: 2, views: 3, signUps: 1 })), phoneShare: 80, sources: [{ source: "instagram", n: 14 }], pages: [{ page: "/", n: 21 }], gyms: [{ id: "g1", name: "Iron Gym", city: "Lahore", status: "trialing", paused: false, days: 2, people: 1, last: "2027-01-07", members: 5, payments: 4, checkIns: 3, messages: 2 }] };
    await userEvent.click(screen.getByRole("tab", { name: "7 days" }));
    expect(await screen.findByText("Instagram")).toBeTruthy(); expect(screen.getByText("21 pages opened, 80% on a phone")).toBeTruthy(); expect(screen.getByText("2 of 7")).toBeTruthy();
  });
  it("shows nothing but 2-step set-up until it is on", () => {
    show(<AdminShell needsTwoStep><p>secret</p></AdminShell>, { ...admin, user: { ...admin.user, totpEnabled: false } });
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.getByText("Turn on 2-step login first")).toBeTruthy();
  });
  it("asks for a reason before pausing a gym or making an owner's password link", async () => {
    routes["GET /api/admin/gyms/g1"] = detail; routes["POST /api/admin/gyms/g1/action"] = {}; routes["POST /api/admin/gyms/g1/reset-link"] = { url: "https://app.test/link/zzz" };
    show(<AdminGym />, admin);
    await userEvent.click(await screen.findByRole("button", { name: "Pause gym" }));
    const go = screen.getByRole("button", { name: "Pause this gym" }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText(/Why/), "Reported as fake"); await userEvent.click(go);
    await waitFor(() => expect(sent[0].body).toEqual({ action: "pause", reason: "Reported as fake" }));
    await userEvent.click(screen.getByRole("button", { name: "Password link" }));
    await userEvent.type(screen.getByLabelText(/How did you check/), "Called them back"); await userEvent.click(screen.getByRole("button", { name: "Make the link" }));
    expect(((await screen.findByLabelText("Link")) as HTMLInputElement).value).toBe("https://app.test/link/zzz");
  });
  it("checks a transfer, moves a lead on, and shows failed jobs", async () => {
    routes["GET /api/admin/invoices?status=submitted"] = { invoices: [{ ...inv({ status: "submitted", ref: "FT9", method: "raast" }), gymId: "g1", gym: "Iron Gym", submittedName: "Olive" }], problems: [] };
    routes["POST /api/admin/invoices/i1"] = {};
    show(<AdminInvoices />, admin);
    await userEvent.click(await screen.findByRole("button", { name: "Mark paid" }));
    expect(sent).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "The money is here" }));
    await waitFor(() => expect(sent[0]).toMatchObject({ path: "/api/admin/invoices/i1", body: { action: "paid" } }));
    cleanup(); sent = [];
    routes["GET /api/admin/leads"] = [{ id: "l1", name: "Ali", gym: "New Gym", phone: "+923001112223", email: "ali@example.com", city: "", members: "100_to_250", note: "", source: "instagram / paid", status: "new", createdAt: "2027-01-01T00:00:00Z" }]; routes["PATCH /api/admin/leads/l1"] = {};
    show(<AdminLeads />, admin);
    expect((await screen.findByText("ali@example.com")).getAttribute("href")).toBe("mailto:ali@example.com");
    expect(screen.getByText(/100 to 250 members/)).toBeTruthy(); expect(screen.getByText("Came from: instagram / paid")).toBeTruthy();
    await userEvent.selectOptions(await screen.findByLabelText("Status of New Gym"), "contacted");
    await waitFor(() => expect(sent[0].body).toEqual({ status: "contacted" }));
    cleanup(); routes["GET /api/admin/log"] = [];
    show(<AdminHealth />, admin);
    expect(await screen.findByText("boom")).toBeTruthy(); expect(screen.getAllByText("Failed")).toHaveLength(2);
    expect(screen.getByText(/key isn't accepted/)).toBeTruthy(); expect(screen.getByText("Not used yet")).toBeTruthy(); expect(screen.getByText(/nothing is sent/)).toBeTruthy();
  });
});

describe("the website's form", () => {
  it("really sends, keeps what was typed when it fails, and says thanks only when it worked", async () => {
    routes = { "POST /api/leads": () => Response.json({ error: { code: "x", message: "Too many tries." } }, { status: 429 }) };
    render(<ContactForm />);
    const book = () => screen.getByRole("button", { name: "Book my demo" }) as HTMLButtonElement;
    const box = (name: string | RegExp) => screen.getByLabelText(name) as HTMLInputElement;
    await userEvent.click(book());
    // Says what is missing, next to each box, and goes to the first one
    expect(document.activeElement).toBe(box("Your name")); expect(sent).toEqual([]);
    for (const b of ["Your name", "Mobile number", "Gym name"]) { expect(box(b).getAttribute("aria-invalid")).toBe("true"); expect(document.getElementById(box(b).getAttribute("aria-describedby")!)!.textContent).toMatch(/^Please/); }
    await userEvent.type(box("Your name"), "Ali Khan"); await userEvent.type(box("Mobile number"), "12345"); await userEvent.type(box("Gym name"), "New Gym"); await userEvent.type(box(/^Email/), "ali@");
    expect(box("Your name").getAttribute("aria-invalid")).toBe("false");
    await userEvent.click(book());
    expect(document.activeElement).toBe(box("Mobile number")); expect(screen.getByText(/isn't complete/)).toBeTruthy(); expect(sent).toEqual([]);
    await userEvent.clear(box("Mobile number")); await userEvent.type(box("Mobile number"), "0300 1112223"); await userEvent.type(box(/^Email/), "example.com"); await userEvent.click(box("100 to 250"));
    await userEvent.click(book());
    expect((await screen.findByRole("alert")).textContent).toBe("Too many tries.");
    expect(box("Gym name").value).toBe("New Gym");
    routes["POST /api/leads"] = {};
    await userEvent.click(book());
    expect(await screen.findByText("Thanks, Ali.")).toBeTruthy();
    expect(document.body.textContent).toContain("Our team will call 0300 1112223 or email ali@example.com"); expect(document.body.textContent).not.toMatch(/whatsapp/i);
    expect(sent.at(-1)!.body).toMatchObject({ gym: "New Gym", email: "ali@example.com", members: "100_to_250", website: "", visit: { source: "", click: "" } });
  });
});
