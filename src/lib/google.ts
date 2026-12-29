import { isLaunchAddress } from "./site";

/**
 * Google's tag (a Tag Manager container; Google Analytics is added inside it, docs/GOOGLE.md). It counts visits to the website
 * and nothing else: it is never on the dashboard, the sign-in pages, /admin, members' fee pages or the entrance page, whose
 * addresses and texts would tell Google about gyms and their members.
 */
export const GOOGLE_TAG = "GTM-NGTKF4JQ";

/** The website's own pages. Only these have the tag, and only these may reach Google (next.config.ts). */
export const TAG_PAGES = ["/", "/pricing", "/security", "/privacy", "/terms", "/get-app"];

/** Only when the site is built for nafaro.app itself, so trial addresses, tests and developers' computers are never counted. */
export const googleTagOn = () => isLaunchAddress(process.env.APP_URL ?? "");

/** What the tag loads and where it reports to, from Google's list for Analytics without ad features: https://developers.google.com/tag-platform/security/guides/csp */
export const GOOGLE_MAY = {
  script: ["https://www.googletagmanager.com"],
  img: ["https://www.googletagmanager.com", "https://*.google-analytics.com"],
  connect: ["https://www.googletagmanager.com", "https://*.google-analytics.com", "https://*.google.com"],
};

/** Tells the tag that somebody asked for a demo. Only that it happened: never the name, number or anything else from the form. */
export function countDemoRequest() {
  (window as { dataLayer?: unknown[] }).dataLayer?.push({ event: "generate_lead" });
}
