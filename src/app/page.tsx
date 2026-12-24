import { CalendarCheck, FileUp, Languages, QrCode, ReceiptText, ShieldCheck, Sunset } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LeakCalculator } from "@/components/Calculators";
import { ContactForm } from "@/components/ContactForm";
import { LandingFooter, LandingHeader } from "@/components/landing/chrome";
import appleIcon from "@/components/landing/img/apple-icon.png";
import dashboardPhone from "@/components/landing/img/dashboard-phone.webp";
import dashboard from "@/components/landing/img/dashboard.webp";
import gym from "@/components/landing/img/gym.webp";
import member from "@/components/landing/img/member.webp";
import owner from "@/components/landing/img/owner.webp";
import receptionist from "@/components/landing/img/receptionist.webp";
import share from "@/components/landing/img/share.jpg";
import { Intro } from "@/components/landing/Intro";
import { Arms } from "@/components/landing/NafaroLogo";
import { DoorPiece, FeesPiece, MembersPiece, ReceiptPiece, StaffPiece } from "@/components/landing/visuals";
import { Section } from "@/components/marketing";
import { pkr } from "@/lib/format";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";

const TITLE = "Nafaro: AI-powered gym management software";
const DESCRIPTION = "Members, staff, fees and the door in one dashboard. Nafaro keeps the records and AI reads the payment receipts. Built for gyms in Pakistan.";

export const metadata: Metadata = {
  // The share picture needs a full address: APP_URL if it is known when the site is built, otherwise what the host reports.
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Nafaro",
  icons: { apple: appleIcon.src },
  openGraph: { type: "website", siteName: "Nafaro", title: TITLE, description: DESCRIPTION, url: "/", images: [{ url: share.src, width: share.width, height: share.height, alt: "Nafaro. Your whole gym, one dashboard." }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [share.src] },
};

const PARTS = [
  { title: "Members", body: "Plans, due dates, visits and payment history for everyone. See who has stopped coming before they leave.", piece: <MembersPiece /> },
  { title: "Fees", body: "What came in, what is still owed and by whom. Payments can't be deleted, only reversed by the owner with a reason.", piece: <FeesPiece /> },
  { title: "Staff", body: "A login for each person, with only what their job needs. You see how much cash each of them took.", piece: <StaffPiece /> },
  { title: "Door and attendance", body: "Every scan in one list. A member who is past the grace period stays out until the fee is confirmed.", piece: <DoorPiece /> },
];

const STEPS = [
  { title: "The reminder is written for you", body: "Each morning the messages for due and late fees are ready. Your front desk sends them with a tap, in Roman Urdu, Urdu or English." },
  { title: "The member pays you directly", body: "To your own Raast ID, wallet or bank account. Nafaro never touches the money." },
  { title: "AI reads the receipt", body: "It picks out the amount, date and transaction ID, finds the member, and flags a receipt that was used before or is short." },
  { title: "One tap, and it's done", body: "You check the money arrived and confirm. The renewal date moves on and the door lets them in again." },
];

const ALSO = [
  { icon: Sunset, title: "Evening summary", body: "Cash, transfers, check-ins and tomorrow's dues, in one message for the owner." },
  { icon: QrCode, title: "QR check-in", body: "No fingerprint machine yet? Members scan a code at the entrance." },
  { icon: FileUp, title: "Import your register", body: "Upload your sheet as a CSV file. Phone numbers are tidied and duplicates caught." },
  { icon: ReceiptText, title: "Cash ledger", body: "Every payment has a receipt number and the name of the person who took it." },
  { icon: CalendarCheck, title: "Freeze and extend", body: "Staff can ask, the owner decides, and the due date follows." },
  { icon: Languages, title: "Three languages", body: "Members read their fee page in English, Roman Urdu or Urdu." },
];

const FAQ = [
  { q: "Do my members need to install an app?", a: "No. They open a link to see their fee and upload a receipt. Only you and your staff log in to Nafaro, from a phone or computer." },
  { q: "Does Nafaro collect the fees?", a: "No. Members pay into your own Raast ID, wallet or bank account. We only read the receipt they send, so you get your money the same way and at the same time as today." },
  { q: "Will my fingerprint machine work?", a: "It needs a cloud setting, often called ADMS or cloud server, which many ZKTeco machines have. Tell us the model and we'll check it with you before you rely on it. Otherwise you can use QR check-in." },
  { q: "What if the internet goes down at the gym?", a: "The machine keeps its own list of who's allowed in, so the door keeps working. Scans upload, and changes reach the door, when the connection comes back." },
  { q: "Are the reminders sent automatically?", a: "Not today. Nafaro writes each message and opens WhatsApp with it filled in, and your staff press send. It comes from your gym's own number, and there is no charge per message from us." },
  { q: "What happens to the door if I stop paying Nafaro?", a: "Members who were paid up on that day stay let in. We never lock your members out because of a bill between you and us." },
];

const H2 = "text-[26px] font-extrabold leading-[1.05] tracking-[-0.028em] md:text-[36px]";

export default function Home() {
  return (
    <div className="nafaro">
      <Intro />
      <LandingHeader />
      <main>
        {/* Opening: the dashboard, and an owner who has it under control */}
        <section className="relative overflow-hidden bg-iron text-white">
          <Arms className="-right-[14%] top-[-6%] w-[150%] max-w-none text-iron-2 lg:w-[82%]" />
          <div className="relative mx-auto grid max-w-[1160px] gap-x-10 px-5 lg:grid-cols-[1fr_600px]">
            <div className="pt-12 md:pt-20 lg:pb-28">
              <p className="text-[15px] font-medium text-[#c9d3d4]">AI-powered gym management</p>
              <h1 className="mt-3 text-[40px] font-extrabold leading-[1] tracking-[-0.028em] md:text-[60px]">
                Your whole gym, <span className="block text-marigold">one dashboard.</span>
              </h1>
              <p className="mt-5 max-w-[46ch] text-pretty text-[17px] leading-relaxed text-[#c9d3d4]">Members, staff, fees and the door in one place. Nafaro keeps the records, and shows you each morning what needs you.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex h-12 items-center rounded-[10px] bg-marigold px-6 text-[16px] font-semibold text-iron hover:bg-[#dda000]">Start a free trial</Link>
                <a href="#visit" className="inline-flex h-12 items-center rounded-[10px] border border-[#7b8a8f] px-6 text-[16px] font-semibold hover:bg-iron-2">Book a setup visit</a>
              </div>
              <p className="mt-4 text-[15px] text-[#9dabaf]">{PRICING.trialDays} days free, no card needed.</p>
            </div>
            <div className="relative mt-10 h-[460px] sm:h-[520px] lg:mt-0 lg:h-auto lg:min-h-[600px]">
              <picture>
                <source media="(min-width: 640px)" srcSet={dashboard.src} width={dashboard.width} height={dashboard.height} />
                <img src={dashboardPhone.src} width={dashboardPhone.width} height={dashboardPhone.height} alt="The Nafaro dashboard of a demo gym: fees collected, renewals, overdue fees and check-ins today" fetchPriority="high" className="absolute left-0 top-0 h-auto w-[210px] rounded-[18px] shadow-[0_30px_70px_-30px_rgba(0,0,0,.8)] sm:w-full sm:rounded-card lg:top-16 lg:w-[840px] lg:max-w-none" />
              </picture>
              <div aria-hidden className="absolute -bottom-16 -right-10 size-[270px] rounded-full bg-marigold sm:-right-4 sm:size-[380px]" />
              <img src={owner.src} width={owner.width} height={owner.height} alt="" className="absolute -bottom-6 -right-8 h-auto w-[300px] max-w-none sm:-bottom-9 sm:right-0 sm:w-[430px]" />
              <div className="absolute bottom-4 left-3 w-[176px] sm:bottom-6 sm:left-auto sm:right-[330px] sm:w-[196px]"><ReceiptPiece compact /></div>
            </div>
          </div>
        </section>

        {/* What it runs */}
        <Section id="features" className="py-16 md:py-24">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
            <h2 className={`${H2} max-w-[18ch]`}>Everything you run, on one screen.</h2>
            <p className="max-w-[44ch] text-[16px] text-ink-2">No register, no spreadsheet, no asking the front desk. Open it on your phone or your computer.</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {PARTS.map((p) => (
              <article key={p.title} className="flex flex-col justify-between gap-7 rounded-[20px] bg-white p-6 md:p-8">
                <div>
                  <h3 className="text-[20px] font-bold md:text-[24px]">{p.title}</h3>
                  <p className="mt-2 max-w-[48ch] text-[16px] leading-relaxed text-ink-2">{p.body}</p>
                </div>
                {p.piece}
              </article>
            ))}
          </div>
          <p className="mt-4 text-[13px] text-ink-3">Demo gym, made-up names and numbers.</p>
        </Section>

        {/* How a fee is collected */}
        <Section id="how" className="bg-[#f6efe2] py-16 md:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-20">
            <div>
              <h2 className={`${H2} max-w-[16ch]`}>AI reads the receipt. You just confirm.</h2>
              <ol className="mt-9 space-y-7">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="grid grid-cols-[36px_1fr] gap-4">
                    <span aria-hidden className={`flex size-9 items-center justify-center rounded-full text-[16px] font-semibold ${i === 2 ? "bg-marigold text-iron" : "bg-iron text-white"}`}>{i + 1}</span>
                    <div>
                      <h3 className="pt-1 text-[19px] font-bold md:text-[20px]">{s.title}</h3>
                      <p className="mt-1 max-w-[56ch] text-[16px] leading-relaxed text-ink-2">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="relative mx-auto w-full max-w-[380px] py-6">
              <div aria-hidden className="absolute left-1/2 top-1/2 size-[330px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-marigold sm:size-[430px]" />
              <div className="relative px-4"><ReceiptPiece /></div>
              <p className="relative mt-3 text-center text-[13px] font-medium text-iron">An example, not a real payment.</p>
            </div>
          </div>
        </Section>

        {/* Door */}
        <section className="relative overflow-hidden bg-iron text-white">
          <img src={gym.src} width={gym.width} height={gym.height} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-45 [filter:saturate(.5)_sepia(.12)]" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-iron via-iron/75 to-iron/60 lg:bg-gradient-to-r lg:from-iron lg:via-iron/85 lg:to-iron/30" />
          <div className="relative mx-auto grid max-w-[1160px] px-5 lg:grid-cols-[1fr_520px]">
            <div className="pt-16 md:py-28">
              <p lang="ur" className="urdu text-[24px] font-semibold text-marigold md:text-[28px]" style={{ textAlign: "left" }}>فیس جمع، دروازہ کھلا۔</p>
              <h2 className={`${H2} mt-2 max-w-[17ch]`}>The door knows who has paid.</h2>
              <p className="mt-4 max-w-[48ch] text-[17px] leading-relaxed text-[#c9d3d4]">Connect your fingerprint machine once. Members past the grace period are switched off on it, and switched back on when you confirm the payment. You can still let someone in for 24 hours, and that gets recorded.</p>
              <p className="mt-5 max-w-[52ch] text-[15px] text-[#9dabaf]">On the Standard plan, for ZKTeco machines that support cloud push (ADMS). We check your model with you first.</p>
            </div>
            <div className="relative h-[400px] md:h-[520px] lg:h-auto lg:min-h-[560px]">
              <img src={member.src} width={member.width} height={member.height} alt="" loading="lazy" className="absolute -bottom-24 right-0 h-auto w-[300px] max-w-none md:w-[370px] lg:-bottom-20 lg:w-[400px]" />
              <div className="absolute bottom-10 left-0 w-[210px] rounded-card bg-iron-2 p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,.8)] md:bottom-16 md:left-10 lg:left-0">
                <span className="inline-flex size-11 items-center justify-center rounded-full bg-[#1b3b33] text-[#5ccb96]"><ShieldCheck aria-hidden /></span>
                <p className="mt-3 text-[17px] font-semibold">Fee confirmed</p>
                <p className="text-[15px] text-[#c9d3d4]">The door opens again. An example from the demo gym.</p>
              </div>
            </div>
          </div>
        </section>

        {/* What late fees cost */}
        <Section className="py-16 md:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-[0.7fr_1.3fr]">
            <div>
              <h2 className={`${H2} max-w-[14ch]`}>What do late fees cost your gym?</h2>
              <p className="mt-4 max-w-[42ch] text-[16px] leading-relaxed text-ink-2">Set the three numbers to match your gym and see what slips through in a month.</p>
            </div>
            <LeakCalculator />
          </div>
        </Section>

        {/* The rest */}
        <Section className="bg-paper py-16 md:py-24">
          <h2 className={H2}>Also in every plan</h2>
          <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {ALSO.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <Icon size={24} strokeWidth={1.75} aria-hidden />
                <h3 className="mt-3 text-[19px] font-bold">{title}</h3>
                <p className="mt-1.5 max-w-[40ch] text-[16px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-16 grid gap-5 md:grid-cols-2">
            <Link href="/pricing" className="rounded-[20px] bg-chalk p-7 md:p-8">
              <h3 className="text-[24px] font-semibold leading-tight md:text-[28px]">{pkr(PRICING.standard.perMember)} per active member a month</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">{PRICE_TEXT.starter}. Frozen and lapsed members are free.</p>
              <p className="mt-5 text-[15px] font-semibold underline underline-offset-4">See pricing</p>
            </Link>
            <Link href="/security" className="rounded-[20px] bg-chalk p-7 md:p-8">
              <h3 className="text-[24px] font-semibold leading-tight md:text-[28px]">Your members&apos; data stays yours</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">Kept apart from every other gym. Fingerprints stay on your machine. Download everything whenever you want.</p>
              <p className="mt-5 text-[15px] font-semibold underline underline-offset-4">How we protect it</p>
            </Link>
          </div>
        </Section>

        {/* Questions */}
        <Section className="py-16 md:py-24">
          <div className="grid gap-8 lg:grid-cols-[0.7fr_1.3fr]">
            <h2 className={`${H2} max-w-[12ch]`}>Questions gym owners ask</h2>
            <div className="divide-y divide-line-strong border-y border-line-strong">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold">
                    {f.q}
                    <span className="text-[22px] font-normal text-ink-2 transition-transform group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="mt-2 max-w-[65ch] text-[16px] leading-relaxed text-ink-2">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </Section>

        {/* Contact */}
        <section id="visit" className="relative scroll-mt-16 overflow-hidden bg-marigold text-iron">
          <Arms className="-left-[30%] top-[-8%] w-[150%] max-w-none text-[#dda000] lg:-left-[12%] lg:w-[80%]" />
          <div className="relative mx-auto grid max-w-[1160px] gap-x-12 px-5 lg:grid-cols-[1fr_1.1fr]">
            <div className="flex flex-col justify-between pt-16 md:pt-20">
              <div>
                <h2 className={H2}>Live in one visit.</h2>
                <p className="mt-3 max-w-[42ch] text-[17px] leading-relaxed">We come to your gym, bring your register across, connect the fingerprint machine and train your front desk.</p>
              </div>
              <img src={receptionist.src} width={receptionist.width} height={receptionist.height} alt="" loading="lazy" className="mt-8 hidden h-auto w-[380px] lg:block" />
            </div>
            <div className="pb-16 pt-8 md:pb-20 lg:self-center lg:pt-20"><ContactForm /></div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
