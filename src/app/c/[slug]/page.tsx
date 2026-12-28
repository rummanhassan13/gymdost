import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Entrance } from "@/components/Entrance";
import { entranceCookie, gymByEntranceCode, readVisitor } from "@/server/services/checkins";

export const metadata: Metadata = { title: "Check in", robots: { index: false }, referrer: "no-referrer" };

/** Opened by the QR code at the gym's entrance. */
export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const k = (await searchParams).k;
  const token = typeof k === "string" ? k : "";
  const gym = await gymByEntranceCode(slug, token);
  if (!gym)
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-chalk p-6 text-center">
        <h1 className="text-[26px] font-extrabold tracking-[-0.028em]">This code no longer works</h1>
        <p className="mt-2 max-w-[34ch] text-ink-2">Scan the code at the gym&apos;s entrance again, or ask at the desk.</p>
      </main>
    );
  const known = !!readVisitor((await cookies()).get(entranceCookie.name(gym.id))?.value, gym.id);
  return <Entrance slug={gym.slug} token={token} gym={gym.name} known={known} />;
}
