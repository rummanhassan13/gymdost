import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PriceCalculator } from "@/components/Calculators";
import { Section, SiteFooter, SiteHeader } from "@/components/marketing";

export const metadata: Metadata = { title: "Pricing — GymDost" };

const PLANS = [
  {
    name: "Starter",
    price: "PKR 2,500",
    per: "a month, up to 100 members",
    for: "Neighbourhood gyms getting off the register",
    items: [
      "Members, plans and renewal dates",
      "Reminders ready to send from your gym phone each morning",
      "Payment inbox with screenshot checking",
      "QR check-in",
      "Cash ledger and audit trail",
      "Evening WhatsApp summary",
    ],
  },
  {
    name: "Standard",
    price: "PKR 25",
    per: "per active member a month",
    for: "Gyms with a fingerprint machine and 100+ members",
    featured: true,
    items: [
      "Everything in Starter",
      "Automatic WhatsApp reminders and receipts",
      "Fingerprint door: paused when unpaid, reopened on payment",
      "Send from your own WhatsApp number",
      "Staff roles and 2-step login",
      "Members coming less often, flagged",
    ],
  },
];

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Section className="py-14 md:py-20">
          <h1 className="max-w-[18ch] text-[40px] font-semibold leading-tight md:text-[56px]">Priced per member, so it grows with you.</h1>
          <p className="mt-4 max-w-[60ch] text-[17px] text-ink-2">Frozen and lapsed members don&apos;t count. No contract: pay monthly, stop any month, and take all your data with you.</p>

          <div className="mt-10 grid gap-4 lg:grid-cols-[1fr_1fr_0.9fr]">
            {PLANS.map((p) => (
              <div key={p.name} className={`flex flex-col rounded-[20px] border p-7 ${p.featured ? "border-iron bg-iron text-white" : "border-line bg-paper"}`}>
                <h2 className="text-[22px] font-semibold">{p.name}</h2>
                <p className={`mt-1 text-sm ${p.featured ? "text-white/65" : "text-ink-3"}`}>{p.for}</p>
                <p className="mt-6 font-display text-[44px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
                  {p.price}
                </p>
                <p className={`mt-1 text-sm ${p.featured ? "text-white/65" : "text-ink-3"}`}>{p.per}</p>
                <ul className="mt-6 flex-1 space-y-2.5 text-[15px]">
                  {p.items.map((it) => (
                    <li key={it} className="flex gap-2.5">
                      <Check size={18} className={`mt-0.5 shrink-0 ${p.featured ? "text-marigold" : "text-paid"}`} />
                      {it}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/#visit"
                  className={`mt-8 inline-flex h-11 items-center justify-center rounded-[12px] text-[15px] font-semibold ${p.featured ? "bg-marigold text-iron hover:bg-[#e09d00]" : "border border-line-strong hover:bg-chalk"}`}
                >
                  Book a setup visit
                </Link>
              </div>
            ))}
            <div className="space-y-4">
              <PriceCalculator />
              <div className="rounded-[20px] border border-line bg-paper p-6 text-sm text-ink-2">
                <p className="font-semibold text-ink">Setup visit: PKR 10,000 once</p>
                <p className="mt-1">Free for our first 10 gyms, or when you pay 6 months ahead. Includes importing your register, connecting the machine and training staff.</p>
              </div>
            </div>
          </div>
        </Section>

        <Section className="border-t border-line bg-paper py-14 md:py-16">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-[28px] font-semibold">What about WhatsApp charges?</h2>
              <p className="mt-3 text-ink-2">
                Meta charges businesses in Pakistan about PKR 4 for each reminder message. Payment receipts and replies sent within 24 hours of the member writing to you are free. For a 200-member gym that usually comes to under PKR 1,000 a month.
              </p>
              <p className="mt-3 text-ink-2">On Standard, we pass these charges through at cost and show every message on your usage page. On Starter, reminders go from your own phone, so there are no message charges.</p>
            </div>
            <div>
              <h2 className="text-[28px] font-semibold">Do you take a cut of fees?</h2>
              <p className="mt-3 text-ink-2">No. Members pay you directly, into your own Raast ID, wallet or bank account. GymDost never holds your money and takes no percentage.</p>
            </div>
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
