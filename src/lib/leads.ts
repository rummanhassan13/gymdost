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

/** Every place a visit can be counted under. A short fixed list, so an address somebody made up can't add a new one. */
export const SOURCES = {
  direct: "Typed the address or opened a saved link", google: "Google", google_ads: "Google ads", facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp", tiktok: "TikTok",
  youtube: "YouTube", linkedin: "LinkedIn", x: "X", ai: "AI chats", other_search: "Other search engines", other: "Other websites",
} as const;
export type VisitSource = keyof typeof SOURCES;
const KNOWN: [VisitSource, RegExp][] = [
  ["instagram", /instagram|^ig$/], ["whatsapp", /whatsapp|^wa(\.me)?$/], ["tiktok", /tiktok/], ["youtube", /youtu\.?be/], ["linkedin", /linkedin|^lnkd\.in$/],
  ["ai", /chatgpt|openai|claude|perplexity|gemini|copilot/], ["facebook", /facebook|^fb(\.com|\.me)?$|messenger/], ["x", /^x$|(^|\.)x\.com$|twitter|^t\.co$/], ["google", /google/], ["other_search", /bing|duckduckgo|yahoo|ecosia/],
];
/** The label on the link (utm_source) says more than the site it was on, so it counts first. */
export function visitSource(v: Pick<Visit, "source" | "medium" | "click" | "from">): VisitSource {
  const find = (s: string) => KNOWN.find(([, re]) => re.test(s.toLowerCase()))?.[0];
  const named = v.source ? find(v.source) ?? "other" : undefined;
  if (v.click === "google" || (named === "google" && /cpc|ppc|paid|ads?$/i.test(v.medium))) return "google_ads";
  return named ?? (v.from ? find(v.from) ?? "other" : v.click === "facebook" ? "facebook" : "direct");
}
