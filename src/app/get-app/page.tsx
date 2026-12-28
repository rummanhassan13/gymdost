import type { Metadata } from "next";
import QRCode from "qrcode";
import { PageTop, Section, SitePage } from "@/components/marketing";
import { InstallWatch } from "@/components/phone/AppStart";
import { GetApp } from "@/components/phone/install";
import { PHONE_APP } from "@/lib/phone-app";
import { absolute } from "@/lib/site";

// For gyms that already use Nafaro: the dashboard links here, the website and search engines don't yet.
export const metadata: Metadata = {
  ...PHONE_APP, title: { absolute: "Get the Nafaro app" }, description: "Put Nafaro on your Android phone or iPhone and open your gym in one tap.",
  alternates: { canonical: "/get-app" }, robots: { index: false },
};

export default async function GetAppPage() {
  const qr = await QRCode.toString(absolute("/get-app"), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#18252b", light: "#ffffff" } });
  return (
    <SitePage before={<InstallWatch />}>
      <PageTop title="Your gym, in your pocket.">For gyms that use Nafaro. It works on Android and iPhone, takes a few seconds to add and needs no app store.</PageTop>
      <Section className="py-8 md:py-14"><div className="max-w-[760px]"><GetApp qr={qr} /></div></Section>
    </SitePage>
  );
}
