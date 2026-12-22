import { describe, expect, it } from "vitest";
import { checkWording, compose, firstName, reminderFits, reminderFor, sampleFacts, TEMPLATES, waUrl, WA_URL_MAX } from "../src/lib/templates";
import type { Lang, TemplateKey } from "../src/lib/types";

const gym = { name: "Iron & Steel Gym #1", raastId: "03000000000", accountTitle: "Test Gym", graceDays: 3 };
const facts = sampleFacts(gym, "https://app.example.com", "2026-12-25");
const LANGS: Lang[] = ["en", "roman", "ur"];

describe("message wording", () => {
  it("fills every standard message completely, within the length WhatsApp can open", () => {
    for (const key of Object.keys(TEMPLATES) as TemplateKey[]) for (const lang of LANGS) {
      const text = compose(TEMPLATES[key][lang], lang, facts);
      expect(text, `${key} ${lang}`).not.toMatch(/[{}]|undefined|null|NaN/);
      expect(waUrl("+923000000000", text).length).toBeLessThan(WA_URL_MAX);
      expect(checkWording(key, lang, TEMPLATES[key][lang], facts)).toEqual({});
    }
  });
  it("makes a WhatsApp address that gives back exactly the text: Urdu, line breaks, emoji, & # % +", () => {
    for (const text of ["Fee & card #5 = 100% + ہوا\nSecond line\n\nLast?", "السلام علیکم علی! فیس 5,000 روپے\nشکریہ 💪", "a%0Ab"]) {
      const url = new URL(waUrl("+923001234567", text));
      expect(url.origin + url.pathname).toBe("https://wa.me/923001234567");
      expect(url.searchParams.get("text")).toBe(text);
      expect([...url.searchParams.keys()]).toEqual(["text"]);
      expect(url.hash).toBe("");
    }
  });
  it("keeps line breaks, and turns Windows ones into plain ones", () => {
    expect(compose("Hi {name}\r\nPay {amount}\r\r{link}", "en", facts)).toBe(`Hi Ali\nPay 5,000\n\n${facts.link}`);
  });
  it("marks Urdu lines as right-to-left but leaves a line that is a link alone", () => {
    const t = compose("{name}، آج\n\n{link}", "ur", facts);
    expect(t).toBe(`\u200fAli، آج\n\n${facts.link}`);
    expect(compose("{date}", "ur", facts)).toBe("\u200f25 دسمبر");
  });
  it("doesn't fill words that come from a member's name", () => {
    expect(compose("Hi {name}, {amount}", "en", { ...facts, name: "{amount}$& x" })).toBe("Hi {amount}$&, 5,000");
  });
  it("tells members without a Raast ID to ask, and drops empty brackets", () => {
    expect(compose("Raast ID: {raast} ({title}).", "en", { ...facts, raast: "", title: "" })).toBe("Raast ID: ask at the gym desk.");
  });
  it("greets by first name", () => {
    expect([firstName("Ali Raza"), firstName("M. Ali Raza"), firstName("  Sana "), firstName("Md Khan")]).toEqual(["Ali", "M. Ali", "Sana", "Md Khan"]);
  });
  it("refuses wording that would go out broken", () => {
    const bad = (body: string, key: TemplateKey = "before", lang: Lang = "en") => checkWording(key, lang, body, facts).problem;
    expect(bad("Hi {nmae}, pay {amount}")).toMatch(/\{nmae\} can't be filled in/);
    expect(bad("Hi {Name} {amount}")).toMatch(/\{Name\}/);
    expect(bad("Hi {receipt} {amount}")).toMatch(/\{receipt\}/);
    expect(bad("Hi {name, {amount}")).toBeTruthy();
    expect(bad("Hi name} {amount}")).toMatch(/isn't closed/);
    expect(bad("Pay {amount} at {link}.")).toMatch(/space after/);
    expect(bad("Pay {amount} at {link}\nThanks")).toBeUndefined();
    expect(bad("   ")).toMatch(/Write a message/);
    expect(bad("ف".repeat(900) + " {amount} {link}", "before", "ur")).toMatch(/too long/);
    expect(bad("f".repeat(900) + " {amount} {link}")).toBeUndefined();
    expect(checkWording("before", "en", "Please pay {amount}", facts).tip).toMatch(/how to pay/);
    expect(checkWording("confirmed", "en", "Thanks {name}", facts).tip).toMatch(/how much/);
  });
  it("knows which reminder is true today", () => {
    expect([reminderFor("2026-12-26", "2026-12-25"), reminderFor("2026-12-25", "2026-12-25"), reminderFor("2026-12-24", "2026-12-25")]).toEqual(["before", "today", "overdue"]);
    expect(reminderFits("before", "2026-12-25", "2026-12-25")).toBe(true);
    expect(reminderFits("today", "2026-12-24", "2026-12-25")).toBe(false);
    expect(reminderFits("overdue", "2026-12-25", "2026-12-25")).toBe(false);
  });
});
