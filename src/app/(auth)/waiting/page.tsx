import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { COMPANY } from "@/lib/company";
import { PRICING } from "@/lib/pricing";
import { getSession } from "@/server/auth";
import { loadMe } from "@/server/me";
import { WaitingRoom } from "./WaitingRoom";

export const metadata: Metadata = { title: "Waiting to be activated" };
export const dynamic = "force-dynamic";

/** Where a new account stays until Nafaro's team has activated it. The server lets it reach nothing else (gymAccess in src/server/http.ts). */
export default async function WaitingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const me = await loadMe(session);
  if (!me.waiting) redirect(me.gym ? "/app" : session.isPlatformAdmin ? "/admin" : "/no-gym");
  return <WaitingRoom initial={me} days={PRICING.trialDays} email={COMPANY.email} />;
}
