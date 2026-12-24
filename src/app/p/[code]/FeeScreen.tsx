"use client";
import { Camera, Check, CheckCircle2, Clock3, Copy as CopyIcon, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { cx } from "@/components/ui";
import { api, ApiError, useApi } from "@/lib/api";
import { fmtDate, pkr } from "@/lib/format";
import type { FeePage } from "@/lib/inbox";
import { TooBig, uploadForm } from "@/lib/shrink";
import { LANG_LABEL } from "@/lib/templates";
import type { Lang } from "@/lib/types";
import { COPY } from "./copy";

const STATUS = {
  received: { icon: Clock3, cls: "text-due" }, confirmed: { icon: CheckCircle2, cls: "text-paid" }, rejected: { icon: XCircle, cls: "text-overdue" }, cancelled: { icon: XCircle, cls: "text-overdue" },
} as const;

async function toClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the browser inside WhatsApp may not allow it */ }
  const t = document.createElement("textarea");
  t.value = text;
  t.style.position = "fixed";
  t.style.opacity = "0";
  document.body.appendChild(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* the number is on screen to type */ }
  t.remove();
  return ok;
}

/** What a member sees after tapping the link in a reminder. Made for a small phone and a slow connection. */
export function FeeScreen({ code, initial }: { code: string; initial: FeePage }) {
  const path = `/api/pay/${code}`;
  const { data, reload } = useApi<FeePage>(path, { fallbackData: initial, revalidateOnMount: false, refreshInterval: 30_000 });
  const p = data ?? initial;
  const [lang, setLang] = useState<Lang>(initial.lang);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const t = COPY[lang];
  const rtl = lang === "ur";
  const date = `\u2068${fmtDate(p.dueDate)}\u2069`; // kept left to right inside Urdu
  const money = `\u2068${pkr(p.due)}\u2069`;

  const send = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await api.post<{ repeat: boolean; page: FeePage }>(path, await uploadForm(file));
      setNote({ ok: true, text: r.repeat ? t.again : t.got });
      void reload(r.page, { revalidate: false });
    } catch (e) {
      const key = e instanceof TooBig || (e instanceof ApiError && e.status === 413) ? "too_big" : e instanceof ApiError ? e.code : "other";
      setNote({ ok: false, text: t.errors[key] ?? (key === "closed" ? t.closed : t.errors.other) });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <main lang={lang === "roman" ? "ur-Latn" : lang} dir={rtl ? "rtl" : "ltr"} className={cx("mx-auto min-h-screen w-full max-w-[480px] bg-chalk px-4 pb-10 pt-5", rtl && "urdu")}>
      <div dir="ltr" className="mb-4 flex justify-end gap-1 font-sans leading-normal" style={{ fontFamily: "var(--font-sans)" }}>
        {(["en", "roman", "ur"] as Lang[]).map((l) => (
          <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("rounded-full px-3 py-1.5 text-xs", lang === l ? "bg-iron text-white" : "text-ink-2 hover:bg-line")}>{LANG_LABEL[l]}</button>
        ))}
      </div>

      <section className="rounded-[18px] bg-iron p-5 text-white">
        <p className="text-sm text-white/70">{p.gym}</p>
        <h1 className="mt-1 text-[19px] font-extrabold tracking-[-0.028em]">{t.hello(p.firstName)}</h1>
        <div className="mt-5 border-t border-white/15 pt-4">
          {p.due > 0 && p.state !== "paid" ? (
            <>
              <p className="text-sm text-white/70">{t.due}</p>
              <p className="mt-1 text-[38px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }} dir="ltr"><bdi>{pkr(p.due)}</bdi></p>
              <p className={cx("mt-3 inline-block rounded-full px-3 py-1 text-sm", p.state === "soon" ? "bg-white/10" : "bg-marigold text-iron")}>{p.state === "late" ? t.late(date) : p.state === "today" ? t.today : t.soon(date)}</p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-[18px] font-semibold"><CheckCircle2 size={20} className="shrink-0 text-[#4cc38a]" /> {t.nothing}</p>
              <p className="mt-2 text-sm text-white/70">{t.paid(date)}{p.due > 0 ? ` · ${money}` : ""}</p>
            </>
          )}
        </div>
      </section>

      <section className="mt-4 rounded-[18px] border border-line bg-paper p-5">
        <h2 className="text-[17px] font-bold">{t.how}</h2>
        {p.raastId ? (
          <>
            <p className="mt-2 text-[15px] text-ink-2">{t.how1(money)}</p>
            <div className="mt-3 rounded-[12px] bg-chalk p-3">
              <p className="text-xs text-ink-3">{t.raast}</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <bdi dir="ltr" className="min-w-0 break-all text-[19px] font-semibold tabular-nums" style={{ fontFamily: "var(--font-sans)", lineHeight: 1.4 }}>{p.raastId}</bdi>
                <button onClick={async () => { if (await toClipboard(p.raastId)) { setCopied(true); setTimeout(() => setCopied(false), 2500); } }} className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-iron px-4 text-sm font-medium text-white">
                  {copied ? <Check size={16} /> : <CopyIcon size={16} />} <span aria-live="polite">{copied ? t.copied : t.copy}</span>
                </button>
              </div>
              {p.accountTitle && <p className="mt-2 text-sm text-ink-2">{t.title}: <bdi className="font-medium text-ink">{p.accountTitle}</bdi></p>}
            </div>
          </>
        ) : <p className="mt-2 text-[15px] text-ink-2">{t.noRaast}</p>}

        {p.open ? (
          <>
            <p className="mt-4 text-[15px] text-ink-2">{t.how2}</p>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={t.choose} tabIndex={-1} onChange={(e) => void send(e.target.files?.[0])} />
            <button onClick={() => input.current?.click()} disabled={busy} className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[14px] bg-marigold px-4 text-[16px] font-semibold text-iron disabled:opacity-60">
              <Camera size={20} className="shrink-0" /> {busy ? t.sending : t.choose}
            </button>
          </>
        ) : <p className="mt-4 rounded-[12px] bg-due-soft p-3 text-sm text-due">{t.closed}</p>}
        {note && <p role={note.ok ? "status" : "alert"} className={cx("mt-3 rounded-[12px] p-3 text-sm", note.ok ? "bg-paid-soft text-paid" : "bg-overdue-soft text-overdue")}>{note.text}</p>}
      </section>

      {p.sent.length > 0 && (
        <section className="mt-4 rounded-[18px] border border-line bg-paper p-5">
          <h2 className="text-[17px] font-bold">{t.sent}</h2>
          <ul className="mt-2 divide-y divide-line">
            {p.sent.map((s) => {
              const { icon: Icon, cls } = STATUS[s.status];
              const reason = s.status === "rejected" && s.reason ? (t.reasons as Record<string, string>)[s.reason] ?? s.reason : t.statusBody[s.status];
              return (
                <li key={s.at} className="flex gap-3 py-3">
                  <Icon size={20} className={cx("mt-0.5 shrink-0", cls)} />
                  <div className="min-w-0 flex-1">
                    <p className="flex justify-between gap-3 text-[15px] font-medium"><span className={cls}>{t.status[s.status]}</span><bdi className="text-xs font-normal text-ink-3">{fmtDate(s.at)}</bdi></p>
                    {reason && <p dir="auto" className="mt-0.5 text-sm text-ink-2">{reason}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="mt-5 text-center text-sm text-ink-3">{t.help}</p>
    </main>
  );
}
