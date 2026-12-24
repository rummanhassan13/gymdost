import Link from "next/link";
import { COMPANY } from "@/lib/company";
import { NafaroLogo } from "./NafaroLogo";

/** Header and footer in the Nafaro brand. The other pages still use the ones in components/marketing.tsx. */
export function LandingHeader() {
  return (
    <header className="sticky top-0 z-30 bg-iron text-white">
      <div className="mx-auto flex h-16 max-w-[1160px] items-center gap-4 px-5 sm:gap-6">
        <Link href="/" aria-label="Nafaro home">
          <NafaroLogo onDark home width={118} />
        </Link>
        <nav className="ml-auto hidden items-center gap-6 text-[15px] text-[#c9d3d4] md:flex" aria-label="Site">
          <a href="#features" className="hover:text-white">What it does</a>
          <a href="#how" className="hover:text-white">How it works</a>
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

export function LandingFooter() {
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
            <li><a href="#features" className={link}>What it does</a></li>
            <li><a href="#how" className={link}>How it works</a></li>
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
