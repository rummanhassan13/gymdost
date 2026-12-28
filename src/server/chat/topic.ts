import "server-only";
import type { ChatLink } from "@/lib/chat";

/** The shape of one written answer, shared by ready.ts (the product) and problems.ts (a gym owner's troubles). */
export type Lang = "en" | "roman" | "ur";
export type Text = Record<Lang, string>;

/** Pages of our own website. The homepage has these places; there is no self sign-up, so everything leads to the demo form. */
export const LINKS = {
  demo: { label: "Book a demo", href: "/#demo" },
  pricing: { label: "See pricing", href: "/pricing" },
  security: { label: "How data is protected", href: "/security" },
  privacy: { label: "Privacy policy", href: "/privacy" },
  film: { label: "Watch the film", href: "/#film" },
  dashboard: { label: "See the dashboard", href: "/#dashboard" },
  ai: { label: "What the AI does", href: "/#ai" },
  how: { label: "How it works", href: "/#how" },
} satisfies Record<string, ChatLink>;

export interface TopicDef {
  /** The question as we offer it. It has to lead back to this topic: tests/chat.test.ts checks every one. */
  ask?: Text;
  say: Text;
  links: (keyof typeof LINKS)[];
  next: string[];
  /** A `strong` word nearly settles it, a `weak` one only tips the balance. Urdu script is matched as it stands. */
  strong: [latin: RegExp, urdu?: RegExp];
  weak?: [latin: RegExp, urdu?: RegExp];
}
export const NEVER = /(?!)/g;
export const w = (words: string) => new RegExp(`(?<![a-z0-9])(?:${words})(?![a-z0-9])`, "g");
