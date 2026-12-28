import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Arms, Logo } from "@/components/Logo";
import { Opening } from "@/components/phone/AppStart";
import { IRON, PHONE_APP } from "@/lib/phone-app";

export const metadata: Metadata = { ...PHONE_APP, robots: { index: false } };
// On Android the keyboard makes the page shorter, so the form and its button move up with it.
export const viewport: Viewport = { themeColor: IRON, viewportFit: "cover", interactiveWidget: "resizes-content" };

/** Sign in, 2-step code, forgotten password, invitation and sign-up: a white card on a computer, a dark app screen on a phone, with the form low down where the thumb is. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Opening />
      <div className="nafaro-app relative flex min-h-screen flex-col items-center overflow-hidden bg-iron px-4 py-10 app:min-h-[100dvh] app:px-6 app:pb-[calc(16px+env(safe-area-inset-bottom))] app:pt-[calc(24px+env(safe-area-inset-top))]">
        <Arms className="left-1/2 top-[-12%] w-[260%] max-w-none -translate-x-1/2 text-iron-2 md:w-[110%]" />
        {/* In the installed app there is no website to go home to */}
        <Link href="/" aria-label="Nafaro home" className="relative mb-8 [@media(display-mode:standalone)]:pointer-events-none app:self-start app:sm:self-center"><Logo onDark home width={148} /></Link>
        <main className={`relative w-full max-w-[440px] rounded-panel bg-paper p-6 md:p-8 ${ON_DARK}`}>{children}</main>
        <p className="relative mt-6 text-[13px] text-[#c9d3d4] app:mt-1 app:flex app:gap-2 app:[&>a]:inline-flex app:[&>a]:min-h-11 app:[&>a]:items-center app:leading-[44px]"><Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link></p>
      </div>
    </>
  );
}

/** The phone's version of the card: no card, white words, bigger fields. The parts inside keep their own colours for the computer. */
const ON_DARK = "app:mt-auto app:bg-transparent app:p-0 app:text-white app:[&_.text-ink-2]:text-white/75 app:[&_label>span]:text-white/75 app:[&_input:not([type=checkbox])]:h-14 app:sm:mb-auto";
