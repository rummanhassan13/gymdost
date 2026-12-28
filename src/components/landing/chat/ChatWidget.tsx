"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import "./chat.css";
import type { ChatPanel } from "./ChatPanel";
import { Mark } from "./Mark";

/** A question to send as soon as the chat is open. A new `n` means asked again. */
export interface Asked { text: string; n: number }

const load = () => import("./ChatPanel").then((m) => m.ChatPanel);

/**
 * The chat on the website: the button, and the panel, which only loads when somebody wants it.
 * Any button on the page opens it too: <button data-open-chat data-ask="What does it cost?">. With data-ask the question is sent at once.
 */
export function ChatWidget() {
  const [ready, setReady] = useState(false), [open, setOpen] = useState(false), [failed, setFailed] = useState(false);
  const [Panel, setPanel] = useState<typeof ChatPanel | null>(null), [asked, setAsked] = useState<Asked | null>(null);
  const launcher = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);

  const show = useCallback((from: HTMLElement | null, question = "") => {
    opener.current = from;
    if (question.trim()) setAsked((a) => ({ text: question, n: (a?.n ?? 0) + 1 }));
    setFailed(false); setOpen(true);
    load().then((P) => setPanel(() => P), () => { setOpen(false); setAsked(null); setFailed(true); });
  }, []);
  const close = useCallback(() => setOpen(false), []);

  // The button waits for the opening animation.
  useEffect(() => {
    const intro = document.getElementById("nafaro-intro");
    if (!intro || intro.hidden) return setReady(true);
    const watch = new MutationObserver(() => { if (intro.hidden) { watch.disconnect(); setReady(true); } });
    watch.observe(intro, { attributes: true, attributeFilter: ["hidden"] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const from = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-open-chat]") : null;
      if (!from) return;
      e.preventDefault();
      show(from, from.dataset.ask);
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [show]);

  // Closed: back to whatever opened it.
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open) (opener.current?.isConnected ? opener.current : launcher.current)?.focus({ preventScroll: true });
    was.current = open && !!Panel;
  }, [open, Panel]);

  const loading = open && !Panel;
  return (
    <div className="print:hidden">
      {ready && (
        <button
          ref={launcher}
          type="button"
          data-open-chat=""
          aria-haspopup="dialog"
          aria-expanded={open}
          inert={open && !loading}
          onPointerEnter={() => void load().catch(() => {})}
          onFocus={() => void load().catch(() => {})}
          className="chat-launcher flex size-14 items-center justify-center rounded-panel bg-iron text-white shadow-[0_14px_34px_-12px_rgba(15,24,28,.65)] ring-[1.5px] ring-white/45 hover:bg-iron-2 focus-visible:rounded-panel sm:w-auto sm:gap-3 sm:pl-6 sm:pr-5"
        >
          <span className="sr-only font-display text-[17px] font-semibold tracking-[-0.01em] sm:not-sr-only">Ask Nafaro</span>
          <Mark size={30} moving={loading} className="translate-y-px" />
        </button>
      )}
      <p role="status" className={failed ? "chat-launcher mb-[68px] max-w-[260px] rounded-[14px] bg-white px-4 py-3 text-[15px] text-ink shadow-lg" : "sr-only"}>
        {failed && "The chat didn't load. Check the internet and try again."}
      </p>
      {Panel && <Panel open={open} onClose={close} asked={asked} />}
    </div>
  );
}
