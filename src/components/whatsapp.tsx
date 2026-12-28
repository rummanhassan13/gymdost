"use client";
import { useEffect, useRef, useState } from "react";
import { act, api, useApi } from "@/lib/api";
import { by } from "@/lib/format";
import type { AnyTemplate, HistoryItem, SendItem, Wording } from "@/lib/messages";
import { checkWording, compose, LANG_LABEL, sampleFacts } from "@/lib/templates";
import type { Gym, Lang, TemplateKey } from "@/lib/types";
import { useCan, useCanDo, useCanWrite, useGym, useMe, useToday } from "./session";

/* What the WhatsApp page knows and does. The page on a computer and the screens on a phone only show it. */

/** Things to fill in before messages make sense, for the owner. */
export function useMissing() {
  const gym = useGym(), { role } = useMe();
  if (role !== "owner") return [];
  return [ // `part` is where Settings has it on a phone
    { missing: !gym.raastId, text: "your Raast ID, so members know where to pay", part: "fees" },
    { missing: gym.dailySummary && !gym.ownerPhone, text: "the owner's phone number, so the evening summary has somewhere to go", part: "gym" },
  ].filter((x) => x.missing);
}

/** Skipping from the list. `busy` is the message being skipped. */
export function useSkip(where = "in the history below") {
  const [busy, setBusy] = useState("");
  const skip = async (i: SendItem) => { setBusy(i.id); const r = await act(() => api.post(`/api/messages/${i.id}`, { action: "skip" }), { title: i.memberName ? `Skipped ${i.memberName}` : "Skipped the summary", body: `You can undo this ${where}.` }); setBusy(""); return r; };
  return { busy, skip };
}

/* ---------- wording ---------- */

/** The wording of one message in one language, and what is typed but not saved yet for all of them. */
export function useWording() {
  const { data, error, reload } = useApi<Wording[]>("/api/templates");
  const gym = useGym(), today = useToday();
  const owner = useCan("admin"), canWrite = useCanWrite();
  const editable = owner && canWrite;
  const [key, setKey] = useState<TemplateKey>("before");
  const [lang, setLang] = useState<Lang>(gym.defaultLang);
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // kept while switching between messages
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setOrigin(location.origin), []);
  const id = `${key}.${lang}`;
  const saved = data?.find((t) => t.key === key && t.lang === lang);
  const text = drafts[id] ?? saved?.body ?? "";
  const facts = sampleFacts(gym, origin, today);
  const forget = () => setDrafts(({ [id]: _, ...rest }) => rest);
  const save = async (body: string | null) => {
    setBusy(true);
    const ok = await act(() => api.patch("/api/templates", { key, lang, body }), { title: body === null ? "Back to the standard wording" : "Wording saved", body: "Messages still waiting use it too." });
    if (ok) { await reload(); forget(); }
    setBusy(false);
  };
  const type = (t: string) => setDrafts({ ...drafts, [id]: t });
  const insert = (word: string) => {
    const el = box.current, from = el?.selectionStart ?? text.length, to = el?.selectionEnd ?? from;
    type(`${text.slice(0, from)}{${word}}${text.slice(to)}`);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + word.length + 2, from + word.length + 2); });
  };
  const unsaved = (k: TemplateKey, l?: Lang) => Object.entries(drafts).some(([d, t]) => d.startsWith(`${k}.${l ?? ""}`) && t.trim() !== data?.find((w) => `${w.key}.${w.lang}` === d)?.body.trim());
  return {
    data, error, reload, owner, editable, busy, box, key, setKey, lang, setLang, saved, text, type, insert, save, forget, unsaved,
    dirty: !!saved && text.trim() !== saved.body.trim(), ...checkWording(key, lang, text, facts), preview: compose(text, lang, { ...facts, link: `${origin}/p/example` }),
  };
}

/* ---------- schedule ---------- */

const clockLabel = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const halfHours = (from: number, to: number) => Array.from({ length: (to - from) * 2 + 1 }, (_, i) => `${String(Math.floor(from + i / 2) % 24).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const withCurrent = <T,>(list: T[], v: T) => (list.includes(v) ? list : [v, ...list]);
const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export type ScheduleItem =
  | { kind: "tick"; label: string; checked: boolean; disabled: boolean; /** Greyed out: another setting switches it off */ quiet: boolean; set: (v: boolean) => void }
  | { kind: "pick"; label: string; value: string | number; shown: string; options: { value: string | number; text: string }[]; disabled: boolean; set: (v: string) => void };

/** Every setting of the schedule, in three groups: reminders, the gym, the evening summary. Each saves as it is changed. */
export function useSchedule() {
  const gym = useGym();
  const editable = useCanDo("admin");
  const [busy, setBusy] = useState(false);
  const save = async (v: Partial<Gym>) => { setBusy(true); await act(() => api.patch("/api/gym", v), { title: "Schedule saved" }); setBusy(false); };
  const off = !editable || busy, quiet = !gym.autoReminders;
  const pick = <T extends string | number>(label: string, value: T, options: T[], text: (v: T) => string, change: (v: T) => Partial<Gym>, disabled = false): ScheduleItem =>
    ({ kind: "pick", label, value, shown: text(value), options: withCurrent(options, value).map((o) => ({ value: o, text: text(o) })), disabled: off || disabled, set: (v) => void save(change((typeof value === "number" ? Number(v) : v) as T)) });
  const tick = (label: string, checked: boolean, change: (v: boolean) => Partial<Gym>, disabled = false): ScheduleItem => ({ kind: "tick", label, checked, disabled: off || disabled, quiet: disabled, set: (v) => void save(change(v)) });
  const groups = [
    [
      tick("Prepare reminders every day", gym.autoReminders, (v) => ({ autoReminders: v })),
      pick("First reminder", gym.remindDaysBefore, [0, 1, 2, 3, 5, 7], (n) => (n ? `${dayWord(n)} before` : "None"), (n) => ({ remindDaysBefore: n }), quiet),
      pick("Follow-up", gym.remindDaysAfter, [0, 1, 2, 3, 5, 7], (n) => (n ? `${dayWord(n)} after` : "None"), (n) => ({ remindDaysAfter: n }), quiet),
      tick("Also remind on the day the fee is due", gym.remindOnDay, (v) => ({ remindOnDay: v }), quiet),
      pick("Ready from", gym.remindTime, halfHours(6, 22), clockLabel, (t) => ({ remindTime: t }), quiet),
    ],
    [
      pick("Door pauses", gym.graceDays, [0, 1, 2, 3, 5, 7, 10], (n) => (n ? `${dayWord(n)} after the due date` : "The day after the due date"), (n) => ({ graceDays: n })),
      pick("New members' language", gym.defaultLang, Object.keys(LANG_LABEL) as Lang[], (l) => LANG_LABEL[l], (l) => ({ defaultLang: l })),
    ],
    [
      tick("Prepare an evening summary for the owner", gym.dailySummary, (v) => ({ dailySummary: v })),
      pick("Summary ready at", gym.dailySummaryTime, halfHours(18, 26), (t) => `${clockLabel(t)}${t < "06:00" ? ", for the day before" : ""}`, (t) => ({ dailySummaryTime: t }), !gym.dailySummary),
    ],
  ];
  const times = [gym.remindDaysBefore && `${dayWord(gym.remindDaysBefore)} before`, gym.remindOnDay && "on the day", gym.remindDaysAfter && `${dayWord(gym.remindDaysAfter)} after`].filter(Boolean).join(", ");
  return { groups, sub: editable ? "When Nafaro puts reminders on the list." : "Only the owner can change the schedule.", summary: quiet || !times ? "Reminders are off" : `${times.replace(/^./, (c) => c.toUpperCase())}. Ready from ${clockLabel(gym.remindTime)}` };
}

export const HOW_IT_WORKS = [
  ["Nafaro writes the message", "Reminders are ready each day at the time you choose. A receipt is ready as soon as you record a payment."],
  ["You tap Open WhatsApp", "WhatsApp opens on this phone or computer with the member's chat and the text ready. Use the device where the gym's WhatsApp is signed in."],
  ["You press send there", "It goes from your gym's own number, with no message fee. Nafaro can't see whether you pressed send, so the history says \"Opened\"."],
];

/* ---------- history ---------- */

export const outcome = (m: HistoryItem): { text: string; tone: "ok" | "bad" | "neutral" } =>
  m.status === "opened" ? { text: `Opened${by(m.actedName)}`, tone: "ok" }
  : m.status === "failed" ? { text: m.error ?? "Couldn't send", tone: "bad" }
  : m.actedName ? { text: `Skipped by ${m.actedName}`, tone: "neutral" }
  : { text: `Not sent: ${(m.error ?? "no longer needed").replace(/^./, (c) => c.toLowerCase())}`, tone: "neutral" };
/** What somebody did in the last day can be undone. */
export function useUndo(m: HistoryItem) {
  const canWrite = useCanWrite();
  const [busy, setBusy] = useState(false);
  const recent = !!m.actedName && !!m.actedAt && Date.now() - Date.parse(m.actedAt) < 86_400_000;
  return { can: recent && canWrite, busy, undo: async () => { setBusy(true); const r = await act(() => api.post(`/api/messages/${m.id}`, { action: "undo" }), { title: "Back on the list" }); setBusy(false); return r; } };
}
export type HistoryStatus = "" | "opened" | "skipped" | "failed";
export const HISTORY_FILTERS: { value: HistoryStatus; label: string }[] = [{ value: "", label: "All" }, { value: "opened", label: "Opened" }, { value: "skipped", label: "Not sent" }, { value: "failed", label: "Not on WhatsApp" }];
export function useHistoryFilter() {
  const [status, setStatus] = useState<HistoryStatus>("");
  const [template, setTemplate] = useState<AnyTemplate | "">("");
  const [typed, setTyped] = useState(""), [q, setQ] = useState("");
  const [pages, setPages] = useState<string[]>([""]);
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 300); return () => clearTimeout(t); }, [typed]);
  const query = `${status && `&status=${status}`}${template && `&template=${template}`}${q && `&q=${encodeURIComponent(q)}`}`;
  useEffect(() => setPages([""]), [query]);
  return { status, setStatus, template, setTemplate, typed, setTyped, query, pages, more: (id: string) => setPages((p) => [...p, id]) };
}
/** Where one page of the history is read. */
export const historyPath = (query: string, before: string) => `/api/messages?view=history${query}${before && `&before=${before}`}`;
