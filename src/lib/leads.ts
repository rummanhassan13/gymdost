/** What the "Book a demo" form, the team's email and the admin list say to each other. */
export const GYM_SIZES = { under_100: "Under 100", "100_to_250": "100 to 250", "250_to_500": "250 to 500", over_500: "More than 500" } as const;
export type GymSize = keyof typeof GYM_SIZES;

/** Where a visitor came from. Only what names the ad or the site, never the click number Google or Facebook adds for one person. */
export interface Visit { source: string; medium: string; campaign: string; content: string; click: "" | "google" | "facebook"; from: string; page: string }

/**
 * Reads it when the form is sent. The browser itself remembers the first address of this visit until the page is closed or
 * loaded again, so nothing is stored, and an ad that opened /pricing still counts when the form is sent on the homepage.
 */
export function readVisit(): Visit {
  const first = new URL((performance.getEntriesByType?.("navigation")[0]?.name) || location.href, location.href), q = first.searchParams;
  let from = "";
  try { from = new URL(document.referrer).hostname; } catch { /* opened directly */ }
  const utm = (k: string) => q.get(`utm_${k}`) ?? "";
  return {
    source: utm("source"), medium: utm("medium"), campaign: utm("campaign"), content: utm("content"),
    click: q.has("gclid") ? "google" : q.has("fbclid") ? "facebook" : "", from: from === location.hostname ? "" : from, page: publicPage(first.pathname),
  };
}

/** Fee links, password links and the entrance page are secrets in themselves: somebody who began there is never reported with the address. */
export const publicPage = (path: string) => (/^\/(?:p|link|c|d|app|admin)(?:\/|$)/.test(path) ? "" : path);

/** One line for the team: "instagram / paid · campaign launch · opened /pricing first". Empty when somebody simply typed the address. */
export const visitLine = (v: Visit) => [
  [v.source, v.medium].filter(Boolean).join(" / "),
  v.campaign && `campaign ${v.campaign}`,
  v.content && `ad ${v.content}`,
  v.click === "google" ? "clicked a Google ad" : v.click === "facebook" ? "clicked on Facebook or Instagram" : "",
  v.from && `from ${v.from}`,
  v.page && v.page !== "/" && `opened ${v.page} first`,
].filter(Boolean).join(" · ");
