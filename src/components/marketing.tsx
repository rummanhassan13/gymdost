import Link from "next/link";
import type { ReactNode } from "react";
import { COMPANY } from "@/lib/company";
import { SOCIAL } from "@/lib/social";
import { ChatWidget } from "./landing/chat/ChatWidget";
import { DemoBar } from "./landing/DemoBar";
import { GoogleTag } from "./GoogleTag";
import { Arms, Logo } from "./Logo";

/**
 * Every page of the website: header, the page, footer, chat. `before` comes first, for the opening animation. Sections are panels with small gaps between them.
 * Google's tag stays for as long as the page isn't loaded again. So links between the website and the rest of Nafaro are plain <a>, never <Link>, in both
 * directions (tests/google.test.tsx looks for this).
 */
export function SitePage({ before, children }: { before?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative overflow-x-clip">
      {before}
      <GoogleTag />
      <SiteHeader />
      <main className="space-y-2 p-2 md:space-y-3 md:px-3">{children}</main>
      <SiteFooter />
      <DemoBar />
      <ChatWidget />
    </div>
  );
}

/** The charcoal opening of a page, with its title */
export function PageTop({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-panel bg-iron text-white">
      <Arms className="-right-[30%] top-[-30%] w-[130%] max-w-none text-iron-2 md:-right-[12%] md:top-[-60%] md:w-[70%]" />
      <div className="relative mx-auto max-w-[1160px] px-5 py-12 md:py-20">
        <h1 className="max-w-[20ch] text-[36px] font-extrabold leading-[1.02] tracking-[-0.028em] md:text-[56px]">{title}</h1>
        {children && <p className="mt-5 max-w-[62ch] text-pretty text-[17px] leading-relaxed text-[#c9d3d4]">{children}</p>}
      </div>
    </section>
  );
}

const NAV = [["The film", "/#film"], ["Dashboard", "/#dashboard"], ["AI", "/#ai"], ["Pricing", "/pricing"]] as const;

function SiteHeader() {
  return (
    <header className="sticky top-2 z-30 mx-2 mt-2 rounded-panel bg-iron text-white shadow-[0_10px_30px_-18px_rgba(15,24,28,.9)] md:mx-3 print:static">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 pl-4 pr-3 sm:gap-6 sm:px-5">
        <Link href="/" aria-label="Nafaro home">
          <Logo onDark home width={118} />
        </Link>
        <nav className="ml-auto hidden items-center gap-7 text-[15px] text-[#c9d3d4] md:flex" aria-label="Site">
          {NAV.map(([name, href]) => <Link key={href} href={href} className="hover:text-white">{name}</Link>)}
        </nav>
        <a href="/login" className="ml-auto whitespace-nowrap text-[15px] font-medium text-[#c9d3d4] hover:text-white md:ml-0">
          Sign in
        </a>
        <Link href="/#demo" className="inline-flex h-10 items-center whitespace-nowrap rounded-[10px] bg-marigold px-4 text-[15px] font-semibold text-iron hover:bg-[#dda000]">
          Book a demo
        </Link>
      </div>
    </header>
  );
}

function SiteFooter() {
  const link = "hover:text-white";
  return (
    <footer className="mx-2 mb-2 rounded-panel bg-[#0f181c] pb-20 text-[#c9d3d4] sm:pb-0 md:mx-3 md:mb-3">
      <div className="mx-auto grid max-w-[1160px] gap-8 px-5 py-12 sm:grid-cols-2 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Logo onDark width={132} />
          <p className="mt-4 max-w-[36ch] text-[15px]">AI-powered gym management software. Designed and built in Lahore by {COMPANY.brand}, an AI-powered product studio.</p>
          <p className="mt-3 text-[15px]"><a href={`mailto:${COMPANY.email}`} className="font-medium text-white underline underline-offset-4">{COMPANY.email}</a></p>
        </div>
        <div className="text-[15px]">
          <p className="mb-2 font-semibold text-white">Product</p>
          <ul className="space-y-1.5">
            {NAV.map(([name, href]) => <li key={href}><Link href={href} className={link}>{name}</Link></li>)}
            <li><Link href="/#demo" className={link}>Book a demo</Link></li>
          </ul>
        </div>
        <div className="text-[15px]">
          <p className="mb-2 font-semibold text-white">Trust</p>
          <ul className="space-y-1.5">
            <li><Link href="/security" className={link}>How we protect your data</Link></li>
            <li><Link href="/privacy" className={link}>Privacy policy</Link></li>
            <li><Link href="/terms" className={link}>Terms of service</Link></li>
          </ul>
        </div>
        <div className="text-[15px]">
          <p className="mb-2 font-semibold text-white">Follow Nafaro</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {SOCIAL.map((x) => <li key={x.name}><a href={x.url} target="_blank" rel="noopener me" className={link}>{x.name}</a></li>)}
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 px-5 py-4 text-center text-[13px] text-[#9dabaf] sm:pr-44">© {new Date().getFullYear()} {COMPANY.legalName} · Prices and policies are drafts until launch.</p>
    </footer>
  );
}

export function Section({ id, children, className = "" }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-24 rounded-panel ${className}`}>
      <div className="mx-auto max-w-[1160px] px-5">{children}</div>
    </section>
  );
}

/** A long document such as the privacy policy, with its "still a draft" note always in view at the top. */
export function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: { h: string; p: ReactNode[] }[] }) {
  return (
    <SitePage>
      <PageTop title={title}>{intro}</PageTop>
        <Section className="py-12 md:py-16">
          <div className="max-w-[760px]">
            <p role="note" className="rounded-[14px] border border-marigold bg-marigold-soft px-5 py-4 text-[15px] text-due">
              <span className="font-semibold">Draft, to be reviewed by a lawyer.</span> Parts in [square brackets] still have to be filled in by the company.
            </p>
            <p className="mt-6 text-[15px] text-ink-3">Takes effect: {COMPANY.policyDate}</p>
            {sections.map((s) => (
              <section key={s.h} className="mt-9">
                <h2 className="text-[22px] font-bold">{s.h}</h2>
                <div className="mt-2 space-y-3 text-[16px] leading-relaxed text-ink-2">{s.p.map((x, i) => (typeof x === "string" ? <p key={i}>{x}</p> : <div key={i}>{x}</div>))}</div>
              </section>
            ))}
          </div>
        </Section>
    </SitePage>
  );
}
