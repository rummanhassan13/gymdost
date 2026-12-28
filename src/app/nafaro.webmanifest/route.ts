import type { MetadataRoute } from "next";
import icon192 from "@/components/landing/img/app-icon-192.png";
import icon512 from "@/components/landing/img/app-icon-512.png";
import maskable192 from "@/components/phone/img/maskable-192.png";
import maskable512 from "@/components/phone/img/maskable-512.png";
import membersIcon from "@/components/phone/img/shortcut-members.png";
import receiptsIcon from "@/components/phone/img/shortcut-receipts.png";
import renewalsIcon from "@/components/phone/img/shortcut-renewals.png";
import storeMembers from "@/components/phone/img/store-members.jpg";
import storeReceipts from "@/components/phone/img/store-receipts.jpg";
import storeToday from "@/components/phone/img/store-today.jpg";
import wideMembers from "@/components/phone/img/wide-members.jpg";
import wideToday from "@/components/phone/img/wide-today.jpg";
import { IRON, MANIFEST } from "@/lib/phone-app";

export const dynamic = "force-static";

type Picture = { src: string; width: number; height: number };
const icon = (i: Picture, purpose: "any" | "maskable" = "any") => ({ src: i.src, sizes: `${i.width}x${i.height}`, type: "image/png", purpose });
const shot = (i: Picture, form_factor: "narrow" | "wide", label: string) => ({ src: i.src, sizes: `${i.width}x${i.height}`, type: "image/jpeg", form_factor, label });

/**
 * The phone app's name, icon and way of opening. Not Next's own app/manifest.ts, because that one is linked from every page:
 * see src/lib/phone-app.ts. The scope is the whole site so that signing out (to /login) stays inside the app.
 */
const manifest: MetadataRoute.Manifest = {
  id: "/app", start_url: "/app", scope: "/", display: "standalone", lang: "en", dir: "ltr",
  name: "Nafaro", short_name: "Nafaro", description: "Your gym in your pocket: members, fees, receipts and the door.",
  background_color: IRON, theme_color: IRON, categories: ["business", "productivity", "fitness"],
  icons: [icon(icon192), icon(icon512), icon(maskable192, "maskable"), icon(maskable512, "maskable")],
  shortcuts: [
    { name: "Receipts", url: "/app/inbox", icons: [icon(receiptsIcon)] },
    { name: "Members", url: "/app/members", icons: [icon(membersIcon)] },
    { name: "Renewals", url: "/app/renewals", icons: [icon(renewalsIcon)] },
  ],
  // Shown in Chrome's install window: narrow ones on a phone, wide ones on a computer. The gym in them is made up.
  screenshots: [
    shot(storeToday, "narrow", "Today: what came in and what needs you"), shot(storeReceipts, "narrow", "Receipts, read and matched for you"), shot(storeMembers, "narrow", "Every member, with their fee"),
    shot(wideToday, "wide", "Today: what came in and who to call"), shot(wideMembers, "wide", "Every member, with the fee date and status"),
  ],
  // Lets a page in the browser ask Chrome whether the app is already on this phone. It is not a request to install something else.
  related_applications: [{ platform: "webapp", url: MANIFEST }],
  prefer_related_applications: false,
};

export const GET = () => new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
