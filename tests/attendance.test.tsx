// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mutate, SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendancePage from "../src/app/app/attendance/page";
import { Entrance } from "../src/components/Entrance";
import { SessionProvider } from "../src/components/session";
import type { AttendanceDay, DoorDevice, EntranceResult } from "../src/lib/door";
import type { Me, Role } from "../src/lib/types";

// The member and payment windows belong to other parts; here we only check that they open for the right person.
vi.mock("../src/components/gym", () => ({
  MemberDrawer: ({ memberId, onClose }: { memberId: string | null; onClose: () => void }) => (memberId ? <div role="dialog">{memberId}<button aria-label="Close" onClick={onClose} /></div> : null),
  MemberPicker: ({ onPick }: { onPick: (m: { id: string }) => void }) => <button onClick={() => onPick({ id: "m9" })}>Pick somebody</button>,
}));
vi.mock("../src/components/payments", () => ({ RecordPaymentModal: ({ memberId }: { memberId?: string }) => <div role="dialog">pay {memberId}</div> }));

const me = (role: Role | "support", locked: string | null = null) => ({ user: { id: "u", name: "U", email: null, phone: null, totpEnabled: false, isPlatformAdmin: false }, gym: { id: "g", slug: "g", name: "Gym", timezone: "Asia/Karachi", graceDays: 3 }, role, staffId: "s", today: "2026-12-22", gyms: [], subscription: null, locked, pendingInbox: 0, pendingApprovals: 0, toSend: 0 }) as unknown as Me;
const day: AttendanceDay = { date: "2026-12-22", more: false, counts: { people: 1, allowed: 1, blocked: 1, unknown: 1, hours: Array.from({ length: 24 }, (_, h) => (h === 18 ? 1 : 0)) }, items: [
  { id: "3", at: "2026-12-22T13:30:00Z", method: "fingerprint", result: "unknown", reason: null, letIn: null, code: "77", memberId: null, memberName: null, memberCode: null, deviceName: "Main door" },
  { id: "2", at: "2026-12-22T13:20:00Z", method: "fingerprint", result: "blocked", reason: "Fee overdue beyond grace period", letIn: true, code: "1002", memberId: "m2", memberName: "Late Person", memberCode: 1002, deviceName: "Main door" },
  { id: "1", at: "2026-12-22T13:10:00Z", method: "qr", result: "allowed", reason: null, letIn: null, code: null, memberId: "m1", memberName: "Paid Person", memberCode: 1001, deviceName: null },
] };
const dev: DoorDevice = { id: "d1", name: "Main door", model: "F18", serial: "ABC12345", kind: "attendance", pauseMethod: "group", pauseGroup: 2, active: true, firmware: "", online: true, lastSeenAt: new Date().toISOString(), lastScanAt: null, pairedAt: "2026-12-01T00:00:00Z", keyRequired: true, alert: null, alertAt: null, userCount: 2, fingerCount: 2, faceCount: 0, members: 2, paused: 1, waiting: 0, failing: 0, failCode: null, address: "http://door.example/d/1234567890" };

let calls: { method: string; path: string; body: any }[], answers: Record<string, unknown>;
beforeEach(() => {
  calls = [];
  answers = { "GET /api/checkins": day, "GET /api/devices": [dev], "GET /api/checkins/qr": { url: "https://app.example/c/g?k=abc", gym: "Gym" } };
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET"; calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const a = answers[`${method} ${path}`] ?? answers[`${method} ${path.split("?")[0]}`];
    return a instanceof Response ? a.clone() : Response.json(a ?? { ok: true });
  }));
});
afterEach(async () => { cleanup(); vi.useRealTimers(); await mutate(() => true, undefined, { revalidate: false }); await new Promise((r) => setTimeout(r, 10)); vi.unstubAllGlobals(); }); // the pause: SWR ignores reads begun in the same millisecond
const page = (m: Me) => { answers["GET /api/me"] = m; return render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={m}><AttendancePage /></SessionProvider></SWRConfig>); };
const post = (path: string) => calls.find((c) => c.method !== "GET" && c.path === path);

describe("the door page", () => {
  it("shows today's people, what happened to those turned away, and lets the owner act", async () => {
    page(me("owner")); const user = userEvent.setup();
    await screen.findByText("Late Person");
    expect(screen.getByText("Number 77 isn't in GymDost")).toBeTruthy();
    expect(screen.getByText(/door may have opened/)).toBeTruthy();
    expect(screen.getByText("6 PM")).toBeTruthy(); expect(screen.getByText("6:20 PM")).toBeTruthy(); // the gym's time, not the computer's
    expect(screen.queryByText(/Simulate|Try the door/i)).toBeNull();
    await user.click(screen.getByText("Let in for 24 hours"));
    await waitFor(() => expect(post("/api/members/m2/action")?.body).toMatchObject({ action: "override" }));
    await user.click(screen.getByText("Late Person"));
    expect(within(screen.getByRole("dialog")).getByText("m2")).toBeTruthy();
    await user.click(screen.getByLabelText("Close"));
    await user.click(screen.getByRole("tab", { name: /Not let in/ }));
    await waitFor(() => expect(calls.some((c) => c.path.includes("show=blocked"))).toBe(true));
  });
  it("checks somebody in at the desk and offers to take the payment when they're late", async () => {
    answers["POST /api/checkins"] = { ok: false, name: "Sana", reason: "Membership lapsed", at: "2026-12-22T13:40:00Z", repeat: false };
    page(me("receptionist")); const user = userEvent.setup();
    await user.click(await screen.findByText("Pick somebody"));
    expect(await screen.findByText("Not today")).toBeTruthy(); expect(post("/api/checkins")?.body).toEqual({ memberId: "m9" });
    await user.click(screen.getByText("Take payment now"));
    expect(screen.getByRole("dialog").textContent).toBe("pay m9");
  });
  it("adds a machine and shows the address to type", async () => {
    answers["GET /api/devices"] = []; answers["POST /api/devices"] = { id: "d1" };
    page(me("manager")); const user = userEvent.setup();
    await user.click(await screen.findByText("Add a door machine"));
    await user.type(screen.getByLabelText(/Serial number/), "abc12345");
    answers["GET /api/devices"] = [{ ...dev, pairedAt: null, online: false, lastSeenAt: null }];
    await user.click(screen.getByRole("button", { name: "Add machine" }));
    expect(post("/api/devices")?.body).toEqual({ serial: "abc12345", name: "Door" });
    expect(await screen.findByText("http://door.example/d/1234567890")).toBeTruthy();
    expect(screen.getByText("Not connected yet")).toBeTruthy();
  });
  it("warns before members get deleted from the machine, and asks before removing one", async () => {
    page(me("owner")); const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Settings for Main door"));
    expect(screen.queryByText(/Everyone who is late now will be deleted/)).toBeNull();
    await user.click(screen.getByLabelText(/Delete from the machine/));
    expect(screen.getByText(/Everyone who is late now will be deleted/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(post("/api/devices/d1")?.body).toMatchObject({ pauseMethod: "delete" }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(post("/api/devices/d1/action")).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "Yes, remove it" }));
    await waitFor(() => expect(post("/api/devices/d1/action")?.body).toEqual({ action: "remove" }));
  });
  it("tells the truth about a machine that is off line or failing", async () => {
    answers["GET /api/devices"] = [{ ...dev, online: false, failing: 2, failCode: -1002, alert: "The machine's clock is wrong", alertAt: "2026-12-22T10:00:00Z" }];
    page(me("receptionist"));
    expect(await screen.findByText("Offline")).toBeTruthy();
    expect(screen.getByText(/2 members couldn't be changed on the machine: the machine didn't understand/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/clock is wrong/);
    expect(screen.queryByLabelText("Settings for Main door")).toBeNull(); expect(screen.queryByText("Make a new code")).toBeNull();
    await screen.findByText("Late Person");
    expect(screen.queryByText("Let in for 24 hours")).toBeNull(); expect(screen.getByText("Take payment")).toBeTruthy();
  });
  it("gives trainers the list only, and support nothing to press", async () => {
    page(me("trainer")); await screen.findByText("Paid Person");
    expect(screen.queryByText("Door machines")).toBeNull(); expect(screen.queryByText("QR check-in")).toBeNull(); expect(screen.queryByText("Check in at the desk")).toBeNull();
    expect(calls.some((c) => c.path.startsWith("/api/devices") || c.path.startsWith("/api/checkins/qr"))).toBe(false);
    cleanup(); page(me("support")); await screen.findByText("Late Person");
    for (const t of ["Take payment", "Let in for 24 hours", "Check in at the desk", "Make a new code"]) expect(screen.queryByText(t)).toBeNull();
  });
  it("says so when the list can't be read", async () => {
    answers["GET /api/checkins"] = Response.json({ error: { code: "x", message: "Something went wrong on our side." } }, { status: 500 });
    page(me("owner"));
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
  });
  it("makes a new QR code only after a second yes", async () => {
    page(me("owner")); const user = userEvent.setup();
    await user.click(await screen.findByText("Make a new code"));
    expect(post("/api/checkins/qr")).toBeUndefined();
    await user.click(screen.getByText("Yes, make a new one"));
    await waitFor(() => expect(post("/api/checkins/qr")).toBeTruthy());
  });
});

describe("the entrance screen", () => {
  const ok: EntranceResult = { ok: true, name: "Bilal", gym: "Gym", reason: null, at: "2026-12-22T13:00:00Z", now: "2026-12-22T13:00:01Z", repeat: false, timezone: "Asia/Karachi" };
  const show = (known: boolean) => render(<Entrance slug="g" token="k" gym="Gym" known={known} />);
  it("asks a new phone for its number and turns green", async () => {
    answers["POST /api/checkins/entrance"] = ok; show(false); const user = userEvent.setup();
    expect((screen.getByRole("button", { name: "Check in" }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText(/Mobile number/), "0300 0000000"); await user.type(screen.getByLabelText(/Member number/), "10x01");
    await user.click(screen.getByRole("button", { name: "Check in" }));
    expect(await screen.findByText("Checked in")).toBeTruthy();
    expect(calls.at(-1)?.body).toEqual({ slug: "g", k: "k", phone: "0300 0000000", code: "1001" });
    expect(document.querySelector("main")!.dataset.state).toBe("ok");
  });
  it("turns red with the reason for a phone it knows, checking in once", async () => {
    answers["POST /api/checkins/entrance"] = { ...ok, ok: false, reason: "Membership frozen" }; show(true);
    expect(await screen.findByText("Not checked in")).toBeTruthy(); expect(screen.getByText("Membership frozen")).toBeTruthy();
    expect(calls.length).toBe(1); expect(document.querySelector("main")!.dataset.state).toBe("stop");
  });
  it("has a moving time, and goes grey so an old screen can't pass", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance", "Date"] });
    answers["POST /api/checkins/entrance"] = ok; show(true);
    await vi.waitFor(() => expect(screen.getByLabelText("Time now").textContent).toBe("6:00:01 PM"));
    const { act } = await import("@testing-library/react");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByLabelText("Time now").textContent).toBe("6:00:06 PM");
    act(() => { vi.advanceTimersByTime(181_000); });
    expect(screen.getByText("Scan again")).toBeTruthy(); expect(document.querySelector("main")!.dataset.state).toBe("old");
  });
  it("explains a wrong number and an old code", async () => {
    answers["POST /api/checkins/entrance"] = Response.json({ error: { code: "old_code", message: "This code no longer works." } }, { status: 410 }); show(true);
    expect((await screen.findByRole("alert")).textContent).toBe("This code no longer works."); expect(screen.getByText("Try again")).toBeTruthy();
  });
});
