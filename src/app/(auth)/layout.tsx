import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-chalk px-4 py-10">
      <Link href="/" aria-label="GymDost home" className="mb-8"><Logo /></Link>
      <main className="w-full max-w-[440px] rounded-[20px] border border-line bg-paper p-6 md:p-8">{children}</main>
      <p className="mt-6 text-xs text-ink-3"><Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link></p>
    </div>
  );
}
