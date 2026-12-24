import Link from "next/link";
import type { ReactNode } from "react";
import { COMPANY } from "@/lib/company";
import { Arms, NafaroLogo } from "./landing/NafaroLogo";

/* The website, in the Nafaro brand. The app behind the sign-in has its own name and logo in Logo.tsx until it is renamed. */

/** Every page of the website: header, the page, footer. `before` comes first, for the opening animation. */
export function SitePage({ before, children }: { before?: ReactNode; children: ReactNode }) {
  return (
    <div className="nafaro">
      {before}
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}

/** The charcoal opening of a page, with its title */
export function PageTop({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-iron text-white">
      <Arms className="-right-[30%] top-[-30%] w-[130%] max-w-none text-iron-2 md:-right-[12%] md:top-[-60%] md:w-[70%]" />
      <div className="relative mx-auto max-w-[1160px] px-5 py-12 md:py-20">
        <h1 className="max-w-[20ch] text-[36px] font-extrabold leading-[1.02] tracking-[-0.028em] md:text-[56px]">{title}</h1>
        {children && <p className="mt-5 max-w-[62ch] text-pretty text-[17px] leading-relaxed text-[#c9d3d4]">{children}</p>}
      </div>
    </section>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 bg-iron text-white">
      <div className="mx-auto flex h-16 max-w-[1160px] items-center gap-4 px-5 sm:gap-6">
        <Link href="/" aria-label="Nafaro home">
          <NafaroLogo onDark home width={118} />
        </Link>
        <nav className="ml-auto hidden items-center gap-6 text-[15px] text-[#c9d3d4] md:flex" aria-label="Site">
          <Link href="/#features" className="hover:text-white">What it does</Link>
          <Link href="/#how" className="hover:text-white">How it works</Link>
          <Link href="/pricing" className="hover:text-white">Pricing</Link>
        </nav>
        <Link href="/login" className="ml-auto whitespace-nowrap text-[15px] font-medium text-[#c9d3d4] hover:text-white md:ml-0">
          Sign in
        </Link>
        <Link href="/signup" className="inline-flex h-10 items-center whitespace-nowrap rounded-[10px] bg-white px-4 text-sm font-semibold text-iron hover:bg-chalk">
          Start free
        </Link>
      </div>
    </header>
  );
}

function SiteFooter() {
  const link = "hover:text-white";
  return (
    <footer className="bg-[#0f181c] text-[#c9d3d4]">
      <div className="mx-auto grid max-w-[1160px] gap-8 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <NafaroLogo onDark width={132} />
          <p className="mt-4 max-w-[36ch] text-[15px]">AI-powered gym management software. Made in Lahore by {COMPANY.brand}.</p>
        </div>
        <div className="text-[15px]">
          <p className="mb-2 font-semibold text-white">Product</p>
          <ul className="space-y-1.5">
            <li><Link href="/#features" className={link}>What it does</Link></li>
            <li><Link href="/#how" className={link}>How it works</Link></li>
            <li><Link href="/pricing" className={link}>Pricing</Link></li>
            <li><Link href="/signup" className={link}>Start a free trial</Link></li>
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
      </div>
      <p className="border-t border-white/10 px-5 py-4 text-center text-[13px] text-[#9dabaf]">© {new Date().getFullYear()} {COMPANY.legalName} · Prices and policies are drafts until launch.</p>
    </footer>
  );
}

export function Section({ id, children, className = "" }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 ${className}`}>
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
