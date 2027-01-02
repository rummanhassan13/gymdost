// @vitest-environment jsdom
import { act as settle, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WhatsAppPage from "../src/app/app/whatsapp/page";
import { ReminderModal, SendNext } from "../src/components/messages";
import { SessionProvider } from "../src/components/session";
import type { SendItem } from "../src/lib/messages";
import { TEMPLATES, waUrl } from "../src/lib/templates";
import type { Lang, Me, TemplateKey } from "../src/lib/types";

const me: Me = {
  user: { id: "u", name: "Sana", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, role: "owner", staffId: "s", today: "2026-12-22", gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 2,
  gym: { id: "g", slug: "g", name: "Test Gym", area: "", city: "", timezone: "Asia/Karachi", ownerPhone: "+923000000001", raastId: "03000000000", accountTitle: "Test", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" },
};
const item = (id: string, name: string, x: Partial<SendItem> = {}): SendItem => {
  const body = x.body ?? `Hi ${name}\nPay 5,000`, phone = "+923000000002";
  return { id, memberId: `m-${id}`, memberName: name, template: "today", lang: "en", phone, body, url: waUrl(phone, body), rev: `rev-${id}`, automatic: true, createdBy: "Nafaro", createdAt: new Date().toISOString(), takenBy: null, badNumber: false, ...x };
};
const wording = (Object.keys(TEMPLATES) as TemplateKey[]).flatMap((key) => (["en", "roman", "ur"] as Lang[]).map((lang) => ({ key, lang, body: TEMPLATES[key][lang], custom: false })));

type Reply = { status?: number; body?: unknown };
let calls: { method: string; path: string; body: any; keepalive?: boolean }[] = [];
let answer: (c: { method: string; path: string; body: any }) => Reply | undefined;
const standard: Record<string, unknown> = {
  "/api/me": me, "/api/templates": wording, "/api/messages/counts": { toSend: 2, openedToday: 1, openedMonth: 5, failedMonth: 0 },
  "/api/messages/reach": { agreed: 4, notAgreed: [{ id: "n1", name: "Not Agreed", phone: "+923000000003" }], noPhone: [] },
  "/api/messages?view=todo": { items: [item("1", "Ali"), item("2", "Hina", { takenBy: "Bilal" })], summary: null },
};
beforeEach(() => {
  calls = []; answer = () => undefined;
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    const c = { method: init.method ?? "GET", path, body: init.body ? JSON.parse(init.body as string) : undefined, keepalive: init.keepalive };
    calls.push(c);
    const r = answer(c) ?? { body: standard[path] ?? (path.includes("view=history") ? { items: [], next: null } : {}) };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  }));
  // jsdom can't follow links; note them instead
  document.addEventListener("click", stop);
});
let followed: string[] = [];
const stop = (e: Event) => { const a = (e.target as HTMLElement).closest?.("a[target=_blank]"); if (a) { if (!e.defaultPrevented) followed.push(a.getAttribute("href")!); e.preventDefault(); } };
afterEach(() => { cleanup(); document.removeEventListener("click", stop); followed = []; vi.unstubAllGlobals(); });

const show = (ui: React.ReactNode, who: Partial<Me> = {}) => {
  const mine = { ...me, ...who };
  const was = answer; answer = (c) => (c.path === "/api/me" ? { body: mine } : was(c));
  return render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><SessionProvider initial={mine}>{ui}</SessionProvider></SWRConfig>);
};
const posts = (path: string) => calls.filter((c) => c.method !== "GET" && c.path.startsWith(path));

describe("going through the list", () => {
  it("opens WhatsApp from a real link, marks it, moves on, and can say 'not on WhatsApp' afterwards", async () => {
    const queue = [item("1", "Ali"), item("2", "علی", { lang: "ur", body: "سلام\nشکریہ" })];
    answer = (c) => {
      if (c.path === "/api/messages/next") return { body: { item: queue[0] ?? null, left: queue.length } };
      if (c.body?.action === "open") queue.shift();
      return undefined;
    };
    show(<SendNext />);
    fireEvent.click(await screen.findByRole("button", { name: "Start sending" }));
    const link = await screen.findByRole("link", { name: "Open WhatsApp" });
    expect(link).toHaveProperty("target", "_blank");
    expect(link.getAttribute("href")).toBe("https://wa.me/923000000002?text=Hi%20Ali%0APay%205%2C000");
    fireEvent.click(link); fireEvent.click(link); // an impatient double tap
    await screen.findByText("علی");
    expect(followed).toHaveLength(1);
    expect(posts("/api/messages/1")).toEqual([{ method: "POST", path: "/api/messages/1", body: { action: "open", shown: "rev-1" }, keepalive: true }]);
    expect(screen.getByText(/Ali: opened in WhatsApp/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href")).toContain(encodeURIComponent("سلام\nشکریہ"));
    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Not on WhatsApp" }));
    await screen.findByText(/Ali: marked as not on WhatsApp/);
    expect(posts("/api/messages/1").at(-1)!.body).toEqual({ action: "failed" });
    fireEvent.click(screen.getByRole("link", { name: "Open WhatsApp" }));
    await screen.findByText("That was the last one");
    expect(screen.getByText("You opened 1 message.")).toBeTruthy();
  });
  it("shows a clear warning and the new text when the fee changed, and moves on when the member just paid", async () => {
    let n = 0;
    answer = (c) => {
      if (c.path === "/api/messages/next") return { body: { item: n < 2 ? item("1", "Ali") : item("3", "Omar"), left: 1 } };
      if (c.body?.action !== "open") return;
      return ++n === 1 ? { status: 409, body: { error: { code: "changed", message: "Don't press send yet.", data: item("1", "Ali", { body: "Pay 6,000", rev: "new" }) } } }
        : { status: 409, body: { error: { code: "gone", message: "Don't send this one. Ali: paid." } } };
    };
    show(<SendNext />);
    fireEvent.click(await screen.findByRole("button", { name: "Start sending" }));
    fireEvent.click(await screen.findByRole("link", { name: "Open WhatsApp" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Don't press send yet/);
    expect(screen.getByText("Pay 6,000")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Open WhatsApp" }));
    await screen.findByText("Omar");
    expect(screen.getByRole("alert").textContent).toMatch(/Don't send this one/);
    expect(posts("/api/messages/1").map((c) => c.body.shown)).toEqual(["rev-1", "new"]);
  });
  it("keeps the message when the internet drops, and lets the person mark it afterwards", async () => {
    let offline = true;
    answer = (c) => {
      if (c.path === "/api/messages/next") return { body: { item: offline ? item("1", "Ali") : null, left: offline ? 1 : 0 } };
      if (c.body?.action === "open" && offline) throw new TypeError("offline");
    };
    show(<SendNext />);
    fireEvent.click(await screen.findByRole("button", { name: "Start sending" }));
    fireEvent.click(await screen.findByRole("link", { name: "Open WhatsApp" }));
    const again = await screen.findByRole("button", { name: /I sent it/ });
    expect(screen.getByRole("alert").textContent).toMatch(/No connection/);
    offline = false;
    fireEvent.click(again);
    await screen.findByText("That was the last one");
  });
  it("lets go of the message when closed, and checks it again when the person comes back", async () => {
    answer = (c) => (c.path === "/api/messages/next" ? { body: { item: item("1", "Ali"), left: 1 } } : c.body?.action === "claim" ? { body: { item: item("1", "Ali", { body: "Fresh text" }), left: 1 } } : undefined);
    show(<SendNext />);
    fireEvent.click(await screen.findByRole("button", { name: "Start sending" }));
    await screen.findByRole("link", { name: "Open WhatsApp" });
    await settle(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await screen.findByText("Fresh text");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(posts("/api/messages/1").at(-1)!.body).toEqual({ action: "release" }));
  });
});

describe("reminding members", () => {
  const preview = (n: number, skipped: unknown[] = []) => ({ items: Array.from({ length: n }, (_, i) => ({ memberId: `m${i}`, name: `Member ${i}`, template: "overdue", lang: i ? "ur" : "en", body: `Text ${i}`, url: waUrl("+923000000002", `Text ${i}`), rev: `r${i}`, lastReminderAt: null })), skipped });
  it("previews many, says who is left out, and adds them", async () => {
    const close = vi.fn();
    answer = (c) => (c.path.endsWith("/preview") ? { body: preview(2, [{ memberId: "x", name: "Zed", reason: "not_agreed" }, { memberId: "y", name: "Yan", reason: "not_agreed" }, { memberId: "z", name: "Ice", reason: "frozen" }]) } : c.path.endsWith("/remind") ? { body: { added: 2, already: 0, skipped: 3, ids: [] } } : undefined);
    show(<ReminderModal open onClose={close} memberIds={["m0", "m1", "x", "y", "z"]} />);
    await screen.findByText("Text 0");
    expect(screen.getByText("3 members left out")).toBeTruthy();
    expect(screen.getByText("2 haven't agreed to WhatsApp messages")).toBeTruthy();
    expect(screen.getByText("Ice is frozen")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next member" }));
    expect(screen.getByText("Text 1").getAttribute("dir")).toBe("rtl");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "overdue" } });
    await screen.findByText("Text 0");
    expect(posts("/api/messages/preview").map((c) => c.body.template)).toEqual([null, "overdue"]);
    fireEvent.click(screen.getByRole("button", { name: "Add 2 to the list" }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(posts("/api/messages/remind")[0].body).toEqual({ memberIds: ["m0", "m1", "x", "y", "z"], template: "overdue" });
  });
  it("opens WhatsApp straight away for one member", async () => {
    const close = vi.fn();
    answer = (c) => (c.path.endsWith("/preview") ? { body: preview(1) } : undefined);
    show(<ReminderModal open onClose={close} memberIds={["m0"]} />);
    fireEvent.click(await screen.findByRole("link", { name: "Open WhatsApp" }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(followed).toEqual(["https://wa.me/923000000002?text=Text%200"]);
    expect(posts("/api/messages/remind")[0].body).toEqual({ memberId: "m0", template: "overdue", shown: "r0" });
  });
  it("offers nothing to send for a member who hasn't agreed", async () => {
    answer = (c) => (c.path.endsWith("/preview") ? { body: preview(0, [{ memberId: "x", name: "Zed", reason: "not_agreed" }]) } : undefined);
    show(<ReminderModal open onClose={() => {}} memberIds={["x"]} />);
    await screen.findByText("Zed hasn't agreed to WhatsApp messages");
    expect(screen.queryByRole("link", { name: "Open WhatsApp" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add/ })).toBeNull();
  });
});

describe("the WhatsApp page", () => {
  it("shows the list, the schedule and the wording, and saves an owner's changes", async () => {
    show(<WhatsAppPage />);
    await screen.findByRole("button", { name: "Send to Ali" });
    expect(screen.getByText("Bilal is sending this")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send to Hina" })).toHaveProperty("disabled", true);
    await screen.findByText("Not Agreed");
    fireEvent.change(screen.getByLabelText("First reminder"), { target: { value: "5" } });
    await waitFor(() => expect(posts("/api/gym")[0]?.body).toEqual({ remindDaysBefore: 5 }));
    const box = (await screen.findByLabelText(/^Text/)) as HTMLTextAreaElement;
    expect(box.value).toBe(TEMPLATES.before.roman);
    fireEvent.change(box, { target: { value: "Hi {nme} {amount}" } });
    expect(screen.getByText(/\{nme\} can't be filled in/)).toBeTruthy();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(box, { target: { value: "Hi {name}, PKR {amount}. {raast}" } });
    expect(screen.getByText("Hi Ali, PKR 5,000. 03000000000")).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(posts("/api/templates")[0]?.body).toEqual({ key: "before", lang: "roman", body: "Hi {name}, PKR {amount}. {raast}" }));
    expect(document.body.textContent).not.toMatch(/automatic(ally)?|Meta/i);
  });
  it("lets a receptionist send but not change wording or schedule", async () => {
    show(<WhatsAppPage />, { role: "receptionist" });
    await screen.findByRole("button", { name: "Send to Ali" });
    expect(screen.getByLabelText("First reminder")).toHaveProperty("disabled", true);
    expect(await screen.findByLabelText(/^Text/)).toHaveProperty("readOnly", true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Evening summary" })).toBeNull();
  });
  it("a support visit can look only", async () => {
    show(<WhatsAppPage />, { role: "support" });
    await screen.findByText("Ali");
    expect(screen.queryByRole("button", { name: /^Send to|Start sending|^Skip/ })).toBeNull();
  });
  it("shows the summary card to the owner and explains an error with a way to retry", async () => {
    let broken = true;
    answer = (c) => (c.path.includes("view=todo") ? (broken ? { status: 500, body: { error: { code: "server_error", message: "Something went wrong on our side." } } } : { body: { items: [], summary: item("s", "x", { memberName: null, memberId: null, template: "summary", body: "Collected: PKR 1" }) } }) : undefined);
    show(<WhatsAppPage />);
    await screen.findByText("Something went wrong on our side.");
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Collected: PKR 1");
    expect(screen.getByRole("button", { name: /Send to my phone/ })).toBeTruthy();
    expect(screen.getByText("Everything is sent")).toBeTruthy();
  });
  it("lists the history with who did it, and undoes a recent one", async () => {
    const h = (x: object) => ({ id: "h1", memberId: "m", memberName: "Old One", template: "overdue", lang: "en", phone: "+923000000002", body: "Body text", status: "opened", error: null, automatic: true, createdBy: "Nafaro", createdAt: new Date().toISOString(), sentAt: null, actedName: "Sana", actedAt: new Date().toISOString(), ...x });
    answer = (c) => (c.path.includes("view=history") ? { body: { items: [h({}), h({ id: "h2", memberName: "Dropped", status: "skipped", actedName: null, actedAt: null, error: "Paid, or the due date changed" }), h({ id: "h3", memberName: "Nobody Known", lang: "ur", actedName: null, actedAt: null })], next: null } } : undefined);
    show(<WhatsAppPage />);
    await screen.findByText("Opened by Sana");
    expect(screen.getByText("Not sent: paid, or the due date changed")).toBeTruthy();
    expect(screen.getAllByText("Opened")).toHaveLength(2); // the filter, and the row where nobody knows who
    expect(document.body.textContent).not.toMatch(/null|undefined|<\/?bdi>/);
    expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1);
    fireEvent.click(screen.getByText("Old One"));
    expect(screen.getByText("Body text")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(posts("/api/messages/h1")[0]?.body).toEqual({ action: "undo" }));
  });
});
