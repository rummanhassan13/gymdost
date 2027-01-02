// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApprovalsPage from "../src/app/app/approvals/page";
import MembersPage from "../src/app/app/members/page";
import RenewalsPage from "../src/app/app/renewals/page";
import { MemberDrawer, MemberPicker } from "../src/components/gym";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import { addDays } from "../src/lib/dates";
import { useToasts } from "../src/lib/toast";
import type { Approval, Me, Member, Plan, Role } from "../src/lib/types";

// Other parts own these two; here it only matters that they open for the right people.
vi.mock("@/components/payments", () => ({
  RecordPaymentModal: ({ memberId }: { memberId?: string }) => <div role="dialog" aria-label="Record a payment">pay {memberId}</div>,
  ReversePaymentModal: ({ payment }: { payment: { id: string } }) => <div role="dialog" aria-label="Reverse">reverse {payment.id}</div>,
}));
vi.mock("@/components/messages", () => ({ ReminderModal: ({ memberIds }: { memberIds: string[] }) => <div role="dialog" aria-label="Remind">remind {memberIds.join(",")}</div> }));

const TODAY = "2026-12-22";
const plans: Plan[] = [{ id: "p1", name: "Monthly", price: 5000, months: 1, active: true, sort: 0 }, { id: "p2", name: "Yearly", price: 48000, months: 12, active: true, sort: 1 }];
let n = 0;
const member = (name: string, over: Partial<Member> = {}): Member => ({
  id: `m${++n}`, code: 1000 + n, name, phone: `+92300${String(1_000_000 + n)}`, gender: null, planId: "p1", planName: "Monthly", planMonths: 1, price: 5000, customPrice: null, trainerId: null,
  joinDate: "2026-01-05", dueDate: "2027-01-15", anchorDay: 15, credit: 0, frozenFrom: null, frozenUntil: null, overrideUntil: null, optIn: true, lang: "roman", notes: "", status: "active", access: true, accessReason: null,
  visits30: 12, lastVisit: "2026-12-20T10:00:00Z", lastReminder: null, createdAt: "2026-01-05T10:00:00Z", ...over,
});
const me = (role: Role | "support", over: Partial<Me> = {}): Me => ({
  user: { id: "u1", name: "Someone", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, role, staffId: "s1", today: TODAY, gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0,
  gym: { id: "g1", slug: "g", name: "Gym", area: "", city: "", timezone: "Asia/Karachi", ownerPhone: null, raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" },
  ...over,
});

type Reply = unknown | ((body: any) => unknown);
let routes: Record<string, Reply>;
let sent: { method: string; path: string; body: any }[];
class Fail { constructor(public status: number, public error: object) {} }
/** Without the two seconds in which SWR reuses an answer, which would leak from one test into the next. */
const App = ({ who, children }: { who: Me; children: ReactNode }) => <SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={who}>{children}<Toaster /></SessionProvider></SWRConfig>;
const show = (ui: ReactNode, who: Me) => { routes["GET /api/me"] = who; return render(<App who={who}>{ui}</App>); };
const detail = (m: Member, over: object = {}) => { routes[`GET /api/members/${m.id}`] = { member: m, payments: [], messages: [], checkins: [], events: [], requests: [], ...over }; };

const forget = () => mutate(() => true, undefined, { revalidate: false });

beforeEach(() => {
  sent = [];
  routes = { "GET /api/plans": plans, "GET /api/staff": [{ id: "t1", name: "Tariq", role: "trainer", active: true }] };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET", body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") sent.push({ method, path, body });
    let r = routes[`${method} ${path}`];
    if (typeof r === "function") r = r(body);
    if (r === undefined) r = new Fail(404, { code: "not_found", message: `No answer for ${method} ${path}` });
    return r instanceof Fail ? Response.json({ error: r.error }, { status: r.status }) : Response.json(r);
  });
});
afterEach(async () => { cleanup(); useToasts.setState({ items: [] }); await forget(); vi.unstubAllGlobals(); });

describe("Members", () => {
  const people = () => [
    member("Ali Khan"), member("Sana Malik", { status: "overdue", dueDate: "2026-12-10", access: false, accessReason: "Fee overdue beyond grace period" }),
    member("Omar Farooq", { status: "due_soon", dueDate: "2026-12-25", visits30: 1 }), member("Old Hand", { status: "lapsed", dueDate: "2026-08-01", access: false }), member("Yearly Yusuf", { planId: "p2", planName: "Yearly", planMonths: 12, price: 48000 }),
  ];
  const names = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("button .font-medium")!.textContent);

  it("filters, searches and reminds the chosen people", async () => {
    const list = people(); routes["GET /api/members"] = list;
    show(<MembersPage />, me("receptionist"));
    await screen.findByText("Ali Khan");
    expect(names()).toEqual(["Sana Malik", "Omar Farooq", "Ali Khan", "Yearly Yusuf", "Old Hand"]); // soonest first, lapsed last
    await userEvent.click(screen.getByRole("tab", { name: "Overdue 1" })); expect(names()).toEqual(["Sana Malik"]);
    await userEvent.click(screen.getByRole("tab", { name: "Coming less 1" })); expect(names()).toEqual(["Omar Farooq"]);
    await userEvent.click(screen.getByRole("tab", { name: "All 5" }));
    const search = screen.getByLabelText("Search members");
    await userEvent.type(search, "khan ali"); expect(names()).toEqual(["Ali Khan"]);
    await userEvent.clear(search); await userEvent.type(search, `0300 ${list[1].phone!.slice(6)}`); expect(names()).toEqual(["Sana Malik"]);
    await userEvent.clear(search); await userEvent.type(search, String(list[2].code)); expect(names()).toEqual(["Omar Farooq"]);
    await userEvent.clear(search);
    await userEvent.selectOptions(screen.getByLabelText("Filter by plan"), "p2"); expect(names()).toEqual(["Yearly Yusuf"]);
    await userEvent.selectOptions(screen.getByLabelText("Filter by plan"), "all");
    await userEvent.click(screen.getByLabelText("Select Sana Malik")); await userEvent.click(screen.getByLabelText("Select Omar Farooq"));
    await userEvent.click(screen.getByRole("button", { name: /Send reminder/ }));
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toBe(`remind ${list[1].id},${list[2].id}`);
  });
  it("draws 100 of 1,500 at first and still selects and finds everyone", async () => {
    routes["GET /api/members"] = Array.from({ length: 1500 }, (_, i) => member(`Person ${i + 1}`));
    show(<MembersPage />, me("owner"));
    await screen.findByText("Showing 100 of 1500");
    expect(screen.getAllByRole("row")).toHaveLength(101);
    await userEvent.click(screen.getByLabelText("Select all 1500"));
    expect(screen.getByText("1500 selected")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Search members"), "Person 1500");
    expect(names()).toEqual(["Person 1500"]);
  }, 60_000);
  it("adds a member and goes straight to their first payment", async () => {
    const added = member("New Person"); routes["GET /api/members"] = []; routes["POST /api/members"] = added; detail(added);
    show(<MembersPage />, me("receptionist"));
    await screen.findByText("No members yet");
    await userEvent.click(screen.getAllByRole("button", { name: /Add member/ })[0]);
    const go = await screen.findByRole("button", { name: "Add and take payment" });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText(/Special price/)).toBeNull(); // only the owner and manager set one
    expect(screen.queryByLabelText(/First fee/)).toBeNull();
    await userEvent.type(screen.getByLabelText(/Full name/), "New Person");
    await userEvent.type(screen.getByLabelText(/WhatsApp number/), "0300 12");
    expect((go as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(screen.getByLabelText(/WhatsApp number/), "34567");
    expect(screen.getByText(/First fee of PKR 5,000 is due today/)).toBeTruthy();
    const agreed = screen.getByLabelText(/They agreed to fee reminders and receipts on WhatsApp/) as HTMLInputElement;
    expect(agreed.checked).toBe(false); // members agree first: it is never ticked for them
    await userEvent.click(agreed);
    await userEvent.click(go);
    expect((await screen.findByRole("dialog", { name: "Record a payment" })).textContent).toBe(`pay ${added.id}`);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ name: "New Person", phone: "+923001234567", planId: "p1", joinDate: TODAY, dueDate: TODAY, optIn: true, lang: "roman" });
    expect(sent[0].body).not.toHaveProperty("customPrice");
  });
  it("points to the old record when they were a member before", async () => {
    const old = member("Back Again", { status: "archived", access: false }); detail(old); routes["GET /api/members"] = [];
    routes["POST /api/members"] = new Fail(409, { code: "was_member", message: "Back Again was a member before.", data: { memberId: old.id } });
    routes[`POST /api/members/${old.id}/action`] = old;
    show(<MembersPage />, me("manager"));
    await screen.findByText("No members yet");
    await userEvent.click(screen.getAllByRole("button", { name: /Add member/ })[0]);
    await userEvent.type(await screen.findByLabelText(/Full name/), "Back Again");
    await userEvent.click(screen.getAllByRole("button", { name: "Add member" }).at(-1)!);
    await userEvent.click(await screen.findByRole("button", { name: "Open their record" }));
    await userEvent.click(await screen.findByRole("button", { name: /Bring back/ }));
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ path: `/api/members/${old.id}/action`, body: { action: "restore" } }));
  });
  it("finds people who left only when asked", async () => {
    const gone = member("Gone Girl", { status: "archived", access: false });
    routes["GET /api/members"] = [member("Ali Khan")]; routes["GET /api/members?archived=1"] = [member("Ali Khan"), gone];
    show(<MembersPage />, me("receptionist"));
    await screen.findByText("Ali Khan");
    await userEvent.type(screen.getByLabelText("Search members"), "gone");
    await userEvent.click(screen.getByRole("button", { name: "Search people who left" }));
    await screen.findByText("Gone Girl");
    expect(names()).toEqual(["Gone Girl"]);
    expect(screen.queryByLabelText("Select Gone Girl")).toBeNull();
  });
  it("shows a trainer their clients without money, phones or buttons", async () => {
    const { phone: _p, price: _q, dueDate: _d, credit: _c, customPrice: _x, ...limited } = member("My Client", { trainerId: "s1" });
    routes["GET /api/members"] = [limited]; routes[`GET /api/members/${limited.id}`] = { member: limited, payments: [], messages: [], checkins: [], events: [], requests: [] };
    show(<MembersPage />, me("trainer"));
    await userEvent.click(await screen.findByText("My Client"));
    await screen.findByText("Member since");
    expect(document.body.textContent).not.toMatch(/PKR|No phone|Fee|NaN|undefined|Invalid/);
    for (const b of [/Add member/, /Record payment/, /Remind/, /Freeze/, /Extend/, /Change details/]) expect(screen.queryByRole("button", { name: b }), String(b)).toBeNull();
  });
  it("says so when the list can't be loaded, and works again after Try again", async () => {
    routes["GET /api/members"] = new Fail(500, { code: "server_error", message: "Something went wrong on our side." });
    show(<MembersPage />, me("owner"));
    await screen.findByText("Members couldn't be loaded");
    routes["GET /api/members"] = [member("Ali Khan")];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Ali Khan");
  });
});

describe("Member drawer", () => {
  it("lets the owner freeze, showing where the fee moves to", async () => {
    const m = member("Ali Khan"); detail(m); routes[`POST /api/members/${m.id}/action`] = m;
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("owner"));
    await userEvent.click(await screen.findByRole("button", { name: "Freeze" }));
    const box = screen.getByRole("dialog", { name: "Freeze membership" });
    await userEvent.click(within(box).getByRole("button", { name: "14 days" }));
    expect(box.textContent).toContain("Frozen until 4 Jan. Fee moves from 15 Jan to 29 January 2027.");
    await userEvent.click(within(box).getByRole("button", { name: "Freeze for 14 days" }));
    await waitFor(() => expect(sent).toEqual([{ method: "POST", path: `/api/members/${m.id}/action`, body: { action: "freeze", days: 14, reason: "" } }]));
    await screen.findByText("Ali Khan frozen for 14 days");
    expect(screen.queryByRole("dialog", { name: "Freeze membership" })).toBeNull();
  });
  it("closes only the form on Escape, then the drawer", async () => {
    const m = member("Ali Khan"); detail(m); const close = vi.fn();
    show(<MemberDrawer memberId={m.id} onClose={close} />, me("owner"));
    await userEvent.click(await screen.findByRole("button", { name: "Freeze" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Freeze membership" })).toBeNull();
    expect(close).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(close).toHaveBeenCalledTimes(1);
  });
  it("lets the desk ask instead, with a reason, and never calls the action itself", async () => {
    const m = member("Ali Khan", { status: "overdue", dueDate: "2026-12-10", access: false, accessReason: "Fee overdue beyond grace period" }); detail(m); routes["POST /api/approvals"] = { id: "r1" };
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("receptionist"));
    await userEvent.click(await screen.findByRole("button", { name: /Let in for 24 h/ }));
    const send = screen.getByRole("button", { name: "Ask the owner or manager" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText(/Reason/), "Pays tomorrow");
    await userEvent.click(send);
    await screen.findByText("Request sent");
    expect(sent).toEqual([{ method: "POST", path: "/api/approvals", body: { memberId: m.id, kind: "override", payload: {}, reason: "Pays tomorrow" } }]);
    expect(screen.queryByRole("button", { name: /Mark as left/ })).toBeNull();
  });
  it("switches to asking when the server says the role isn't enough any more", async () => {
    const m = member("Ali Khan"); detail(m); routes[`POST /api/members/${m.id}/action`] = new Fail(403, { code: "needs_approval", message: "Only the owner or manager can extend a membership.", data: { kind: "extend" } });
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("manager"));
    await userEvent.click(await screen.findByRole("button", { name: "Extend" }));
    await userEvent.type(screen.getByLabelText(/Reason/), "Eid closing");
    await userEvent.click(screen.getByRole("button", { name: "Add 7 days" }));
    await screen.findByRole("button", { name: "Ask the owner or manager" });
  });
  it("shows a request that is waiting and doesn't offer the same thing twice", async () => {
    const m = member("Ali Khan");
    detail(m, { requests: [{ id: "r1", kind: "freeze", memberId: m.id, memberName: m.name, payload: { days: 7 }, reason: "Trip", requestedName: "Dua", status: "pending", decidedName: null, createdAt: "2026-12-22T05:00:00Z", decidedAt: null } satisfies Approval] });
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("receptionist"));
    await screen.findByText(/Freeze for 7 days: waiting for an answer/);
    expect((screen.getByRole("button", { name: "Freeze" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Extend" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("explains that a new plan starts with the next fee, and sends only what changed", async () => {
    const m = member("Ali Khan", { customPrice: 4000, price: 4000 }); detail(m); routes[`PATCH /api/members/${m.id}`] = m;
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("manager"));
    await userEvent.click(await screen.findByRole("button", { name: /Change details/ }));
    await userEvent.selectOptions(await screen.findByLabelText(/^Plan/), "p2");
    expect(screen.getByText(/Starts with their next fee, due 15 January 2027: PKR 48,000 every 12 months.*The special price ends/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toEqual([{ method: "PATCH", path: `/api/members/${m.id}`, body: { planId: "p2", customPrice: null } }]));
  });
  it("offers Reverse to the owner only, and nothing that changes data during a support visit", async () => {
    const m = member("Ali Khan");
    const payments = [{ id: "pay1", receiptNo: 7, memberId: m.id, memberName: m.name, planName: "Monthly", price: 5000, amount: 5000, discount: 0, method: "cash", ref: null, paidAt: "2026-12-15T10:00:00Z", recordedName: "Dua", source: "desk", cycles: 1, periodFrom: "2026-12-15", periodTo: "2027-01-15", creditAfter: 0, status: "confirmed", reverseReason: null, reversedName: null, reversedAt: null }];
    detail(m, { payments });
    const a = show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("manager"));
    await screen.findByText("PKR 5,000");
    expect(screen.queryByRole("button", { name: "Reverse" })).toBeNull();
    a.unmount(); await forget();
    const b = show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("owner"));
    await userEvent.click(await screen.findByRole("button", { name: "Reverse" }));
    expect(screen.getByRole("dialog", { name: "Reverse" }).textContent).toBe("reverse pay1");
    b.unmount(); await forget();
    show(<MemberDrawer memberId={m.id} onClose={() => {}} />, me("support"));
    await screen.findByText("PKR 5,000");
    expect(screen.getAllByRole("button").map((x) => x.getAttribute("aria-label") ?? x.textContent)).toEqual(["Close"]);
  });
  it("never shows one member's details under another while loading", async () => {
    const a = member("First Person"), b = member("Second Person"); detail(a);
    let answer!: (v: Response) => void;
    const plain = globalThis.fetch;
    vi.stubGlobal("fetch", (p: string, i?: RequestInit) => (p === `/api/members/${b.id}` ? new Promise<Response>((r) => { answer = r; }) : plain(p, i)));
    const who = me("owner");
    const v = show(<MemberDrawer memberId={a.id} onClose={() => {}} />, who);
    await screen.findByText("First Person");
    v.rerender(<App who={who}><MemberDrawer memberId={b.id} onClose={() => {}} /></App>);
    await screen.findByText("Loading…");
    expect(screen.queryByText("First Person")).toBeNull();
    answer(Response.json({ member: b, payments: [], messages: [], checkins: [], events: [], requests: [] }));
    await screen.findByText("Second Person");
  });
});

describe("Renewals", () => {
  it("sorts people into lanes with what they still owe, and counts tomorrow's reminders", async () => {
    const late = member("Late Lala", { status: "overdue", dueDate: "2026-12-19", credit: 2000, lastReminder: { template: "overdue", status: "opened", at: new Date().toISOString() } });
    const now = member("Now Nadia", { status: "due_today", dueDate: TODAY }), soon = member("Soon Saad", { status: "due_soon", dueDate: addDays(TODAY, 4) }), none = member("No Optin", { status: "due_soon", dueDate: addDays(TODAY, 1), optIn: false });
    routes["GET /api/members"] = [soon, now, late, none, member("Fine Farah")];
    show(<RenewalsPage />, me("receptionist"));
    const overdue = await screen.findByRole("list", { name: "Overdue" });
    expect(overdue.textContent).toContain("3d late · PKR 3,000 left of PKR 5,000");
    expect(overdue.textContent).toContain("Fee overdue · opened in WhatsApp just now");
    expect(within(screen.getByRole("list", { name: "Next 7 days" })).getAllByRole("listitem").map((x) => x.textContent!.includes("Soon Saad"))).toEqual([false, true]);
    expect(screen.queryByText("Fine Farah")).toBeNull();
    expect(screen.getByText("1 reminder")).toBeTruthy(); // Soon Saad, 3 days before; No Optin is left out
    expect((screen.getByRole("button", { name: "Remind No Optin" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Record payment for Late Lala" }));
    expect(screen.getByRole("dialog", { name: "Record a payment" }).textContent).toBe(`pay ${late.id}`);
    await userEvent.click(screen.getAllByRole("button", { name: /Remind all/ })[0]);
    expect(screen.getByRole("dialog", { name: "Remind" }).textContent).toBe(`remind ${late.id}`);
  });
});

describe("Requests", () => {
  const request = (over: Partial<Approval> = {}): Approval => ({ id: "r1", kind: "extend", memberId: "x", memberName: "Ali Khan", payload: { days: 5 }, reason: "Was in hospital", requestedName: "Dua", status: "pending", decidedName: null, createdAt: "2026-12-22T05:00:00Z", decidedAt: null, memberStatus: "active", memberDue: "2026-12-30", memberFee: 5000, ...over });
  it("lets the owner approve or reject with a note", async () => {
    routes["GET /api/approvals"] = [request(), request({ id: "r2", kind: "accept_short", memberName: "Sana Malik", payload: { amount: 4000, method: "cash" } })];
    routes["POST /api/approvals/r1"] = { status: "approved" }; routes["POST /api/approvals/r2"] = { status: "rejected" };
    show(<ApprovalsPage />, me("owner"));
    const first = await screen.findByRole("listitem", { name: "Add 5 days, Ali Khan" });
    expect(first.textContent).toContain("The next fee moves from 30 Dec to 4 January 2027.");
    await userEvent.click(within(first).getByRole("button", { name: /Approve/ }));
    await screen.findByText("Approved for Ali Khan");
    await userEvent.click(within(screen.getByRole("listitem", { name: /Accept PKR 4,000/ })).getByRole("button", { name: /Reject/ }));
    await userEvent.type(screen.getByLabelText(/Message back/), "Full fee please");
    await userEvent.click(screen.getAllByRole("button", { name: "Reject" }).at(-1)!);
    await waitFor(() => expect(sent.map((s) => [s.path, s.body])).toEqual([["/api/approvals/r1", { decision: "approve", note: "" }], ["/api/approvals/r2", { decision: "reject", note: "Full fee please" }]]));
  });
  it("shows a receptionist the answer, without buttons to decide", async () => {
    routes["GET /api/approvals"] = [request(), request({ id: "r2", status: "rejected", decidedName: "Mina", decidedAt: "2026-12-21T05:00:00Z", decisionNote: "Only for Eid" })];
    show(<ApprovalsPage />, me("receptionist"));
    await screen.findByText("Mina: Only for Eid");
    expect(screen.getByText("Rejected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve|Reject/ })).toBeNull();
  });
});

describe("Member picker", () => {
  it("finds by number and hands back the member", async () => {
    const a = member("Ali Khan"), b = member("Ali Raza"); routes["GET /api/members"] = [a, b];
    const pick = vi.fn();
    show(<MemberPicker onPick={pick} />, me("receptionist"));
    await userEvent.type(screen.getByLabelText(/Member/), "ali");
    expect(await screen.findAllByRole("button")).toHaveLength(2);
    await userEvent.clear(screen.getByLabelText(/Member/));
    await userEvent.type(screen.getByLabelText(/Member/), `${b.code}{Enter}`);
    expect(pick).toHaveBeenCalledWith(b);
  });
});
