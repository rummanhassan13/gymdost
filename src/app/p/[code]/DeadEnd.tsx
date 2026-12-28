import { LogoMark } from "@/components/Logo";

/** For links that never worked, and for people who left the gym: the same page, so it doesn't tell which. */
export function DeadEnd({ busy = false }: { busy?: boolean }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col items-center justify-center gap-4 px-6 text-center">
      <LogoMark size={40} />
      <h1 className="text-[22px] font-extrabold tracking-[-0.028em]">{busy ? "Too many tries" : "This link doesn't work any more"}</h1>
      <p className="text-ink-2">{busy ? "Please wait a few minutes and open the link again." : "Please ask your gym for a new one, or pay at the desk."}</p>
      <p className="text-ink-2">{busy ? "Kuch minute baad link dobara kholein." : "Apne gym se naya link lein, ya desk par fees de dein."}</p>
      <p className="urdu text-ink-2" lang="ur">{busy ? "کچھ منٹ بعد لنک دوبارہ کھولیں۔" : "اپنے جم سے نیا لنک لیں، یا ڈیسک پر فیس دے دیں۔"}</p>
    </main>
  );
}
