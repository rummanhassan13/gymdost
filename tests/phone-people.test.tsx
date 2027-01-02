// @vitest-environment jsdom
import { act as step, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendancePage from "../src/app/app/attendance/page";
import MembersPage from "../src/app/app/members/page";
import { MemberDrawer } from "../src/components/gym";
import { QuickSheet } from "../src/components/phone/QuickSheet";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import type { AttendanceDay, DoorDevice } from "../src/lib/door";
import { useToasts } from "../src/lib/toast";
import type { Me, Member, Plan, Role } from "../src/lib/types";

/** Members, one member, the forms, checking in and the door, as the phone app shows them. */
vi.mock("next/navigation", () => ({ usePathname: () => "/app/members", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
vi.mock("@/components/payments", () => ({
  RecordPaymentModal: ({ memberId, onClose }: { memberId?: string; onClose: () => void }) => <div role="dialog" aria-label="Record a payment">pay {memberId}<button onClick={onClose}>Paid</button></div>,
  ReversePaymentModal: ({ payment }: { payment: { id: string } }) => <div role="dialog" aria-label="Reverse">reverse {payment.id}</div>,
}));
vi.mock("@/components/messages", () => ({ ReminderModal: ({ memberIds, onClose }: { memberIds: string[]; onClose: () => void }) => <div role="dialog" aria-label="Remind">remind {memberIds.join(",")}<button onClick={onClose}>Done</button></div> }));

const TODAY = "2026-12-22";
const plans: Plan[] = [{ id: "p1", name: "Monthly", price: 5000, months: 1, active: true, sort: 0 }, { id: "p2", name: "Yearly", price: 48000, months: 12, active: true, sort: 1 }];
let n = 0;
const member = (name: string, over: Partial<Member> = {}): Member => ({
  id: `m${++n}`, code: 1000 + n, name, phone: `+92300${String(1_000_000 + n)}`, gender: null, planId: "p1", planName: "Monthly", planMonths: 1, price: 5000, customPrice: null, trainerId: null,
  joinDate: "2026-01-05", dueDate: "2027-01-15", anchorDay: 15, credit: 0, frozenFrom: null, frozenUntil: null, overrideUntil: null, optIn: true, lang: "roman", notes: "", status: "active", access: true, accessReason: null,
  visits30: 12, lastVisit: "2026-12-20T10:00:00Z", lastReminder: null, createdAt: "2026-01-05T10:00:00Z", ...over,
});
const late = (name = "Sana Malik") => member(name, { status: "overdue", dueDate: "2026-12-10", access: false, accessReason: "Fee overdue beyond grace period" });
const me = (role: Role | "support", over: Partial<Me> = {}): Me => ({
  user: { id: "u1", name: "Someone", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, role, staffId: "s1", today: TODAY, gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0,
  gym: { id: "g1", slug: "g", name: "Gym", area: "", city: "", timezone: "Asia/Karachi", ownerPhone: null, raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" },
  ...over,
});

let routes: Record<string, unknown>, sent: { path: string; body: any }[], asked: string[];
class Fail { constructor(public status: number, public error: object) {} }
const show = (ui: ReactNode, who: Me) => { routes["GET /api/me"] = who; return render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={who}>{ui}<Toaster /></SessionProvider></SWRConfig>); };
const detail = (m: Partial<Member>, over: object = {}) => { routes[`GET /api/members/${m.id}`] = { member: m, payments: [], messages: [], checkins: [], events: [], requests: [], ...over }; };
beforeEach(() => {
  sent = []; asked = [];
  routes = { "GET /api/plans": plans, "GET /api/staff": [{ id: "t1", name: "Tariq", role: "trainer", active: true }], "GET /api/devices": [], "GET /api/checkins/qr": { url: "https://app.example/c/g?k=abc", gym: "Gym" } };
  // A phone, and one that asked for less movement: sheets then close at once
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /1023|reduced-motion/.test(q), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET", body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") sent.push({ path, body }); else asked.push(path);
    let r = routes[`${method} ${path}`] ?? routes[`${method} ${path.split("?")[0]}`];
    if (typeof r === "function") r = r(body);
    if (r === undefined) r = new Fail(404, { code: "not_found", message: `No answer for ${method} ${path}` });
    return r instanceof Fail ? Response.json({ error: r.error }, { status: r.status }) : Response.json(r);
  });
});
afterEach(async () => { cleanup(); useToasts.setState({ items: [] }); await mutate(() => true, undefined, { revalidate: false }); await new Promise((r) => setTimeout(r, 10)); vi.unstubAllGlobals(); });

describe("Members on a phone", () => {
  const people = () => [member("Ali Khan"), late(), member("Omar Farooq", { status: "due_soon", dueDate: "2026-12-25", visits30: 1 }), member("Old Hand", { status: "lapsed", dueDate: "2025-08-01", access: false }), member("Yearly Yusuf", { planId: "p2", planName: "Yearly", planMonths: 12, price: 48000, credit: 8000 })];
  const row = (name: string) => screen.getByText(name).closest("button")!;
  const names = () => [...document.querySelectorAll("section button .font-medium.truncate")].map((x) => x.textContent);

  it("says how each person stands, in groups with counts, by plan and by search", async () => {
    const list = people(); routes["GET /api/members"] = list; const user = userEvent.setup();
    show(<MembersPage />, me("receptionist"));
    await screen.findByText("Ali Khan");
    expect(names()).toEqual(["Sana Malik", "Omar Farooq", "Ali Khan", "Yearly Yusuf", "Old Hand"]);
    expect(row("Sana Malik").textContent).toContain("Overdue · 12 days agoPKR 5,000"); expect(within(row("Sana Malik")).getByLabelText("Door paused")).toBeTruthy();
    expect(row("Omar Farooq").textContent).toContain("Due soon · in 3 days"); expect(row("Ali Khan").textContent).toContain("Active · due 15 Jan 2027");
    expect(row("Yearly Yusuf").textContent).toContain("PKR 40,000 left"); expect(row("Old Hand").textContent).toContain("Lapsed · since 1 Aug 2025");
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Overdue 1" })); expect(names()).toEqual(["Sana Malik"]);
    await user.click(screen.getByRole("tab", { name: "Coming less 1" })); expect(names()).toEqual(["Omar Farooq"]); expect(row("Omar Farooq").textContent).toContain("1 visit");
    await user.click(screen.getByRole("tab", { name: "All 5" }));
    await user.click(screen.getByRole("button", { name: "Filter by plan" }));
    await user.click(within(screen.getByRole("dialog", { name: "Which plan?" })).getByRole("radio", { name: /Yearly/ }));
    expect(screen.queryByRole("dialog")).toBeNull(); expect(names()).toEqual(["Yearly Yusuf"]);
    await user.click(screen.getByRole("button", { name: /Show all plans/ })); expect(names()).toHaveLength(5);
    await user.type(screen.getByLabelText("Search members"), String(list[2].code));
    expect(names()).toEqual(["Omar Farooq"]); expect(row("Omar Farooq").textContent).toContain(`0300 ${list[2].phone!.slice(6)} · Number ${list[2].code}`);
  });
  it("has tick boxes only while choosing several, and reminds the chosen ones", async () => {
    const list = people(); routes["GET /api/members"] = list; const user = userEvent.setup();
    show(<MembersPage />, me("receptionist"));
    await user.click(await screen.findByRole("button", { name: "Choose several" }));
    const send = screen.getByRole("button", { name: /Send reminder/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await user.click(row("Sana Malik")); await user.click(row("Omar Farooq")); await user.click(row("Ali Khan")); await user.click(row("Ali Khan"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Chosen members" }).textContent).toContain("2 chosen");
    expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    await user.click(send);
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toContain(`remind ${list[1].id},${list[2].id}`);
    await user.click(screen.getByText("Done"));
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Choose several" })); await user.click(screen.getByRole("button", { name: "Choose all 5" }));
    expect(screen.getByText("5 chosen")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Stop choosing" })); expect(screen.queryByText("5 chosen")).toBeNull();
  });
  it("draws 100 of 1,000 and brings the rest as you scroll, or when you press the button", async () => {
    let seen: (() => void) | null = null;
    vi.stubGlobal("IntersectionObserver", class { constructor(private tell: (e: object[]) => void) {} observe(el: Element) { if (el.textContent?.includes("Showing")) seen = () => this.tell([{ isIntersecting: true, boundingClientRect: { top: 0 } }]); } disconnect() {} });
    routes["GET /api/members"] = Array.from({ length: 1000 }, (_, i) => member(`Person ${i + 1}`));
    show(<MembersPage />, me("owner"));
    await screen.findByText("Showing 100 of 1000"); expect(names()).toHaveLength(100);
    step(() => seen!()); expect(names()).toHaveLength(300);
    await userEvent.click(screen.getByRole("button", { name: "Show more" })); expect(names()).toHaveLength(500);
    await userEvent.type(screen.getByLabelText("Search members"), "Person 1000"); expect(names()).toEqual(["Person 1000"]);
  }, 60_000);
  it("shows a trainer their clients without money, phones or anything to change", async () => {
    const { phone: _p, price: _q, dueDate: _d, credit: _c, customPrice: _x, ...limited } = member("My Client", { trainerId: "s1" });
    routes["GET /api/members"] = [limited]; detail(limited);
    show(<MembersPage />, me("trainer"));
    await screen.findByRole("heading", { name: "My clients" });
    await screen.findByText("My Client"); expect(row("My Client").textContent).toMatch(/12 visits/);
    await userEvent.click(row("My Client"));
    const page = await screen.findByRole("dialog", { name: "My Client" });
    await within(page).findByText("Member since");
    expect(document.body.textContent).not.toMatch(/PKR|No phone|Fee|NaN|undefined|Invalid|WhatsApp/);
    expect(page.querySelector("a[href^=tel]")).toBeNull();
    for (const b of [/Add member/, /payment/i, /Freeze/, /Extend/, /More/, /Change/, /Choose several/, /plan/]) expect(screen.queryByRole("button", { name: b }), String(b)).toBeNull();
  });
  it("offers people who left when nobody matches, and says so when the list can't be read", async () => {
    routes["GET /api/members"] = new Fail(500, { code: "x", message: "Something went wrong on our side." });
    show(<MembersPage />, me("owner")); await screen.findByText("Members couldn't be loaded");
    routes["GET /api/members"] = [member("Ali Khan")]; routes["GET /api/members?archived=1"] = [member("Gone Girl", { status: "archived", access: false })];
    await userEvent.click(screen.getByRole("button", { name: "Try again" })); await screen.findByText("Ali Khan");
    await userEvent.type(screen.getByLabelText("Search members"), "gone");
    await userEvent.click(screen.getByRole("button", { name: "Search people who left" }));
    await screen.findByText("Gone Girl"); expect(screen.queryByRole("button", { name: "Choose several" })).toBeNull();
  });
  it("adds a member with the rest of the details tucked away, then opens their first payment", async () => {
    const added = member("New Person"); routes["GET /api/members"] = []; routes["POST /api/members"] = added; detail(added); const user = userEvent.setup();
    show(<MembersPage />, me("receptionist")); await screen.findByText("No members yet");
    await user.click(screen.getAllByRole("button", { name: "Add member" })[0]);
    const sheet = screen.getByRole("dialog", { name: "Add a member" });
    await user.type(await within(sheet).findByLabelText(/Full name/), "New Person"); await user.type(within(sheet).getByLabelText(/WhatsApp number/), "0300 1234567");
    expect(within(sheet).queryByLabelText(/Gender/)).toBeNull(); expect(within(sheet).queryByLabelText(/First fee/)).toBeNull();
    await user.click(within(sheet).getByRole("button", { name: /More details/ }));
    await user.selectOptions(within(sheet).getByLabelText("Gender"), "F"); expect(within(sheet).queryByLabelText(/Special price/)).toBeNull();
    expect((within(sheet).getByLabelText(/They agreed/) as HTMLInputElement).checked).toBe(false);
    expect(within(sheet).getByText(/First fee of PKR 5,000 is due today/)).toBeTruthy();
    await user.click(within(sheet).getByRole("button", { name: "Add and take payment" }));
    expect((await screen.findByRole("dialog", { name: "Record a payment" })).textContent).toContain(`pay ${added.id}`);
    expect(sent).toEqual([{ path: "/api/members", body: expect.objectContaining({ name: "New Person", phone: "+923001234567", gender: "F", optIn: false, dueDate: TODAY }) }]);
  });
  it("submits from the button that stays in view, and asks before it throws away what was typed", async () => {
    routes["GET /api/members"] = []; routes["POST /api/members"] = new Fail(400, { code: "bad", message: "That number is in use." }); const user = userEvent.setup();
    show(<MembersPage />, me("owner")); await screen.findByText("No members yet");
    await user.click(screen.getAllByRole("button", { name: "Add member" })[0]);
    const sheet = screen.getByRole("dialog", { name: "Add a member" });
    await user.type(await within(sheet).findByLabelText(/Full name/), "Half Typed");
    const save = within(sheet).getByRole("button", { name: "Add member" }) as HTMLButtonElement;
    expect(save.closest("form")).toBeNull(); expect(save.form).toBeTruthy(); // outside the scrolling form, but its button
    await user.click(save); await screen.findByText("That number is in use."); expect(sent).toHaveLength(1);
    await user.click(within(sheet).getAllByRole("button", { name: "Close" })[0]);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep typing" }));
    expect((within(sheet).getByLabelText(/Full name/) as HTMLInputElement).value).toBe("Half Typed");
    await user.click(within(sheet).getAllByRole("button", { name: "Close" })[0]);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("One member on a phone", () => {
  const pay = { id: "pay1", receiptNo: 7, planName: "Monthly", price: 5000, amount: 5000, discount: 0, method: "cash", ref: null, paidAt: "2026-12-15T10:00:00Z", recordedName: "Dua", source: "desk", cycles: 1, periodFrom: "2026-12-15", periodTo: "2027-01-15", creditAfter: 0, status: "confirmed", reverseReason: null, reversedName: null, reversedAt: null };
  const open = (m: Member, who: Me, over: object = {}) => { detail(m, over); show(<MemberDrawer memberId={m.id} onClose={() => {}} />, who); return screen.findByText("Member since"); };

  it("puts what is due first, a tap to call, and the actions this person may do", async () => {
    const m = late(); await open(m, me("receptionist")); const user = userEvent.setup();
    expect(screen.getByText("PKR 5,000")).toBeTruthy(); expect(screen.getByText(/^Due 12 days ago, Thu,? 10 December 2026$/)).toBeTruthy(); expect(screen.getByText("Door paused")).toBeTruthy(); expect(screen.getByText("Fee overdue beyond grace period")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Call 0300/ }).getAttribute("href")).toBe(`tel:${m.phone}`);
    await user.click(screen.getByRole("button", { name: "Record payment" })); expect(screen.getByRole("dialog", { name: "Record a payment" })).toBeTruthy(); await user.click(screen.getByText("Paid"));
    await user.click(screen.getByRole("button", { name: "Remind on WhatsApp" })); expect(screen.getByRole("dialog", { name: "Remind" })).toBeTruthy(); await user.click(screen.getByText("Done"));
    await user.click(screen.getByRole("button", { name: "Extend" })); expect(screen.getByRole("dialog", { name: "Ask: extend membership" })).toBeTruthy(); // the desk asks, it doesn't do
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Let in for 24 hours" })); expect(screen.getByRole("dialog", { name: "Ask: let in for 24 hours" })).toBeTruthy(); await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "More for this member" }));
    expect(within(screen.getAllByRole("dialog").at(-1)!).getByRole("button", { name: /Change details/ })).toBeTruthy(); expect(screen.queryByRole("button", { name: /Mark as left/ })).toBeNull();
  });
  it("freezes, asks before ending a freeze, and keeps leaving apart and confirmed", async () => {
    const m = member("Ali Khan"); routes[`POST /api/members/${m.id}/action`] = m; await open(m, me("owner")); const user = userEvent.setup();
    expect(screen.getByText(/Fee due in 24 days/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Freeze" })); await user.click(screen.getByRole("button", { name: "Freeze for 7 days" }));
    await waitFor(() => expect(sent.at(-1)?.body).toEqual({ action: "freeze", days: 7, reason: "" }));
    await user.click(screen.getByRole("button", { name: "More for this member" })); await user.click(screen.getByRole("button", { name: /Mark as left/ }));
    expect(sent).toHaveLength(1); expect(screen.getByRole("dialog", { name: "Mark as left" }).textContent).toContain("leaves the member list");
    cleanup(); await mutate(() => true, undefined, { revalidate: false }); await new Promise((r) => setTimeout(r, 10));
    const f = member("Cold Cara", { status: "frozen", access: false, accessReason: "Membership frozen", frozenFrom: TODAY, frozenUntil: "2027-01-04" }); routes[`POST /api/members/${f.id}/action`] = f; await open(f, me("owner"));
    expect(screen.getByText(/Frozen until 4 Jan/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "End freeze" })); expect(sent).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "End freeze now" })); await waitFor(() => expect(sent.at(-1)?.body).toEqual({ action: "unfreeze" }));
  });
  it("says why there are no WhatsApp messages, and lets nobody change a stopped gym", async () => {
    await open(member("Quiet Qasim", { optIn: false }), me("owner"));
    expect((screen.getByRole("button", { name: "Remind on WhatsApp" }) as HTMLButtonElement).disabled).toBe(true); expect(screen.getByText(/they haven't agreed to them yet/)).toBeTruthy();
    cleanup(); await mutate(() => true, undefined, { revalidate: false }); await new Promise((r) => setTimeout(r, 10));
    await open(member("Ali Khan"), me("owner", { locked: "Stopped" }), { payments: [pay] });
    expect(screen.getAllByRole("button").filter((b) => !(b as HTMLButtonElement).disabled).map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Close"]);
  });
  it("lets only the owner reverse a payment, and shows long lists piece by piece", async () => {
    const payments = Array.from({ length: 7 }, (_, i) => ({ ...pay, id: `pay${i}`, receiptNo: i + 1 })); const user = userEvent.setup();
    await open(member("Ali Khan"), me("manager"), { payments }); expect(screen.queryByRole("button", { name: /Reverse/ })).toBeNull();
    cleanup(); await mutate(() => true, undefined, { revalidate: false }); await new Promise((r) => setTimeout(r, 10));
    await open(member("Ali Khan"), me("owner"), { payments });
    expect(screen.getAllByRole("button", { name: /Reverse receipt/ })).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "Show all 7 payments" })); await user.click(screen.getByRole("button", { name: "Reverse receipt 7" }));
    expect(screen.getByRole("dialog", { name: "Reverse" }).textContent).toBe("reverse pay6");
  });
});

describe("The yellow button", () => {
  const start = async (what: RegExp, who: Role, onClose = vi.fn()) => { show(<QuickSheet onClose={onClose} />, me(who)); const user = userEvent.setup(); await user.click(screen.getByRole("button", { name: what })); return { user, onClose }; };

  it("adds a member and goes on to their payment, or opens the record they already had", async () => {
    const added = member("New Person"); routes["POST /api/members"] = added;
    const { user, onClose } = await start(/Add member/, "receptionist");
    await user.type(await screen.findByLabelText(/Full name/), "New Person"); await user.click(screen.getByRole("button", { name: "Add and take payment" }));
    expect((await screen.findByRole("dialog", { name: "Record a payment" })).textContent).toContain(`pay ${added.id}`); expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByText("Paid")); expect(onClose).toHaveBeenCalled();
    cleanup();
    const old = member("Back Again", { status: "archived", access: false }); detail(old); routes["POST /api/members"] = new Fail(409, { code: "was_member", message: "Back Again was a member before.", data: { memberId: old.id } });
    const again = await start(/Add member/, "manager");
    await again.user.type(await screen.findByLabelText(/Full name/), "Back Again"); await again.user.click(screen.getByRole("button", { name: "Add member" }));
    await again.user.click(await screen.findByRole("button", { name: "Open their record" })); await screen.findByRole("button", { name: /Bring back/ });
  });
  it("checks people in one after the other", async () => {
    const a = member("Ali Khan"), b = member("Bilal Butt"); routes["GET /api/members"] = [a, b];
    routes["POST /api/checkins"] = (x: { memberId: string }) => ({ ok: true, name: x.memberId === a.id ? a.name : b.name, reason: null, at: "2026-12-22T13:40:00Z", repeat: false });
    const { user } = await start(/Check someone in/, "receptionist");
    const search = screen.getByLabelText("Search members"); expect(document.activeElement).toBe(search);
    await user.type(search, "ali"); await user.click(await screen.findByText("Ali Khan"));
    expect(await screen.findByText("Come in")).toBeTruthy(); expect((search as HTMLInputElement).value).toBe(""); expect(document.activeElement).toBe(search);
    await user.type(search, `${b.code}{Enter}`); // one match: Enter is enough
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toContain("Bilal Butt6:40 PM")); expect(sent.map((s) => s.body.memberId)).toEqual([a.id, b.id]);
  });
  it("says why not, and offers what this person may do about it", async () => {
    const m = late(); routes["GET /api/members"] = [m]; let paid = false;
    routes["POST /api/checkins"] = () => ({ ok: paid, name: m.name, reason: paid ? null : "Fee overdue beyond grace period", at: "2026-12-22T13:40:00Z", repeat: false });
    routes[`POST /api/members/${m.id}/action`] = () => { paid = true; return m; };
    const desk = await start(/Check someone in/, "receptionist");
    await desk.user.type(screen.getByLabelText("Search members"), "sana"); await desk.user.click(await screen.findByText("Sana Malik"));
    await screen.findByText("Not today"); expect(screen.getByText("Fee overdue beyond grace period")).toBeTruthy(); expect(screen.queryByRole("button", { name: /Let in/ })).toBeNull();
    await desk.user.click(screen.getByRole("button", { name: /Take payment/ })); expect(screen.getByRole("dialog", { name: "Record a payment" }).textContent).toContain(`pay ${m.id}`);
    cleanup(); sent = [];
    const boss = await start(/Check someone in/, "manager");
    await boss.user.type(screen.getByLabelText("Search members"), "sana"); await boss.user.click(await screen.findByText("Sana Malik"));
    await boss.user.click(await screen.findByRole("button", { name: /Let in for 24 hours/ })); await screen.findByText("Come in");
    expect(sent.map((s) => s.path)).toEqual(["/api/checkins", `/api/members/${m.id}/action`, "/api/checkins"]); expect(sent[1].body).toEqual({ action: "override", reason: "Turned away at the door" });
  });
});

describe("The door on a phone", () => {
  const scan = (id: number, over: object = {}) => ({ id: String(id), at: "2026-12-22T13:10:00Z", method: "qr", result: "allowed", reason: null, letIn: null, code: null, memberId: `x${id}`, memberName: `Person ${id}`, memberCode: id, deviceName: null, ...over });
  const day = (items: object[], over: object = {}) => ({ date: TODAY, more: false, counts: { people: 1, allowed: 1, blocked: 1, unknown: 1, hours: Array.from({ length: 24 }, (_, h) => (h === 18 ? 1 : 0)) }, items, ...over }) as unknown as AttendanceDay;
  const blocked = scan(2, { method: "fingerprint", result: "blocked", reason: "Fee overdue beyond grace period", letIn: true, memberName: "Late Person", deviceName: "Main door" }), unknown = scan(3, { method: "fingerprint", result: "unknown", code: "77", memberId: null, memberName: null });

  it("shows the day as rows, lets the right people act, and goes back a day", async () => {
    routes["GET /api/checkins"] = day([unknown, blocked, scan(1)]); routes["POST /api/members/x2/action"] = {}; const user = userEvent.setup();
    show(<AttendancePage />, me("owner"));
    const row = (await screen.findByText("Late Person")).closest("button")!; expect(row.textContent).toMatch(/6:10 PM.*Turned away.*Fingerprint, Main door/);
    expect(screen.getByText("Number 77 isn't in Nafaro")).toBeTruthy(); expect(screen.getByText(/door may have opened/)).toBeTruthy(); expect(screen.getByText("6 PM")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Let in for 24 hours" })); await waitFor(() => expect(sent[0]?.body).toMatchObject({ action: "override" }));
    await user.click(screen.getByRole("button", { name: "Take payment" })); expect(screen.getByRole("dialog").textContent).toContain("pay x2"); await user.click(screen.getByText("Paid"));
    await user.click(screen.getByRole("tab", { name: "Not let in 2" })); await waitFor(() => expect(asked.some((p) => p.includes("show=blocked"))).toBe(true));
    expect((screen.getByRole("button", { name: "The day after" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "The day before" })); await screen.findByText("Yesterday"); await waitFor(() => expect(asked.some((p) => p.includes("date=2026-12-21"))).toBe(true));
  });
  it("keeps the machines within reach under a long list", async () => {
    routes["GET /api/checkins"] = day(Array.from({ length: 40 }, (_, i) => scan(i + 1)));
    show(<AttendancePage />, me("receptionist")); await screen.findByText("Person 12"); expect(screen.queryByText("Person 13")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show more" })); expect(screen.getByText("Person 40")).toBeTruthy(); expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(screen.getByText("No door machine yet")).toBeTruthy(); expect(screen.queryByRole("button", { name: /Add a door machine/ })).toBeNull(); expect(screen.queryByText("Make a new code")).toBeNull();
  });
  it("sets up a machine and changes it from a phone", async () => {
    const dev: DoorDevice = { id: "d1", name: "Main door", model: "F18", serial: "ABC12345", kind: "attendance", pauseMethod: "group", pauseGroup: 2, active: true, firmware: "", online: false, lastSeenAt: null, lastScanAt: null, pairedAt: null, keyRequired: true, alert: null, alertAt: null, userCount: 0, fingerCount: 0, faceCount: 0, members: 0, paused: 0, waiting: 0, failing: 0, failCode: null, address: "http://door.example/d/1234567890" };
    routes["GET /api/checkins"] = day([]); routes["POST /api/devices"] = { id: "d1" }; routes["POST /api/devices/d1/action"] = { ok: true }; const user = userEvent.setup();
    show(<AttendancePage />, me("manager"));
    await user.click(await screen.findByRole("button", { name: "Add a door machine" })); await user.type(screen.getByLabelText(/Serial number/), "abc12345");
    routes["GET /api/devices"] = [dev]; await user.click(screen.getByRole("button", { name: "Add machine" }));
    expect(sent[0]).toEqual({ path: "/api/devices", body: { serial: "abc12345", name: "Door" } }); expect(await screen.findByText(dev.address!)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Settings for Main door" })); await user.click(screen.getByRole("button", { name: "Remove" })); expect(sent).toHaveLength(1);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Yes, remove it" })); await waitFor(() => expect(sent[1]?.body).toEqual({ action: "remove" }));
  });
  it("gives a trainer the list only and support nothing to press", async () => {
    routes["GET /api/checkins"] = day([blocked, scan(1)]);
    show(<AttendancePage />, me("trainer")); await screen.findByText("Late Person");
    for (const t of [/Take payment/, /Let in/, /Check someone in/, /Send or save/]) expect(screen.queryByRole("button", { name: t })).toBeNull();
    expect(asked.some((p) => /devices|qr/.test(p))).toBe(false);
    cleanup(); show(<AttendancePage />, me("support")); await screen.findByText("Late Person");
    for (const t of [/Take payment/, /Let in/, /Check someone in/, /Make a new code/]) expect(screen.queryByRole("button", { name: t })).toBeNull();
  });
});
