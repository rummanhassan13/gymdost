// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InboxPage from "@/app/app/inbox/page";
import { DeadEnd } from "@/app/p/[code]/DeadEnd";
import { FeeScreen } from "@/app/p/[code]/FeeScreen";
import { SessionProvider } from "@/components/session";
import { Toaster } from "@/components/ui";
import type { FeePage, InboxItem, InboxMember } from "@/lib/inbox";
import { useToasts } from "@/lib/toast";
import type { Me } from "@/lib/types";

const me = (o: Partial<Me> = {}): Me => ({
  user: { id: "u", name: "Front Desk", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, role: "receptionist", staffId: "s", today: "2026-12-22", gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 1, pendingApprovals: 0, toSend: 0,
  gym: { id: "g", slug: "iron", name: "Iron House", area: "", city: "", timezone: "Asia/Karachi", ownerPhone: null, raastId: "03001112233", accountTitle: "Iron House", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" }, ...o,
});
const member = (o: Partial<InboxMember> = {}): InboxMember => ({ id: "11111111-1111-4111-8111-111111111111", name: "Bilal Ahmed", code: 1001, planName: "Monthly", months: 1, price: 5000, credit: 0, due: 5000, dueDate: "2026-12-22", anchorDay: 22, status: "due_today", lang: "ur", optIn: true, archived: false, ...o });
const inboxItem = (o: Partial<InboxItem> = {}): InboxItem => ({
  id: "i1", fileId: "f1", via: "link", fromName: "Bilal Ahmed", fromPhone: "+923451230987", note: "", receivedAt: "2026-12-22T06:00:00.000Z", readStatus: "done", readBy: "text", method: "wallet", amount: 5000, paidOn: "2026-12-22T05:42:00.000Z", txnId: "031245778901",
  senderName: "BILAL AHMED", toAccount: "IRON HOUSE", confidence: 0.95, edited: false, member: member(), matchReason: "Sent from this member's own payment link.", flags: [], usedFor: null, suggestions: [], status: "pending", payment: null, rejectReason: null, resolvedName: null, resolvedAt: null, ...o,
});

type Handler = (body: any) => [number, unknown] | unknown;
let routes: Record<string, Handler>, calls: { method: string; path: string; body: any }[];
beforeEach(() => {
  calls = [];
  routes = { "GET /api/me": () => me() };
  useToasts.setState({ items: [] });
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const h = routes[`${method} ${path}`];
    const r = h ? h(body) : [404, { error: { code: "not_found", message: `no ${method} ${path}` } }];
    const [status, json] = Array.isArray(r) && typeof r[0] === "number" ? r : [200, r];
    return new Response(JSON.stringify(json), { status: status as number });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);
const file = (name = "r.jpg", type = "image/jpeg", size = 10) => new File([new Uint8Array(size)], name, { type });

const show = (who = me()) => { routes["GET /api/me"] = () => who; return render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><SessionProvider initial={who}><InboxPage /></SessionProvider><Toaster /></SWRConfig>); };
const inbox = (items: InboxItem[]) => { routes["GET /api/inbox"] = () => ({ items, pending: items.length, next: null }); };

describe("payment inbox", () => {
  it("says when it is loading, empty or couldn't load, and tries again", async () => {
    routes["GET /api/inbox"] = () => [500, { error: { code: "server_error", message: "Something went wrong on our side." } }];
    show();
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(await screen.findByText("The inbox couldn't be loaded")).toBeTruthy();
    inbox([]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No screenshots waiting")).toBeTruthy();
  });
  it("shows the real picture and the warning about fakes, and confirms in one tap with what was on screen", async () => {
    inbox([inboxItem()]);
    routes["POST /api/inbox/i1/confirm"] = () => ({ receiptNo: 12, renewed: true, dueDate: "2027-01-22", short: 0, messageId: "m" });
    show();
    expect(((await screen.findByAltText("Receipt picture from Bilal Ahmed")) as HTMLImageElement).src).toContain("/api/files/f1");
    expect(screen.getByText(/Check the money has arrived in your account before confirming: a screenshot can be faked/)).toBeTruthy();
    expect(screen.getByText(/Confirming renews Bilal until 22 January/)).toBeTruthy();
    const b = screen.getByRole("button", { name: "Confirm PKR 5,000" });
    await userEvent.dblClick(b);
    expect(await screen.findByText("PKR 5,000 recorded for Bilal Ahmed, receipt 12")).toBeTruthy();
    expect(sent("POST", "/api/inbox/i1/confirm").map((c) => c.body)).toEqual([{ memberId: member().id, amount: 5000, method: "wallet", txnId: "031245778901", paidOn: "2026-12-22T05:42:00.000Z", seen: [] }]);
  });
  it("blocks a used transaction ID and says whose it was", async () => {
    inbox([inboxItem({ flags: ["used", "same_image"], usedFor: "Sana Iqbal, receipt 9" })]);
    show();
    expect(await screen.findByText(/Used for Sana Iqbal, receipt 9/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Confirm PKR 5,000" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/already used\.$/)).toBeTruthy();
  });
  it("saves a corrected amount when leaving the box, and explains a part payment", async () => {
    let now = inboxItem({ amount: 500, flags: ["short"] });
    routes["GET /api/inbox"] = () => ({ items: [now], pending: 1, next: null });
    routes["PATCH /api/inbox/i1"] = (b) => (now = inboxItem({ ...b, edited: true, readBy: "hand", flags: ["short"] }));
    show();
    const box = await screen.findByLabelText("Amount (PKR)");
    await userEvent.clear(box);
    await userEvent.type(box, "3,000x");
    expect((box as HTMLInputElement).value).toBe("3000");
    await userEvent.tab();
    await waitFor(() => expect(sent("PATCH", "/api/inbox/i1").map((c) => c.body)).toEqual([{ amount: 3000 }]));
    expect(await screen.findByText("Typed in by staff")).toBeTruthy();
    expect(screen.getByText(/keeps PKR 3,000 as part payment. PKR 2,000 is still due/)).toBeTruthy();
    expect(screen.queryByText(/as the full fee/)).toBeNull(); // not for reception
  });
  it("lets a manager accept less, with a reason", async () => {
    inbox([inboxItem({ amount: 4500, flags: ["short"] })]);
    routes["POST /api/inbox/i1/confirm"] = () => ({ receiptNo: 1, renewed: true, dueDate: "2027-01-22", short: 0, messageId: null });
    show(me({ role: "manager" }));
    await userEvent.click(await screen.findByLabelText("Accept PKR 4,500 as the full fee"));
    expect((screen.getByRole("button", { name: "Confirm PKR 4,500" }) as HTMLButtonElement).disabled).toBe(true); // not without a reason
    await userEvent.type(screen.getByLabelText("Reason for accepting less"), "Student");
    await userEvent.click(screen.getByRole("button", { name: "Confirm PKR 4,500" }));
    await waitFor(() => expect(sent("POST", "/api/inbox/i1/confirm")[0]?.body).toMatchObject({ acceptShort: true, acceptReason: "Student", seen: ["short"] }));
  });
  it("shows a warning that appeared meanwhile, and goes ahead only on a second tap", async () => {
    inbox([inboxItem()]);
    let n = 0;
    routes["POST /api/inbox/i1/confirm"] = () => (n++ ? { receiptNo: 1, renewed: true, dueDate: "2027-01-22", short: 0, messageId: null } : [409, { error: { code: "new_warning", message: "Check this first: id sent more than once.", data: { flags: ["sent_before"] } } }]);
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Confirm PKR 5,000" }));
    expect(await screen.findByText("ID sent more than once")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Confirm PKR 5,000" }));
    await waitFor(() => expect(sent("POST", "/api/inbox/i1/confirm").at(-1)!.body.seen).toEqual(["sent_before"]));
  });
  it("offers likely people when nobody matched, and can't confirm before one is chosen", async () => {
    let now = inboxItem({ member: null, matchReason: null, flags: ["unknown_sender"], suggestions: [{ id: member().id, name: "Bilal Ahmed", due: 5000, reason: "Similar name" }] });
    routes["GET /api/inbox"] = () => ({ items: [now], pending: 1, next: null });
    routes["PATCH /api/inbox/i1"] = () => (now = inboxItem());
    show();
    expect(await screen.findByText("Pick the member first.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Confirm PKR 5,000" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Choose" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Confirm PKR 5,000" }) as HTMLButtonElement).disabled).toBe(false));
    expect(sent("PATCH", "/api/inbox/i1")[0].body).toEqual({ memberId: member().id });
  });
  it("rejects only with a reason", async () => {
    inbox([inboxItem()]);
    routes["POST /api/inbox/i1/reject"] = () => ({ ok: true });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const box = screen.getByRole("dialog");
    expect((within(box).getByRole("button", { name: "Reject screenshot" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(within(box).getByRole("button", { name: "The money hasn't arrived" }));
    await userEvent.click(within(box).getByRole("button", { name: "Reject screenshot" }));
    await waitFor(() => expect(sent("POST", "/api/inbox/i1/reject")[0]?.body).toEqual({ reason: "The money hasn't arrived" }));
  });
  it("adds pictures by choosing, dropping and pasting, and refuses other files", async () => {
    inbox([]);
    routes["POST /api/inbox"] = () => ({ id: "i1", repeat: false });
    show();
    await screen.findByText("No screenshots waiting");
    await userEvent.upload(screen.getByLabelText("Add a screenshot"), file());
    await waitFor(() => expect(sent("POST", "/api/inbox")).toHaveLength(1));
    expect((sent("POST", "/api/inbox")[0].body as FormData).get("file")).toBeInstanceOf(File);
    fireEvent.drop(screen.getByTestId("inbox"), { dataTransfer: { files: [file("a.png", "image/png"), file("b.png", "image/png")], types: ["Files"] } });
    await waitFor(() => expect(sent("POST", "/api/inbox")).toHaveLength(3));
    fireEvent.paste(window, { clipboardData: { files: [file("p.png", "image/png")] } });
    await waitFor(() => expect(sent("POST", "/api/inbox")).toHaveLength(4));
    fireEvent.drop(screen.getByTestId("inbox"), { dataTransfer: { files: [file("x.pdf", "application/pdf")], types: ["Files"] } });
    expect(await screen.findByText("Choose a picture: JPG, PNG or WebP.")).toBeTruthy();
    expect(sent("POST", "/api/inbox")).toHaveLength(4);
  });
  it.each([["support", me({ role: "support" })], ["a gym whose plan ended", me({ role: "owner", locked: "ended" })]])("is read-only for %s", async (_n, who) => {
    inbox([inboxItem()]);
    show(who);
    expect(await screen.findByText("You can look at this but not confirm it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Confirm|Reject|Add a screenshot|Pick someone/ })).toBeNull();
    expect(screen.queryByLabelText("Amount (PKR)")).toBeNull();
  });
  it("keeps the history, with who did what, and can put a rejected one back", async () => {
    inbox([]);
    routes["GET /api/inbox?status=done"] = () => ({ pending: 0, next: null, items: [
      inboxItem({ id: "d1", status: "rejected", rejectReason: "Not ours", resolvedName: "Ayesha", resolvedAt: "2026-12-22T07:00:00.000Z" }), inboxItem({ id: "d2", status: "confirmed", payment: { receiptNo: 4, amount: 5000, reversed: false }, resolvedName: "Ayesha", resolvedAt: "2026-12-22T06:30:00.000Z" }),
    ] });
    routes["POST /api/inbox/d1/reopen"] = () => ({ ok: true });
    show();
    await userEvent.click(await screen.findByRole("tab", { name: "Done" }));
    expect(await screen.findByText(/Rejected by Ayesha: Not ours/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Put back/ }));
    await waitFor(() => expect(sent("POST", "/api/inbox/d1/reopen")).toHaveLength(1));
    await userEvent.click(within(screen.getByRole("list", { name: "Screenshots" })).getAllByRole("button")[1]);
    expect(await screen.findByText(/Confirmed by Ayesha, receipt 4/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Put back/ })).toBeNull();
  });
  it("says it is reading, and that the picture couldn't be loaded", async () => {
    inbox([inboxItem({ readStatus: "reading", readBy: null, amount: null, txnId: null, method: null, paidOn: null, confidence: null })]);
    show();
    expect(await screen.findByText(/Reading the picture/)).toBeTruthy();
    fireEvent.error(screen.getByAltText(/Receipt picture/));
    expect(screen.getByText("The picture couldn't be loaded.")).toBeTruthy();
  });
});

describe("the member's fee screen", () => {
  const page = (o: Partial<FeePage> = {}): FeePage => ({ gym: "Iron House", firstName: "Bilal", lang: "en", due: 5000, dueDate: "2026-12-22", state: "today", raastId: "03001112233", accountTitle: "Iron House Fitness", open: true, sent: [], ...o });
  const open = (o: Partial<FeePage> = {}) => { routes["GET /api/pay/CODE"] = () => page(o); return render(<SWRConfig value={{ provider: () => new Map() }}><FeeScreen code="CODE" initial={page(o)} /></SWRConfig>); };

  it.each([
    ["en", "Fee due", "Upload the receipt screenshot", "ltr"], ["roman", "Baqi fees", "Receipt ka screenshot upload karein", "ltr"], ["ur", "واجب فیس", "رسید کا اسکرین شاٹ اپ لوڈ کریں", "rtl"],
  ] as const)("speaks %s in the right direction", (lang, due, choose, dir) => {
    open({ lang });
    expect(screen.getByText(due)).toBeTruthy();
    expect(screen.getByRole("button", { name: choose })).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("dir")).toBe(dir);
    expect(screen.getByText("PKR 5,000")).toBeTruthy();
    expect(screen.getByText("03001112233").getAttribute("dir")).toBe("ltr");
  });
  it.each([["late", "Was due on"], ["today", "Due today"], ["soon", "Due on"], ["paid", "Nothing to pay right now"]] as const)("shows %s", (state, text) => { open({ state }); expect(screen.getByText(new RegExp(text))).toBeTruthy(); });
  it("copies the Raast ID, also in browsers that don't allow the new way", async () => {
    const user = userEvent.setup();
    open();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(write).toHaveBeenCalledWith("03001112233");
    expect(await screen.findByText("Copied")).toBeTruthy();
    cleanup();
    write.mockRejectedValue(new Error("not allowed"));
    const old = vi.fn(() => true);
    (document as any).execCommand = old;
    open();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(old).toHaveBeenCalledWith("copy");
  });
  it("uploads and shows what happened to each one, with the reason in the member's language", async () => {
    open({ lang: "roman", sent: [{ at: "2026-12-21T05:00:00.000Z", status: "rejected", reason: "The money hasn't arrived" }, { at: "2026-12-20T05:00:00.000Z", status: "rejected", reason: "Kal aa ke milein" }, { at: "2026-12-19T05:00:00.000Z", status: "confirmed", reason: null }] });
    expect(screen.getByText("Paise abhi gym ko nahi mile.")).toBeTruthy();
    expect(screen.getByText("Kal aa ke milein")).toBeTruthy(); // the staff's own words stay as they are
    expect(screen.getByText("Confirm ho gaya")).toBeTruthy();
    routes["POST /api/pay/CODE"] = () => ({ repeat: false, page: page({ lang: "roman", sent: [{ at: "2026-12-22T05:00:00.000Z", status: "received", reason: null }] }) });
    await userEvent.upload(screen.getByLabelText("Receipt ka screenshot upload karein", { selector: "input" }), file());
    expect(await screen.findByText(/screenshot mil gaya/)).toBeTruthy();
    expect(screen.getByText("Mil gaya")).toBeTruthy();
  });
  it.each([[415, "heic", /photo type can't be opened/], [429, "too_many_waiting", /still checking/], [429, "rate_limited", /Too many tries/], [413, "error", /too large/], [500, "server_error", /didn't go through/], [404, "bad_link", /doesn't work any more/]])("explains a refusal (%s %s)", async (status, code, text) => {
    open();
    routes["POST /api/pay/CODE"] = () => [status, { error: { code, message: "internal words" } }];
    await userEvent.upload(screen.getByLabelText("Upload the receipt screenshot", { selector: "input" }), file());
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    expect((screen.getByRole("button", { name: "Upload the receipt screenshot" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("doesn't even send a picture that is too large to accept", async () => {
    open();
    await userEvent.upload(screen.getByLabelText("Upload the receipt screenshot", { selector: "input" }), file("big.jpg", "image/jpeg", 5_000_000)); // jsdom can't shrink it
    expect((await screen.findByRole("alert")).textContent).toMatch(/too large/);
    expect(sent("POST", "/api/pay/CODE")).toHaveLength(0);
  });
  it("works for gyms with no Raast ID, gyms that are closed, and dead links", () => {
    open({ raastId: "", open: false });
    expect(screen.getByText(/Ask the gym's desk which account/)).toBeTruthy();
    expect(screen.getByText(/can't take screenshots here/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Upload|Copy/ })).toBeNull();
    cleanup();
    render(<DeadEnd />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    expect(screen.getByText(/اپنے جم سے/)).toBeTruthy();
  });
});
