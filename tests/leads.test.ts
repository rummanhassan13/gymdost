import { lastCall } from "../src/server/outside";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { visitLine } from "../src/lib/leads";
import { MAX_MAILS_A_DAY, saveLead, tellTeam, type NewLead } from "../src/server/services/leads";
import { Client, newPhone, sql } from "./helpers/client";

const rows = () => sql()`select name, gym, phone, email, city, members, source from gymdost.leads order by created_at`;
beforeEach(async () => { await sql()`delete from gymdost.leads`; await sql()`delete from gymdost.rate_limits`; });

describe("a demo request", () => {
  const ask = (over: object = {}) => new Client().post("/api/leads", { name: "Ali Khan", gym: "Iron Gym", phone: newPhone(), ...over });
  it("needs only a name, a number and a gym", async () => {
    expect((await ask()).status).toBe(200);
    expect(await rows()).toMatchObject([{ name: "Ali Khan", email: "", city: "", members: "", source: "" }]);
    expect((await ask({ email: "ali@" })).error?.code).toBe("bad_email");
    expect((await ask({ members: "a million" })).status).toBe(422);
  });
  it("says which ad it came from, without trusting what the address said", async () => {
    await ask({ email: "ali@example.com", members: "250_to_500", visit: { source: "insta<b>gram\n\n", medium: "paid", campaign: "x".repeat(5000), content: "", click: "facebook", from: "l.instagram.com", page: "/pricing", extra: 1 } });
    const [l] = await rows();
    expect(l).toMatchObject({ email: "ali@example.com", members: "250_to_500" });
    expect(l.source).toBe(`insta b gram / paid · campaign ${"x".repeat(80)} · clicked on Facebook or Instagram · from l.instagram.com · opened /pricing first`);
    // Broken details about the visit never cost us the request
    expect((await ask({ visit: { source: 5, click: "tiktok" } })).status).toBe(200); expect((await ask({ visit: "x" })).status).toBe(200);
    expect(visitLine({ source: "", medium: "", campaign: "", content: "", click: "", from: "", page: "/" })).toBe("");
  });
  it("never passes on the address of a fee link or a password link", async () => {
    for (const page of ["/p/secretcode", "/link/secrettoken", "/app/members"]) expect((await ask({ visit: { source: "x", page } })).status).toBe(200);
    expect((await rows()).map((r) => r.source)).toEqual(["x", "x", "x"]);
  });
  it("stays one request when it is sent again, and keeps where it first came from", async () => {
    const l: NewLead = { name: "Ali", gym: "Iron Gym", phone: `+92${newPhone().slice(1)}`, email: "", city: "", members: "", note: "", source: "instagram" };
    expect(await saveLead(l)).toBe("new"); expect(await saveLead({ ...l, source: "" })).toBe("same");
    expect(await saveLead({ ...l, email: "ali@example.com", source: "google" })).toBe("changed");
    expect(await rows()).toMatchObject([{ email: "ali@example.com", source: "instagram" }]);
  });
});

describe("the email to the team", () => {
  const lead: NewLead = { name: "Ali\r\nBcc: all@example.com", gym: "Iron\nGym", phone: "+923001112223", email: "ali@example.com", city: "Lahore", members: "under_100", note: "", source: "instagram / paid" };
  const was = { ...process.env }, post = vi.fn();
  beforeAll(() => vi.stubGlobal("fetch", post));
  afterAll(() => { vi.unstubAllGlobals(); process.env = was; });
  beforeEach(() => { post.mockReset(); post.mockResolvedValue(new Response("{}")); process.env.RESEND_API_KEY = "test"; process.env.EMAIL_FROM = "Nafaro <hello@nafaro.app>"; delete process.env.LEADS_EMAIL; });
  const mail = () => JSON.parse(post.mock.calls[0][1].body);
  it("has every field, answers to the visitor, and a name can't break the subject", async () => {
    await tellTeam(lead, "new");
    expect(post.mock.calls[0][1].headers["user-agent"]).toBe("nafaro/1.0"); expect(lastCall("email")).toMatchObject({ ok: true });
    expect(mail()).toMatchObject({ to: ["info@nafaro.app"], reply_to: "ali@example.com", subject: "Demo request: Iron Gym (Ali Bcc: all@example.com)" });
    for (const x of ["0300 1112223", "ali@example.com", "Lahore", "Under 100", "instagram / paid", "/admin/leads"]) expect(mail().text).toContain(x);
  });
  it("goes where LEADS_EMAIL says, and has no reply address when there is none", async () => {
    process.env.LEADS_EMAIL = "team@example.com";
    await tellTeam({ ...lead, email: "" }, "changed");
    expect(mail().to).toEqual(["team@example.com"]); expect(mail()).not.toHaveProperty("reply_to"); expect(mail().subject).toMatch(/^Demo request changed/);
  });
  it("can't be made to look like more than one field, or to use up the day's emails", async () => {
    await tellTeam({ ...lead, note: "Hi\nMobile: 0300 9999999" }, "new");
    expect(mail().text).toContain("Note: Hi\n    Mobile: 0300 9999999");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < MAX_MAILS_A_DAY + 5; i++) await tellTeam(lead, "new");
    expect(post).toHaveBeenCalledTimes(MAX_MAILS_A_DAY); expect(log).toHaveBeenCalled(); log.mockRestore();
  });
  it("never fails the request, and isn't tried when email isn't set up", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    post.mockRejectedValue(new Error("down")); await tellTeam(lead, "new");
    post.mockResolvedValue(new Response("no", { status: 403 })); await tellTeam(lead, "new");
    expect(log).toHaveBeenCalled(); log.mockRestore(); post.mockClear();
    delete process.env.RESEND_API_KEY; await tellTeam(lead, "new");
    expect(post).not.toHaveBeenCalled();
  });
});
