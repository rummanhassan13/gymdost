"use client";
import { useEffect } from "react";

/** Starts the app's service worker, for the dashboard only: the website, the sign-in pages and members' pages stay without one. */
export function RegisterWorker() {
  useEffect(() => {
    // While developing, files change under the same name
    if (process.env.NODE_ENV === "development") return;
    navigator.serviceWorker?.register("/sw.js", { scope: "/app", updateViaCache: "none" }).catch(() => { /* the app works without it */ });
  }, []);
  return null;
}
