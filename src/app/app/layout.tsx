import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { InstallWatch, Opening } from "@/components/phone/AppStart";
import { RegisterWorker } from "@/components/phone/RegisterWorker";
import { PhoneProvider } from "@/components/phone/use-phone";
import { SessionProvider } from "@/components/session";
import { IRON, PHONE_APP } from "@/lib/phone-app";
import { getSession } from "@/server/auth";
import { loadMe } from "@/server/me";

export const metadata: Metadata = { ...PHONE_APP, title: { absolute: "Nafaro" }, robots: { index: false } };

// The app draws under the phone's own bars; its parts leave room for them with env(safe-area-inset-*).
export const viewport: Viewport = { themeColor: IRON, viewportFit: "cover" };

export default async function Layout({ children }: LayoutProps<"/app">) {
  const session = await getSession();
  if (!session) redirect("/login");
  const me = await loadMe(session);
  if (!me.gym) redirect(session.isPlatformAdmin ? "/admin" : me.waiting ? "/waiting" : "/no-gym");
  const h = await headers();
  const phone = h.get("sec-ch-ua-mobile") === "?1" || /Mobi|Android|iPhone|iPad/i.test(h.get("user-agent") ?? "");
  return (
    <>
      <Opening />
      <InstallWatch />
      <RegisterWorker />
      <SessionProvider initial={me}>
        <PhoneProvider guess={phone}><AppShell>{children}</AppShell></PhoneProvider>
      </SessionProvider>
    </>
  );
}
