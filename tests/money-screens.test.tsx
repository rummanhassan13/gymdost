// @vitest-environment jsdom
import { cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ImportPage from "../src/app/app/import/page";
import Today from "../src/app/app/page";
import ReceiptPage from "../src/app/app/payments/[id]/page";
import PaymentsPage from "../src/app/app/payments/page";
import { RecordPaymentModal } from "../src/components/payments";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import { type Client, newGym, setClock, sql, type TestGym } from "./helpers/client";

/* The real screens against the real API. Only the member and approval addresses, which another part builds, are answered here. */
const nav = vi.hoisted(() => ({ id: "" }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: nav.id }), usePathname: () => "/app" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
configure({ asyncUtilTimeout: 15_000 });

let g: TestGym, desk: Client, manager: Client, who: Client, m1: string, code = 1000;
const sent: { method: string; path: string; body: any }[] = [];
let offline: "before" | "after" | null = null;
const realFetch = globalThis.fetch;
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
async function memberJson(id: string) {
  const [m] = await sql()`select m.*, m.due_date::text as due, p.name as plan, p.months, st.status, st.price from gymdost.members m join gymdost.plans p on p.id = m.plan_id cross join lateral (select case when m.archived_at is not null then 'archived' when m.due_date < '2026-11-22' then 'lapsed' else 'overdue' end as status, coalesce(m.custom_price, p.price) as price) st where m.id = ${id}`;
  return { id: m.id, name: m.name, code: m.code, phone: m.phone, planName: m.plan, planMonths: m.months, price: m.price, credit: m.credit, dueDate: m.due, anchorDay: m.anchor_day, status: m.status };
}
async function fakeFetch(input: any, init: any = {}) {
  const path = String(input), method = init.method ?? "GET", body = init.body ? JSON.parse(init.body) : undefined;
  sent.push({ method, path, body });
  if (path === "/api/members") return json(await Promise.all((await sql()`select id from gymdost.members where gym_id = ${g.gymId}`).map((r) => memberJson(r.id))));
  const one = path.match(/^\/api\/members\/([\w-]+)$/);
  if (one) return json({ member: await memberJson(one[1]), payments: (await who.ok("GET", "/api/payments?month=all")).rows.filter((p: any) => p.memberId === one[1]) });
  if (path === "/api/approvals") return json({ id: "1" });
  if (path === "/api/plans") return json((await sql()`select id, name, price, months, active, sort from gymdost.plans where gym_id = ${g.gymId}`).map((p) => ({ ...p })));
  if (offline === "before" && method === "POST") throw new TypeError("Failed to fetch");
  const r = await who.raw(method, path, body);
  if (offline === "after" && method === "POST") throw new TypeError("Failed to fetch");
  return r;
}
async function add(name: string, due: string, o: object = {}) {
  return (await sql()`insert into gymdost.members ${sql()({ gym_id: g.gymId, code: ++code, name, phone: "+923000000001", plan_id: g.planId, join_date: "2026-01-01", due_date: due, anchor_day: Number(due.slice(8)), opt_in: true, ...o } as any)} returning id`)[0].id as string;
}
async function show(c: Client, page: ReactNode) {
  who = c;
  vi.stubGlobal("fetch", (input: any, init?: any) => (String(input).startsWith("/") ? fakeFetch(input, init) : realFetch(input, init)));
  const me = await c.ok("GET", "/api/me");
  render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={me}>{page}<Toaster /></SessionProvider></SWRConfig>);
  return userEvent.setup();
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });

beforeAll(async () => {
  await setClock("2026-12-22T10:00:00Z");
  g = await newGym("Screen Gym"); desk = await g.staff("receptionist", "Desk Person"); manager = await g.staff("manager");
});
beforeEach(async () => { sent.length = 0; offline = null; m1 = await add(`Person ${code}`, "2026-12-20"); });
afterEach(async () => { cleanup(); await mutate(() => true, undefined, { revalidate: false }); vi.unstubAllGlobals(); });
afterAll(() => setClock(null));
const stored = async () => (await sql()`select amount, cycles, discount, method from gymdost.payments where member_id = ${m1} order by receipt_no`).map((p) => ({ ...p }));

describe("recording a payment", () => {
  it("records the fee once on a double press and offers the receipt", async () => {
    const onClose = vi.fn();
    const u = await show(desk, <RecordPaymentModal open onClose={onClose} memberId={m1} />);
    expect(await screen.findByText(/Renews until 20 January 2027/)).toBeTruthy();
    await u.dblClick(await button("Record PKR 5,000"));
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    expect(await stored()).toEqual([{ amount: 5000, cycles: 1, discount: 0, method: "cash" }]);
    expect(screen.getByRole("link", { name: /Print receipt/ }).getAttribute("href")).toMatch(/^\/app\/payments\/[\w-]{36}$/);
    await u.click(await button("Done")); expect(onClose).toHaveBeenCalled();
  });
  it("tells a receptionist plainly that less than the fee doesn't move the date", async () => {
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    const amount = await screen.findByLabelText("Amount (PKR)");
    await u.clear(amount); await u.type(amount, "3000");
    expect(screen.getByText(/PKR 2,000 less than what's due. The due date stays 20 December 2026/)).toBeTruthy();
    await u.click(await button("Record PKR 3,000 as part payment"));
    expect(await screen.findByText(/PKR 2,000 is still needed before the due date moves/)).toBeTruthy();
    expect(await stored()).toEqual([{ amount: 3000, cycles: 0, discount: 0, method: "cash" }]);
  });
  it("lets a receptionist ask for it to be accepted, without recording anything", async () => {
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    const amount = await screen.findByLabelText("Amount (PKR)");
    await u.clear(amount); await u.type(amount, "4000");
    await u.click(screen.getByRole("radio", { name: /Ask the owner or manager/ }));
    expect((await button("Send request") as HTMLButtonElement).disabled).toBe(true);
    await u.type(screen.getByLabelText("Reason"), "Student");
    await u.click(await button("Send request"));
    expect(await screen.findByText(/Nothing is recorded for .* until they accept/)).toBeTruthy();
    expect(sent.find((s) => s.path === "/api/approvals")!.body).toEqual({ memberId: m1, kind: "accept_short", payload: { amount: 4000, method: "cash" }, reason: "Student" });
    expect(await stored()).toEqual([]);
  });
  it("lets a manager accept it directly with a reason", async () => {
    const u = await show(manager, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    const amount = await screen.findByLabelText("Amount (PKR)");
    await u.clear(amount); await u.type(amount, "4000");
    await u.click(screen.getByRole("radio", { name: /Accept it as the full fee/ }));
    await u.type(screen.getByLabelText("Reason"), "Agreed");
    await u.click(await button("Accept PKR 4,000 as the full fee"));
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    expect(await stored()).toEqual([{ amount: 4000, cycles: 1, discount: 1000, method: "cash" }]);
  });
  it("records once when the reply is lost and the button is pressed again", async () => {
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    offline = "after";
    await u.click(await button("Record PKR 5,000"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/won't be recorded twice/);
    expect(await stored()).toHaveLength(1);
    offline = null;
    await u.click(await button("Record PKR 5,000"));
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    expect(await stored()).toHaveLength(1);
  });
  it("asks for the transaction ID, shows a repeat clearly, and warns about a second payment today", async () => {
    await desk.ok("POST", "/api/payments", { memberId: m1, amount: 1000, method: "raast", ref: "SCREEN-1" });
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    expect(await screen.findByText(/PKR 1,000 was already recorded today at 3:0\d PM by Desk Person/)).toBeTruthy();
    expect(screen.getByText(/so PKR 4,000 is left/)).toBeTruthy();
    await u.selectOptions(screen.getByLabelText("Paid by"), "raast");
    expect((await button("Record PKR 4,000") as HTMLButtonElement).disabled).toBe(true);
    await u.type(screen.getByLabelText(/^Transaction ID/), "screen 1");
    await u.click(await button("Record PKR 4,000"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already used for Person/);
    expect(await stored()).toHaveLength(1);
  });
  it("renews a free member and stops an extra zero", async () => {
    await sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set custom_price = 0 where id = ${m1}`; });
    const u = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m1} />);
    await u.click(await button("Renew with nothing to pay"));
    expect(await screen.findByText(/is paid until 20 January 2027/)).toBeTruthy();
    cleanup();
    const m = await add("Big Spender", "2026-12-20");
    const v = await show(desk, <RecordPaymentModal open onClose={() => {}} memberId={m} />);
    const amount = await screen.findByLabelText("Amount (PKR)");
    await v.clear(amount); await v.type(amount, "500000");
    expect(screen.getByRole("alert").textContent).toMatch(/100 months/);
    expect((await button(`Record PKR ${(500000).toLocaleString("en-PK")}`) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("payments page", () => {
  it("lets the owner find a payment, reverse it and still see it", async () => {
    const p = await desk.ok("POST", "/api/payments", { memberId: m1, amount: 5000, method: "bank", ref: "FIND-ME-9" });
    const u = await show(g.owner, <PaymentsPage />);
    expect(await screen.findByText("Cash taken at the desk")).toBeTruthy();
    await u.type(screen.getByLabelText("Search payments"), "find me 9");
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(2));
    await u.click(await button(`Reverse receipt ${p.receiptNo}`));
    const box = await screen.findByRole("dialog");
    expect((within(box).getByRole("button", { name: "Reverse payment" }) as HTMLButtonElement).disabled).toBe(true);
    await u.type(within(box).getByLabelText(/Reason/), "Bounced transfer");
    await u.click(within(box).getByRole("button", { name: "Reverse payment" }));
    expect(await screen.findByText(/Reversed by Owner of Screen Gym on 22 Dec: Bounced transfer/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: `Reverse receipt ${p.receiptNo}` })).toBeNull();
    await u.click(screen.getByRole("tab", { name: "Audit trail" }));
    expect(await screen.findByText("Reversed a payment")).toBeTruthy();
  });
  it("shows a receptionist no totals, export, audit trail or reverse button", async () => {
    await desk.ok("POST", "/api/payments", { memberId: m1, amount: 5000, method: "cash" });
    await show(desk, <PaymentsPage />);
    expect((await screen.findAllByText("PKR 5,000")).length).toBeGreaterThan(0);
    expect(screen.getByText(/Totals are for the owner and manager/)).toBeTruthy();
    for (const t of ["Cash taken at the desk", "Audit trail", "Reverse"]) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByRole("link", { name: /Export/ })).toBeNull();
  });
  it("prints one receipt, and says when it has been reversed", async () => {
    const p = await desk.ok("POST", "/api/payments", { memberId: m1, amount: 2000, method: "cash" });
    nav.id = p.paymentId;
    const print = vi.fn(); vi.stubGlobal("print", print); window.print = print;
    const u = await show(desk, <ReceiptPage />);
    expect(await screen.findByText(`Receipt ${p.receiptNo}`)).toBeTruthy();
    expect(screen.getByText("PKR 3,000 still to pay")).toBeTruthy(); expect(screen.getByText("Desk Person")).toBeTruthy();
    await u.click(await button("Print")); expect(print).toHaveBeenCalled();
    cleanup();
    await g.owner.ok("POST", `/api/payments/${p.paymentId}/reverse`, { reason: "Mistake" });
    await show(desk, <ReceiptPage />);
    expect(await screen.findByText(/This receipt is not valid/)).toBeTruthy();
  });
  it("shows a clear message when it can't load", async () => {
    nav.id = "00000000-0000-4000-8000-000000000000";
    await show(desk, <ReceiptPage />);
    expect(await screen.findByText("Payment not found")).toBeTruthy();
  });
});

describe("Today", () => {
  it("shows the owner real numbers and opens the right windows", async () => {
    const u = await show(g.owner, <Today />);
    expect(await screen.findByText("Fees collected in December")).toBeTruthy();
    const { money } = await g.owner.ok("GET", "/api/dashboard");
    expect(screen.getByText(`PKR ${money.collected.toLocaleString("en-PK")}`)).toBeTruthy();
    expect(screen.getByText("Getting started")).toBeTruthy(); expect(screen.getByText("2 of 5 done")).toBeTruthy();
    expect(screen.getByText("Tonight's summary")).toBeTruthy(); expect(screen.getByText("Audit trail")).toBeTruthy();
    await u.click(await button(/^Remind all/)); expect(await screen.findByRole("dialog", { name: "Send a reminder" })).toBeTruthy();
    await u.keyboard("{Escape}");
    await u.click(await button("Record payment")); expect(await screen.findByRole("dialog", { name: "Record a payment" })).toBeTruthy();
  });
  it("shows a receptionist the work but no totals", async () => {
    await show(desk, <Today />);
    expect(await screen.findByText("Totals are for the owner and manager.")).toBeTruthy();
    for (const t of [/Fees collected/, "Tonight's summary", "Audit trail", "Getting started", /expected this month/]) expect(screen.queryByText(t)).toBeNull();
    expect(screen.getByText("Needs a nudge")).toBeTruthy();
  });
});

describe("import page", () => {
  it("takes the messy sample to saved members: columns, plans, problems, consent, then undo", async () => {
    g = await newGym("Import Screen Gym");
    const u = await show(g.owner, <ImportPage />);
    await u.click(await button("Try a messy sample"));
    expect(await screen.findByText("6 ready to import")).toBeTruthy();
    expect((screen.getByLabelText("WhatsApp or phone") as HTMLSelectElement).selectedOptions[0].textContent).toBe("Mobile No");
    expect((screen.getByLabelText("Plan for Monthly") as HTMLSelectElement).value).toBe(g.planId);
    expect((screen.getByLabelText("Price for Ladies") as HTMLInputElement).value).toBe("4500");
    // two problems: a short number, and the same person twice
    expect(screen.getByText(/Phone number isn't a Pakistani mobile/)).toBeTruthy(); expect(screen.getByText(/Same name and phone as row 2/)).toBeTruthy();
    expect((await button("Import 6 members") as HTMLButtonElement).disabled).toBe(true);
    await u.click(await button("Fix row 6"));
    const phone = screen.getAllByLabelText(/WhatsApp or phone/).at(-1)!;
    await u.clear(phone); await u.type(phone, "0300 0000105"); await u.click(await button("Use this"));
    await u.click(await button("Leave out that row"));
    expect(await screen.findByText(/Everything checks out. 1 left out./)).toBeTruthy();
    expect(screen.getByText("Answer the WhatsApp question first.")).toBeTruthy();
    await u.click(screen.getByRole("radio", { name: /^Yes, they gave us/ }));
    await u.click(await button("Import 7 members"));
    expect(await screen.findByText("7 members imported")).toBeTruthy();
    const all = await sql()`select name, opt_in from gymdost.members where gym_id = ${g.gymId} order by code`;
    expect(all).toHaveLength(7); expect(all.map((m) => m.name)).toContain("نمونہ ممبر"); expect(all.every((m) => m.opt_in)).toBe(true);

    await u.click(await button("Back to import"));
    await u.click(await button("Undo"));
    await u.click(await button("Remove 7 members"));
    await waitFor(async () => expect(await sql()`select 1 from gymdost.members where gym_id = ${g.gymId}`).toHaveLength(0));
  });
  it("asks about dates it can't be sure of and sends the answer", async () => {
    g = await newGym("Date Screen Gym");
    const u = await show(g.owner, <ImportPage />);
    await u.upload(await screen.findByLabelText("Member list file"), new File(["Name;Phone;Due date\nAli;03000000001;03/01/2027\n"], "list.csv", { type: "text/csv" }));
    await u.click(await button("Month first: 1 March 2027"));
    await waitFor(() => expect(screen.queryByText("How are dates written in this file?")).toBeNull());
    await u.click(screen.getByRole("radio", { name: /^Not yet/ }));
    await u.click(await button("Import 1 member"));
    expect(await screen.findByText("1 member imported")).toBeTruthy();
    expect((await sql()`select due_date::text as due, opt_in from gymdost.members where gym_id = ${g.gymId}`)[0]).toMatchObject({ due: "2027-03-01", opt_in: false });
  });
  it("turns away Excel files and empty ones with a useful sentence", async () => {
    await show(g.owner, <ImportPage />);
    const u = userEvent.setup({ applyAccept: false }), input = await screen.findByLabelText("Member list file");
    await u.upload(input, new File(["x"], "members.xlsx")); expect((await screen.findByRole("alert")).textContent).toMatch(/Save it as CSV first/);
    await u.upload(input, new File(["\n,,\n"], "members.csv")); await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/no members we can read/));
  });
});
