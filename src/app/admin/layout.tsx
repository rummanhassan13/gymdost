import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/AdminShell";
import { SessionProvider } from "@/components/session";
import { getSession } from "@/server/auth";
import { loadMe } from "@/server/me";

export const metadata: Metadata = { title: "GymDost admin", robots: { index: false } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  if (!session.isPlatformAdmin) notFound();
  const locked = !session.totpEnabled && process.env.ADMIN_2STEP_OPTIONAL !== "1";
  return (
    <SessionProvider initial={await loadMe(session)}>
      <AdminShell needsTwoStep={locked}>{children}</AdminShell>
    </SessionProvider>
  );
}
