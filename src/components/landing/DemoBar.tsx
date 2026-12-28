"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

/** Phones: "Book a demo" stays within reach of the thumb, beside the chat button. Away on the first screen and at the form itself. */
export function DemoBar() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let form = false;
    const look = () => setOn(!form && window.scrollY > window.innerHeight * 0.8);
    const target = document.getElementById("demo"), io = new IntersectionObserver(([e]) => { form = e.isIntersecting; look(); });
    if (target) io.observe(target);
    addEventListener("scroll", look, { passive: true });
    look();
    return () => { io.disconnect(); removeEventListener("scroll", look); };
  }, []);
  return (
    <Link href="/#demo" inert={!on} className={`fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] left-4 right-[88px] z-30 flex h-14 items-center justify-center rounded-panel bg-marigold text-[17px] font-semibold text-iron shadow-[0_14px_34px_-12px_rgba(15,24,28,.65)] transition duration-300 motion-reduce:transition-none sm:hidden print:hidden ${on ? "" : "translate-y-24 opacity-0"}`}>
      Book a demo
    </Link>
  );
}
