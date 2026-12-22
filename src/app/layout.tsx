import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/noto-nastaliq-urdu/arabic-400.css";
import "@fontsource/noto-nastaliq-urdu/arabic-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "GymDost — fees collected, members checked in",
  description:
    "Fee reminders in Urdu ready to send on WhatsApp, payment screenshots read for you, and a fingerprint door that knows who has paid. Built for gyms in Pakistan.",
};

export const viewport: Viewport = {
  themeColor: "#18252b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
