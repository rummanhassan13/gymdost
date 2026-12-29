import type { Metadata } from "next";
import shareHome from "@/components/landing/img/share.jpg";
import sharePricing from "@/components/landing/img/share-pricing.jpg";
import sharePrivacy from "@/components/landing/img/share-privacy.jpg";
import shareSecurity from "@/components/landing/img/share-security.jpg";
import shareTerms from "@/components/landing/img/share-terms.jpg";
import { PRICING } from "./pricing";
import { PRODUCT } from "./product";

/**
 * The public pages as search engines and link previews see them. Titles up to 60 characters, descriptions 120 to 155.
 * No prices in here, so a price change needs no new texts. `changed` is the day the page last said something new: update it by hand, it goes into the sitemap.
 */
export const PAGES = {
  home: {
    path: "/", name: "Home", changed: "2026-12-29", share: shareHome, shareAlt: "Nafaro. Your whole gym, one dashboard.",
    title: "Gym management software in Pakistan, with AI | Nafaro",
    description: `Nafaro is a gym management system for Pakistan: members, fees, attendance and the door on one dashboard. AI reads the receipts. ${PRICING.trialDays} days free.`,
  },
  pricing: {
    path: "/pricing", name: "Pricing", changed: "2026-12-29", share: sharePricing, shareAlt: "Nafaro. Priced to grow with your gym.",
    title: "Gym software prices in Pakistan | Nafaro",
    description: `What Nafaro costs: one flat monthly price for your gym's size, nothing per member and no setup fee. ${PRICING.trialDays} days free with every feature, no card needed.`,
  },
  security: {
    path: "/security", name: "How we protect your data", changed: "2026-12-30", share: shareSecurity, shareAlt: "Nafaro. Your members' data stays yours.",
    title: "How we protect your gym's data | Nafaro",
    description: "What Nafaro stores about your gym and its members, how each gym's records are kept apart, and why fingerprints stay on your own machine.",
  },
  privacy: {
    path: "/privacy", name: "Privacy policy", changed: "2026-12-30", share: sharePrivacy, shareAlt: "Nafaro. Privacy, in plain words.",
    title: "Privacy policy | Nafaro",
    description: "What Nafaro keeps about gyms, their staff, their members and visitors to this website, why we keep it, and what you can ask us to do with it.",
  },
  terms: {
    path: "/terms", name: "Terms of service", changed: "2026-12-30", share: shareTerms, shareAlt: "Nafaro. The terms, in plain words.",
    title: "Terms of service | Nafaro",
    description: "The terms between Nafaro and your gym in plain words: the free trial, invoices, how to cancel, and what happens to your records when you leave.",
  },
} as const;
export type PublicPage = keyof typeof PAGES;

export function pageMeta(page: PublicPage): Metadata {
  const p = PAGES[page], title = { absolute: p.title }, images = [{ url: p.share.src, width: p.share.width, height: p.share.height, alt: p.shareAlt }];
  return {
    title, description: p.description, alternates: { canonical: p.path },
    openGraph: { type: "website", siteName: "Nafaro", locale: "en_PK", title: p.title, description: p.description, url: p.path, images },
    twitter: { card: "summary_large_image", site: "@nafarotech", title: p.title, description: p.description, images },
  };
}

/** What works today, in the owner's words. Only list what the product really does. */
export const FEATURES = [
  "Member records with plans, renewal dates, freezes and extensions",
  "Gym fee management: who has paid, whose fee is due, who is late",
  PRODUCT.autoMessages ? "WhatsApp fee reminders that go out by themselves in Roman Urdu, Urdu or English" : "WhatsApp fee reminders written each morning in Roman Urdu, Urdu or English, sent by staff with a tap",
  "AI reads payment receipts: amount, date and transaction ID",
  "Flags a receipt that was used before or is short",
  "Gym attendance with a QR code or a supported fingerprint machine",
  "Door access that follows the fee, on ZKTeco machines that support cloud push (ADMS)",
  "Cash ledger with receipt numbers and the name of the person who took the money",
  "Evening summary for the owner",
  "Separate logins for owner, manager, receptionist and trainer, with 2-step login",
  "Fee page for members in English, Roman Urdu or Urdu, with no app to install",
  "Import from a CSV file, and download of all records at any time",
];
