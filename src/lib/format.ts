import { diffDays, isIsoDate } from "./dates";
import { latinDigits } from "./renewal";

/** Display helpers. Calendar dates never shift; times show in the gym's time zone (set by the app shell). */
let zone = "Asia/Karachi";
export const setDisplayZone = (z: string) => { zone = z; };

export const num = (n: number) => Math.round(n).toLocaleString("en-PK");
export const pkr = (n: number) => `PKR ${num(n)}`;

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Date(isIsoDate(iso) ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { ...opts, timeZone: isIsoDate(iso) ? "UTC" : zone });
}
export const fmtLongDate = (iso: string) => fmtDate(iso, { day: "numeric", month: "long", year: "numeric" });
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: zone });
}
export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

/** "today", "in 3 days", "2 days ago" for a calendar date. */
export function relDay(iso: string, today: string) {
  const n = diffDays(iso, today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 1 ? `in ${n} days` : `${-n} days ago`;
}
export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** " by Sana", or nothing when it isn't known who did it. */
export const by = (name: string | null | undefined) => (name ? ` by ${name}` : "");

export function displayPhone(p: string | null) {
  if (!p) return "No phone";
  if (!p.startsWith("+92")) return p;
  // +923001234567 -> 0300 1234567
  const local = p.replace(/^\+92/, "0");
  return `${local.slice(0, 4)} ${local.slice(4)}`;
}

/** What is left of an amount as it is typed, also on an Urdu keyboard. */
export const digitsOnly = (s: string) => latinDigits(s).replace(/\D/g, "");

/** Normalise Pakistani mobile numbers. Returns +92XXXXXXXXXX or null. */
export function normalisePhone(raw: string): string | null {
  const digits = latinDigits(String(raw ?? "")).replace(/[^\d+]/g, "");
  let d = digits.replace(/^\+/, "");
  if (d.startsWith("0092")) d = d.slice(2);
  if (d.startsWith("92") && d.length === 12) d = d.slice(2);
  if (d.startsWith("0") && d.length === 11) d = d.slice(1);
  if (/^3\d{9}$/.test(d)) return `+92${d}`;
  return null;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
}
