"use client";
import { ArrowRight, ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { CHAT, type ChatLink, type ChatReply, type ChatStatus, type ChatTurn } from "@/lib/chat";
import type { Asked } from "./ChatWidget";
import { Mark } from "./Mark";

/** One message on screen. `failed`: it never got an answer, so later questions leave it out. */
export interface Item extends ChatTurn { id: number; links?: ChatLink[]; next?: string[]; failed?: boolean }

const STARTERS = ["What does it cost?", "What does the AI do?", "Fingerprint machine chalegi?", "How do I begin?"];
const WELCOME = "Salam! What would you like to know about Nafaro?\nPick a question or type your own, in English or Roman Urdu.";
const LINE = { ai: "AI assistant. It can make mistakes, so check anything important.", ready: "Quick answers from the Nafaro team.", unknown: "Prices, the door, getting started: ask away." };
const PHONE = "(max-width: 639px), (max-height: 479px)"; // the same as in chat.css
const WAIT = 45_000;

/** What the server gets: the last turns that were answered, plus the new one, starting with the visitor. */
export function lastTurns(items: Item[]): ChatTurn[] {
  const turns = items.filter((i) => !i.failed).slice(-CHAT.maxTurns);
  return turns.slice(turns.findIndex((t) => t.role === "visitor")).map(({ role, text }) => ({ role, text }));
}
/** Mostly Arabic script, so it's set in the Urdu font. */
export const isUrdu = (t: string) => (t.match(/\p{Script=Arabic}/gu)?.length ?? 0) * 2 > (t.match(/\p{L}/gu)?.length ?? 0);
const ownPage = (l: ChatLink) => /^(\/(?![/\\])|#)/.test(l.href);

function usePhone() {
  const [phone, setPhone] = useState(() => !!window.matchMedia?.(PHONE).matches);
  useEffect(() => {
    const m = window.matchMedia?.(PHONE), set = () => setPhone(!!m?.matches);
    m?.addEventListener("change", set);
    return () => m?.removeEventListener("change", set);
  }, []);
  return phone;
}

/** Stays on the page once opened, so closing it doesn't lose the conversation. Nothing is stored in the browser. */
export function ChatPanel({ open, onClose, asked }: { open: boolean; onClose: () => void; asked: Asked | null }) {
  const [items, setItems] = useState<Item[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [mode, setMode] = useState<keyof typeof LINE | null>(null);
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const ids = useRef(0), run = useRef(0), begun = useRef(false), answered = useRef(0);
  const last = items.at(-1);

  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    api.get<ChatStatus>("/api/chat").catch(() => null).then((s) => setMode((m) => m ?? s?.mode ?? "unknown")); // a reply may have told us first
  }, []);

  /** After a tap on something that then goes away. On phones not the input, so the keyboard doesn't jump up over the answer. */
  const rest = () => (phone ? box : input).current?.focus({ preventScroll: true });

  const send = (question: string, before = items) => {
    const q = question.trim().slice(0, CHAT.maxText);
    if (!q || busy) return false;
    const item: Item = { id: ++ids.current, role: "visitor", text: q }, thread = [...before, item], mine = ++run.current;
    setItems(thread); setBusy(true); setError("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new ApiError(0, "slow", "This is taking too long. Try again.")), WAIT); });
    void Promise.race([api.post<ChatReply>("/api/chat", { turns: lastTurns(thread) }), late])
      .then((r) => {
        if (mine !== run.current) return;
        if (!r?.text) throw new Error("empty reply");
        setMode(r.mode);
        setItems((t) => [...t, { id: ++ids.current, role: "nafaro", text: r.text, links: (r.links ?? []).filter(ownPage), next: r.next ?? [] }]);
      })
      .catch((e) => {
        if (mine !== run.current) return;
        setItems((t) => t.map((i) => (i.id === item.id ? { ...i, failed: true } : i)));
        setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      })
      .finally(() => { clearTimeout(timer); if (mine === run.current) setBusy(false); });
    return true;
  };
  const tap = (q: string) => { if (send(q)) rest(); };
  const submit = (e?: FormEvent) => { e?.preventDefault(); if (send(text)) setText(""); input.current?.focus({ preventScroll: true }); };
  const startOver = () => { run.current++; setItems([]); setBusy(false); setError(""); setText(""); rest(); };

  // A question from a button on the page
  useEffect(() => {
    if (!asked || answered.current === asked.n) return;
    answered.current = asked.n;
    if (!send(asked.text)) setText((t) => t || asked.text.slice(0, CHAT.maxText));
  });

  useEffect(() => { if (open) input.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing) onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, onClose]);

  // Phones: the page behind stays still.
  useEffect(() => {
    if (!open || !phone) return;
    const { style } = document.documentElement, before = style.overflow;
    style.overflow = "hidden";
    return () => { style.overflow = before; };
  }, [open, phone]);

  // The newest message in view: its end, or its first line if it's taller than the panel.
  const follow = () => {
    const s = scroller.current, m = s?.querySelector<HTMLElement>("[data-last]");
    if (s && m) s.scrollTop = Math.min(s.scrollHeight - s.clientHeight, m.offsetTop - 16);
  };
  useLayoutEffect(follow, [items, busy, error]);

  // The keyboard covers part of the screen without telling the page's layout. Zoomed in, the visible part says nothing about it.
  useEffect(() => {
    const v = window.visualViewport;
    if (!open || !v) return;
    const fit = () => {
      const s = box.current?.style;
      if (!s || v.scale > 1.01) return;
      const h = `${Math.round(v.height)}px`, taller = s.getPropertyValue("--vv-height") !== h;
      s.setProperty("--vv-height", h);
      s.setProperty("--vv-top", `${Math.round(v.offsetTop)}px`);
      s.setProperty("--vv-below", `${Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop))}px`);
      if (taller) follow();
    };
    fit();
    v.addEventListener("resize", fit); v.addEventListener("scroll", fit);
    return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); };
  }, [open]);

  useLayoutEffect(() => {
    const t = input.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(116, Math.max(44, t.scrollHeight))}px`; // one to four lines
  }, [text, phone]);

  const keepInside = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !phone || !box.current) return;
    const all = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],textarea")], end = e.shiftKey ? all[0] : all.at(-1);
    if (document.activeElement !== end && !(e.shiftKey && document.activeElement === box.current)) return;
    e.preventDefault();
    (e.shiftKey ? all.at(-1) : all[0])?.focus();
  };

  /** A place on this same page: go there ourselves, after the page is free to scroll again. */
  const follows = (e: MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (phone) onClose();
    const to = new URL(href, location.href), place = to.pathname === location.pathname && to.hash ? document.getElementById(to.hash.slice(1)) : null;
    if (!place) return;
    e.preventDefault();
    history.replaceState(history.state, "", to.hash);
    setTimeout(() => place.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 30);
  };

  const chips = busy || error ? [] : last ? (last.next ?? []) : STARTERS;
  return (
    <>
      <div aria-hidden inert={!open} onClick={onClose} className="chat-shade bg-iron/55" />
      <div
        ref={box}
        role="dialog"
        aria-modal={phone && open ? true : undefined}
        aria-labelledby="chat-title"
        aria-describedby="chat-line"
        aria-hidden={!open || undefined}
        inert={!open}
        tabIndex={-1}
        onKeyDown={keepInside}
        className="chat-panel flex flex-col overflow-hidden bg-chalk text-ink shadow-[0_30px_80px_-24px_rgba(15,24,28,.6)] outline-none ring-1 ring-white/30"
      >
        <header className="relative shrink-0 overflow-hidden bg-iron pb-4 pl-5 pr-2 pt-2 text-white">
          <Arms />
          <div className="relative flex h-11 items-center gap-3">
            <Mark size={32} />
            <h2 id="chat-title" className="mr-auto whitespace-nowrap text-[20px] font-bold tracking-[-0.02em]">Ask Nafaro</h2>
            {items.length > 0 && <button type="button" onClick={startOver} className="h-11 rounded-[10px] px-2.5 text-[15px] font-medium text-[#c9d3d4] hover:text-white">Start over</button>}
            <button type="button" onClick={onClose} aria-label="Close the chat" className="flex size-11 items-center justify-center rounded-[10px] text-[#c9d3d4] hover:text-white"><X size={22} strokeWidth={1.75} /></button>
          </div>
          <p id="chat-line" className="relative mt-1 min-h-[19px] pr-6 text-pretty text-[13px] leading-[19px] text-[#c9d3d4]">{mode && LINE[mode]}</p>
        </header>

        <div ref={scroller} className="chat-light relative flex-1 overflow-y-auto overscroll-contain scroll-smooth px-5 pb-5 pt-5">
          <div role="log" aria-live="polite" aria-label="Conversation" className="space-y-5">
            <Said by="nafaro" text={WELCOME} />
            {items.map((i) => (
              <div key={i.id} data-last={i === last ? "" : undefined} className="chat-in">
                <Said by={i.role} text={i.text} faded={i.failed} />
                {i.failed && i !== last && <p className="mt-1.5 text-right text-[13px] text-ink-3">Not answered</p>}
                {!!i.links?.length && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {i.links.map((l) => (
                      <Link key={l.href + l.label} href={l.href} onClick={(e) => follows(e, l.href)} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-iron bg-white px-4 py-2 text-[15px] font-semibold hover:bg-iron hover:text-white">
                        {l.label} <ArrowRight size={17} aria-hidden className="shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="chat-in py-1"><Mark size={38} moving /><span className="sr-only">Nafaro is answering</span></div>}
            {error && (
              <div className="chat-in flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] border border-line-strong bg-white py-1.5 pl-4 pr-1.5">
                <p className="min-w-[150px] flex-1 py-1.5 text-[15px]">{error}</p>
                <button type="button" onClick={() => { if (last && send(last.text, items.slice(0, -1))) rest(); }} className="h-11 rounded-[10px] px-3 text-[15px] font-semibold underline decoration-marigold decoration-2 underline-offset-4 hover:bg-chalk">Try again</button>
              </div>
            )}
          </div>
          {chips.length > 0 && (
            <ul key={last?.id ?? 0} aria-label="Questions you can ask" className="chat-in mt-5 flex flex-wrap gap-2">
              {chips.map((q) => (
                <li key={q} className="max-w-full">
                  <button type="button" dir="auto" onClick={() => tap(q)} className={`min-h-11 rounded-[22px] border border-edge bg-white px-4 py-2 text-start text-[15px] leading-snug hover:border-iron hover:bg-iron hover:text-white ${isUrdu(q) ? "urdu" : ""}`}>{q}</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form onSubmit={submit} className="chat-light chat-composer shrink-0 border-t border-line px-3 pt-3">
          <div className="flex items-end gap-1 rounded-[14px] border border-edge bg-white p-1 focus-within:border-iron focus-within:ring-1 focus-within:ring-iron">
            <textarea
              ref={input}
              rows={1}
              dir="auto"
              value={text}
              maxLength={CHAT.maxText}
              enterKeyHint="send"
              aria-label="Your question"
              aria-describedby="chat-note"
              placeholder="Type your question"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
              className="min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[16px] leading-6 outline-none placeholder:text-ink-3"
            />
            {/* mousedown: tapping it leaves the keyboard up */}
            <button type="submit" aria-label="Send" disabled={busy || !text.trim()} onMouseDown={(e) => e.preventDefault()} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-iron text-white transition-colors hover:bg-iron-2 disabled:bg-line disabled:text-ink-3"><ArrowUp size={21} strokeWidth={2.25} /></button>
          </div>
          <div className="flex items-center justify-between gap-3 px-1 text-[13px] text-ink-3">
            <p id="chat-note">Don&apos;t share members&apos; details here. <Link href="/privacy" className="inline-block py-3 underline underline-offset-2 hover:text-ink">Privacy</Link></p>
            {text.length > CHAT.maxText - 80 && <p className={`num shrink-0 ${text.length >= CHAT.maxText ? "font-semibold text-overdue" : ""}`}>{text.length} / {CHAT.maxText}</p>}
          </div>
        </form>
      </div>
    </>
  );
}

/** One message, always as plain text. The visitor's is a charcoal bubble, ours stands on the chalk. */
function Said({ by, text, faded }: { by: ChatTurn["role"]; text: string; faded?: boolean }): ReactNode {
  const own = by === "visitor", urdu = isUrdu(text) ? "urdu text-[17px]" : "text-[15px] leading-[1.55]";
  return (
    <div className={own ? "flex justify-end" : ""}>
      <span className="sr-only">{own ? "You:" : "Nafaro:"}</span>
      <p dir="auto" className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${urdu} ${own ? `max-w-[85%] rounded-[18px] rounded-br-[6px] px-4 py-2.5 text-white ${faded ? "bg-ink-2" : "bg-iron"}` : "max-w-[34em] text-pretty"}`}>{text}</p>
    </div>
  );
}

/** The arms of the logo, big and cropped, a tone lighter than the header */
function Arms() {
  return <span aria-hidden className="pointer-events-none absolute -right-14 -top-10 text-iron-2 [&_circle]:hidden"><Mark size={230} /></span>;
}
