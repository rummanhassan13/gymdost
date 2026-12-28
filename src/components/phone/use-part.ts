"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/**
 * A screen inside a screen, kept in the address: /app/settings?open=plans. So swiping back on an iPhone, or Back on
 * Android, returns to the screen it was opened from, a link can lead straight to it, and it is still there if the phone
 * had to load the app again. Show a `Part` (form.tsx) while `part` has its name.
 */
export function usePart() {
  const asked = useSearchParams()?.get("open") ?? null;
  const [closed, setClosed] = useState(false); // going back takes the browser a moment; the screen is gone at once
  useEffect(() => setClosed(false), [asked]);
  const open = useCallback((part: string) => { setClosed(false); history.pushState({ part: true }, "", `?open=${encodeURIComponent(part)}`); }, []);
  const close = useCallback(() => {
    setClosed(true);
    if (history.state?.part) history.back(); else history.replaceState(null, "", location.pathname); // came by a link: there is no list behind it
  }, []);
  return { part: closed ? null : asked, open, close };
}
