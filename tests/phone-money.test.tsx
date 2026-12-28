// @vitest-environment jsdom
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import InboxPage from "../src/app/app/inbox/page";
import ReceiptPage from "../src/app/app/payments/[id]/page";
import PaymentsPage from "../src/app/app/payments/page";
import { RecordPaymentModal, ReversePaymentModal } from "../src/components/payments";
import { PictureViewer } from "../src/components/phone/PictureViewer";
import { QuickSheet } from "../src/components/phone/QuickSheet";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import type { InboxItem, InboxMember } from "../src/lib/inbox";
import { useToasts } from "../src/lib/toast";
import type { Me } from "../src/lib/types";
import { type Client, newGym, setClock, type TestGym } from "./helpers/client";
import { sql } from "./helpers/gymdb";

/* The money screens of the phone app: payments on the real API, the inbox with made-up answers. */
const nav = vi.hoisted(() => ({ id: "", path: "/app", push: (_: string) => {} }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: nav.id }), usePathname: () => nav.path, useRouter: () => ({ push: nav.push }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
configure({ asyncUtilTimeout: 15_000 });

type Handler = (body: any) => [number, unknown] | unknown;
let g: TestGym, desk: Client, manager: Client, who: Client, routes: Record<string, Handler>, sent: { method: string; path: string; body: any }[] = [];
const realFetch = globalThis.fetch;
beforeAll(async () => {
  await setClock("2026-12-22T10:00:00Z");
  g = await newGym("Phone Money Gym"); desk = await g.staff("receptionist", "Desk Person"); manager = await g.staff("manager");
});
afterAll(() => setClock(null));
beforeEach(() => {
  sent = []; routes = {}; nav.path = "/app"; useToasts.setState({ items: [] });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /1023|reduced-motion/.test(q), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("fetch", async (input: any, init: any = {}) => {
    const path = String(input), method = init.method ?? "GET";
    if (!path.startsWith("/")) return realFetch(input, init);
    const body = init.body instanceof FormData ? init.body : init.body ? JSON.parse(init.body) : undefined;
    sent.push({ method, path, body });
    const h = routes[`${method} ${path}`];
    if (!h) return who.raw(method, path, body);
    const r = h(body), [status, json] = Array.isArray(r) && typeof r[0] === "number" ? r : [200, r];
    return Response.json(json, { status: status as number });
  });
});
afterEach(async () => { cleanup(); await mutate(() => true, undefined, { revalidate: false }); vi.unstubAllGlobals(); });

async function show(c: Client, page: ReactNode, over: Partial<Me> = {}) {
  who = c;
  const me = { ...(await c.ok<Me>("GET", "/api/me")), ...over };
  routes["GET /api/me"] = () => me;
  await mutate("/api/me", me, { revalidate: false }); // someone else sits down
  render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={me}><div className="nafaro-app">{page}</div><Toaster /></SessionProvider></SWRConfig>);
  return userEvent.setup();
}
const button = (name: string | RegExp) => screen.findByRole<HTMLButtonElement>("button", { name });
const posts = (path: string) => sent.filter((s) => s.method === "POST" && s.path === path);
let phoneNo = 0;
const add = async (name: string, dueDate = "2026-12-20") => (await g.owner.ok("POST", "/api/members", { name, phone: `+92300${String(5_000_000 + ++phoneNo)}`, planId: g.planId, dueDate, joinDate: "2026-01-01", optIn: true })).id as string;
const stored = async (m: string) => (await sql()`select amount, cycles, method, ref from gymdost.payments where member_id = ${m} order by receipt_no`).map((p) => ({ ...p }));

describe("recording a payment on a phone", () => {
  it("has the amount ready, says what it does by the button, and offers the receipt and another one", async () => {
    const m = await add("Muhammad Abdul-Rehman Chaudhry"), n = await add("Second Person");
    const onClose = vi.fn(), u = await show(desk, <RecordPaymentModal open onClose={onClose} memberId={m} />);
    expect((await screen.findByLabelText<HTMLInputElement>("Amount (PKR)")).value).toBe("5000");
    expect(screen.getByLabelText("Amount (PKR)").getAttribute("inputmode")).toBe("numeric");
    expect(screen.getByText("Paid until 20 January 2027")).toBeTruthy();
    const b = await button("Record PKR 5,000");
    expect(b.closest("[data-foot]")).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["cash", "raast", "wallet", "bank", "card"]);
    await u.dblClick(b);
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    expect(await stored(m)).toEqual([{ amount: 5000, cycles: 1, method: "cash", ref: null }]);
    expect(screen.getByRole("link", { name: "Receipt" }).getAttribute("href")).toMatch(/^\/app\/payments\/[\w-]{36}$/);
    expect(screen.getByRole("link", { name: "Receipt" }).getAttribute("target")).toBeNull(); // stays inside the app

    await u.click(await button("Record another"));
    await u.type(await screen.findByLabelText("Search members"), "second");
    await u.click(await button(/Second Person/));
    await u.click(await button("Record PKR 5,000"));
    expect(await screen.findByText(/Second Person is paid until/)).toBeTruthy();
    expect(await stored(n)).toHaveLength(1);
    const keys = posts("/api/payments").map((s) => s.body.idempotencyKey);
    expect(new Set(keys).size).toBe(2); // a new form, so not mistaken for the first one pressed again
    await u.click(await button("Done")); expect(onClose).toHaveBeenCalled();
  });
  it("offers the people whose fee is due before anything is typed", async () => {
    const m = await add("Aaa Overdue", "2026-12-01"); await add("Zzz Paid Ahead", "2030-01-01");
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} />);
    await u.click(await button(/Aaa Overdue/));
    expect(await screen.findByText(/^Paid until/)).toBeTruthy();
    await u.click(await button("Change"));
    expect(await screen.findByText("Fee due")).toBeTruthy(); expect(screen.queryByText("Zzz Paid Ahead")).toBeNull();
    expect(await stored(m)).toEqual([]);
  });
  it("asks for the transaction ID, and shows a refusal in the sheet", async () => {
    const m = await add("Pays By Raast"); await desk.ok("POST", "/api/payments", { memberId: await add("Someone Before"), amount: 5000, method: "raast", ref: "PHONE-REF-1" });
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m} />);
    await u.click(await screen.findByRole("radio", { name: "Raast" }));
    expect((await button("Record PKR 5,000")).disabled).toBe(true); expect(screen.getByText("Enter the transaction ID to record it.")).toBeTruthy();
    await u.type(screen.getByLabelText(/^Transaction ID/), "phone ref 1");
    await u.click(await button("Record PKR 5,000"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already used for Someone Before/);
    expect(await stored(m)).toEqual([]);
  });
  it("keeps part payments, asking and accepting less apart by role, and stops an extra zero", async () => {
    const m = await add("Pays Less");
    let u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m} />);
    let amount = await screen.findByLabelText("Amount (PKR)");
    await u.clear(amount); await u.type(amount, "3000");
    expect(screen.getByText("The due date stays 20 December 2026.")).toBeTruthy(); expect((await button("Record PKR 3,000 as part payment")).disabled).toBe(false);
    await u.click(screen.getByRole("radio", { name: /Ask to accept it/ }));
    expect((await button("Send request")).disabled).toBe(true);
    await u.type(screen.getByLabelText("Reason"), "Student");
    await u.click(await button("Send request"));
    expect(await screen.findByText(/Nothing is recorded for Pays Less until they accept/)).toBeTruthy(); expect(screen.queryByRole("link", { name: "Receipt" })).toBeNull();
    expect(await stored(m)).toEqual([]);
    cleanup();
    u = await show(manager, <RecordPaymentModal open onClose={() => {}} memberId={m} />);
    amount = await screen.findByLabelText("Amount (PKR)");
    await u.clear(amount); await u.type(amount, "500000");
    expect(screen.getByRole("alert").textContent).toMatch(/100 months/); expect((await button(/^Record PKR/)).disabled).toBe(true);
    await u.clear(amount); await u.type(amount, "4000");
    await u.click(screen.getByRole("radio", { name: /^Accept it as the full fee/ })); await u.type(screen.getByLabelText("Reason"), "Agreed");
    await u.click(await button("Accept PKR 4,000 as the full fee"));
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    expect(await stored(m)).toMatchObject([{ amount: 4000, cycles: 1 }]);
  });
  it("records nothing while the gym is locked, and reversing needs a reason", async () => {
    const m = await add("Locked Out");
    await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m} />, { locked: "ended" });
    expect(await screen.findByText(/payments can't be recorded/)).toBeTruthy(); expect(screen.queryByRole("button", { name: /^Record/ })).toBeNull();
    cleanup();
    const p = await desk.ok("POST", "/api/payments", { memberId: m, amount: 5000, method: "cash" });
    const row = (await g.owner.ok("GET", "/api/payments?month=all")).rows.find((x: any) => x.id === p.paymentId);
    const u = await show(g.owner, <ReversePaymentModal payment={row} onClose={() => {}} />);
    expect((await button("Reverse payment")).disabled).toBe(true);
    await u.type(screen.getByLabelText(/Reason/), "Wrong member"); await u.click(await button("Reverse payment"));
    expect(await screen.findByText(`Receipt ${p.receiptNo} reversed`)).toBeTruthy();
  });
});

describe("payments on a phone", () => {
  beforeAll(async () => {
    g = await newGym("Phone Ledger Gym"); desk = await g.staff("receptionist", "Desk Person"); phoneNo = 0;
    const [a, b] = [await add("Ledger One"), await add("Ledger Two")];
    await setClock("2026-12-21T10:00:00Z"); await desk.ok("POST", "/api/payments", { memberId: a, amount: 1000, method: "cash" });
    await setClock("2026-12-22T10:00:00Z"); await desk.ok("POST", "/api/payments", { memberId: a, amount: 4000, method: "bank", ref: "BANK-REF-77" });
    await desk.ok("POST", "/api/payments", { memberId: b, amount: 1500, method: "cash" });
    const x = await desk.ok("POST", "/api/payments", { memberId: b, amount: 700, method: "cash" });
    await g.owner.ok("POST", `/api/payments/${x.paymentId}/reverse`, { reason: "Typed twice" });
  });
  const day = async (name: string) => (await screen.findByRole("heading", { name })).closest("section")!;

  it("groups by day with the money of each day, filters, and reverses from the payment", async () => {
    const u = await show(g.owner, <PaymentsPage />);
    expect(within(await day("Today")).getByText("PKR 5,500")).toBeTruthy(); // the reversed one isn't in it
    expect(within(await day("Today")).getByText("Reversed")).toBeTruthy();
    expect(within(await day("Mon 21 December")).getAllByText("PKR 1,000")).toHaveLength(2);
    expect(screen.getByText("PKR 6,500")).toBeTruthy(); expect(screen.getByText(/Collected · 3 payments/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Export to Excel" }).getAttribute("href")).toBe("/api/export/payments?month=2026-12");

    await u.click(await button("Filters")); await u.click(screen.getByRole("radio", { name: "Bank transfer" }));
    await u.click(await button("Show 1 payment"));
    expect(await button("Filters, 1 on")).toBeTruthy(); expect(screen.queryByText("Ledger Two")).toBeNull();
    expect(within(await day("Today")).queryByText("PKR 5,500")).toBeNull(); // a whole day's total next to some of its payments would mislead
    await u.click(await button(/Ledger One/));
    const one = await screen.findByRole("dialog");
    expect(within(one).getByText("BANK-REF-77")).toBeTruthy(); expect(within(one).getByRole("link", { name: /Open the receipt/ }).getAttribute("href")).toMatch(/^\/app\/payments\//);
    await u.click(within(one).getByRole("button", { name: /^Reverse receipt/ }));
    expect((await button("Reverse payment")).disabled).toBe(true);
    await u.keyboard("{Escape}");
    await u.click(await button("Filters, 1 on")); await u.click(await button("Clear")); await u.click(await button(/^Show 4 payments/));

    await u.click(await button(/Cash and methods/));
    const split = await screen.findByRole("dialog");
    expect(within(split).getByText("Cash taken at the desk")).toBeTruthy(); expect(within(split).getByText("Reversed, not counted · 1")).toBeTruthy();
    await u.click(within(split).getByRole("button", { name: "Mon 21 December" }));
    await waitFor(() => expect(screen.queryByText("Ledger Two")).toBeNull());
    expect((await screen.findByRole("tab", { name: /21 December/ })).getAttribute("aria-selected")).toBe("true");
    await u.click(await button("Earlier month"));
    expect(await screen.findByText("No payments in this month")).toBeTruthy();
    await u.click(screen.getByRole("tab", { name: "Audit trail" }));
    expect(await screen.findByText("Reversed a payment")).toBeTruthy();
  });
  it("shows a receptionist no totals, day totals, export, audit trail or reverse button", async () => {
    const u = await show(desk, <PaymentsPage />);
    expect(await day("Today")).toBeTruthy(); expect(screen.getByText(/Totals are for the owner and manager/)).toBeTruthy();
    for (const t of ["PKR 5,500", "PKR 6,500", "Audit trail", /Cash and methods/]) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByRole("link", { name: /Export/ })).toBeNull();
    await u.click(await button(/Ledger One.*4,000/));
    expect(within(await screen.findByRole("dialog")).queryByRole("button", { name: /Reverse/ })).toBeNull();
  });
  it("shares a receipt, or copies it where the phone can't", async () => {
    const row = (await desk.ok("GET", "/api/payments")).rows.find((r: any) => r.ref === "BANK-REF-77"); nav.id = row.id;
    const u = await show(desk, <ReceiptPage />);
    const given = vi.fn(async (_: { text: string }) => {}); Object.defineProperty(navigator, "share", { value: given, configurable: true });
    await u.click(await button("Share"));
    expect(given.mock.calls[0][0].text).toMatch(/Phone Ledger Gym, receipt \d+\nPKR 4,000\n\nMember: Ledger One \(\d+\)[\s\S]*Transaction ID: BANK-REF-77/);
    delete (navigator as any).share;
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await u.click(await button("Share"));
    expect(await screen.findByText("Receipt copied")).toBeTruthy(); expect(write).toHaveBeenCalled();
    expect(await button("Print")).toBeTruthy();
  });
});

/* ---------- receipts ---------- */
const M1 = "11111111-1111-4111-8111-111111111111";
const member = (o: Partial<InboxMember> = {}): InboxMember => ({ id: M1, name: "Bilal Ahmed", code: 1001, planName: "Monthly", months: 1, price: 5000, credit: 0, due: 5000, dueDate: "2026-12-22", anchorDay: 22, status: "due_today", lang: "ur", optIn: true, archived: false, ...o });
const item = (id: string, o: Partial<InboxItem> = {}): InboxItem => ({
  id, fileId: `f${id}`, via: "link", fromName: "Bilal Ahmed", fromPhone: "+923451230987", note: "", receivedAt: "2026-12-22T06:00:00.000Z", readStatus: "done", readBy: "text", method: "wallet", amount: 5000, paidOn: "2026-12-22T05:42:00.000Z", txnId: `TX-${id}-778901`,
  senderName: "BILAL AHMED", toAccount: "PHONE GYM", confidence: 0.95, edited: false, member: member(), matchReason: "Sent from this member's own payment link.", flags: [], usedFor: null, suggestions: [], status: "pending", payment: null, rejectReason: null, resolvedName: null, resolvedAt: null, ...o,
});
let waiting: InboxItem[];
const inbox = (...items: InboxItem[]) => { waiting = items; routes["GET /api/inbox"] = () => ({ items: waiting, pending: waiting.length, next: null }); };
const paid = { receiptNo: 12, renewed: true, dueDate: "2027-01-22", short: 0, messageId: null };
const file = (name = "r.jpg", type = "image/jpeg") => new File([new Uint8Array(10)], name, { type });

describe("receipts on a phone", () => {
  it("confirms one after the other without going back to the list", async () => {
    inbox(item("a"), item("b", { member: member({ name: "Sana Iqbal" }), amount: 3000, flags: ["short"] }));
    routes["POST /api/inbox/a/confirm"] = () => { waiting = waiting.filter((i) => i.id !== "a"); return paid; };
    routes["POST /api/inbox/b/reject"] = () => { waiting = []; return { ok: true }; };
    const u = await show(desk, <InboxPage />);
    const list = await screen.findByRole("list", { name: "Screenshots" });
    expect(within(list).getByText("Matched")).toBeTruthy(); expect(within(list).getByText("Amount is short")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull(); // nothing opens by itself
    await u.click(within(list).getByRole("button", { name: /Bilal/ }));
    expect(screen.getByAltText<HTMLImageElement>("Receipt picture from Bilal Ahmed").src).toContain("/api/files/fa");
    expect(screen.getByText(/Check the money has arrived in your account before confirming: a screenshot can be faked/)).toBeTruthy(); expect(screen.getByText(/Confirming renews Bilal until 22 January/)).toBeTruthy();
    const b = await button("Confirm PKR 5,000"); expect(b.closest("[data-foot]")).toBeTruthy();
    await u.dblClick(b);
    // straight on to the next one, which says what the last answer did
    expect(await screen.findByText("PKR 5,000 recorded for Bilal Ahmed, receipt 12")).toBeTruthy();
    expect(screen.getByAltText("Receipt picture from Sana Iqbal")).toBeTruthy(); expect(screen.getByText("The amount is less than what is due.")).toBeTruthy();
    expect(posts("/api/inbox/a/confirm").map((c) => c.body)).toEqual([{ memberId: M1, amount: 5000, method: "wallet", txnId: "TX-a-778901", paidOn: "2026-12-22T05:42:00.000Z", seen: [] }]);
    expect(screen.queryByLabelText(/as the full fee/)).toBeNull(); // not for reception

    await u.click(await button("Reject")); await u.click(await button("The money hasn't arrived")); await u.click(await button("Reject screenshot"));
    expect(await screen.findByText("All checked")).toBeTruthy(); expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts("/api/inbox/b/reject")[0].body).toEqual({ reason: "The money hasn't arrived" });
  });
  it("blocks a used ID, shows a warning that appeared meanwhile, and says when someone else was faster", async () => {
    inbox(item("a", { flags: ["used", "short"], usedFor: "Sana Iqbal, receipt 9" }), item("b"));
    let n = 0;
    routes["POST /api/inbox/b/confirm"] = () => (n++ ? paid : [409, { error: { code: "new_warning", message: "Check this first.", data: { flags: ["sent_before"] } } }]);
    const u = await show(desk, <InboxPage />);
    await u.click((await screen.findAllByRole("button", { name: /Bilal/ }))[0]);
    expect(screen.getByText(/Used for Sana Iqbal, receipt 9/)).toBeTruthy(); expect((await button(/^Confirm/)).disabled).toBe(true); expect(screen.getByText(/already used\.$/)).toBeTruthy();
    await u.click(await button("Next receipt"));
    await u.click(await button("Confirm PKR 5,000"));
    expect(await screen.findByText("ID sent more than once")).toBeTruthy(); expect(screen.getByText("1 warning")).toBeTruthy();
    waiting = [waiting[0]]; await mutate("/api/inbox");
    expect(await screen.findByText("Someone else answered this one")).toBeTruthy(); expect(screen.queryByRole("button", { name: /^Confirm/ })).toBeNull();
  });
  it("corrects what was read, picks a member, and lets a manager accept less with a reason", async () => {
    inbox(item("a", { member: null, matchReason: null, amount: 500, flags: ["unknown_sender"], suggestions: [{ id: M1, name: "Bilal Ahmed", due: 5000, reason: "Similar name" }] }));
    routes["PATCH /api/inbox/a"] = (b) => (waiting = [item("a", { ...waiting[0], ...b, ...(b.memberId ? { member: member(), flags: [] } : {}), readBy: "hand", edited: true })])[0];
    routes["POST /api/inbox/a/confirm"] = () => paid;
    const u = await show(manager, <InboxPage />, { role: "manager" });
    await u.click(await button(/500/));
    expect(screen.getByText("Pick the member first.")).toBeTruthy(); expect((await button(/^Confirm/)).disabled).toBe(true);
    await u.click(await button("Choose"));
    const box = screen.getByLabelText<HTMLInputElement>("Amount (PKR)"); expect(box.inputMode ?? box.getAttribute("inputmode")).toBe("numeric");
    await u.clear(box); await u.type(box, "4,500{Enter}"); // the keyboard's Done key saves it
    await waitFor(() => expect(sent.filter((s) => s.method === "PATCH").map((s) => s.body)).toEqual([{ memberId: M1 }, { amount: 4500 }]));
    await u.click(screen.getByRole("radio", { name: "Raast" }));
    await waitFor(() => expect(sent.filter((s) => s.method === "PATCH").at(-1)!.body).toEqual({ method: "raast" }));
    expect(await screen.findByText(/keeps PKR 4,500 as part payment/)).toBeTruthy();
    await u.click(screen.getByLabelText("Accept PKR 4,500 as the full fee"));
    expect(screen.getByText("Say why you're accepting less.")).toBeTruthy();
    await u.type(screen.getByLabelText("Reason for accepting less"), "Student"); await u.click(await button("Confirm PKR 4,500"));
    await waitFor(() => expect(posts("/api/inbox/a/confirm")[0]?.body).toMatchObject({ amount: 4500, method: "raast", acceptShort: true, acceptReason: "Student" }));
  });
  it("opens the picture over the whole screen, with what was read under it", async () => {
    inbox(item("a"));
    const u = await show(desk, <InboxPage />);
    await u.click(await button(/Bilal/)); await u.click(await button("Open the receipt picture"));
    const big = screen.getByRole("dialog", { name: "Receipt picture, large" });
    expect(within(big).getByText("PKR 5,000 · Mobile wallet · ID TX-a-778901")).toBeTruthy();
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Receipt picture, large" })).toBeNull(); expect(await button("Confirm PKR 5,000")).toBeTruthy(); // only the picture closed
  });
  it.each([["support", { role: "support" as const }], ["a gym whose plan ended", { locked: "ended" }]])("is read-only for %s", async (_n, over) => {
    inbox(item("a", { member: null, suggestions: [{ id: M1, name: "Bilal Ahmed", due: 5000, reason: "Similar name" }] }));
    const u = await show(g.owner, <InboxPage />, over);
    await u.click(await button(/BILAL/));
    expect(screen.getByText("You can look at this but not confirm it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Confirm|Reject|Choose|Search members|Pick|From photos|Take a photo)/ })).toBeNull(); expect(screen.queryByLabelText("Amount (PKR)")).toBeNull();
  });
  it("keeps the answered ones, and puts a rejected one back", async () => {
    inbox();
    routes["GET /api/inbox?status=done"] = () => ({ pending: 0, next: null, items: [item("d", { status: "rejected", rejectReason: "Not ours", resolvedName: "Ayesha", resolvedAt: "2026-12-22T07:00:00.000Z" })] });
    routes["POST /api/inbox/d/reopen"] = () => ({ ok: true });
    const u = await show(desk, <InboxPage />);
    expect(await screen.findByText("No screenshots waiting")).toBeTruthy();
    await u.click(screen.getByRole("tab", { name: "Done" })); await u.click(await button(/Rejected/));
    expect(screen.getByText("Rejected by Ayesha: Not ours")).toBeTruthy();
    await u.click(await button(/Put back/));
    await waitFor(() => expect(posts("/api/inbox/d/reopen")).toHaveLength(1)); expect(await screen.findByText("Back in the inbox")).toBeTruthy();
  });
  it("adds from the photo library or the camera, never asking for HEIC", async () => {
    inbox();
    routes["POST /api/inbox"] = () => ({ id: "n", repeat: false });
    const u = await show(desk, <InboxPage />);
    const library = await screen.findByLabelText<HTMLInputElement>("Choose from photos"), camera = screen.getByLabelText<HTMLInputElement>("Take a photo", { selector: "input" });
    expect([library.multiple, library.hasAttribute("capture"), camera.multiple, camera.getAttribute("capture")]).toEqual([true, false, false, "environment"]);
    for (const i of [library, camera]) expect(i.accept).toBe("image/jpeg,image/png,image/webp");
    await u.upload(library, [file("a.jpg"), file("b.jpg")]);
    expect(await screen.findByText("Screenshots added")).toBeTruthy(); expect(posts("/api/inbox")).toHaveLength(2);
    await u.upload(camera, file("c.jpg")); await waitFor(() => expect(posts("/api/inbox")).toHaveLength(3));
  });
  it("adds straight from the yellow button and goes to Receipts, but not after the sheet was closed", async () => {
    let answer = () => {};
    const push = vi.fn(), onClose = vi.fn(); nav.push = push;
    routes["POST /api/inbox"] = () => ({ id: "n", repeat: false });
    const u = await show(desk, <QuickSheet onClose={onClose} />);
    const real = globalThis.fetch; vi.stubGlobal("fetch", async (p: string, i: any) => { if (p === "/api/inbox" && i?.method === "POST") await new Promise<void>((ok) => { answer = ok; }); return real(p, i); });
    expect(await button("Take a photo of a receipt")).toBeTruthy();
    await u.upload(screen.getByLabelText("Choose from photos"), file());
    expect(await screen.findByText("Adding 1 picture…")).toBeTruthy(); expect(push).not.toHaveBeenCalled();
    answer();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/app/inbox")); expect(onClose).toHaveBeenCalled();
    push.mockClear();
    await u.upload(screen.getByLabelText("Choose from photos"), file()); await screen.findByText("Adding 1 picture…");
    cleanup(); answer();
    await waitFor(() => expect(useToasts.getState().items.filter((t) => t.title === "Screenshot added")).toHaveLength(2)); expect(push).not.toHaveBeenCalled();
  });
});

describe("the picture viewer", () => {
  const box = { left: 0, top: 0, width: 400, height: 800 };
  const open = () => {
    render(<PictureViewer src="/x.jpg" alt="Receipt" onClose={() => {}} />);
    const area = screen.getByTestId("picture"), img = screen.getByAltText<HTMLImageElement>("Receipt");
    area.getBoundingClientRect = () => box as DOMRect;
    for (const [k, v] of Object.entries({ clientWidth: 400, clientHeight: 800 })) Object.defineProperty(area, k, { value: v });
    for (const [k, v] of Object.entries({ naturalWidth: 400, naturalHeight: 800 })) Object.defineProperty(img, k, { value: v });
    const at = (type: "pointerDown" | "pointerMove" | "pointerUp", id: number, x: number, y: number) => fireEvent(area, Object.assign(new MouseEvent(type.toLowerCase(), { bubbles: true, clientX: x, clientY: y }), { pointerId: id }));
    return { img, at };
  };
  it("zooms by pinching around the fingers, and can't lose the picture", () => {
    const { img, at } = open();
    at("pointerDown", 1, 150, 400); at("pointerDown", 2, 250, 400);
    at("pointerMove", 1, 100, 400); at("pointerMove", 2, 300, 400);
    expect(img.style.transform).toBe("translate(0px) scale(2)");
    at("pointerUp", 2, 300, 400); at("pointerMove", 1, 5000, 400); // the other finger drags on, far too far
    expect(img.style.transform).toBe("translate(200px) scale(2)");
  });
  it("zooms in where it is tapped twice, and back out", () => {
    const { img, at } = open();
    const tap = (x: number, y: number) => { at("pointerDown", 1, x, y); at("pointerUp", 1, x, y); };
    tap(300, 400); expect(img.style.transform).toContain("scale(1)");
    tap(300, 400); expect(img.style.transform).toBe("translate(-120px) scale(2.2)");
    tap(100, 300); tap(100, 300); expect(img.style.transform).toBe("translate(0px) scale(1)");
  });
});
