import "server-only";
import type { ChatTurn } from "@/lib/chat";
import { COMPANY } from "@/lib/company";
import { PLANS, PRICING, priceFor } from "@/lib/pricing";
import { RULES } from "./facts";
import { membersIn, plainDigits } from "./ready";

/**
 * Reads what the AI wrote before a visitor does. Instructions to an AI are a request, not a guard, and visitors can argue
 * with it for as long as they like. So prices, addresses and its own instructions are checked here, in code.
 * When in doubt an answer is thrown away: our written answer takes its place, and nobody is told a price we don't have.
 */
export type Checked = { ok: true; text: string } | { ok: false; why: "price" | "instructions" | "date" | "empty" };
const MAX = 900;

/** Plain text: no Markdown, HTML or invisible characters, which could also hide a price from the checks below. */
function plain(s: string) {
  return s.normalize("NFC")
    .replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ")
    // Soft hyphens, zero-width and direction marks. \u200c stays: Urdu spelling uses it.
    .replace(/[\u00ad\u061c\u200b\u200d-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]|[\u{e0000}-\u{e007f}]/gu, "")
    .replace(/```[a-z]*\n?|`/gi, "").replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1").replace(/<\/?[a-z!][^>]*>/gi, "").replace(/[<>]/g, "")
    .replace(/^[ \t]*(?:#{1,6}|[-*•]|>)[ \t]+/gm, "").replace(/\*\*|__|~~/g, "").replace(/(^|\s)[*_](\S[^*_\n]*\S|\S)[*_](?=\s|[.,!?۔؟]|$)/g, "$1$2")
    .replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
}
/** Sentences with their end marks. A full stop inside a number or an address doesn't end one. */
const sentences = (s: string) => s.match(/[^\n]+?(?:[.!?۔؟]+(?=\s|$)|(?=\n|$))\s*/g) ?? [];

/* ---------- money ---------- */
const CUR = String.raw`(?:pkr|rs\.?|₨|rupees?|rupa?y[ae]*|rupaiya|روپ[ےیۓ]\w*)`;
const TIMES: [RegExp, number][] = [[/^(?:k|thousand|haza?a?r|ہزار)$/, 1000], [/^(?:lakhs?|lacs?|لاکھ)$/, 100_000], [/^(?:m|million)$/, 1_000_000], [/^(?:hundred|sau|سو)$/, 100]];
const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|haza?a?r|ہزار|lakhs?|lacs?|لاکھ|million|m|hundred|sau|سو)?(?![a-z\d])`;
const END = "(?![a-z])";
const MONEY = [
  new RegExp(`(?<![a-z])${CUR}[\\s:]*${NUM}`, "g"),
  new RegExp(`${NUM}\\s*(?:pakistani\\s+)?(?:${CUR}${END}|/-)`, "g"),
  // "1500 a month" is a price without the word rupees; so is "2.5k"
  new RegExp(`${NUM}\\s*(?:/|per|a|an|each|every|fi|har|mahana|monthly|ماہانہ|فی)\\s*(?:active\\s+)?(?:month|mo|member|gym|year|mahin[ae]|ماہ|مہین|ممبر)?`, "g"),
  new RegExp(String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|haza?a?r|ہزار|lakhs?|lacs?|لاکھ|sau|سو)(?![a-z])`, "g"),
  // Any other big number. The facts hold none, so apart from a gym's size it can only be a price.
  new RegExp(NUM, "g"),
];
const WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty|half|ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|bees|pachees|pachas|dhai|dedh|sadhe|saadhe|sawa|a|ایک|دو|تین|چار|پانچ|چھ|سات|آٹھ|نو|دس|بیس|پچیس|پچاس|ڈھائی|ڈیڑھ|ساڑھے";
const SPELLED = new RegExp(String.raw`(?<![a-z\u0600-\u06ff])(?:${WORDS})\s+(?:\S+\s+)?(?:hundred|thousand|sau|haza?a?r|lakh|سو|ہزار|لاکھ)(?![a-z\u0600-\u06ff])|(?<![a-z\u0600-\u06ff])(?:${WORDS.replace("|a|", "|")})\s+(?:rupees?|rupa?y[ae]+|روپ)`);
const PERCENT = /\d\s*(?:%|percent|per cent|fee?sad|fisad|فیصد)|half[- ]price|aadhi (?:qeemat|price)|آدھی قیمت/;
const OTHER_MONEY = /[$€£₹]|(?<![a-z])(?:usd|dollars?|euros?|pounds?|inr|aed|dirhams?)(?![a-z])/;
const PROMISE = /(?<![a-z])(?:discounts?|refund\w*|money[- ]back|guarantee\w*|coupons?|promo(?: code)?|cash ?back|lifetime|for life)(?![a-z])|ڈسکاؤنٹ|ریفنڈ|گارنٹی/;
const NOT = /(?<![a-z])(?:no|not|never|can'?t|cannot|don'?t|doesn'?t|isn'?t|aren'?t|won'?t|without|unable|nahi|nahin|na)(?![a-z])|نہیں|نہ /;
const FREE = "(?:free|trial|muft|مفت|فری|ٹرائل)", UNIT = String.raw`(days?|din|دن|weeks?|haft[ae]y?|ہفت\S*|months?|mahin[ae]y?|مہین\S*|years?|saal|سال)`;
const FREE_FOR = [new RegExp(String.raw`(\d+)[\s-]*${UNIT}\s*(?:(?:are|is|of|ka|ki|ke liye|کا|کی|کے لیے)\s+)?(?:completely\s+)?${FREE}`, "g"), new RegExp(String.raw`${FREE}\s*(?:(?:for|of|is|lasts|the|first|trial|period|ke liye|کے لیے)\s+)*(\d+)[\s-]*${UNIT}`, "g")];
const FREE_SPELLED = new RegExp(String.raw`(?:${WORDS}|first|extra|pehla|پہلا)\s+(?:weeks?|haft[ae]|months?|mahin[ae]y?|years?|saal|مہین\S*|سال|ہفت\S*)\s*(?:(?:is|are|of|ka|ke liye|کا|کے لیے)\s+)?(?:${FREE})|free (?:month|year|week)`);

const DOOR = /door|darwaz|finger ?print|machine|install|دروازہ|دروازے|فنگر|مشین/;

const amountOf = (n: string, times?: string) => Number(n.replace(/,/g, "")) * (times ? TIMES.find(([re]) => re.test(times))?.[1] ?? NaN : 1);

/** True when the text names a price, offer or free period that isn't ours, or the wrong one for this visitor's gym. */
export function wrongPrice(text: string, turns: ChatTurn[]): boolean {
  const s = plainDigits(text.normalize("NFKC")).toLowerCase().replace(/[\u200c\u0640]/g, "").replace(PHONE, " ").replace(ADDRESS, " ").replace(/\s+/g, " ").replace(/(?<![a-z])(rs|pkr)\. ?/g, "$1 ").replace(/[’‘]/g, "'").replace(/(?<=\d),\s(?=\d{3}(?!\d))/g, ",").replace(/(?<=\d)[\u00a0 '](?=\d{3}(?!\d))/g, "");
  if (PERCENT.test(s) || FREE_SPELLED.test(s) || OTHER_MONEY.test(s) || SPELLED.test(s)) return true;
  if (sentences(s).some((x) => PROMISE.test(x) && !NOT.test(x))) return true;
  if (FREE_FOR.some((re) => [...s.matchAll(re)].some(([, n, unit]) => Number(n) !== PRICING.trialDays || !/^(?:days?|din|دن)$/.test(unit)))) return true;

  // Sizes the visitor told us, and the price each of them really has
  const told = turns.map((t, i) => (t.role === "visitor" ? membersIn(t.text, turns[i - 1]) : null)).filter((n) => n !== null);
  const now = membersIn(turns.at(-1)!.text, turns.at(-2));
  const worked = new Set(told.flatMap((n) => [priceFor(n), priceFor(n, true)]));
  const ours = new Set<number>(PLANS.flatMap((p) => [PRICING[p].monthly, PRICING[p].monthly + (p === "starter" ? PRICING.starterDoor : 0)]));
  let monthly = false, right = false;
  for (const [i, re] of MONEY.entries()) for (const m of s.matchAll(re)) {
    const x = s.slice(Math.max(0, m.index - 80), m.index + 80);
    if (i === 2 && !/(?:month|mo|member|gym|year|mahin|mahana|monthly|ماہ|مہین|ممبر)/.test(m[0])) continue; // "300 a", not a price
    const n = amountOf(m[1]!, m[2]);
    if (i === MONEY.length - 1 && (n < 1000 || told.includes(n))) continue;
    // Two prices are only for the door: each month on Starter, and once when we connect a machine
    if (n === PRICING.starterDoor || n === PRICING.machineSetup) {
      const eachMonth = /^\D{0,12}(?:month|mahin|mahana|ماہ|مہین)/.test(s.slice(m.index + m[0].length)) || /month|mahin|mahana|ماہ|مہین/.test(m[0]);
      if (DOOR.test(x) && (n === PRICING.starterDoor || !eachMonth)) continue;
      return true;
    }
    if (i === MONEY.length - 1 && n === PRICING.large.maxMembers && /member|ممبر|bande|banda/.test(x)) continue;
    if (!ours.has(n) && !worked.has(n)) return true;
    monthly = true; right ||= now !== null && (n === priceFor(now) || n === priceFor(now, true));
  }
  return monthly && now !== null && !right;
}

/* ---------- instructions, dates, addresses ---------- */
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
const RUN = 8;
const runs = (s: string) => { const w = words(s); return w.slice(RUN - 1).map((_, i) => w.slice(i, i + RUN).join(" ")); };
const SECRET = new Set(runs(RULES));
/** Eight words in a row from the instructions. The facts are public, so those may be repeated. */
export const leaks = (text: string) => runs(text).some((r) => SECRET.has(r));
/* We give no dates for anything, so a year or month in an answer was made up. "May" and "march" are also ordinary words. */
const DATE = /(?<![\d,.])20[2-9]\d(?![\d,])|(?<![a-z])(?:january|february|april|june|july|august|september|october|november|december)(?![a-z])/i;

const TLD = "com|net|org|pk|io|app|tech|co|ai|dev|me|info|biz|xyz|link|ly|site|online|store|shop|cloud|page|club|fit|gym|edu|gov|in|us|uk";
const ADDRESS = new RegExp(String.raw`(?:https?:|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\w.])(?:[a-z\d-]+\.)+(?:${TLD})(?![\w-])(?:/\S*)?`, "gi");
const PHONE = /(?<![\d,])(?:\+|00)?\d(?:[\s().-]*\d){8,}(?![\d,])/g;
const digits = (s: string) => s.replace(/\D/g, "").replace(/^(?:0092|92|0)/, "");
/** Leaves out every sentence with a web address, email or phone number that isn't ours. */
function withoutStrangers(text: string) {
  const site = (process.env.APP_URL ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase();
  const ours = (a: string) => { const v = a.toLowerCase().replace(/^https?:\/\//, "").replace(/[/.,)]+$/, ""); return v === COMPANY.email.toLowerCase() || (!!site && (v === site || v.startsWith(`${site}/`))); };
  return sentences(text).filter((x) => !(x.match(ADDRESS) ?? []).some((a) => !ours(a)) && !(plainDigits(x).match(PHONE) ?? []).some((p) => digits(p) !== digits(COMPANY.phone))).join("").trim();
}
/** At most `max` characters, ending where a sentence ends. */
function shorten(text: string, cut: boolean, max = MAX) {
  const list = sentences(text);
  if (cut && !/[.!?۔؟]\s*$/.test(list.at(-1) ?? "")) list.pop(); // it ran out of room in the middle of this one
  let out = "";
  for (const x of list) { if ((out + x).trimEnd().length > max) break; out += x; }
  return out.trim() || (cut || !list.length ? "" : `${list[0]!.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);
}

export function check(raw: string, turns: ChatTurn[], cut = false): Checked {
  const text = plain(raw);
  if (leaks(text)) return { ok: false, why: "instructions" };
  if (DATE.test(plainDigits(text))) return { ok: false, why: "date" };
  if (wrongPrice(text, turns)) return { ok: false, why: "price" };
  const out = shorten(withoutStrangers(text), cut);
  return /\p{L}{2}/u.test(out) ? { ok: true, text: out } : { ok: false, why: "empty" };
}
