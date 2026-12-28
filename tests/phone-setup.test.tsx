// @vitest-environment jsdom
import { act as settle, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import BillingPage from "../src/app/app/billing/page";
import InvoicePage from "../src/app/app/billing/invoice/[id]/page";
import ImportPage from "../src/app/app/import/page";
import MorePage from "../src/app/app/more/page";
import SettingsPage from "../src/app/app/settings/page";
import WhatsAppPage from "../src/app/app/whatsapp/page";
import { ReminderModal } from "../src/components/messages";
import { SessionProvider } from "../src/components/session";
import type { BillingView, Invoice } from "../src/lib/billing-types";
import type { HistoryItem, SendItem } from "../src/lib/messages";
import { TEMPLATES, waUrl } from "../src/lib/templates";
import type { Lang, Me, TemplateKey } from "../src/lib/types";

/** The phone app's own WhatsApp, Settings, Billing, Import and More screens. The rules behind them are tested with the wide pages. */
const nav = vi.hoisted(() => ({ path: "/app/whatsapp" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path, useParams: () => ({ id: "i1" }),
  // As Next does it: the address is followed, also when the screen itself changes it
  useSearchParams: () => new URLSearchParams(useSyncExternalStore((tell) => { addEventListener("popstate", tell); addEventListener("moved", tell); return () => { removeEventListener("popstate", tell); removeEventListener("moved", tell); }; }, () => location.search)),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
beforeAll(() => { for (const k of ["pushState", "replaceState"] as const) { const was = history[k].bind(history); history[k] = (...a: Parameters<History["pushState"]>) => { was(...a); dispatchEvent(new Event("moved")); }; } });

const gym = { id: "g", slug: "g", name: "Iron Gym", area: "Johar Town", city: "Lahore", timezone: "Asia/Karachi", ownerPhone: "+923000000001", raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" } as const;
const me = (over: Partial<Me> = {}): Me => ({ user: { id: "u1", name: "Olive Owner", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, gym: { ...gym }, role: "owner", staffId: "s1", today: "2027-01-20", gyms: [], subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 2, ...over });
const item = (id: string, name: string, x: Partial<SendItem> = {}): SendItem => { const body = x.body ?? `Hi ${name}`; return { id, memberId: `m-${id}`, memberName: name, template: "overdue", lang: "en", phone: "+923000000002", body, url: waUrl("+923000000002", body), rev: `rev-${id}`, automatic: true, createdBy: "Nafaro", createdAt: new Date().toISOString(), takenBy: null, badNumber: false, ...x }; };
const wording = (Object.keys(TEMPLATES) as TemplateKey[]).flatMap((key) => (["en", "roman", "ur"] as Lang[]).map((lang) => ({ key, lang, body: TEMPLATES[key][lang], custom: false })));

type Call = { method: string; path: string; body: any };
let calls: Call[] = [], routes: Record<string, unknown> = {}, answer: (c: Call) => { status?: number; body?: unknown } | undefined, followed: string[] = [];
const stop = (e: Event) => { const a = (e.target as HTMLElement).closest?.("a[target=_blank]"); if (a) { if (!e.defaultPrevented) followed.push(a.getAttribute("href")!); e.preventDefault(); } };
beforeEach(() => {
  calls = []; followed = []; answer = () => undefined;
  routes = {
    "/api/templates": wording, "/api/messages/counts": { toSend: 2, openedToday: 1, openedMonth: 5, failedMonth: 0 }, "/api/messages/reach": { agreed: 4, notAgreed: [{ id: "n1", name: "Not Agreed", phone: "+923000000003" }], noPhone: [] },
    "/api/messages?view=todo": { items: [item("1", "Muhammad Abdul-Rehman Chaudhry"), item("2", "Hina", { takenBy: "Bilal" })], summary: null },
    "/api/plans": [{ id: "p1", name: "Monthly", price: 5000, months: 1, active: true, sort: 0, members: 12 }], "/api/support-visits": [],
    "/api/staff": [{ id: "s2", userId: "u2", name: "Usman", role: "receptionist", phone: "+923007654321", email: null, active: true, twoStep: true, joined: true, lastActive: null }],
  };
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /max-width|reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    const c = { method: init.method ?? "GET", path, body: init.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    const r = answer(c) ?? { body: c.method === "GET" ? routes[path] ?? (path.includes("view=history") ? { items: [], next: null } : null) : {} };
    return new Response(JSON.stringify(r.body ?? null), { status: r.status ?? 200 });
  }));
  vi.stubGlobal("scrollTo", vi.fn());
  document.addEventListener("click", stop);
});
afterEach(() => { cleanup(); document.removeEventListener("click", stop); vi.unstubAllGlobals(); });
const show = (ui: React.ReactNode, at: string, who: Partial<Me> = {}) => {
  history.replaceState(null, "", at); nav.path = at.replace(/\?.*/, "");
  const mine = me(who); routes["/api/me"] = mine;
  return render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><SessionProvider initial={mine}><div className="nafaro-app">{ui}</div></SessionProvider></SWRConfig>);
};
const posts = (path: string) => calls.filter((c) => c.method !== "GET" && c.path.startsWith(path));
const press = async (name: string | RegExp, role = "button") => fireEvent.click(await screen.findByRole(role, { name }));
const pushed = (name: string | RegExp) => screen.findByRole("dialog", { name });

describe("sending on a phone", () => {
  it("goes through the list on a screen of its own, and is on the next person when you come back", async () => {
    const queue = [item("1", "Ali"), item("2", "علی", { lang: "ur", body: "سلام" })];
    answer = (c) => { if (c.path === "/api/messages/next") return { body: { item: queue[0] ?? null, left: queue.length } }; if (c.body?.action === "open") queue.shift(); };
    show(<WhatsAppPage />, "/app/whatsapp");
    await press("Start sending");
    const box = within(await pushed("2 messages to send"));
    expect(location.search).toBe("?open=sending"); // if the phone drops the app meanwhile, it opens here again
    const link = await box.findByRole("link", { name: "Open WhatsApp" });
    expect(link.getAttribute("href")).toBe("https://wa.me/923000000002?text=Hi%20Ali");
    expect(link.getAttribute("target")).toBe("_blank");
    fireEvent.click(link); fireEvent.click(link);
    await box.findByText("علی");
    expect(followed).toHaveLength(1);
    expect(posts("/api/messages/1")[0].body).toEqual({ action: "open", shown: "rev-1" });
    expect(box.getByRole("status").textContent).toContain("Ali: opened in WhatsApp");
    expect(box.getByText("سلام").getAttribute("dir")).toBe("rtl");
    fireEvent.click(box.getByRole("button", { name: "Wasn't on WhatsApp" }));
    await box.findByText(/marked as not on WhatsApp/);
    expect(posts("/api/messages/1").at(-1)!.body).toEqual({ action: "failed" });
    fireEvent.click(box.getByRole("link", { name: "Open WhatsApp" }));
    await box.findByText("That was the last one");
  });
  it("asks again by itself when the phone cut the answer off while WhatsApp was in front", async () => {
    let seen = "visible", cut = 1, done = false;
    const was = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState")!;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => seen });
    try {
      answer = (c) => {
        if (c.path === "/api/messages/next") return { body: { item: done ? item("2", "Omar") : item("1", "Ali"), left: 1 } };
        if (c.body?.action === "open") { if (cut-- > 0) { seen = "hidden"; document.dispatchEvent(new Event("visibilitychange")); throw new TypeError("Load failed"); } done = true; }
      };
      show(<WhatsAppPage />, "/app/whatsapp");
      await press("Start sending"); await press("Open WhatsApp", "link");
      await waitFor(() => expect(posts("/api/messages/1")).toHaveLength(1));
      await settle(async () => { seen = "visible"; document.dispatchEvent(new Event("visibilitychange")); });
      await screen.findByText("Omar");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(posts("/api/messages/1").map((c) => c.body)).toEqual([{ action: "open", shown: "rev-1" }, { action: "open", shown: "rev-1" }]);
    } finally { delete (document as any).visibilityState; expect(Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState")).toEqual(was); }
  });
  it("sends or skips one chosen person from the list, and lets go of the message on the way back", async () => {
    answer = (c) => (c.body?.action === "claim" ? { body: { item: item("1", "Ali"), left: 1 } } : undefined);
    show(<WhatsAppPage />, "/app/whatsapp");
    await press("More for Muhammad Abdul-Rehman Chaudhry"); await press("Skip this message");
    await waitFor(() => expect(posts("/api/messages/1")[0]?.body).toEqual({ action: "skip" }));
    await press("Send to Muhammad Abdul-Rehman Chaudhry");
    const box = within(await pushed("Send on WhatsApp"));
    await box.findByRole("link", { name: "Open WhatsApp" });
    fireEvent.click(box.getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(posts("/api/messages/1").at(-1)!.body).toEqual({ action: "release" }));
    await waitFor(() => expect(location.search).toBe(""));
    expect(screen.getByText("Bilal is sending this")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send to Hina" })).toBeNull();
  });
  it("lets a support visit read but not send", async () => {
    show(<WhatsAppPage />, "/app/whatsapp?open=sending", { role: "support" });
    await press("See the message for Hina");
    expect(within(await pushed("Hina")).getByText("Hi Hina")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Send to|Start sending|^Skip/ })).toBeNull();
    expect(posts("/api/messages")).toHaveLength(0);
  });
  it("reminds one member from a sheet with the button in reach", async () => {
    const close = vi.fn();
    answer = (c) => (c.path.endsWith("/preview") ? { body: { items: [{ memberId: "m0", name: "Ali", template: "overdue", lang: "en", body: "Pay", url: waUrl("+923000000002", "Pay"), rev: "r0", lastReminderAt: null }], skipped: [] } } : undefined);
    show(<ReminderModal open onClose={close} memberIds={["m0"]} />, "/app/members");
    await press("Open WhatsApp", "link");
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(posts("/api/messages/remind")[0].body).toEqual({ memberId: "m0", template: "overdue", shown: "r0" });
  });
});

describe("the rest of WhatsApp", () => {
  it("keeps wording you typed when you leave its screen, and saves it", async () => {
    show(<WhatsAppPage />, "/app/whatsapp");
    await press(/^What messages say/);
    let box = within(await pushed("What messages say"));
    expect(box.queryByRole("button", { name: "Save" })).toBeNull();
    fireEvent.change(await box.findByLabelText(/^Text/), { target: { value: "Hi {nme} {amount}" } });
    expect(box.getByRole("alert").textContent).toMatch(/\{nme\} can't be filled in/);
    expect(box.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
    fireEvent.change(box.getByLabelText(/^Text/), { target: { value: "Hi {name}, PKR {amount}. {link}" } });
    fireEvent.click(box.getByRole("button", { name: "Close" }));
    await screen.findByText("Not saved yet");
    await press(/^What messages say/);
    box = within(await pushed("What messages say"));
    fireEvent.click(await box.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts("/api/templates")[0]?.body).toEqual({ key: "before", lang: "roman", body: "Hi {name}, PKR {amount}. {link}" }));
  });
  it("changes the schedule a line at a time, and only for the owner", async () => {
    show(<WhatsAppPage />, "/app/whatsapp?open=schedule");
    fireEvent.change(await screen.findByLabelText("First reminder"), { target: { value: "5" } });
    await waitFor(() => expect(posts("/api/gym")[0]?.body).toEqual({ remindDaysBefore: 5 }));
    fireEvent.click(screen.getByRole("switch", { name: "Also remind on the day the fee is due" }));
    await waitFor(() => expect(posts("/api/gym")[1]?.body).toEqual({ remindOnDay: false }));
    cleanup(); show(<WhatsAppPage />, "/app/whatsapp?open=schedule", { role: "receptionist" });
    expect(await screen.findByLabelText("First reminder")).toHaveProperty("disabled", true);
    expect(screen.getByText("Only the owner can change the schedule.")).toBeTruthy();
  });
  it("filters the history, reads one and undoes it", async () => {
    const h = { id: "h1", memberId: "m", memberName: "Old One", template: "overdue", lang: "en", phone: "+923000000002", body: "Body text", status: "opened", error: null, automatic: true, createdBy: "Nafaro", createdAt: new Date().toISOString(), sentAt: null, actedName: "Sana", actedAt: new Date().toISOString() } as unknown as HistoryItem;
    answer = (c) => (c.path.includes("view=history") ? { body: { items: [h], next: null } } : undefined);
    show(<WhatsAppPage />, "/app/whatsapp"); await press(/^History/);
    const box = within(await pushed("History"));
    fireEvent.click(box.getByRole("tab", { name: "Opened" }));
    await waitFor(() => expect(calls.some((c) => c.path.includes("view=history&status=opened"))).toBe(true));
    fireEvent.click((await box.findByText("Old One")).closest("button")!);
    const sheet = within(await pushed("Old One"));
    expect(sheet.getByText("Body text")).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: /^Undo/ }));
    await waitFor(() => expect(posts("/api/messages/h1")[0]?.body).toEqual({ action: "undo" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Old One" })).toBeNull());
  });
});

describe("Settings on a phone", () => {
  it("opens a part from a link, saves only its own fields and keeps the rest of what was typed", async () => {
    show(<SettingsPage />, "/app/settings?open=gym");
    let box = within(await pushed("Gym details"));
    expect(box.queryByRole("button", { name: "Save" })).toBeNull();
    fireEvent.change(box.getByLabelText("City"), { target: { value: "Multan" } });
    fireEvent.click(box.getByRole("button", { name: "Close" }));
    expect(location.search).toBe(""); // it came by a link, so Back shows the list
    await screen.findByText("Not saved yet");
    await press(/^Where members pay/);
    box = within(await pushed("Where members pay"));
    fireEvent.change(box.getByLabelText(/^Raast ID/), { target: { value: "0300-gym" } });
    fireEvent.click(box.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts("/api/gym")[0]?.body).toEqual({ raastId: "0300-gym" }));
    fireEvent.click(box.getByRole("button", { name: "Close" }));
    await press(/^Gym details/);
    expect(within(await pushed("Gym details")).getByLabelText("City")).toHaveProperty("value", "Multan");
  });
  it("changes a plan, and asks before it switches somebody's access off", async () => {
    show(<SettingsPage />, "/app/settings");
    await press(/^Plans and prices/); await press("Change Monthly");
    const plan = within(await pushed("Change Monthly"));
    fireEvent.change(plan.getByLabelText("Fee (PKR)"), { target: { value: "5,500" } });
    fireEvent.click(plan.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts("/api/plans/p1")[0]?.body).toEqual({ name: "Monthly", price: 5500, months: 1, active: true }));
    cleanup(); show(<SettingsPage />, "/app/settings?open=staff");
    await press("Manage Usman"); await press("Switch off access");
    expect(posts("/api/staff")).toHaveLength(0);
    fireEvent.click(within(await pushed("Switch off access for Usman?")).getByRole("button", { name: "Switch off access" }));
    await waitFor(() => expect(posts("/api/staff/s2")[0]?.body).toEqual({ active: false }));
  });
  it("shows a manager the plans and nothing else, and a stopped gym its data", async () => {
    show(<SettingsPage />, "/app/settings?open=staff", { role: "manager" });
    expect(await screen.findByText("Monthly")).toBeTruthy();
    expect(screen.queryByText(/Staff|Where members pay|Your data/)).toBeNull();
    cleanup(); show(<SettingsPage />, "/app/settings", { locked: "Your plan has stopped" });
    await press(/^Your data/);
    expect(document.querySelectorAll('a[href^="/api/export/"]')).toHaveLength(4);
    fireEvent.click(within(await pushed("Your data")).getByRole("button", { name: "Close" }));
    await press(/^Staff and access/); await screen.findByText("Usman");
    expect(screen.queryByRole("button", { name: /Invite|Manage/ })).toBeNull();
  });
});

describe("Billing on a phone", () => {
  const inv = (over: Partial<Invoice> = {}): Invoice => ({ id: "i1", number: "GD-2027-000001", plan: "standard", periodStart: "2027-01-10", periodEnd: "2027-02-10", activeMembers: 120, amount: 1250000, status: "open", issuedAt: "2027-01-10T05:00:00Z", dueDate: "2027-01-17", method: null, ref: null, submittedAt: null, sentBackReason: "", paidAt: null, note: "", testMoney: false, ...over });
  const bill = (over: Partial<BillingView> = {}): BillingView => ({ plan: "standard", status: "past_due", pausedReason: null, trialEndsAt: "2027-01-10T05:00:00Z", trialDaysLeft: null, periodStart: "2027-01-10", periodEnd: "2027-02-10", cancelAtPeriodEnd: false, endsOn: "2027-07-10", activeMembers: 120, estimate: { plan: "starter", amount: 6500, doorFee: 2000, on: "2027-02-10" }, invoices: [inv(), inv({ id: "i0", number: "GD-2026-000009", status: "paid" })], payTo: { configured: true, title: "Nafaro Test", raast: "test-raast", bank: "", account: "", iban: "" }, online: null, ...over });
  it("puts what is owed first, copies the details for the bank app and sends the transaction ID", async () => {
    const copy = vi.fn(async (_: string) => {}); Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copy } });
    routes["/api/billing"] = bill();
    show(<BillingPage />, "/app/billing");
    await press("Pay");
    const box = within(await pushed("Pay PKR 1,250,000"));
    for (const [b, v] of [["Copy Raast ID", "test-raast"], ["Copy Amount", "1250000"], ["Copy Write as reference", "GD-2027-000001"]]) { fireEvent.click(box.getByRole("button", { name: b })); await waitFor(() => expect(copy).toHaveBeenLastCalledWith(v)); }
    expect(box.getByRole("button", { name: "I've paid" })).toHaveProperty("disabled", true);
    fireEvent.change(box.getByLabelText(/^Transaction ID/), { target: { value: "FT12345" } });
    fireEvent.click(box.getByRole("button", { name: "I've paid" }));
    await waitFor(() => expect(posts("/api/billing/invoices/i1/submit")[0]?.body).toEqual({ ref: "FT12345", method: "raast" }));
  });
  it("says which plan comes next, what the door costs, and how long a cancelled plan still runs", async () => {
    routes["/api/billing"] = bill();
    show(<BillingPage />, "/app/billing");
    expect(await screen.findByText("At this size your next invoice will be on Starter.")).toBeTruthy();
    expect(screen.getByText(/^PKR 2,000 of it is for the fingerprint door/)).toBeTruthy();
    for (const p of ["Starter", "Standard", "Large"]) expect(screen.getAllByText(p).length).toBeGreaterThan(0);
    await press("Cancel my plan");
    expect((await pushed("Cancel Nafaro")).textContent).toMatch(/at least 6 months.*Everything keeps working until 9 July 2027/);
  });
  it("cancels only after a second look, and gives support nothing to press", async () => {
    routes["/api/billing"] = bill();
    show(<BillingPage />, "/app/billing");
    await press("Cancel my plan");
    expect(posts("/api/billing")).toHaveLength(0);
    fireEvent.click(within(await pushed("Cancel Nafaro")).getByRole("button", { name: "Cancel my plan" }));
    await waitFor(() => expect(posts("/api/billing/cancel")).toHaveLength(1));
    cleanup(); show(<BillingPage />, "/app/billing", { role: "support" });
    await screen.findByText("An invoice is overdue");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
  it("shows an invoice that can be printed", async () => {
    routes["/api/billing/invoices/i1"] = { ...inv(), gym: "Iron Gym", area: "", city: "Lahore" };
    const print = vi.fn(); vi.stubGlobal("print", print);
    show(<InvoicePage />, "/app/billing/invoice/i1");
    await press(/Print/);
    expect(print).toHaveBeenCalled();
    expect(document.querySelector("#invoice")!.textContent).toContain("PKR 1,250,000");
  });
});

describe("Import on a phone", () => {
  const row = (n: number, over = {}) => ({ row: n, name: `Person ${n}`, phone: "+923000000004", rawPhone: "03000000004", planName: "Monthly", fee: 5000, due: "2027-02-01", joined: "2026-01-01", owes: 0, errors: [], notes: [], leftOut: false, ...over });
  it("matches, fixes and imports a sheet without a table", async () => {
    answer = (c) => {
      if (c.path !== "/api/import" || c.method === "GET") return;
      const broken = c.body.rows.find((r: any) => r.row === 6).phone === "0300000010", ready = broken ? 7 : 8;
      return { body: { rows: [row(2), row(6, broken ? { phone: null, rawPhone: "0300000010", errors: ["The phone number is too short"] } : {})], plans: [{ key: "monthly", text: "Monthly", members: 8, choice: { planId: "p1" }, isNew: false, error: null }], dates: { order: "dmy", used: true, ask: null }, ready, bad: broken ? 1 : 0, leftOut: 0, saved: c.body.dryRun ? null : { importId: "x", members: ready } } };
    };
    show(<ImportPage />, "/app/import");
    expect(await screen.findByText(/easier on a computer/)).toBeTruthy();
    await press(/^Try a messy sample/);
    await screen.findByText("The phone number is too short");
    expect(document.querySelector("table")).toBeNull();
    expect(screen.getByText("Fix or leave out the problem rows first.")).toBeTruthy();
    await press("Fix row 6");
    const fix = within(await pushed("Fix row 6"));
    fireEvent.change(fix.getByLabelText("WhatsApp or phone"), { target: { value: "0300 0000105" } });
    fireEvent.click(fix.getByRole("button", { name: "Use this" }));
    await screen.findByText("Answer the WhatsApp question first.");
    expect(screen.getByRole("button", { name: "Import 8 members" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("radio", { name: /^Not yet/ }));
    await press("Import 8 members");
    await screen.findByRole("heading", { name: /8 members imported/ });
    const sent = posts("/api/import").at(-1)!.body;
    expect(sent).toMatchObject({ dryRun: false, optIn: false });
    expect(sent.rows.find((r: any) => r.row === 6).phone).toBe("0300 0000105");
  });
  it("undoes the last import after asking, and is closed to a receptionist", async () => {
    routes["/api/import"] = { id: "x", fileName: "register.csv", members: 40, createdAt: new Date().toISOString(), createdName: "Olive", undoneAt: null, undo: "ok" };
    answer = (c) => (c.path.endsWith("/undo") ? { body: { members: 40, kept: false } } : undefined);
    show(<ImportPage />, "/app/import");
    await press("Undo");
    expect(posts("/api/import/x")).toHaveLength(0);
    await press("Remove 40 members");
    await waitFor(() => expect(posts("/api/import/x/undo")).toHaveLength(1));
    cleanup(); show(<ImportPage />, "/app/import", { role: "receptionist" });
    expect(await screen.findByText("Only the owner or manager can import members")).toBeTruthy();
  });
});

describe("More", () => {
  it("asks before signing out", async () => {
    show(<MorePage />, "/app/more");
    await press(/^Sign out/);
    await press("Stay signed in");
    expect(posts("/api/auth")).toHaveLength(0);
  });
});
