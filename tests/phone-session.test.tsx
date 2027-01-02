// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "../src/app/app/account/page";
import { describeDevice } from "../src/components/account";
import { signOut } from "../src/components/AppShell";
import { KeepSignedIn } from "../src/components/phone/KeepSignedIn";
import { SessionProvider } from "../src/components/session";
import { Toaster } from "../src/components/ui";
import { api } from "../src/lib/api";
import * as leaving from "../src/lib/leave";
import { useToasts } from "../src/lib/toast";
import type { Me } from "../src/lib/types";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/account", useParams: () => ({}), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
// jsdom can't leave a page: this stands in for the going, and the covering stays real.
const went = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("../src/lib/leave", async (real) => { const m = await real<typeof leaving>(); return { ...m, hasLeft: () => went.to.length > 0, leave: (to: string) => { m.cover(); went.to.push(to); } }; });

let phone = true, installed = false, touch = true;
const is = (q: string) => (q.includes("1023.98px") ? phone : q.includes("standalone") ? installed : q.includes("coarse") ? touch : false);
type Reply = unknown | ((body: any) => unknown);
let routes: Record<string, Reply> = {}, sent: { method: string; path: string; body: any }[] = [], offline = false;
const refused = (status: number, code: string, message = code) => () => Response.json({ error: { code, message } }, { status });

const gym = { id: "g1", slug: "g", name: "Iron Gym", area: "", city: "Lahore", timezone: "Asia/Karachi", ownerPhone: null, raastId: "", accountTitle: "", defaultLang: "roman", graceDays: 3, remindDaysBefore: 3, remindOnDay: true, remindDaysAfter: 2, remindTime: "10:00", autoReminders: true, waMode: "click", dailySummary: true, dailySummaryTime: "22:00" } as const;
const me = (over: Partial<Me> = {}): Me => ({ user: { id: "u1", name: "Muhammad Abdul-Rehman Chaudhry", email: "someone@example.com", phone: "+923001234567", totpEnabled: false, isPlatformAdmin: false }, gym: { ...gym }, role: "owner", staffId: "s1", today: "2027-01-20", gyms: [], waiting: null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0, ...over });
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const UA = { iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0", mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15" };
const devices = [
  { id: "d1", ip: "203.0.113.1", userAgent: UA.iphone, app: true, createdAt: ago(9000), lastSeenAt: ago(0), current: true },
  { id: "d2", ip: "203.0.113.2", userAgent: UA.android, app: true, createdAt: ago(9000), lastSeenAt: ago(180), current: false },
  { id: "d3", ip: "203.0.113.3", userAgent: UA.win, app: false, createdAt: ago(3000), lastSeenAt: ago(2 * 1440), current: false },
];
function show(ui: React.ReactNode, who = me()) {
  routes["GET /api/me"] ??= who;
  return render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><SessionProvider initial={who}>{ui}<Toaster /></SessionProvider></SWRConfig>);
}
beforeEach(() => {
  phone = true; installed = false; touch = true; offline = false; sent = []; went.to = [];
  routes = { "GET /api/account/sessions": devices };
  history.replaceState(null, "", "/app/account");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: is(q), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    if (offline) throw new TypeError("Failed to fetch");
    const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") sent.push({ method, path, body });
    const r = routes[`${method} ${path}`];
    if (r === undefined) return Response.json({ error: { code: "x", message: `No reply for ${method} ${path}` } }, { status: 500 });
    const v = typeof r === "function" ? (r as any)(body) : r;
    return v instanceof Response ? v : Response.json(v);
  }));
});
afterEach(() => { cleanup(); useToasts.setState({ items: [] }); leaving.uncover(); vi.unstubAllGlobals(); });
const covered = () => document.documentElement.style.visibility === "hidden";
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("My account on a phone", () => {
  it("shows who you are and signs out one lost phone, after a look at it", async () => {
    routes["DELETE /api/account/sessions/d2"] = { ok: true };
    show(<AccountPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My account.");
    expect(screen.getByText("Muhammad Abdul-Rehman Chaudhry")).toBeTruthy(); expect(screen.getByText("Owner at Iron Gym")).toBeTruthy();
    expect(screen.getByText("0300 1234567")).toBeTruthy(); expect(screen.getByText("someone@example.com")).toBeTruthy();
    expect(await screen.findByText("Nafaro app · In use now")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /iPhone/ })).toBeNull(); // the one in your hand is signed out with Sign out
    await userEvent.click(button(/Android phone.*Nafaro app · Last used 3 h ago/));
    const d = within(screen.getByRole("dialog", { name: "Android phone" }));
    expect(d.getByText("203.0.113.2")).toBeTruthy();
    expect(sent).toHaveLength(0);
    await userEvent.click(d.getByRole("button", { name: "Sign out this device" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toMatchObject([{ method: "DELETE", path: "/api/account/sessions/d2" }]);
    expect(screen.getByText("Signed out: Nafaro app on Android phone")).toBeTruthy();
  });
  it("signs out all the others after a question", async () => {
    routes["DELETE /api/account/sessions"] = { ok: true };
    show(<AccountPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out the others" }));
    expect(sent).toHaveLength(0);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out the others" }));
    await waitFor(() => expect(sent).toMatchObject([{ method: "DELETE", path: "/api/account/sessions" }]));
  });
  it("changes the password in a sheet; a wrong one is said there and doesn't throw you out", async () => {
    routes["POST /api/account/password"] = refused(401, "bad_login", "Your current password isn't right.");
    show(<AccountPage />);
    await userEvent.click(button(/Change password/));
    const d = within(screen.getByRole("dialog", { name: "Change password" })), go = d.getByRole("button", { name: "Change password" }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await userEvent.type(d.getByLabelText("Current password"), "wrong one 1"); await userEvent.type(d.getByLabelText(/New password/), "strong horse 43");
    await userEvent.click(go);
    expect(await screen.findByText("Your current password isn't right.")).toBeTruthy();
    expect(went.to).toEqual([]); expect(covered()).toBe(false);
    expect((d.getByLabelText("Current password") as HTMLInputElement).value).toBe("wrong one 1");
    routes["POST /api/account/password"] = { ok: true };
    await userEvent.click(go);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent.at(-1)!.body).toEqual({ current: "wrong one 1", next: "strong horse 43" });
  });
  it("sets up 2-step login on the phone that has the authenticator app, and doesn't lose the recovery codes", async () => {
    const uri = "otpauth://totp/Nafaro:x?secret=ABCDEFGH2345&issuer=Nafaro";
    routes["POST /api/account/totp"] = { secret: "ABCDEFGH2345", uri }; routes["PATCH /api/account/totp"] = { recoveryCodes: ["aaaa1111", "bbbb2222"] };
    const user = userEvent.setup(), copied = vi.spyOn(navigator.clipboard, "writeText");
    show(<AccountPage />);
    await user.click(button(/2-step login/));
    await user.type(screen.getByLabelText(/^Password/), "strong horse 42"); await user.click(button("Set up"));
    expect((await screen.findByRole("link", { name: "Open my authenticator app" })).getAttribute("href")).toBe(uri);
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    await user.click(button("Copy the key")); expect(copied).toHaveBeenLastCalledWith("ABCDEFGH2345");
    await user.click(button(/Show the code to scan/)); expect(await screen.findByRole("img", { name: /QR/ })).toBeTruthy();
    await user.type(screen.getByLabelText(/6-digit/), "123456"); await user.click(button("Turn on"));
    expect(await screen.findByText("aaaa1111")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(await screen.findByText("Save your recovery codes first")).toBeTruthy(); expect(screen.getByText("bbbb2222")).toBeTruthy();
    await user.click(button("Copy the codes")); expect(copied.mock.lastCall![0]).toContain("aaaa1111\nbbbb2222");
    await user.click(button("I've saved them")); expect(screen.queryByText("aaaa1111")).toBeNull();
  });
  it("gives a trainer, who has no More screen, the change of gym here", async () => {
    show(<AccountPage />, me({ role: "trainer", gyms: [{ id: "g1", name: "Iron Gym", role: "trainer" }, { id: "g2", name: "Steel Gym", role: "trainer" }] as Me["gyms"] }));
    expect(within(screen.getByLabelText("Gym")).getByRole("option", { name: "Steel Gym" })).toBeTruthy();
    cleanup(); show(<AccountPage />); expect(screen.queryByLabelText("Gym")).toBeNull();
  });
  it("on a computer has the same, with a button for each other device", async () => {
    phone = false; routes["DELETE /api/account/sessions/d3"] = { ok: true };
    show(<AccountPage />);
    expect(await screen.findByText(/^Nafaro app on iPhone/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Sign out (?!the others)./ })).toHaveLength(2);
    await userEvent.click(button("Sign out Edge on Windows computer"));
    await waitFor(() => expect(sent).toMatchObject([{ method: "DELETE", path: "/api/account/sessions/d3" }]));
  });
  it("names devices plainly", () => {
    const n = (userAgent: string | null, app = false) => describeDevice({ userAgent, app }).name;
    expect([n(UA.mac), n(UA.mac, true), n(UA.android), n(UA.android.replace("Mobile ", ""), true), n(null)]).toEqual(["Safari on Mac", "Nafaro app on iPad", "Chrome on Android phone", "Nafaro app on Android tablet", "Browser on an unknown device"]);
  });
});

describe("staying signed in", () => {
  const calls = () => vi.mocked(fetch).mock.calls.map(([p, i]) => `${i?.method ?? "GET"} ${p}`);
  it("is asked for once per opening by the installed app, which then uses its new key", async () => {
    installed = true; routes["POST /api/account/app-session"] = { kept: true }; routes["GET /api/me"] = me();
    const { rerender } = render(<KeepSignedIn />); rerender(<KeepSignedIn />);
    await waitFor(() => expect(calls()).toEqual(["POST /api/account/app-session", "GET /api/me"]));
  });
  it("never by a browser tab, or an app window on a desk computer", async () => {
    render(<KeepSignedIn />); cleanup();
    installed = true; touch = false; render(<KeepSignedIn />);
    await new Promise((r) => setTimeout(r, 20));
    expect(calls()).toEqual([]);
  });
  it("on an iPhone that only says so its own way, and quietly gives up without a connection", async () => {
    vi.stubGlobal("navigator", Object.create(navigator, { standalone: { value: true } })); offline = true;
    render(<KeepSignedIn />);
    await waitFor(() => expect(calls()).toEqual(["POST /api/account/app-session"]));
    expect(went.to).toEqual([]); expect(useToasts.getState().items).toEqual([]);
  });
});

describe("leaving the private screens", () => {
  it("signing out hides the screen and goes to the sign-in page, once the server has done it", async () => {
    routes["POST /api/auth/logout"] = { ok: true };
    await signOut();
    expect(went.to).toEqual(["/login"]); expect(covered()).toBe(true);
  });
  it("without a connection, or when the server fails, it says you are still signed in and stays", async () => {
    show(<p>private</p>); offline = true;
    await signOut();
    expect(await screen.findByText("You're still signed in")).toBeTruthy(); expect(screen.getByText(/needs an internet connection/)).toBeTruthy();
    expect(went.to).toEqual([]); expect(covered()).toBe(false);
    offline = false; routes["POST /api/auth/logout"] = refused(500, "server_error");
    await signOut(); expect(went.to).toEqual([]);
  });
  it("a session ended elsewhere leaves at once and comes back to the same screen after signing in", async () => {
    routes["GET /api/members"] = refused(401, "signed_out");
    await expect(api.get("/api/members")).rejects.toMatchObject({ status: 401 });
    expect(went.to).toEqual(["/login?next=%2Fapp%2Faccount"]); expect(covered()).toBe(true);
  });
  it("Back to a page from the browser's memory stays covered until the server has answered", async () => {
    show(<p>private</p>);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const back = () => dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false })); expect(covered()).toBe(false);
    back(); expect(covered()).toBe(true); // still signed in: shown again after the answer
    await waitFor(() => expect(covered()).toBe(false));
    routes["GET /api/me"] = me({ user: { ...me().user, id: "u2" } }); // someone else has signed in here since
    back(); await waitFor(() => expect(went.to).toEqual(["/app"])); expect(covered()).toBe(true);
  });
  it("after signing out, Back shows nothing", async () => {
    routes["GET /api/me"] = me();
    show(<p>private</p>);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const back = () => dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    routes["GET /api/me"] = refused(401, "signed_out");
    back(); expect(covered()).toBe(true);
    await waitFor(() => expect(went.to[0]).toMatch(/^\/login/)); expect(covered()).toBe(true);
  });
  it("someone switched off, or another person signing in on this phone, takes the screen away", async () => {
    routes["GET /api/me"] = me({ gym: null, role: null });
    show(<p>private</p>, me());
    await waitFor(() => expect(went.to).toEqual(["/no-gym"])); expect(screen.queryByText("private")).toBeNull();
    cleanup(); went.to = []; routes["GET /api/me"] = me({ user: { ...me().user, id: "u2" } });
    show(<p>private</p>, me());
    await waitFor(() => expect(went.to).toEqual(["/app"])); expect(screen.queryByText("private")).toBeNull();
  });
});
