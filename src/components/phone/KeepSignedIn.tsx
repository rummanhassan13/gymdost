"use client";
import { useEffect } from "react";
import { api } from "@/lib/api";

/** The installed app, on something you hold: not a browser tab, and not an app window on the desk's shared computer. */
const installedPhone = () => {
  const is = (q: string) => window.matchMedia?.(q)?.matches ?? false;
  return (is("(display-mode: standalone)") || (navigator as Navigator & { standalone?: boolean }).standalone === true) && is("(pointer: coarse)");
};

/** Tells the server once per opening that this is the installed app, so the person stays signed in (keepSignedIn in src/server/auth.ts). */
export function KeepSignedIn() {
  useEffect(() => {
    if (!installedPhone()) return;
    // The second call uses the new key straight away, which is what makes the longer sign-in count. If either is lost, the next opening does it.
    api.post<{ kept: boolean }>("/api/account/app-session").then((r) => { if (r.kept) return api.get("/api/me"); }).catch(() => {});
  }, []);
  return null;
}
