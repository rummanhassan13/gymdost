import type { MemberStatus } from "@/lib/types";

/* ---------- names ---------- */
/** Remembers answers: the same few hundred words come up in every gym's list again and again. */
function remember<T>(fn: (k: string) => T, most: number) {
  const seen = new Map<string, T>();
  return (k: string): T => {
    let v = seen.get(k);
    if (v === undefined) { if (seen.size >= most) seen.clear(); seen.set(k, (v = fn(k))); }
    return v;
  };
}
const alike = remember((a) => remember((b) => jaroWinkler(a, b), 5000), 50);
const jaroWinkler = (a: string, b: string) => {
  if (a === b) return 1;
  const span = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = Array(a.length).fill(false), bm = Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) for (let j = Math.max(0, i - span); j <= Math.min(b.length - 1, i + span); j++) if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
  if (!m) return 0;
  const x = [...a].filter((_, i) => am[i]), y = [...b].filter((_, i) => bm[i]);
  const t = x.filter((c, i) => c !== y[i]).length / 2;
  const jaro = (m / a.length + m / b.length + (m - t) / m) / 3;
  let p = 0;
  while (p < 4 && a[p] && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
};
/** "MR. MUHAMMAD BILAL-AHMED" becomes [bilal, ahmed]. Muhammad is so common, and so often shortened, that it tells people apart badly. */
const words = remember((name: string) => {
  const all = name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}]+/gu, " ").trim().split(" ").filter(Boolean)
    .filter((w) => !/^(mr|mrs|ms|miss|dr)$/.test(w));
  const rest = all.filter((w) => !/^(m|md|mohd|muh|muhammad|mohammad|mohammed|muhammed|mohamed)$/.test(w));
  return rest.length ? rest : all;
}, 10_000);
/** How alike two names are, 0 to 1. Order doesn't matter; one shared first name alone is never a sure match. */
export function nameScore(a: string, b: string): number {
  const x = words(a), y = words(b);
  if (!x.length || !y.length) return 0;
  if (x.join(" ") === y.join(" ")) return x.length > 1 ? 1 : 0.88;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  const left = [...l];
  let sum = 0;
  for (const w of s) {
    let best = 0, at = -1;
    left.forEach((v, i) => { const r = w.length === 1 || v.length === 1 ? (w[0] === v[0] ? 0.8 : 0) : s === x ? alike(w)(v) : alike(v)(w); if (r > best) { best = r; at = i; } });
    if (at >= 0) left.splice(at, 1);
    sum += best < 0.8 ? best * 0.5 : best;
  }
  const score = (sum / s.length) * (0.85 + 0.15 * (s.length / l.length));
  return s.length === 1 ? Math.min(score, 0.78) : score;
}

/* ---------- which member ---------- */
export interface Candidate { id: string; name: string; phone: string | null; due: number; status: MemberStatus }
export interface Clues { senderName: string | null; phones: (string | null)[]; amount: number | null }
export interface Suggestion { id: string; name: string; due: number; reason: string }
const SURE = 0.9;
const owes = (m: Candidate) => ["due_soon", "due_today", "overdue", "lapsed"].includes(m.status);

/** Picks a member only when one clearly fits. Otherwise lists up to three people it could be, and staff choose. */
export function matchMember(c: Clues, members: Candidate[]): { memberId: string | null; reason: string | null; suggestions: Suggestion[] } {
  const phones = c.phones.filter(Boolean);
  const scored = members.map((m) => ({
    m, name: c.senderName ? nameScore(c.senderName, m.name) : 0, phone: !!m.phone && phones.includes(m.phone), exact: c.amount !== null && m.due > 0 && m.due === c.amount,
  }));
  const pick = (list: typeof scored, why: string) => {
    const of = list.length === 1 ? list : list.filter((x) => x.exact && owes(x.m));
    return of.length === 1 ? { memberId: of[0].m.id, reason: `${why}${of[0].exact ? ". The amount matches what is due." : "."}`, suggestions: [] } : null;
  };
  const byPhone = scored.filter((x) => x.phone);
  const byBoth = byPhone.filter((x) => x.name >= SURE);
  const names = scored.filter((x) => x.name >= SURE).sort((a, b) => b.name - a.name);
  const clear = names.length > 1 && names[0].name - names[1].name >= 0.06 ? [names[0]] : names;
  const found = (byBoth.length === 1 && pick(byBoth, "Same phone number and name")) || (byPhone.length && pick(byPhone, "Paid from this member's phone number")) || (!byPhone.length && clear.length && pick(clear, "The sender's name matches"));
  if (found) return found;
  const exacts = scored.filter((x) => x.exact && owes(x.m));
  const suggestions = scored
    .map((x) => ({ ...x, rank: (x.phone ? 2 : 0) + (x.name >= 0.72 ? x.name : 0) + (x.exact && owes(x.m) ? 0.3 : 0) }))
    .filter((x) => x.phone || x.name >= 0.72 || (exacts.length <= 3 && x.exact && owes(x.m)))
    .sort((a, b) => b.rank - a.rank).slice(0, 3)
    .map((x) => ({ id: x.m.id, name: x.m.name, due: x.m.due, reason: x.phone ? "Same phone number" : x.name >= 0.72 ? "Similar name" : "Owes exactly this amount" }));
  return { memberId: null, reason: null, suggestions };
}

/* ---------- was it paid to this gym? ---------- */
/** True, false, or null when the receipt or the gym's settings don't say enough to compare. */
export function paidToGym(toAccount: string | null, gym: { raastId: string; accountTitle: string; name: string }): boolean | null {
  if (!toAccount || (!gym.raastId && !gym.accountTitle)) return null;
  const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(0092|92|0)(?=3\d{9}$)/, "");
  const ours = compact(gym.raastId);
  let number: boolean | null = null;
  for (const part of toAccount.match(/[+A-Z0-9*•-]*\d{3,}(?:[ -]\d{3,})*/gi) ?? []) {
    const shown = compact(part);
    const tail = /\d+$/.exec(shown)?.[0] ?? "";
    if (!ours || tail.length < 3) continue;
    if (ours.endsWith(shown) || (tail.length < 10 && ours.endsWith(tail)) || shown.endsWith(ours)) return true;
    // A different kind of number (an IBAN beside our mobile Raast ID) proves nothing.
    if (shown.length === ours.length || /[*•]/.test(part) || tail.length <= 6) number = false;
  }
  const shownName = (toAccount.split(" · ").find((x) => !/\d{3}/.test(x)) ?? "").replace(/[^\p{L} ]/gu, " ").trim();
  if (shownName.length >= 3) {
    const best = Math.max(gym.accountTitle ? nameScore(shownName, gym.accountTitle) : 0, nameScore(shownName, gym.name));
    if (best >= 0.75) return true;
    if (gym.accountTitle) return false;
  }
  return number;
}
