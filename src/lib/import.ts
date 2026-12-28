import { addMonths, isIsoDate } from "./dates";
import { normalisePhone } from "./format";
import { latinDigits } from "./renewal";

/**
 * Reading a gym's own register: whatever the columns are called and however the cells were typed.
 * Everything here is plain text in, plain values out. The server decides what may be saved.
 */
export const MAX_ROWS = 5000;
export type FieldKey = "name" | "phone" | "plan" | "fee" | "due" | "joined" | "owes" | "gender" | "code" | "notes";
export type DateOrder = "dmy" | "mdy";
/** One member as typed in the sheet. `row` is the row number the person sees in Excel. */
export type SheetRow = { row: number } & Partial<Record<FieldKey, string>>;
export type PlanChoice = { planId: string } | { name: string; price: number | null; months: number };

export const FIELDS: { key: FieldKey; label: string; hint?: string }[] = [
  { key: "name", label: "Member name" },
  { key: "phone", label: "WhatsApp or phone" },
  { key: "plan", label: "Plan or package" },
  { key: "fee", label: "Fee", hint: "What this member pays each time" },
  { key: "due", label: "Next due date", hint: "Also called expiry or renewal date" },
  { key: "joined", label: "Joining date" },
  { key: "owes", label: "Owes from before", hint: "Old balance, on top of the next fee" },
  { key: "gender", label: "Gender" },
  { key: "code", label: "Number on the door machine", hint: "Only if they're already enrolled on it" },
  { key: "notes", label: "Notes" },
];

export interface ImportRow {
  row: number; name: string; phone: string | null; rawPhone: string; planName: string; fee: number | null; due: string; joined: string; owes: number;
  errors: string[]; notes: string[]; leftOut: boolean;
}
export interface PlanMatch { key: string; text: string; members: number; choice: PlanChoice; isNew: boolean; error: string | null }
export interface ImportPreview {
  rows: ImportRow[];
  plans: PlanMatch[];
  /** How dates like 3/4/2026 are being read. `ask` is set when the sheet itself doesn't show which way round they are. */
  dates: { order: DateOrder; used: boolean; ask: { example: string; dmy: string; mdy: string } | null };
  ready: number; bad: number; leftOut: number;
  saved: { importId: string; members: number } | null;
}
export interface LastImport { id: string; fileName: string; members: number; createdAt: string; createdName: string; undoneAt: string | null; undo: UndoAnswer }
export type UndoAnswer = "ok" | "archived" | "not_found" | "undone" | "not_last" | "too_old" | "paid" | "visited" | "screenshot" | "on_door";
export const UNDO_WORDS: Record<Exclude<UndoAnswer, "ok" | "archived">, string> = {
  not_found: "That import couldn't be found.",
  undone: "This import was already undone.",
  not_last: "Only the last import can be undone.",
  too_old: "An import can only be undone within 24 hours.",
  paid: "One of these members has a payment since, so the import can't be undone. Remove members one by one instead.",
  visited: "One of these members has checked in since, so the import can't be undone. Remove members one by one instead.",
  on_door: "These members are already linked to the door machine, so the import can't be undone. Remove members one by one instead.",
  screenshot: "One of these members has sent a payment screenshot since, so the import can't be undone. Remove members one by one instead.",
};

/* ---------- the file ---------- */
/** Text of a CSV file, whichever way Excel saved it: UTF-8, "Unicode text" (UTF-16) or the Windows Urdu/Arabic page. */
export function decodeSheet(bytes: Uint8Array): string {
  const dec = (enc: string, fatal = false) => new TextDecoder(enc, { fatal }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return dec("utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return dec("utf-16be");
  try { return dec("utf-8", true); } catch { return dec("windows-1256"); }
}

const clean = (v: unknown) => String(v ?? "").normalize("NFC").replace(/[\u00a0\u2000-\u200b\u202f\u3000\ufeff]/g, " ").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().replace(/^'(?=[=+\-@\d])/, "");
const blank = (v: string) => /^([-–—_.]+|n\/?a|nil|none|null)?$/i.test(v);

export interface Sheet { headers: string[]; rows: { row: number; cells: string[] }[] }
/** Finds the row with the column names (there may be a title above it) and numbers the rest as Excel does. */
export function readTable(table: string[][]): Sheet | null {
  const rows = table.map((r, i) => ({ row: i + 1, cells: r.map(clean) })).filter((r) => r.cells.some(Boolean));
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.cells.length));
  const hits = (cells: string[]) => cells.filter((c) => c && !/^[\d\s+/.-]+$/.test(c) && Object.values(HEADER).some((re) => re.test(c))).length;
  const top = rows.slice(0, 10);
  let head = top.findIndex((r) => hits(r.cells) >= 2);
  if (head < 0) head = rows[0].cells.some((c) => cleanPhone(c).phone) ? -1 : 0; // no names at all: the first row is already a member
  const names = head < 0 ? [] : rows[head].cells;
  const headers = Array.from({ length: width }, (_, i) => names[i] || `Column ${letter(i)}`);
  return { headers, rows: rows.slice(head + 1) };
}
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

const HEADER: Record<FieldKey, RegExp> = {
  phone: /phone|mobile|whats|contact|\bcell|\bmob\b|فون|موبائل|واٹس/i,
  owes: /balance|\bowe|baqaya|baqi|arrear|remaining|outstanding|\bdues\b|بقایا/i,
  due: /\bdue\b|renew|expir|\bexp\b|next|valid|\btill\b|until|end date|تاریخ واجب/i,
  joined: /join|start|admission|since|enrol|registration|reg\.? ?date|داخلہ|شمولیت/i,
  fee: /\bfees?\b|amount|price|charges|\brs\b|pkr|فیس/i,
  plan: /plan|package|\bpkg|membership|category|\btype\b|پیکج/i,
  gender: /gender|\bsex\b|m\/f|جنس/i,
  code: /device|machine|door|finger|biometric|thumb|user ?id|member(ship)? ?(id|no|num|#)|\breg\.? ?(no|num|#)/i,
  notes: /note|remark|comment/i,
  name: /name|naam|member|client|customer|نام/i,
};
const NOT_THE_NAME = /father|husband|guardian|s\/o|trainer|coach|plan|package|gym|user ?name|والد/i;

/** Which column is which: by its name, checked against what is in it. */
export function guessColumns(s: Sheet): Partial<Record<FieldKey, number>> {
  const sample = (i: number) => s.rows.slice(0, 200).map((r) => r.cells[i] ?? "").filter((v) => !blank(v));
  const mostly = (i: number, ok: (v: string) => boolean) => { const v = sample(i); return !v.length || v.filter(ok).length >= v.length / 2; };
  const isDate = (v: string) => { const d = readDate(v); return !!d && !("error" in d); };
  const fits: Partial<Record<FieldKey, (v: string) => boolean>> = {
    due: isDate, joined: isDate, fee: (v) => readMoney(v) !== undefined && !isDate(v), owes: (v) => readMoney(v) !== undefined && !isDate(v),
    code: (v) => /^\d{1,9}$/.test(latinDigits(v)), phone: (v) => latinDigits(v).replace(/\D/g, "").length >= 7, name: (v) => !/^[\d\s+/.-]+$/.test(v), plan: (v) => !isDate(v),
  };
  const out: Partial<Record<FieldKey, number>> = {}, used = new Set<number>();
  const take = (key: FieldKey, i: number) => { if (i >= 0 && out[key] === undefined) { out[key] = i; used.add(i); } };
  const find = (ok: (h: string, i: number) => boolean) => s.headers.findIndex((h, i) => !used.has(i) && ok(h, i));
  take("name", find((h, i) => /^(member|full|client|customer)?('?s)? ?name$|^naam$|^نام$/i.test(h) && mostly(i, fits.name!)));
  for (const key of Object.keys(HEADER) as FieldKey[]) {
    if (key === "code") take(key, find((h, i) => HEADER.code.test(h) && sample(i).length > 0 && mostly(i, fits.code!)));
    else take(key, find((h, i) => HEADER[key].test(h) && (key !== "name" || !NOT_THE_NAME.test(h)) && mostly(i, fits[key] ?? (() => true))));
  }
  const all = (i: number, ok: (v: string) => boolean) => { const v = sample(i); return v.length > 0 && v.filter(ok).length >= v.length * 0.6; };
  if (out.phone === undefined) take("phone", find((_, i) => all(i, (v) => !!cleanPhone(v).phone)));
  if (out.name === undefined) take("name", find((h, i) => !NOT_THE_NAME.test(h) && all(i, (v) => /^\p{L}[\p{L}\p{M}\s.'-]+$/u.test(v))));
  return out;
}
export const pickRows = (s: Sheet, map: Partial<Record<FieldKey, number>>): SheetRow[] =>
  s.rows.map((r) => ({ row: r.row, ...Object.fromEntries(Object.entries(map).filter(([, i]) => i !== undefined && r.cells[i]).map(([k, i]) => [k, r.cells[i!]])) }));

/* ---------- cells ---------- */
/** A Pakistani mobile number however it was typed. `note` says what was tidied, `error` why it can't be used. */
export function cleanPhone(raw: string | undefined): { phone: string | null; note?: string; error?: string } {
  const v = latinDigits(clean(raw)).replace(/\.0+$/, "");
  if (blank(v) || v === "0") return { phone: null };
  if (/^\d(\.\d+)?e\+?\d+$/i.test(v)) return { phone: null, error: "Excel shortened the phone number. Format that column as text and save the file again" };
  const whole = normalisePhone(v);
  if (whole) return { phone: whole, ...(v === whole || v === whole.replace("+92", "0") ? {} : { note: "Phone tidied" }) };
  const parts = v.split(/[/,;|&]|\bor\b|\s{2,}|\s(?=(?:\+92|0092|03))/i).map((x) => normalisePhone(x)).filter((x): x is string => !!x);
  if (parts.length) return { phone: parts[0], note: parts.length > 1 ? "Two numbers: the first is used" : "Phone tidied" };
  return { phone: null, error: "Phone number isn't a Pakistani mobile" };
}

/** Whole rupees from "Rs. 5,000/-", "5k" or "5000.00". Null when empty, undefined when it can't be read. */
export function readMoney(raw: string | undefined): number | null | undefined {
  let v = latinDigits(clean(raw)).toLowerCase();
  if (blank(v)) return null;
  if (/^(free|muft|complimentary)$/.test(v)) return 0;
  v = v.replace(/rupees|rs\.?|pkr|روپے/g, "").replace(/\/?-+$|\/=$/g, "").replace(/\s/g, "");
  let sign = 1;
  if (/^\(.*\)$/.test(v)) { sign = -1; v = v.slice(1, -1); }
  if (v.startsWith("-")) { sign = -sign; v = v.slice(1); }
  const k = v.match(/^(\d+(?:\.\d+)?)k$/);
  if (k) return sign * Math.round(Number(k[1]) * 1000);
  if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  v = v.replace(/,/g, "").replace(/\.0*$/, "");
  return /^\d{1,8}$/.test(v) ? sign * Number(v) : undefined;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const URDU_MONTHS = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"];
const monthNo = (v: string) => { const i = MONTHS.indexOf(v.slice(0, 3)); return i >= 0 ? i + 1 : URDU_MONTHS.indexOf(v) + 1; };
export type SheetDate = { iso: string } | { a: number; b: number; year: number } | { error: string } | null;
const NOT_REAL = "There's no such date", UNREADABLE = "Can't read this date. Use one like 14/03/2026";
const make = (y: number, m: number, d: number): { iso: string } | { error: string } => {
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(iso) && y >= 1950 && y <= 2099 ? { iso } : { error: NOT_REAL };
};
const fullYear = (y: string) => (y.length === 2 ? (Number(y) > 60 ? 1900 : 2000) + Number(y) : Number(y));
/** A date cell. 14/03/2026 comes back as its two numbers, because only the whole sheet shows which one is the day. */
export function readDate(raw: string | undefined): SheetDate {
  const v = latinDigits(clean(raw)).toLowerCase().replace(/[ t]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?z?( ?[ap]m)?$/, "").replace(/(\d)(st|nd|rd|th)\b/, "$1");
  if (blank(v)) return null;
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2}) ?[-/.] ?(\d{1,2}) ?[-/.] ?(\d{4}|\d{2})$/) ?? v.match(/^(\d{1,2}) (\d{1,2}) (\d{4})$/);
  if (m) return { a: +m[1], b: +m[2], year: fullYear(m[3]) };
  m = v.match(/^(\d{1,2})[-/., ]*([a-z]{3,9}|[\u0600-\u06ff]{3,8})[-/., ]*(\d{4}|\d{2})$/);
  if (m && monthNo(m[2])) return make(fullYear(m[3]), monthNo(m[2]), +m[1]);
  m = v.match(/^([a-z]{3,9})[-/., ]*(\d{1,2})[-/., ]+(\d{4}|\d{2})$/);
  if (m && monthNo(m[1])) return make(fullYear(m[3]), monthNo(m[1]), +m[2]);
  if (/^\d{5}(\.\d+)?$/.test(v) && +v >= 25569 && +v < 73051) return { iso: new Date((Math.floor(+v) - 25569) * 86_400_000).toISOString().slice(0, 10) }; // Excel's own day number
  if (/^\d{1,2}[-/. ]*[a-z]{3,9}$|^\d{1,2}[-/.]\d{1,2}$/.test(v)) return { error: "The date has no year" };
  return { error: UNREADABLE };
}
/** Turns the two numbers into a date. When only one way round is possible, that one is used whatever the sheet's order. */
export function settleDate(d: SheetDate, order: DateOrder): { iso: string } | { error: string } | null {
  if (!d || !("a" in d)) return d;
  const dayFirst = make(d.year, d.b, d.a), monthFirst = make(d.year, d.a, d.b);
  const [want, other] = order === "dmy" ? [dayFirst, monthFirst] : [monthFirst, dayFirst];
  if ("iso" in want) return want;
  return (order === "dmy" ? d.b : d.a) > 12 ? other : want; // 31/02 stays wrong instead of turning into something else
}
/** Which way round the sheet's dates are: day first unless the dates themselves say otherwise. */
export function dateOrder(dates: SheetDate[]): { order: DateOrder; used: boolean; unsure: { a: number; b: number; year: number } | null } {
  let day = 0, month = 0, unsure: { a: number; b: number; year: number } | null = null, used = false;
  for (const d of dates) {
    if (!d || !("a" in d)) continue;
    used = true;
    if (d.a > 12) day++; else if (d.b > 12) month++; else if (d.a !== d.b && d.a && d.b) unsure ??= d;
  }
  const clear = day > 0 !== month > 0;
  return { order: clear && month ? "mdy" : "dmy", used, unsure: clear ? null : unsure };
}

export const readGender = (raw?: string): "M" | "F" | null | undefined => {
  const v = clean(raw).toLowerCase();
  if (blank(v)) return null;
  return /^(f|female|ladies|lady|woman|women|girl|خاتون|عورت)$/.test(v) ? "F" : /^(m|male|gents?|man|men|boy|مرد)$/.test(v) ? "M" : undefined;
};
export const cleanName = clean;
export const planKey = (v?: string) => { const s = clean(v); return blank(s) ? "" : s.toLowerCase().replace(/[\s_.-]+/g, ""); }; // "Gym + Cardio" and "gym+cardio" are one plan
/** Months in a plan, from its name: "3 months", "Quarterly", "Annual". */
export function guessMonths(name: string): number {
  const v = latinDigits(name).toLowerCase(), m = v.match(/(\d{1,2}) ?-?(month|mth|mahin|mah\b|mo\b|m\b)/);
  if (m && +m[1] >= 1 && +m[1] <= 36) return +m[1];
  return /quarter/.test(v) ? 3 : /half|semi|bi-?annual/.test(v) ? 6 : /annual|year|sal\b/.test(v) ? 12 : 1;
}
/** With no due date in the sheet: the next time their joining day comes round, so nobody is imported as late by accident. */
export function nextOwnDay(joined: string, months: number, today: string): string {
  if (joined >= today) return joined;
  const gap = (Number(today.slice(0, 4)) - Number(joined.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(joined.slice(5, 7));
  const steps = Math.floor(gap / months);
  for (let k = steps; ; k++) { const d = addMonths(joined, k * months); if (d >= today) return d; }
}
