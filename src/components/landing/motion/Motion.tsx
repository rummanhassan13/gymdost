"use client";
import { useEffect, useRef } from "react";
import { startMotion } from "./engine";
import "./motion.css";

/** Runs before the page is drawn, so nothing jumps. If the page's own script never arrives, everything is shown after all. */
const SCRIPT = `if(!matchMedia("(prefers-reduced-motion: reduce)").matches){var d=document.documentElement;d.dataset.motion="";setTimeout(function(){window.nafaroMoves||delete d.dataset.motion},5000)}`;

/** The yellow dot that leads down the page, and everything that moves with the scroll. First child of the page's wrapper. */
export function Motion() {
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const html = document.documentElement;
    (window as { nafaroMoves?: boolean }).nafaroMoves = true;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    if (calm.matches) return;
    html.dataset.motion = "";
    const stop = startMotion(dot.current!.parentElement!, dot.current!);
    return () => { stop(); delete html.dataset.motion; };
  }, []);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      <span ref={dot} aria-hidden className="mo-dot" />
    </>
  );
}
