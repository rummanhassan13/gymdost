import Link from "next/link";
import type { ReactNode } from "react";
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
        <Link href="/app" className="ml-auto inline-flex h-10 items-center rounded-[10px] bg-iron px-4 text-sm font-medium text-white hover:bg-iron-2 md:ml-0">
          Open the demo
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
          <p className="mt-3 max-w-[40ch] text-sm">Fee collection and door access for gyms in Pakistan. Made in Lahore by Nexify Ventures.</p>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-medium text-white">Product</p>
          <ul className="space-y-1.5">
            <li><Link href="/#how" className="hover:text-white">How it works</Link></li>
            <li><Link href="/pricing" className="hover:text-white">Pricing</Link></li>
            <li><Link href="/app" className="hover:text-white">Live demo</Link></li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-medium text-white">Trust</p>
          <ul className="space-y-1.5">
            <li><Link href="/security" className="hover:text-white">How we protect your data</Link></li>
            <li><Link href="/security#privacy" className="hover:text-white">Privacy policy</Link></li>
            <li><Link href="/security#terms" className="hover:text-white">Terms of service</Link></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 px-5 py-4 text-center text-xs text-white/45">© {new Date().getFullYear()} Nexify Ventures (Private) Limited · Demo build. Pricing and policies are drafts.</p>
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
