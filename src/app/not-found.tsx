import type { Metadata } from "next";
import Link from "next/link";
import { Stop, stopLink } from "@/components/Stop";

export const metadata: Metadata = { title: "Page not found | Nafaro", robots: { index: false } };

export default function NotFound() {
  return <Stop title="This page doesn't exist" body="The address may have a typing mistake, or the page has moved."><Link href="/" className={stopLink}>Go to the home page</Link></Stop>;
}
