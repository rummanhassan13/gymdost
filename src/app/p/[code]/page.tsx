import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clientIp, rateLimit } from "@/server/auth";
import { AppError } from "@/server/errors";
import { feePage } from "@/server/services/inbox";
import { DeadEnd } from "./DeadEnd";
import { FeeScreen } from "./FeeScreen";

/* The address is private to one member: keep it out of search engines, link previews and other sites' logs. */
export const metadata: Metadata = { title: "Your gym fee", description: "See your fee and send your payment receipt.", robots: { index: false, follow: false }, referrer: "same-origin" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try { await rateLimit(`pay-ip:${await clientIp()}`, 600, 600); } catch (e) {
    if (e instanceof AppError) return <DeadEnd busy />;
    throw e;
  }
  const page = await feePage(code);
  if (!page) notFound();
  return <FeeScreen code={code} initial={page} />;
}
