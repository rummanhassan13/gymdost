import { COMPANY } from "@/lib/company";
import { FAQ } from "@/lib/faq";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";
import { FEATURES, PAGES } from "@/lib/seo";
import { absolute } from "@/lib/site";
import { SOCIAL } from "@/lib/social";
import { PRICES_ARE_DRAFT } from "@/server/chat/ready";

export const dynamic = "force-static";

/** The website in one plain page for AI assistants (llmstxt.org), made from the same files as the pages. */
const TEXT = `# Nafaro

> Nafaro is AI-powered gym management software for gyms in Pakistan. Members, fees, attendance, staff and the fingerprint door are on one dashboard, on a phone or computer.

Designed and built in Lahore by ${COMPANY.brand}, an AI-powered product studio.

## What it does today

${FEATURES.map((f) => `- ${f}`).join("\n")}

## AI

- Today: AI reads payment receipts (amount, date and transaction ID). Nafaro finds the member and flags a receipt that was used before or is short. A person always confirms the money.
- Not yet: AI agents that work inside the dashboard are being built next. There is no date, and no public API today.

## Prices${PRICES_ARE_DRAFT ? " (a draft until launch, they can still change)" : ""}

- Flat prices by gym size, nothing per member.
- Starter: ${PRICE_TEXT.starter}.
- Standard: ${PRICE_TEXT.standard}.
- Large: ${PRICE_TEXT.large}.
- ${PRICE_TEXT.door}.
- The first ${PRICING.trialDays} days are free with every feature. No card needed.
- After the trial a gym stays for at least ${PRICING.minMonths} months.
- No setup fee: the visit, setting up Nafaro and training the staff are free on every plan. Connecting Nafaro to a fingerprint machine and door lock a gym already has installed costs ${PRICE_TEXT.machine}, after we check the model.
- Members pay the gym directly. Nafaro never holds the money and takes no share.

## Questions gym owners ask

${FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}

## Pages

${Object.values(PAGES).map((p) => `- [${p.name}](${absolute(p.path)}): ${p.description}`).join("\n")}

## Contact

- Book a demo: ${absolute("/")}/#demo
- Email: ${COMPANY.email}
${SOCIAL.map((s) => `- ${s.name}: ${s.url}`).join("\n")}
`;

export const GET = () => new Response(TEXT, { headers: { "content-type": "text/plain; charset=utf-8" } });
