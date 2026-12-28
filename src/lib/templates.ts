import { displayPhone, fmtDate, normalisePhone, num } from "./format";
import type { Lang, TemplateKey } from "./types";

export const LANG_LABEL: Record<Lang, string> = { en: "English", roman: "Roman Urdu", ur: "اردو" };
export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  before: "Fee due soon",
  today: "Fee due today",
  overdue: "Fee overdue",
  confirmed: "Payment received",
  partial: "Part payment received",
};
/** Words a gym can use in a message, and what they become. */
export const TEMPLATE_VARS: Record<TemplateKey, string[]> = {
  before: ["name", "gym", "date", "amount", "raast", "title", "link"],
  today: ["name", "gym", "date", "amount", "raast", "title", "link"],
  overdue: ["name", "gym", "date", "amount", "raast", "title", "grace", "link"],
  confirmed: ["name", "gym", "amount", "until", "receipt"],
  partial: ["name", "gym", "amount", "short", "receipt"],
};

/* Plain fee notices: what is due, when, where to pay. */
export const TEMPLATES: Record<TemplateKey, Record<Lang, string>> = {
  before: {
    en: "Assalam o Alaikum {name}, your {gym} fee of PKR {amount} is due on {date}. Raast ID: {raast} ({title}). After paying, upload the receipt screenshot here: {link}",
    roman: "Assalam o Alaikum {name}! {gym} ki fees PKR {amount} {date} ko due hai. Raast ID: {raast} ({title}). Payment ke baad receipt ka screenshot yahan upload kar dein: {link}",
    ur: "السلام علیکم {name}! {gym} کی فیس {amount} روپے {date} کو واجب ہے۔ راست آئی ڈی: {raast} ({title})۔ ادائیگی کے بعد رسید کا اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  today: {
    en: "Hi {name}, your {gym} fee of PKR {amount} is due today. Raast ID: {raast} ({title}). After paying, upload the receipt screenshot here: {link}",
    roman: "{name}, aaj aap ki {gym} ki fees PKR {amount} due hai. Raast ID: {raast} ({title}). Payment ke baad screenshot yahan upload kar dein: {link}",
    ur: "{name}، آج آپ کی {gym} کی فیس {amount} روپے واجب ہے۔ راست آئی ڈی: {raast} ({title})۔ ادائیگی کے بعد اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  overdue: {
    en: "Hi {name}, your {gym} fee of PKR {amount} was due on {date}. Door access pauses {grace} days after the due date. Raast ID: {raast} ({title}). Upload the receipt screenshot here: {link}",
    roman: "{name}, {gym} ki fees PKR {amount} {date} ko due thi. Due date ke {grace} din baad door access band ho jata hai. Raast ID: {raast} ({title}). Screenshot yahan upload kar dein: {link}",
    ur: "{name}، {gym} کی فیس {amount} روپے {date} کو واجب تھی۔ مقررہ تاریخ کے {grace} دن بعد دروازے کی رسائی بند ہو جاتی ہے۔ راست آئی ڈی: {raast} ({title})۔ اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  confirmed: {
    en: "Payment received, {name}. PKR {amount}, receipt {receipt}. Your {gym} membership is paid until {until}. Thank you!",
    roman: "Shukriya {name}! PKR {amount} mil gaye, receipt {receipt}. {gym} membership {until} tak paid hai.",
    ur: "شکریہ {name}! {amount} روپے موصول ہو گئے، رسید {receipt}۔ {gym} ممبرشپ {until} تک ادا شدہ ہے۔",
  },
  partial: {
    en: "Received PKR {amount}, {name}, receipt {receipt}. PKR {short} is still needed to complete this fee at {gym}.",
    roman: "{name}, PKR {amount} mil gaye, receipt {receipt}. {gym} ki fees puri karne ke liye PKR {short} baqi hain.",
    ur: "{name}، {amount} روپے موصول ہو گئے، رسید {receipt}۔ {gym} کی فیس مکمل کرنے کے لیے {short} روپے باقی ہیں۔",
  },
};

export function fill(t: string, vars: Record<string, string | number>) {
  return t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`)).replace(/ \(\)/g, "");
}

export const REMINDERS: TemplateKey[] = ["before", "today", "overdue"];
export const isReminder = (t: string | null) => REMINDERS.includes(t as TemplateKey);
/** The reminder that is true today for a fee due on this date. */
export const reminderFor = (due: string, today: string): TemplateKey => (due > today ? "before" : due === today ? "today" : "overdue");
/** Whether a reminder's wording would be true today ("due today" isn't, the day after). */
export const reminderFits = (key: TemplateKey, due: string, today: string) => key === reminderFor(due, today) || (key === "before" && due === today);

const NO_RAAST: Record<Lang, string> = { en: "ask at the gym desk", roman: "gym desk se pooch lein", ur: "جم کے ڈیسک سے پوچھ لیں" };
/** "Ali Raza" is greeted as Ali, "M. Ali Raza" as M. Ali. */
export function firstName(name: string) {
  const [a = "", b] = name.trim().split(/\s+/);
  return b && (a.length < 3 || a.endsWith(".")) ? `${a} ${b}` : a;
}
/** A calendar date as it reads inside a message: "25 Dec", or "25 دسمبر" in Urdu. */
export const messageDate = (iso: string, lang: Lang, year = false) => {
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) };
  return lang === "ur" ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("ur-PK", { ...opts, timeZone: "UTC" }) : fmtDate(iso, opts);
};

/** What a message says, before it is put into words. Amounts are whole rupees and dates "YYYY-MM-DD". */
export interface Facts { name: string; gym: string; date?: string; amount: number; raast: string; title: string; grace: number; link: string; until?: string; short?: number; receipt?: number }
/** "{grace} days after" reads wrong with 0 or 1, in the standard wording and in most a gym would write. */
const GRACE: Record<Lang, [find: RegExp, none: string, one: string]> = {
  en: [/\{grace\} days after/g, "right after", "1 day after"], roman: [/\{grace\} din baad/g, "foran baad", "1 din baad"], ur: [/\{grace\} دن بعد/g, "فوراً بعد", "1 دن بعد"],
};
/**
 * In a right-to-left line, "0390-1234567" shows as "1234567-0390" and the money goes to a stranger. Digits without anything
 * between them always keep their order, so an Urdu message writes the number that way.
 */
const raastIn = (id: string, lang: Lang) => (lang !== "ur" ? id : normalisePhone(id) ? displayPhone(normalisePhone(id)).replace(" ", "") : /^[+\d][\d\s-]*$/.test(id.trim()) ? id.replace(/\D/g, "") : id);
/** The standard late-fee message without its sentence about the door, for gyms that have no door machine. */
export const withoutDoor = (body: string) => body.replace(/(?<=[.۔]\s)[^.۔]*\{grace\}[^.۔]*[.۔]\s/, "");
/** Puts the facts into the wording. */
export function compose(body: string, lang: Lang, f: Facts) {
  const [find, none, one] = GRACE[lang];
  const text = fill(body.replace(/\r\n?/g, "\n").replace(find, (as) => (f.grace === 0 ? none : f.grace === 1 ? one : as)), {
    name: firstName(f.name), gym: f.gym, date: f.date ? messageDate(f.date, lang) : "", amount: num(f.amount), raast: f.raast ? raastIn(f.raast, lang) : NO_RAAST[lang], title: f.title, grace: f.grace, link: f.link,
    until: f.until ? messageDate(f.until, lang, true) : "", short: num(f.short ?? 0), receipt: f.receipt ?? "",
  }).trim();
  // WhatsApp takes a line's direction from its first letter. A name in English letters would turn an Urdu line around, so mark each line.
  return lang === "ur" ? text.replace(/^(?=\S)(?!https?:)/gm, "\u200f") : text;
}
export const sampleFacts = (g: { name: string; raastId: string; accountTitle: string; graceDays: number }, appUrl: string, today: string): Facts => ({
  name: "Ali Raza", gym: g.name, date: today, amount: 5000, raast: g.raastId, title: g.accountTitle, grace: g.graceDays, link: `${appUrl}/p/${"x".repeat(43)}`, until: today, short: 2000, receipt: 1024,
});

/** Opens WhatsApp on this device in a chat with the number, with the text typed in. The person still presses send. */
export const waUrl = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
/** Longer addresses risk being cut off on the way to WhatsApp. An Urdu letter takes 6 characters in an address, an English one 1. */
export const WA_URL_MAX = 4000;

/** Checks wording an owner typed. `problem` stops saving; `tip` is only advice. */
export function checkWording(key: TemplateKey, lang: Lang, body: string, sample: Facts): { problem?: string; tip?: string } {
  const words = TEMPLATE_VARS[key], list = words.map((w) => `{${w}}`).join(", ");
  if (body.trim().length < 5) return { problem: "Write a message first." };
  for (const [whole, word] of body.matchAll(/\{([^{}]*)\}/g)) if (!words.includes(word)) return { problem: `${whole} can't be filled in here. You can use ${list}.` };
  if (/[{}]/.test(body.replace(/\{[^{}]*\}/g, ""))) return { problem: "One of the { } brackets isn't closed." };
  if (/\{link\}\S/.test(body)) return { problem: "Leave a space after {link}, or the link won't open." };
  if (body.length > 1000 || waUrl("+920000000000", compose(body, lang, sample)).length > WA_URL_MAX) return { problem: "This is too long to open in WhatsApp. Make it shorter." };
  if (!body.includes("{amount}")) return { tip: "Without {amount}, members won't see how much." };
  if (isReminder(key) && !body.includes("{raast}") && !body.includes("{link}")) return { tip: "Add {raast} or {link}, so members know how to pay." };
  return {};
}
