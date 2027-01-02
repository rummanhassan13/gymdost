import "server-only";
import { z } from "zod";
import { publicPage, visitSource } from "@/lib/leads";
import { COUNTED_PAGES } from "@/lib/site-visits";
import { withSystem } from "./db";

/** One line of plain text, cut short instead of refused: a strange ad address must never cost us the request. */
const line = (max: number) => z.string().transform((s) => s.replace(/[\p{C}\p{Z}<>]+/gu, " ").trim().slice(0, max)).catch("");
/** Where a visitor came from, as the browser tells it (src/lib/leads.ts). */
export const Visit = z.object({ source: line(60), medium: line(60), campaign: line(80), content: line(80), click: z.enum(["", "google", "facebook"]).catch(""), from: line(80), page: line(80).transform(publicPage) });

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|python|curl|wget/i;

/**
 * Adds one to today's totals. Only totals are kept: never an address, a browser or anything else that points to one person.
 * Every value comes from a short list, so nobody can fill the table with made-up pages or sources.
 */
export async function countView(i: { page: string; arrived: boolean; visit: z.infer<typeof Visit> }, browser: string) {
  if (!COUNTED_PAGES.includes(i.page) || !browser || BOT.test(browser)) return;
  const device = /Mobi|Android|iPhone|iPad/i.test(browser) ? "phone" : "computer";
  await withSystem((tx) => tx`insert into site_visits as v (day, page, source, device, visits, views)
    values ((app_now() at time zone 'Asia/Karachi')::date, ${i.page}, ${visitSource(i.visit)}, ${device}, ${i.arrived ? 1 : 0}, 1)
    on conflict (day, page, source, device) do update set visits = v.visits + excluded.visits, views = v.views + 1`);
}
