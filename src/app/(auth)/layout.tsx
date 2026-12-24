import type { Metadata } from "next";
import Link from "next/link";
import { Arms, NafaroLogo } from "@/components/landing/NafaroLogo";

export const metadata: Metadata = { title: "Nafaro" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="nafaro relative flex min-h-screen flex-col items-center overflow-hidden bg-iron px-4 py-10">
      <Arms className="left-1/2 top-[-12%] w-[260%] max-w-none -translate-x-1/2 text-iron-2 md:w-[110%]" />
      <Link href="/" aria-label="Nafaro home" className="relative mb-8"><NafaroLogo onDark width={148} /></Link>
      <main className="relative w-full max-w-[440px] rounded-[20px] bg-paper p-6 md:p-8">{children}</main>
      <p className="relative mt-6 text-[13px] text-[#c9d3d4]"><Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link></p>
    </div>
  );
}
