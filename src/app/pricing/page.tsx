import { Check } from "lucide-react";
import Link from "next/link";
import { PriceCalculator } from "@/components/Calculators";
import { JsonLd } from "@/components/JsonLd";
import { PageTop, Section, SitePage } from "@/components/marketing";
import { num, pkr } from "@/lib/format";
import { PLAN_LABEL, PLANS, PRICE_TEXT, PRICING } from "@/lib/pricing";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("pricing");

const CARDS = {
  starter: {
    per: `a month, up to ${num(PRICING.starter.maxMembers)} active members`,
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
      `Works with your gym's fingerprint door for ${pkr(PRICING.starterDoor)} more a month`,
    ],
  },
  standard: {
    per: `a month, up to ${num(PRICING.standard.maxMembers)} active members`,
    for: "Busy gyms with a door to control",
    items: ["Everything in Starter", "Works with your gym's fingerprint door at no extra monthly cost: paused when unpaid, opened again when you confirm the payment"],
  },
  large: {
    per: `a month, up to ${num(PRICING.large.maxMembers)} active members`,
    for: "Big gyms with a full front desk",
    items: ["Everything in Standard", "Your support requests answered first", `More than ${num(PRICING.large.maxMembers)} members? Ask us for a price`],
  },
};

export default function PricingPage() {
  return (
    <SitePage before={<JsonLd page="pricing" />}>
      <PageTop title="One flat price for your gym's size.">Free for {PRICING.trialDays} days with every feature. After that you pay one amount a month, for at least {PRICING.minMonths} months, and nothing per member. Members who are frozen, or more than 30 days late, don&apos;t count towards your size. Your members, payments and check-ins are yours to take with you.</PageTop>
        <Section className="py-12 md:py-16">
          <div className="grid gap-4 lg:grid-cols-3">
            {PLANS.map((id) => {
              const p = CARDS[id], featured = id === "standard";
              return (
                <div key={id} className={`flex flex-col rounded-panel border p-7 ${featured ? "border-iron bg-iron text-white" : "border-line bg-paper"}`}>
                  <h2 className="text-[22px] font-bold">{PLAN_LABEL[id]}</h2>
                  <p className={`mt-1 text-[15px] ${featured ? "text-white/65" : "text-ink-3"}`}>{p.for}</p>
                  <p className="mt-6 font-display text-[44px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
                    {pkr(PRICING[id].monthly)}
                  </p>
                  <p className={`mt-1 text-[15px] ${featured ? "text-white/65" : "text-ink-3"}`}>{p.per}</p>
                  <ul className="mt-6 flex-1 space-y-2.5 text-[15px]">
                    {p.items.map((it) => (
                      <li key={it} className="flex gap-2.5">
                        <Check size={18} className={`mt-0.5 shrink-0 ${featured ? "text-marigold" : "text-paid"}`} />
                        {it}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/#demo"
                    className={`mt-8 inline-flex h-11 items-center justify-center rounded-[10px] text-[16px] font-semibold ${featured ? "bg-marigold text-iron hover:bg-[#dda000]" : "border border-line-strong hover:bg-chalk"}`}
                  >
                    Book a demo
                  </Link>
                </div>
              );
            })}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <PriceCalculator />
            <div className="rounded-panel border border-line bg-paper p-6 text-[15px] text-ink-2">
              <h2 className="text-[20px] font-bold text-ink">We set it up at your gym, free</h2>
              <p className="mt-2">On every plan we visit your gym, set up Nafaro, bring your register across and show your staff how to use it. There is no setup fee.</p>
              <p className="mt-3">Already have a fingerprint machine and door lock installed? We can connect them to Nafaro for {PRICE_TEXT.machine}. We check your machine&apos;s model with you first.</p>
              <p className="mt-3"><Link href="/#demo" className="font-medium text-ink underline">Ask for your visit in the demo</Link></p>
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
