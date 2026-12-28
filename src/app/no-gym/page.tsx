import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "No gym", robots: { index: false } };

export default function NoGym() {
  return (
    <main className="mx-auto max-w-[480px] px-5 py-20">
      <Logo />
      <h1 className="mt-8 text-[26px] font-extrabold tracking-[-0.028em]">You&apos;re not in a gym right now</h1>
      <p className="mt-2 text-ink-2">Your access may have been switched off. Ask the gym&apos;s owner to turn it back on or send you a new invitation.</p>
      <Link href="/login" className="mt-4 inline-block font-medium underline">Use another account</Link>
    </main>
  );
}
