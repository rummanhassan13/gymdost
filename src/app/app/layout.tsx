import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { SessionProvider } from "@/components/session";
import { getSession } from "@/server/auth";
import { loadMe } from "@/server/me";

export const metadata: Metadata = { title: { absolute: "Nafaro" }, robots: { index: false } };

export default async function Layout({ children }: LayoutProps<"/app">) {
  const session = await getSession();
  if (!session) redirect("/login");
  const me = await loadMe(session);
  if (!me.gym) redirect(session.isPlatformAdmin ? "/admin" : "/no-gym");
  return (
    <SessionProvider initial={me}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
