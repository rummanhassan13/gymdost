/**
 * Runs after a build and reads the finished public pages for notes in square brackets that somebody still has to settle: [registered address],
 * [Lawyer to confirm.] and the like. On nafaro.app a page with blanks stops the build, so it can't go out unnoticed.
 * On any other address it only says so. PUBLISH_WITH_BLANKS=1 lets it through on purpose.
 */
import { existsSync, readFileSync } from "node:fs";
import { isLaunchAddress, SITE_URL } from "../src/lib/site";

const PAGES = { "/": "index", "/pricing": "pricing", "/security": "security", "/privacy": "privacy", "/terms": "terms", "/get-app": "get-app" };

/** The words people see, without scripts and tags. */
const words = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, " ");
export const blanksIn = (html: string) => [...new Set(words(html).match(/\[[A-Za-z][^\][]{3,200}\]/g) ?? [])];

export function launchCheck(o: { dir?: string; url?: string; allow?: boolean; log?: (s: string) => void } = {}) {
  const { dir = ".next/server/app", url = SITE_URL, allow = process.env.PUBLISH_WITH_BLANKS === "1", log = console.log } = o;
  const found: string[] = [];
  for (const [path, name] of Object.entries(PAGES)) {
    const file = `${dir}/${name}.html`;
    if (!existsSync(file)) throw new Error(`The build made no page for ${path}, so it can't be checked.`);
    for (const b of blanksIn(readFileSync(file, "utf8"))) found.push(`${path}: ${b}`);
  }
  if (!found.length) return log("The public pages have no blanks left.");
  log(`Still to fill in on the public pages (src/lib/company.ts, src/app/privacy, src/app/terms):\n${found.map((f) => `  ${f}`).join("\n")}`);
  if (isLaunchAddress(url) && !allow) throw new Error("These would show on nafaro.app, so the build stops here. Settle them, or set PUBLISH_WITH_BLANKS=1 to publish anyway.");
}

if (process.argv[1]?.endsWith("launch-check.ts")) try { launchCheck(); } catch (err) { console.error((err as Error).message); process.exit(1); }
