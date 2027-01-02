"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { readVisit } from "@/lib/leads";

let last = "";
/**
 * Tells our own server that a page of the website was opened, for the totals under Admin, Visits and usage. It stores nothing in the
 * browser. Somebody "arrived" when the page was opened fresh and not from another page of ours.
 */
export function CountVisit() {
  const path = usePathname();
  useEffect(() => {
    if (!path || path === last || navigator.webdriver) return;
    const fresh = !last && (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "navigate";
    last = path;
    let ours = false;
    try { ours = new URL(document.referrer).host === location.host; } catch { /* opened directly */ }
    fetch("/api/visit", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ page: path, arrived: fresh && !ours, visit: readVisit() }) }).catch(() => {});
  }, [path]);
  return null;
}
