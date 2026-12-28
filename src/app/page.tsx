import { Bot, CalendarCheck, FileUp, KeyRound, Languages, QrCode, ReceiptText, ScanText, ScrollText, ShieldCheck, Sunset } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LeakCalculator } from "@/components/Calculators";
import { ContactForm } from "@/components/ContactForm";
import { Barbell } from "@/components/landing/Barbell";
import { Film } from "@/components/landing/Film";
import dashboardPhone from "@/components/landing/img/tour-today-phone.webp";
import dashboard from "@/components/landing/img/tour-today.webp";
import gym from "@/components/landing/img/gym.webp";
import member from "@/components/landing/img/member.webp";
import owner from "@/components/landing/img/owner.webp";
import receptionist from "@/components/landing/img/receptionist.webp";
import share from "@/components/landing/img/share.jpg";
import { Intro } from "@/components/landing/Intro";
import { Motion } from "@/components/landing/motion/Motion";
import { Doodle, Stop, Title } from "@/components/landing/motion/pieces";
import { Tour } from "@/components/landing/Tour";
import { ReceiptPiece } from "@/components/landing/visuals";
import { Arms } from "@/components/Logo";
import { SitePage } from "@/components/marketing";
import { COMPANY } from "@/lib/company";
import { FAQ } from "@/lib/faq";
import { pkr } from "@/lib/format";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";
import { PRODUCT } from "@/lib/product";

const TITLE = "Nafaro: AI-powered gym management software";
const DESCRIPTION = "Members, staff, fees and the door in one dashboard. Nafaro keeps the records and AI reads the payment receipts. Built for gyms in Pakistan.";

export const metadata: Metadata = {
  // The share picture needs a full address: APP_URL if it is known when the site is built, otherwise what the host reports.
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "Nafaro", title: TITLE, description: DESCRIPTION, url: "/", images: [{ url: share.src, width: share.width, height: share.height, alt: "Nafaro. Your whole gym, one dashboard." }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [share.src] },
};

const STEPS = [
  PRODUCT.autoMessages
    ? { title: "The reminder goes out by itself", body: "On the days you choose, in Roman Urdu, Urdu or English, from your gym's own number." }
    : { title: "The reminder is written for you", body: "Each morning the messages for due and late fees are ready. Your front desk sends them with a tap, in Roman Urdu, Urdu or English." },
  { title: "The member pays you directly", body: "To your own Raast ID, wallet or bank account. Nafaro never touches the money." },
  { title: "AI reads the receipt", body: "It picks out the amount, date and transaction ID, finds the member, and flags a receipt that was used before or is short." },
  { title: "One tap, and it's done", body: "You check the money arrived and confirm. The renewal date moves on and the door lets them in again." },
];

/* What the AI does now, what makes the product ready for agents, and what comes next. Keep the three apart. */
const AI_NOW = [
  { icon: ScanText, title: "Reads every receipt", body: "Amount, date and transaction ID, straight from the screenshot a member sends." },
  { icon: ShieldCheck, title: "Helps you catch the old trick", body: "A receipt that was used before, or one that is short, is flagged before anyone confirms it." },
  { icon: Bot, title: "Answers on this website", body: "Ask Nafaro anything about running your gym on it, in English, Urdu or Roman Urdu.", ask: "What does the AI do today?" },
];
const AI_READY = [
  { icon: ReceiptText, title: "One clean record", body: "Members, fees, visits and staff in one place, so an agent never has to guess." },
  { icon: KeyRound, title: "A login with limits", body: "Every login sees only what its job needs. An agent will get one too." },
  { icon: ScrollText, title: "Every change is signed", body: "Who did what, and when. Person or agent, you can check it." },
];
const AI_NEXT = ["Who hasn't paid this week?", "Write to everyone who stopped coming.", "Does tonight's cash match the drawer?"];

const ALSO = [
  { icon: Sunset, title: "Evening summary", body: "Cash, transfers, check-ins and tomorrow's dues, in one message for the owner.", from: "-260 80 -14" },
  { icon: QrCode, title: "QR check-in", body: "No fingerprint machine yet? Members scan a code at the entrance.", from: "0 160 5" },
  { icon: FileUp, title: "Import your register", body: "Upload your sheet as a CSV file. Phone numbers are tidied and duplicates caught.", from: "260 80 14" },
  { icon: ReceiptText, title: "Cash ledger", body: "Every payment has a receipt number and the name of the person who took it.", from: "-260 40 11" },
  { icon: CalendarCheck, title: "Freeze and extend", body: "Staff can ask, the owner decides, and the due date follows.", from: "0 160 -5" },
  { icon: Languages, title: "Three languages", body: "Members read their fee page in English, Roman Urdu or Urdu.", from: "260 40 -11" },
];
/** Back the way it came, once it has been read */
const away = (from: string) => { const [x, , r] = from.split(" ").map(Number); return `${x * 1.2} -90 ${-r} .9`; };

const PANEL = "relative overflow-hidden rounded-panel scroll-mt-20";
const WIDE = "relative mx-auto max-w-[1160px] px-5 py-16 md:py-28";

export default function Home() {
  return (
    <SitePage before={<Intro />}>
      <Motion />
      {/* Opening: the dashboard, and an owner who has it under control. It comes apart with the first scroll. */}
      <section data-panel="" className={`${PANEL} bg-iron text-white`}>
        <Arms className="-right-[14%] top-[-6%] w-[150%] max-w-none text-iron-2 lg:w-[82%]" />
        <Doodle name="dumbbell" className="-left-10 bottom-[7%] hidden w-[230px] text-iron-3 lg:block" drift="-0.2 -20" />
        <div className="relative mx-auto grid max-w-[1160px] gap-x-10 px-5 lg:grid-cols-[1fr_600px]">
          <div data-leave="-90 30" className="pt-12 md:pt-20 lg:pb-28">
            <p className="text-[15px] font-medium text-[#c9d3d4]">AI-powered gym management software</p>
            <h1 className="mt-3 text-[42px] font-extrabold leading-[.98] tracking-[-0.032em] md:text-[66px]">
              Your whole gym, <span className="block whitespace-nowrap text-marigold">one dashboard<Stop /></span>
            </h1>
            <p className="mt-5 max-w-[44ch] text-pretty text-[17px] leading-relaxed text-[#c9d3d4] md:text-[18px]">Members, staff, fees and the door in one place. Nafaro keeps the records, reads the receipts, and shows you each morning what needs you.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#demo" className="inline-flex h-13 items-center rounded-[10px] bg-marigold px-7 text-[17px] font-semibold text-iron hover:bg-[#dda000]">Book a demo</a>
              <a href="#film" className="inline-flex h-13 items-center rounded-[10px] border border-[#7b8a8f] px-6 text-[17px] font-semibold hover:bg-iron-2">Watch the film</a>
            </div>
            <p className="mt-4 text-[15px] text-[#9dabaf]">We show you around first. Then {PRICING.trialDays} days free, no card needed.</p>
          </div>
          <div className="relative mt-10 h-[430px] sm:h-[520px] lg:mt-0 lg:h-auto lg:min-h-[620px]">
            <div data-leave="260 -60 7 1.04" className="absolute left-0 top-0 w-[210px] sm:w-full lg:top-16 lg:w-[860px]">
              <picture>
                <source media="(min-width: 640px)" srcSet={dashboard.src} width={dashboard.width} height={dashboard.height} />
                <img src={dashboardPhone.src} width={dashboardPhone.width} height={dashboardPhone.height} alt="The Nafaro dashboard of a demo gym: fees collected, renewals, overdue fees and check-ins today" fetchPriority="high" className="h-auto w-full rounded-panel shadow-[0_30px_70px_-30px_rgba(0,0,0,.8)]" />
              </picture>
            </div>
            <div data-leave="90 230 0 .8" aria-hidden className="absolute -bottom-16 -right-10 size-[270px] rounded-full bg-marigold sm:-right-4 sm:size-[380px]" />
            <img data-leave="60 130" src={owner.src} width={owner.width} height={owner.height} alt="" className="absolute -bottom-6 -right-8 h-auto w-[300px] max-w-none sm:-bottom-9 sm:right-0 sm:w-[430px]" />
            <div data-leave="-330 -190 -22" className="absolute bottom-4 left-3 w-[176px] sm:bottom-6 sm:left-auto sm:right-[330px] sm:w-[196px]"><ReceiptPiece compact /></div>
          </div>
        </div>
      </section>

      {/* The film */}
      <section id="film" className={`${PANEL} bg-[#f6efe2]`}>
        <Doodle name="stopwatch" className="-right-6 top-8 w-[96px] text-[#dccfb4] md:right-[4%] md:top-14 md:w-[150px]" />
        <Doodle name="plate" className="-left-16 bottom-[-40px] w-[180px] text-[#dccfb4] md:w-[300px]" drift="0.14 60" />
        <div className={WIDE}>
          <Title className="max-w-[13ch]" stop={false}>See it in 32 seconds</Title>
          <p data-in="0 40" className="mt-4 max-w-[46ch] text-[17px] text-ink-2 md:text-[19px]">Gym aap ka. Hisaab kis ke paas? One yellow dot goes looking for the answer.</p>
          <div data-in="0 150 0 .74" className="mt-9 md:mt-12"><Film /></div>
          {!PRODUCT.autoMessages && <p className="mt-4 text-[13px] text-ink-2">In the film the messages leave by themselves. We are finishing that part: today your front desk sends each one with a tap.</p>}
        </div>
      </section>

      <Barbell />

      {/* The dashboard */}
      <section id="dashboard" className={`${PANEL} bg-iron text-white`}>
        <Doodle name="bottle" className="right-[5%] top-14 hidden w-[92px] text-iron-3 md:block" />
        <div className={WIDE}>
          <Title className="max-w-[15ch]">Everything you run, on one screen</Title>
          <p data-in="0 40" className="mt-5 max-w-[52ch] text-[17px] leading-relaxed text-[#c9d3d4] md:text-[19px]">No register, no spreadsheet, no asking the front desk. On your phone or your computer.</p>
          <div data-in="0 170 0 .86" data-out="0 -40 0 .94" className="mt-9 md:mt-12"><Tour /></div>
        </div>
      </section>

      {/* How a fee is collected */}
      <section id="how" className={`${PANEL} bg-[#f6efe2]`}>
        <Doodle name="dumbbell" className="-right-14 bottom-8 w-[190px] text-[#dccfb4] md:right-[3%] md:top-14 md:bottom-auto md:w-[260px]" drift="0.16 -24" />
        <div className={WIDE}>
          <Title className="max-w-[14ch]">AI reads the receipt, you just confirm</Title>
          <div className="mt-10 grid items-center gap-12 lg:mt-14 lg:grid-cols-[1.15fr_0.85fr] lg:gap-20">
            <ol className="space-y-7">
              {STEPS.map((s, i) => (
                <li key={s.title} data-in={`${-150 - i * 50} 30`} data-out="-160 -40" className="grid grid-cols-[36px_1fr] gap-4">
                  <span aria-hidden className={`flex size-9 items-center justify-center rounded-full text-[16px] font-semibold ${i === 2 ? "bg-marigold text-iron" : "bg-iron text-white"}`}>{i + 1}</span>
                  <div>
                    <h3 className="pt-1 text-[19px] font-bold md:text-[21px]">{s.title}</h3>
                    <p className="mt-1 max-w-[56ch] text-[16px] leading-relaxed text-ink-2">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="relative mx-auto w-full max-w-[380px] py-6">
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"><div data-in="0 0 0 .1" aria-hidden className="size-[330px] rounded-full bg-marigold sm:size-[430px]" /></div>
              <div data-in="190 60 16" data-out="150 -90 12" className="relative px-4"><ReceiptPiece /></div>
              <p className="relative mt-3 text-center text-[13px] font-medium text-iron">An example, not a real payment.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Door */}
      <section className={`${PANEL} bg-iron text-white`}>
        <img src={gym.src} width={gym.width} height={gym.height} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-45 [filter:saturate(.5)_sepia(.12)]" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-iron via-iron/75 to-iron/60 lg:bg-gradient-to-r lg:from-iron lg:via-iron/85 lg:to-iron/30" />
        <div className="relative mx-auto grid max-w-[1160px] px-5 lg:grid-cols-[1fr_520px]">
          <div className="pt-16 md:py-32">
            <p lang="ur" className="urdu text-[24px] font-semibold text-marigold md:text-[28px]" style={{ textAlign: "left" }}>فیس جمع، دروازہ کھلا۔</p>
            <Title className="mt-2 max-w-[13ch]">The door knows who has paid</Title>
            <p data-in="-120 20" className="mt-5 max-w-[48ch] text-[17px] leading-relaxed text-[#c9d3d4]">Connect your fingerprint machine once. Members past the grace period are switched off on it, and switched back on when you confirm the payment. You can still let someone in for 24 hours, and that gets recorded.</p>
            <p data-in="-120 20" className="mt-5 max-w-[52ch] text-[15px] text-[#9dabaf]">On the Standard plan, for ZKTeco machines that support cloud push (ADMS). We check your model with you first.</p>
          </div>
          <div className="relative h-[400px] md:h-[520px] lg:h-auto lg:min-h-[600px]">
            <img data-in="240 0" data-out="160 0" src={member.src} width={member.width} height={member.height} alt="" loading="lazy" className="absolute -bottom-24 right-0 h-auto w-[300px] max-w-none md:w-[370px] lg:-bottom-20 lg:w-[420px]" />
            <div data-in="-220 90 -16" data-out="-140 -60 -10" className="absolute bottom-10 left-0 w-[210px] rounded-panel bg-iron-2 p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,.8)] md:bottom-16 md:left-10 lg:left-0">
              <span className="inline-flex size-11 items-center justify-center rounded-full bg-[#1b3b33] text-[#5ccb96]"><ShieldCheck aria-hidden /></span>
              <p className="mt-3 text-[17px] font-semibold">Fee confirmed</p>
              <p className="text-[15px] text-[#c9d3d4]">The door opens again. An example from the demo gym.</p>
            </div>
          </div>
        </div>
      </section>

      {/* What late fees cost */}
      <section className={`${PANEL} bg-paper`}>
        <Doodle name="plate" className="-left-20 top-10 w-[200px] text-line md:-left-10 md:w-[260px]" drift="0.2 70" />
        <div className={WIDE}>
          <Title stop={false} className="max-w-[14ch]">What do late fees cost your gym?</Title>
          <div className="mt-10 grid items-center gap-8 lg:grid-cols-[0.6fr_1.4fr]">
            <p data-in="-120 0" className="max-w-[36ch] text-[17px] leading-relaxed text-ink-2">Set the three numbers to match your gym and see what slips through in a month.</p>
            <div data-in="180 60 5 .94"><LeakCalculator /></div>
          </div>
        </div>
      </section>

      {/* AI: today, ready, next */}
      <section id="ai" className={`${PANEL} bg-iron text-white`}>
        <Arms className="-left-[40%] bottom-[-10%] w-[160%] max-w-none text-iron-2 lg:-left-[20%] lg:w-[80%]" />
        <Doodle name="stopwatch" className="right-[6%] top-16 hidden w-[130px] text-iron-3 md:block" />
        <div className={WIDE}>
          <Title className="max-w-[15ch]">AI-powered today, ready for AI agents tomorrow</Title>
          <p data-in="0 40" className="mt-5 max-w-[58ch] text-[17px] leading-relaxed text-[#c9d3d4] md:text-[19px]">Nafaro comes from {COMPANY.brand}, an AI-powered product studio in Lahore. AI is part of how it works, not a sticker on top.</p>
          <div className="mt-12 grid gap-10 lg:grid-cols-2 lg:gap-14">
            {([["Working for you today", AI_NOW, -1], ["Built ready for agents", AI_READY, 1]] as const).map(([name, items, side]) => (
              <div key={name}>
                <h3 className="text-[20px] font-bold text-marigold md:text-[24px]">{name}</h3>
                <ul className="mt-5 space-y-3">
                  {items.map(({ icon: Icon, ...x }, i) => (
                    <li key={x.title} data-in={`${side * (170 + i * 70)} 50 ${side * 6}`} data-out={`${side * 150} -60 ${side * -5}`} className="grid grid-cols-[28px_1fr] gap-4 rounded-panel bg-iron-2 p-5 md:p-6">
                      <Icon size={26} strokeWidth={1.75} aria-hidden className="mt-0.5" />
                      <div>
                        <p className="text-[18px] font-semibold">{x.title}</p>
                        <p className="mt-1 text-[16px] leading-relaxed text-[#c9d3d4]">{x.body}</p>
                        {"ask" in x && <button type="button" data-open-chat="" data-ask={x.ask} className="mt-3 text-[16px] font-semibold underline underline-offset-4 hover:text-marigold">Try it now</button>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div data-in="0 120 0 .9" className="mt-10 rounded-panel bg-white p-6 text-ink md:mt-14 md:p-9 lg:grid lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-14">
            <div>
              <p className="inline-flex rounded-full bg-marigold-soft px-3 py-1.5 text-[14px] font-semibold text-due">What we are building next</p>
              <h3 className="mt-4 text-[24px] font-bold leading-[1.1] md:text-[32px]">Agents that work inside your dashboard.</h3>
              <p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-ink-2">You will ask in your own words, and an agent will do the looking up and the writing. You still decide. The records it needs are the ones Nafaro keeps for you from day one.</p>
            </div>
            <ul className="mt-6 space-y-2.5 lg:mt-0" aria-label="Examples of what you could ask">
              {AI_NEXT.map((q, i) => <li key={q} data-in={`${120 + i * 60} 0`} className={`w-fit rounded-panel bg-chalk px-5 py-3.5 text-[17px] font-medium ${["", "ml-6 md:ml-16", "ml-2 md:ml-6"][i]}`}>{q}</li>)}
            </ul>
          </div>
        </div>
      </section>

      {/* The rest */}
      <section className={`${PANEL} bg-paper`}>
        <div className={WIDE}>
          <Title>Also in every plan</Title>
          <div className="mt-10 grid gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
            {ALSO.map(({ icon: Icon, title, body, from }) => (
              <div key={title} data-in={from} data-out={away(from)} className="rounded-panel bg-chalk p-6 md:p-7">
                <Icon size={26} strokeWidth={1.75} aria-hidden />
                <h3 className="mt-4 text-[19px] font-bold">{title}</h3>
                <p className="mt-1.5 max-w-[40ch] text-[16px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-3 md:mt-4 md:grid-cols-2 md:gap-4">
            <Link data-in="-200 70 -5" href="/pricing" className="rounded-panel bg-iron p-7 text-white hover:bg-iron-2 md:p-9">
              <h3 className="text-[24px] font-semibold leading-tight md:text-[30px]">{pkr(PRICING.standard.perMember)} per active member a month</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-[#c9d3d4]">{PRICE_TEXT.starter}. Frozen and lapsed members are free.</p>
              <p className="mt-5 text-[16px] font-semibold underline underline-offset-4">See pricing</p>
            </Link>
            <Link data-in="200 70 5" href="/security" className="rounded-panel bg-[#f6efe2] p-7 md:p-9">
              <h3 className="text-[24px] font-semibold leading-tight md:text-[30px]">Your members&apos; data stays yours</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">Kept apart from every other gym. Fingerprints stay on your machine. Download everything whenever you want.</p>
              <p className="mt-5 text-[16px] font-semibold underline underline-offset-4">How we protect it</p>
            </Link>
          </div>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className={PANEL}>
        <Doodle name="kettlebell" className="bottom-10 left-[5%] hidden w-[150px] text-line-strong lg:block" />
        <div className={`${WIDE} grid gap-8 lg:grid-cols-[0.8fr_1.2fr]`}>
          <div>
            <Title className="max-w-[9ch]">Questions gym owners ask</Title>
            <button type="button" data-open-chat="" className="mt-6 inline-flex h-12 items-center rounded-[10px] border border-edge px-5 text-[16px] font-semibold hover:bg-white">Ask your own</button>
          </div>
          <div className="divide-y divide-line-strong border-y border-line-strong">
            {FAQ.map((f, i) => (
              <details key={f.q} data-in={`${60 + i * 26} 0`} className="group">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold">
                  {f.q}
                  <span className="text-[24px] font-normal text-ink-2 transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="max-w-[65ch] pb-5 text-[16px] leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* The form. The dot lands here and becomes the whole section. */}
      <section id="demo" className={`${PANEL} bg-paper text-iron`}>
        <div data-fill="" className="absolute inset-0 bg-marigold"><Arms className="-left-[30%] top-[-8%] w-[150%] max-w-none text-[#dda000] lg:-left-[12%] lg:w-[80%]" /></div>
        <span data-dot="hide" data-dot-early="" aria-hidden className="absolute left-[18%] top-[120px] size-10" />
        <div className="relative mx-auto grid max-w-[1160px] gap-x-12 px-5 lg:grid-cols-[1fr_1.1fr]">
          <div className="flex flex-col justify-between pt-16 md:pt-24">
            <div>
              <Title stop={false} className="max-w-[11ch]">See it run a gym like yours.</Title>
              <p className="mt-5 max-w-[42ch] text-[18px] leading-relaxed">Book a demo. We show you around, answer everything, and set up your {PRICING.trialDays} free days if you like what you see.</p>
            </div>
            <img data-in="-160 60" src={receptionist.src} width={receptionist.width} height={receptionist.height} alt="" loading="lazy" className="mt-8 hidden h-auto w-[400px] lg:block" />
          </div>
          <div data-in="160 80 4" className="pb-16 pt-8 md:pb-24 lg:self-center lg:pt-24"><ContactForm /></div>
        </div>
      </section>
    </SitePage>
  );
}
