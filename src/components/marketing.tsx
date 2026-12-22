import Link from "next/link";
import type { ReactNode } from "react";
import { COMPANY } from "@/lib/company";
import { Logo } from "./Logo";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-chalk/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1160px] items-center gap-6 px-5">
        <Link href="/" aria-label="GymDost home">
          <Logo />
        </Link>
        <nav className="ml-auto hidden items-center gap-6 text-[15px] text-ink-2 md:flex" aria-label="Site">
          <Link href="/#how" className="hover:text-ink">
            How it works
          </Link>
          <Link href="/pricing" className="hover:text-ink">
            Pricing
          </Link>
          <Link href="/security" className="hover:text-ink">
            Your data
          </Link>
        </nav>
        <Link href="/login" className="ml-auto text-[15px] font-medium text-ink-2 hover:text-ink md:ml-0">
          Sign in
        </Link>
        <Link href="/signup" className="inline-flex h-10 items-center whitespace-nowrap rounded-[10px] bg-iron px-4 text-sm font-medium text-white hover:bg-iron-2">
          Start free trial
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-iron text-white/70">
      <div className="mx-auto grid max-w-[1160px] gap-8 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-3 max-w-[40ch] text-sm">Fee collection and door access for gyms in Pakistan. Made in Lahore by {COMPANY.brand}.</p>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-medium text-white">Product</p>
          <ul className="space-y-1.5">
            <li><Link href="/#how" className="hover:text-white">How it works</Link></li>
            <li><Link href="/pricing" className="hover:text-white">Pricing</Link></li>
            <li><Link href="/signup" className="hover:text-white">Start a free trial</Link></li>
            <li><Link href="/login" className="hover:text-white">Sign in</Link></li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-medium text-white">Trust</p>
          <ul className="space-y-1.5">
            <li><Link href="/security" className="hover:text-white">How we protect your data</Link></li>
            <li><Link href="/privacy" className="hover:text-white">Privacy policy</Link></li>
            <li><Link href="/terms" className="hover:text-white">Terms of service</Link></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 px-5 py-4 text-center text-xs text-white/45">© {new Date().getFullYear()} {COMPANY.legalName} · Prices and policies are drafts until launch.</p>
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
    <>
      <SiteHeader />
      <main>
        <Section className="py-14 md:py-20">
          <div className="mx-auto max-w-[760px]">
            <h1 className="text-[36px] font-semibold leading-tight md:text-[48px]">{title}</h1>
            <p role="note" className="mt-6 rounded-[14px] border border-marigold bg-marigold-soft px-5 py-4 text-[15px] text-due">
              <span className="font-semibold">Draft, to be reviewed by a lawyer.</span> Parts in [square brackets] still have to be filled in by the company.
            </p>
            <p className="mt-6 text-[17px] text-ink-2">{intro}</p>
            <p className="mt-2 text-sm text-ink-3">Takes effect: {COMPANY.policyDate}</p>
            {sections.map((s) => (
              <section key={s.h} className="mt-9">
                <h2 className="text-[22px] font-semibold">{s.h}</h2>
                <div className="mt-2 space-y-3 text-[16px] leading-relaxed text-ink-2">{s.p.map((x, i) => (typeof x === "string" ? <p key={i}>{x}</p> : <div key={i}>{x}</div>))}</div>
              </section>
            ))}
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
