import { Ban, Fingerprint, MessageCircle, QrCode, ReceiptText, ScanText, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { LeakCalculator } from "@/components/Calculators";
import { ContactForm } from "@/components/ContactForm";
import { FeeLoop } from "@/components/FeeLoop";
import { Section, SiteFooter, SiteHeader } from "@/components/marketing";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";
import { pkr } from "@/lib/format";

const STEPS = [
  {
    title: "A reminder is ready on WhatsApp",
    body: "Each morning GymDost writes the messages for fees due soon, today or late. Reception sends each one with a tap from the gym's own phone, in Roman Urdu, Urdu or English.",
  },
  {
    title: "The member pays you directly",
    body: "To your Raast ID, wallet or bank account, the way they already do. GymDost never touches the money.",
  },
  {
    title: "GymDost reads the screenshot",
    body: "They upload it from a link in the message, or reception adds it. GymDost picks out the amount, date and transaction ID, suggests the member, and flags repeats and short payments.",
  },
  {
    title: "One tap, and they're back in",
    body: "Reception checks the money arrived and taps confirm. The renewal date moves on, the fingerprint door lets them in again, and a receipt is ready to send.",
  },
];

const FEATURES = [
  { icon: Users, title: "Members and renewals", body: "Every member's plan, due date, visits and payment history in one place. Freeze, extend, and see who has stopped coming." },
  { icon: Fingerprint, title: "Fingerprint door control", body: "For ZKTeco machines that support cloud push. Past the grace period, an unpaid member is switched off on the machine. We check your model first." },
  { icon: ReceiptText, title: "A cash ledger that adds up", body: "Payments can't be deleted, only reversed by the owner with a reason. See exactly how much cash each staff member took." },
  { icon: MessageCircle, title: "An evening summary for the owner", body: "The day in one message, ready each evening for you to open: cash, transfers, screenshots waiting, check-ins, and how many fees are due tomorrow." },
  { icon: QrCode, title: "QR check-in", body: "No fingerprint machine yet? Stick a QR code at the entrance and members check in from their phones." },
  { icon: ScanText, title: "Import your register in minutes", body: "Save your Excel or Google Sheet as a CSV file and upload it. We tidy the phone numbers, catch duplicates and work out missing due dates." },
];

const FAQ = [
  { q: "Do my members need to install an app?", a: "No. They get your message on WhatsApp and open a link to upload their receipt. Only you and your staff log in to GymDost, from a phone or computer." },
  { q: "Does GymDost collect the fees?", a: "No. Members pay into your own Raast ID, wallet or bank account. We only read the screenshot they send, so you get your money the same way and at the same time as today." },
  { q: "Will my fingerprint machine work?", a: "It needs a cloud setting, often called ADMS or cloud server, which many ZKTeco machines have. Tell us the model and we'll check it with you before you rely on it. Otherwise you can use QR check-in." },
  { q: "What if the internet goes down at the gym?", a: "The machine keeps its own list of who's allowed in, so the door keeps working. Scans upload, and changes reach the door, when the connection comes back." },
  { q: "Are the WhatsApp messages sent automatically?", a: "Not today. GymDost writes each message and opens WhatsApp with it filled in, and your staff press send. It comes from your gym's own number, so members can reply to you as usual." },
  { q: "Do I pay extra for WhatsApp messages?", a: "No. They go out from the WhatsApp already on your gym's phone, so there is no charge per message from us." },
  { q: "What happens to the door if I stop paying GymDost?", a: "Members who were paid up on that day stay let in. We never lock your members out because of a bill between you and us." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="overflow-hidden">
          <div className="mx-auto grid max-w-[1160px] items-center gap-12 px-5 pb-16 pt-12 md:pt-16 lg:grid-cols-[1fr_560px] lg:pb-24">
            <div>
              <h1 className="max-w-[14ch] text-[44px] font-semibold leading-[1.02] tracking-[-0.03em] md:text-[64px]">Stop chasing gym fees.</h1>
              <p lang="ur" className="urdu mt-3 text-right text-[22px] text-ink-2 lg:text-left" style={{ direction: "rtl" }}>
                فیس وقت پر، دروازہ خود بخود
              </p>
              <p className="mt-5 max-w-[52ch] text-[18px] leading-relaxed text-ink-2">
                GymDost writes your fee reminders in Urdu for you to send with a tap, reads the payment screenshots members send back, and opens the fingerprint door again once you confirm they&apos;ve paid.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex h-12 items-center rounded-[12px] bg-marigold px-6 text-[15px] font-semibold text-iron hover:bg-[#e09d00]">
                  Start a free trial
                </Link>
                <Link href="#visit" className="inline-flex h-12 items-center rounded-[12px] border border-line-strong bg-paper px-6 text-[15px] font-medium hover:bg-chalk">
                  Book a setup visit
                </Link>
              </div>
              <p className="mt-4 text-sm text-ink-3">{PRICING.trialDays} days free, no card needed. Then from {pkr(PRICING.starter.monthly)} a month. For gyms in Lahore first.</p>
            </div>
            <FeeLoop />
          </div>
        </section>

        {/* The problem */}
        <Section className="border-y border-line bg-paper py-16 md:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className="text-[32px] font-semibold leading-tight md:text-[40px]">The money leaks in three places.</h2>
              <ul className="mt-6 space-y-5 text-[16px] text-ink-2">
                <li>
                  <span className="font-semibold text-ink">Late renewals.</span> Members drift past their date, and someone at reception has to remember to ask.
                </li>
                <li>
                  <span className="font-semibold text-ink">Screenshots nobody checks.</span> A transfer arrives on WhatsApp, gets lost in the chat, or the same screenshot is sent twice.
                </li>
                <li>
                  <span className="font-semibold text-ink">Expired members still training.</span> The fingerprint machine lets everyone in, paid or not.
                </li>
              </ul>
            </div>
            <LeakCalculator />
          </div>
        </Section>

        {/* How it works */}
        <Section id="how" className="py-16 md:py-24">
          <h2 className="max-w-[20ch] text-[32px] font-semibold leading-tight md:text-[40px]">How a fee gets collected</h2>
          <ol className="mt-10 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative border-t-2 border-iron pt-5">
                <span className="font-display text-[15px] font-semibold text-ink-3" style={{ fontFamily: "var(--font-display)" }}>
                  Step {i + 1}
                </span>
                <h3 className="mt-1 text-[20px] font-semibold leading-snug">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        {/* Door */}
        <section className="bg-iron py-16 text-white md:py-24">
          <div className="mx-auto grid max-w-[1160px] items-center gap-10 px-5 lg:grid-cols-2">
            <div>
              <h2 className="text-[32px] font-semibold leading-tight md:text-[40px]">Your fingerprint machine finally knows who has paid.</h2>
              <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-white/75">
                Point the machine at GymDost once, from its own settings menu. After that, members past the grace period are switched off on the machine, and switched back on when a payment is confirmed. The owner or manager can still let someone in for 24 hours, and that gets recorded.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[16px] bg-white/5 p-5">
                <Fingerprint className="text-[#4cc38a]" />
                <p className="mt-3 font-semibold">Hamza Tariq · 6:42 pm</p>
                <p className="text-sm text-white/65">Paid until 3 Jan. Door opened.</p>
              </div>
              <div className="rounded-[16px] bg-white/5 p-5">
                <Ban className="text-[#f08a73]" />
                <p className="mt-3 font-semibold">Saad Malik · 6:51 pm</p>
                <p className="text-sm text-white/65">5 days overdue. Door stayed shut.</p>
              </div>
              <p className="text-sm text-white/55 sm:col-span-2">Examples, not real people. For ZKTeco machines that support cloud push (ADMS). The machine keeps working if your internet drops.</p>
            </div>
          </div>
        </section>

        {/* Features */}
        <Section className="py-16 md:py-24">
          <h2 className="max-w-[24ch] text-[32px] font-semibold leading-tight md:text-[40px]">Everything else a front desk needs</h2>
          <div className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <Icon size={22} className="text-ink-2" />
                <h3 className="mt-3 text-[18px] font-semibold">{title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>
        </Section>

        {/* Pricing + trust */}
        <Section className="pb-16 md:pb-24">
          <div className="grid gap-4 md:grid-cols-2">
            <Link href="/pricing" className="group rounded-[20px] border border-line bg-paper p-7 hover:border-iron">
              <p className="text-sm text-ink-3">Pricing</p>
              <p className="mt-2 font-display text-[30px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
                {pkr(PRICING.standard.perMember)} per active member a month
              </p>
              <p className="mt-2 text-ink-2">{PRICE_TEXT.starter}. Frozen and lapsed members are free. Setup visit free for our first 10 gyms.</p>
              <p className="mt-4 text-sm font-medium underline-offset-4 group-hover:underline">See pricing</p>
            </Link>
            <Link href="/security" className="group rounded-[20px] border border-line bg-paper p-7 hover:border-iron">
              <ShieldCheck className="text-paid" />
              <p className="mt-3 font-display text-[24px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
                Your members&apos; data stays yours
              </p>
              <p className="mt-2 text-ink-2">Kept separate from every other gym inside the database. Fingerprints stay on your machine. Download your members, payments and check-ins whenever you want.</p>
              <p className="mt-4 text-sm font-medium underline-offset-4 group-hover:underline">How we protect it</p>
            </Link>
          </div>
        </Section>

        {/* FAQ */}
        <Section className="border-t border-line bg-paper py-16 md:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr]">
            <h2 className="text-[32px] font-semibold leading-tight md:text-[40px]">Questions gym owners ask</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium">
                    {f.q}
                    <span className="text-xl text-ink-3 transition-transform group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-2 max-w-[65ch] text-[15px] leading-relaxed text-ink-2">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        {/* Contact */}
        <section id="visit" className="scroll-mt-20 bg-marigold py-16 md:py-20">
          <div className="mx-auto grid max-w-[1160px] items-center gap-10 px-5 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <h2 className="text-[32px] font-semibold leading-tight text-iron md:text-[44px]">Live in one visit.</h2>
              <p className="mt-3 max-w-[44ch] text-[17px] text-iron/80">
                We come to your gym, bring your register across, connect the fingerprint machine and train your reception staff. You send the first reminders before we leave.
              </p>
            </div>
            <ContactForm />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
