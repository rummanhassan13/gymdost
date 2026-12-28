import { addDays, diffDays, isIsoDate, zonedInstant } from "@/lib/dates";
import type { InboxMethod } from "@/lib/inbox";

/** What a receipt says. Anything that couldn't be read is null; nothing is guessed. */
export interface ReceiptValues {
  method: InboxMethod | null;
  amount: number | null;
  paidOn: string | null; // ISO moment
  txnId: string | null;
  senderName: string | null;
  senderPhone: string | null; // digits as shown
  toAccount: string | null;
  failed: boolean; // the receipt itself says it didn't go through
  confidence: number; // 0 to 1
}

/* ---------- small cleaners, also used on what the AI reader and staff send ---------- */
export const cleanText = (s: string | null | undefined, max: number) =>
  (s ?? "").normalize("NFKC").replace(/[\p{Cc}\p{Cf}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).trim() || null;

/** "5,000.00", "1,00,000", "5.000,00" to whole rupees. Null when it isn't a plain amount. */
export function parseMoney(raw: string): number | null {
  let s = raw.replace(/\s/g, "").replace(/[.,]+$/, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{2})?$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // dots read as thousands marks
  else if (/^\d{1,3}(,\d{2,3})*,\d{3}\d{2}$/.test(s)) s = `${s.slice(0, -2)}.${s.slice(-2)}`; // "5,00000": the dot before the paisa was lost
  s = s.replace(/,/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.floor(Number(s));
  return n >= 1 && n <= 10_000_000 ? n : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const iso = (y: number, m: number, d: number) => {
  const s = `${y < 100 ? 2000 + y : y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(s) ? s : null;
};
/** Finds a date in a line. Numbers alone are read day first, as in Pakistan. */
export function findDate(line: string, today: string): { date: string; rest: string } | null {
  const tries: [RegExp, (m: RegExpExecArray) => string | null][] = [
    [/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, (m) => iso(+m[1], +m[2], +m[3])],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,]*${MON}[\\s\\-/.,']*(20\\d{2}|\\d{2}(?![:\\d]))`, "i"), (m) => iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1])],
    [new RegExp(`\\b${MON}[\\s\\-/.]*(\\d{1,2})(?:st|nd|rd|th)?[\\s,\\-/.]+(20\\d{2})`, "i"), (m) => iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2])],
    [/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})(?![\d:])/, (m) => {
      const dm = iso(+m[3], +m[2], +m[1]), md = iso(+m[3], +m[1], +m[2]);
      return dm && (diffDays(dm, today) <= 1 || !md || diffDays(md, today) > 1) ? dm : md ?? dm;
    }],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]+${MON}\\b`, "i"), (m) => noYear(+m[1], m[2], today)],
    [new RegExp(`\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, "i"), (m) => noYear(+m[2], m[1], today)],
  ];
  for (const [re, make] of tries) {
    const m = re.exec(line);
    const date = m && make(m);
    if (m && date && date >= "2020-01-01") return { date, rest: line.slice(m.index + m[0].length) };
  }
  return null;
}
function noYear(d: number, mon: string, today: string) {
  const y = +today.slice(0, 4), m = MONTHS.indexOf(mon.toLowerCase()) + 1;
  const now = iso(y, m, d);
  return now && now > addDays(today, 1) ? iso(y - 1, m, d) : now;
}
export function findTime(s: string): string | null {
  const m = /(?<![\d:.])(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?\.?\s?(m)?\b/i.exec(s);
  if (!m) return null;
  let h = +m[1];
  if (m[4] && m[5]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[4].toLowerCase() === "p" ? 12 : 0); }
  return h < 24 && +m[2] < 60 ? `${String(h).padStart(2, "0")}:${m[2]}:${m[3] && +m[3] < 60 ? m[3] : "00"}` : null;
}

/** Transaction IDs: letters, digits and dashes with enough digits to be an ID. Repairs letters read in place of digits. */
export function cleanTxn(raw: string | null | undefined): string | null {
  let s = (cleanText(raw, 80) ?? "").replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "").replace(/[^A-Za-z0-9\-/_. ]/g, "").slice(0, 60);
  if (/^\d{3}[\dOoIlSB]*$/.test(s) && s.replace(/\d/g, "").length <= 2) s = s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
  return s.replace(/[^A-Za-z0-9]/g, "").length >= 5 && /\d{2}/.test(s) ? s : null;
}
const cleanName = (raw: string) => {
  const s = cleanText(raw.replace(/[^\p{L}\p{M} .'&()-]/gu, " "), 80)?.replace(/^[^\p{L}]+|[^\p{L})]+$/gu, "") ?? "";
  return (s.match(/\p{L}/gu)?.length ?? 0) >= 3 ? s : null;
};

/* ---------- reading the lines ---------- */
type Label = "txn" | "to" | "toNo" | "from" | "fromNo" | "title" | "number" | "date" | "time" | "amount" | "total" | "skip";
const LABELS: [Label, RegExp, number?][] = [
  ["skip", /^(service\s+(fee|charges?)|transfer\s+(fee|charges?)|transaction\s+(fee|charges?)|fees?|charges?|tax|fed|wht|discount|funding source|status|type|channel|purpose|remarks?|comments?|balance|available balance|current balance|bank( name)?|(beneficiary|receiver|recipient|sender)('?s)? bank( name)?|payment method|limit)\b/i],
  ["txn", /^(transaction|trans(?:\.|action)?|trx|txn|tr)\.?\s*[il1]d\b\.?/i, 5], ["txn", /^t[il1]d\b/i, 5], ["txn", /^[il1]d\s*(?=[#:])/i, 5],
  ["txn", /^(transaction|trx|txn)\s*(ref(erence)?\.?)?\s*(no|number|num|#)\b\.?/i, 4], ["txn", /^(transaction|trx|txn|payment|raast)\s*ref(erence)?\.?(\s*(no|number|[il1]d|#))?/i, 4],
  ["txn", /^ref(erence)?\.?(\s*(no|number|[il1]d|#)\b\.?)?(?=\s|:|#|$)/i, 3], ["txn", /^(rrn|receipt\s*(no|number|#))\b\.?/i, 2], ["txn", /^stan\b/i, 1],
  ["date", /^(on|(transaction|payment|transfer)?\s*date(\s*(&|and|\/)\s*time)?|date\s*time)\b/i], ["time", /^(transaction\s+)?time\b/i],
  ["toNo", /^(beneficiary|receiver|recipient|destination|credit)('?s)?\s*(raast\s*[il1]d|iban|account(\s*(no|number|#))?|acc\.?(\s*(no|number|#))|mobile(\s*(no|number))?|number)\.?/i],
  ["to", /^((paid|sent|transferred|money sent|transfer|payment)\s+to|(beneficiary|receiver|recipient|payee|destination)('?s)?(\s*(name|acc(ount)?\.?\s*title|title))?|to(\s+account)?)\b(?!\s+(account is|your))/i],
  ["fromNo", /^(sender|source|debit)('?s)?\s*(iban|account(\s*(no|number|#))?|acc\.?(\s*(no|number|#))|mobile(\s*(no|number))?|number)\.?/i],
  ["from", /^((paid|sent|transferred|money sent)\s+(by|from)|(sender|payer|source|remitter)('?s)?(\s*(name|acc(ount)?\.?\s*title|title))?|from(\s+account)?)\b/i],
  ["total", /^(total(\s+amount)?|amount\s+(debited|deducted|paid incl\S*))\b/i], ["amount", /^((transaction|transfer|transferred|payment|paid|sent)?\s*amount|you\s+(sent|paid|transferred))\b/i],
  ["title", /^acc(ount)?\.?\s*(title|name)\b/i], ["number", /^(acc(ount)?\.?\s*(no|number|#)|iban|mobile\s*(no|number)|raast\s*[il1]d)\b\.?/i],
];
/** `under`: the label a bare line belongs to, when that label had nothing on its own line. */
interface Entry { label: Label | null; weight: number; values: string[]; under: Label | null }
const APP_WORDS = /^(jazz\s?cash|easy\s?paisa|sada\s?pay|naya\s?pay|raast)(\s+(account|wallet|bank|[il1]d))?$/i;
const MONEY = /(?:\brs\b\.?|\bpkr\b\.?|₨)\s*:?\s*(\d[\d,.\s]*\d|\d)/gi;
const NUMBERISH = /(?:PK\d{2}[A-Z0-9*\s]{8,}|\+?[\d*•xX][\d*•xX\- ]{5,}\d|\d{3,}\s*$)/;
const FAILED = /\b(transaction|payment|transfer)\s+(has\s+|was\s+|is\s+)?(failed|declined|unsuccessful|not successful|pending|in process|reversed|cancell?ed)\b|^(failed|declined|unsuccessful|pending|cancell?ed)$/i;

function entries(lines: string[]): Entry[] {
  const out: Entry[] = [];
  let open: Entry | null = null, bare = false;
  for (const line of lines) {
    let hit = false;
    for (const [label, re, weight = 0] of LABELS) {
      const m = re.exec(line);
      if (!m) continue;
      const rest = line.slice(m[0].length).replace(/^[\s:#.\-–=]+/, "");
      open = { label, weight, values: rest ? [rest] : [], under: null };
      bare = !rest;
      out.push(open);
      hit = true;
      break;
    }
    if (hit) continue;
    const under: Label | null = bare && open?.values.length === 0 ? open.label : null;
    if (open && open.values.length < 3) open.values.push(line); // lines under a label belong to it, up to three of them
    else open = null;
    out.push({ label: null, weight: 0, values: [line], under });
  }
  return out;
}

/** Turns recognised text into values. Works from the words printed next to each value, so a new app's layout usually reads too. */
export function parseReceipt(text: string, ctx: { today: string; timezone: string; ocr?: number }): ReceiptValues {
  const lines = text.slice(0, 8000).split("\n").map((l) => l.trim().replace(/[ \t]{2,}/g, "   ")).filter((l) => l.length > 1).slice(0, 80);
  // The phone's own status bar: a clock and a battery level
  while (lines.length && /^\W*\d{1,2}[:.]\d{2}(\s*[ap]m)?\b/i.test(lines[0]) && !findDate(lines[0], ctx.today)) lines.shift();
  const es = entries(lines);
  const labelled = (l: Label) => es.filter((e) => e.label === l);

  /* amount: a labelled one first, then a large unlabelled one, then the total; never fees or balances */
  let amount: number | null = null, amountSure = 0;
  const candidates: { n: number; score: number }[] = [];
  for (const e of es) {
    if (e.label && !["amount", "total"].includes(e.label)) continue;
    if (e.under && ["skip", "total", "amount"].includes(e.under)) continue;
    for (const v of e.label ? e.values.slice(0, 1) : e.values) {
      const found = [...v.matchAll(MONEY)].map((m) => parseMoney(m[1]));
      if (!found.length && e.label) found.push(parseMoney(v.replace(/[^\d.,]/g, "")));
      const n = found.find((x) => x !== null);
      if (n) candidates.push({ n, score: e.label === "amount" ? 5 : e.label === "total" ? 3 : 4 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates[0]) { amount = candidates[0].n; amountSure = candidates.some((c) => c.score >= 4 && c.n !== amount) ? 0.6 : 1; }

  /* transaction ID */
  let txnId: string | null = null, txnWeight = -1;
  for (const e of labelled("txn")) {
    if (e.weight <= txnWeight) continue;
    const first = (e.values[0] ?? "").split("   ")[0];
    const parts = first.split(" ");
    let raw = parts.length > 1 && /\d/.test(parts[0]) && parts[0].length >= 6 ? parts[0] : parts.every((p) => /\d/.test(p)) ? first : parts.find((p) => p.length >= 6 && /\d{2}/.test(p)) ?? "";
    const more = e.values[1];
    if (raw.length >= 20 && more && /^[A-Za-z0-9-]{2,24}$/.test(more) && /\d/.test(more)) raw += more; // long IDs break over two lines
    const id = cleanTxn(raw);
    if (id && !findDate(id, ctx.today)) { txnId = id; txnWeight = e.weight; }
  }

  /* date and time */
  let date: string | null = null, time: string | null = null;
  const dated = [...labelled("date"), ...es.filter((e) => !e.label)];
  for (const e of dated) {
    for (const [i, v] of e.values.entries()) {
      const d = findDate(v, ctx.today);
      if (!d) continue;
      date = d.date;
      time = findTime(d.rest) ?? (e.values[i + 1] ? findTime(e.values[i + 1]) : null);
      break;
    }
    if (date) break;
  }
  time ??= labelled("time").map((e) => findTime(e.values[0] ?? "")).find(Boolean) ?? null;
  const paidOn = date ? zonedInstant(date, time ?? "12:00", ctx.timezone).toISOString() : null;

  /* people */
  const party = (name: Label, no: Label) => {
    let who: string | null = null, num: string | null = null;
    const take = (v: string) => {
      const n = NUMBERISH.exec(v);
      const shown = n?.[0].replace(/[^\dA-Z*]/g, "") ?? "";
      if (n && (shown.match(/\d/g)?.length ?? 0) >= 3 && !findDate(v, ctx.today)) num ??= n[0].trim();
      const words = v.replace(MONEY, " ").split("   ")[0];
      if (!who && !APP_WORDS.test(words.trim()) && !/(\d.*){4}|[*•@]/.test(words)) who = cleanName(words);
    };
    for (const e of labelled(name)) {
      const at = es.indexOf(e);
      e.values.forEach(take);
      const next = es.slice(at + 1).find((x) => x.label);
      if (!who && next?.label === "title" && next.values[0]) take(next.values[0]);
      if (!num && next?.label === "number" && next.values[0]) take(next.values[0]);
      if (who && num) break;
    }
    if (!num) for (const e of labelled(no)) { if (e.values[0]) take(e.values[0]); if (!who) e.values.slice(1).forEach(take); }
    return { who: who as string | null, num: num as string | null };
  };
  const from = party("from", "fromNo"), to = party("to", "toNo");
  const toAccount = cleanText([to.who, to.num].filter(Boolean).join(" · "), 120);

  const all = lines.join("\n");
  const method: InboxMethod | null = /\braast\b/i.test(all) ? "raast"
    : /jazz\s?cash|easy\s?paisa|sada\s?pay|naya\s?pay|mobile wallet/i.test(all) ? "wallet"
    : /\b(ibft|iban|bank|funds transfer)\b/i.test(all) ? "bank"
    : txnId && /^\d{11,12}$/.test(txnId) ? "wallet" : txnId ? "bank" : null;
  const got = (amount ? 0.4 * amountSure : 0) + (txnId ? (txnWeight >= 3 ? 0.3 : 0.2) : 0) + (paidOn ? 0.15 : 0) + (from.who ? 0.1 : 0) + (to.who || to.num ? 0.05 : 0);
  const phone = from.num?.replace(/[^\d+]/g, "") ?? "";
  return {
    method, amount, paidOn, txnId, senderName: from.who, senderPhone: /^(\+?92|0)?3\d{9}$/.test(phone) ? phone : null, toAccount,
    failed: lines.some((l) => FAILED.test(l)), confidence: Math.round(got * Math.min(1, (ctx.ocr ?? 0.9) + 0.05) * 100) / 100,
  };
}
