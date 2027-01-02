import { TAG_PAGES } from "./google";

/** Pages whose visits we count ourselves: the website's own, and sign-up. Never the dashboard, a member's page or a private link. */
export const COUNTED_PAGES = [...TAG_PAGES, "/signup"];
export const PAGE_NAME: Record<string, string> = { "/": "Homepage", "/pricing": "Pricing", "/security": "Security", "/privacy": "Privacy policy", "/terms": "Terms", "/get-app": "Get the phone app", "/signup": "Sign-up page" };
