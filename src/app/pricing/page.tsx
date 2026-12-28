import { Check } from "lucide-react";
import Link from "next/link";
import { PriceCalculator } from "@/components/Calculators";
import { JsonLd } from "@/components/JsonLd";
import { PageTop, Section, SitePage } from "@/components/marketing";
import { pkr } from "@/lib/format";
import { PRICING } from "@/lib/pricing";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("pricing");

const PLANS = [
  {
    name: "Starter",
    price: pkr(PRICING.starter.monthly),
    per: `a month, up to ${PRICING.starter.maxMembers} active members`,
    for: "Neighbourhood gyms getting off the register",
    items: [
      "Members, plans and renewal dates",
      "Fee reminders ready each morning, sent with a tap from your gym's phone",
      "Payment inbox with screenshot checking",
      "QR check-in",
      "Cash ledger and a record of who did what",
      "Evening summary for the owner",
      "Staff roles and 2-step login",
      "Members coming less often, flagged",
    ],
  },
  {
    name: "Standard",
    price: pkr(PRICING.standard.perMember),
    per: `per active member a month${PRICING.standard.minimum ? `, at least ${pkr(PRICING.standard.minimum)}` : ""}`,
    for: `Gyms with a fingerprint machine or more than ${PRICING.starter.maxMembers} members`,
    featured: true,
    items: [
      "Everything in Starter",
      "Any number of members",
      "Fingerprint door: paused when unpaid, opened again when you confirm the payment",
    ],
  },
];

export default function PricingPage() {
  return (
    <SitePage before={<JsonLd page="pricing" />}>
      <PageTop title="Priced per member, so it grows with you.">Free for {PRICING.trialDays} days with every feature. Members who are frozen, or more than 30 days late, don&apos;t count. Pay monthly, stop any month, and take your members, payments and check-ins with you.</PageTop>
        <Section className="py-12 md:py-16">
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr_0.9fr]">
            {PLANS.map((p) => (
              <div key={p.name} className={`flex flex-col rounded-panel border p-7 ${p.featured ? "border-iron bg-iron text-white" : "border-line bg-paper"}`}>
                <h2 className="text-[22px] font-bold">{p.name}</h2>
                <p className={`mt-1 text-[15px] ${p.featured ? "text-white/65" : "text-ink-3"}`}>{p.for}</p>
                <p className="mt-6 font-display text-[44px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
                  {p.price}
                </p>
                <p className={`mt-1 text-[15px] ${p.featured ? "text-white/65" : "text-ink-3"}`}>{p.per}</p>
                <ul className="mt-6 flex-1 space-y-2.5 text-[15px]">
                  {p.items.map((it) => (
                    <li key={it} className="flex gap-2.5">
                      <Check size={18} className={`mt-0.5 shrink-0 ${p.featured ? "text-marigold" : "text-paid"}`} />
                      {it}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/#demo"
                  className={`mt-8 inline-flex h-11 items-center justify-center rounded-[10px] text-[16px] font-semibold ${p.featured ? "bg-marigold text-iron hover:bg-[#dda000]" : "border border-line-strong hover:bg-chalk"}`}
                >
                  Book a demo
                </Link>
              </div>
            ))}
            <div className="space-y-4">
              <PriceCalculator />
              <div className="rounded-panel border border-line bg-paper p-6 text-sm text-ink-2">
                <p className="font-semibold text-ink">Setup visit: {pkr(PRICING.setupVisit)} once</p>
                <p className="mt-1">Optional, and free for our first 10 gyms. Includes importing your register, connecting the machine and training staff. <Link href="/#demo" className="font-medium text-ink underline">Ask for it in your demo</Link></p>
              </div>
            </div>
          </div>
        </Section>

        <Section className="bg-paper py-14 md:py-16">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-[24px] font-bold leading-tight md:text-[28px]">What about WhatsApp charges?</h2>
              <p className="mt-3 text-ink-2">
                There are none from us. Nafaro writes each reminder and receipt, and your staff send it with a tap from the WhatsApp already on your gym&apos;s phone. Members see your own number and can reply to you.
              </p>
              <h2 className="mt-8 text-[24px] font-bold leading-tight md:text-[28px]">How do I pay Nafaro?</h2>
              <p className="mt-3 text-ink-2">By bank transfer or Raast. When your trial ends you get an invoice for the coming month, with {PRICING.payWithinDays} days to pay it. If you pay late, you can still see and export everything, and your door keeps letting in members who were paid up.</p>
            </div>
            <div>
              <h2 className="text-[24px] font-bold leading-tight md:text-[28px]">Do you take a cut of fees?</h2>
              <p className="mt-3 text-ink-2">No. Members pay you directly, into your own Raast ID, wallet or bank account. Nafaro never holds your money and takes no percentage.</p>
            </div>
          </div>
        </Section>
    </SitePage>
  );
}
