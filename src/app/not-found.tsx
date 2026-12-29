import type { Metadata } from "next";
import { Stop, stopLink } from "@/components/Stop";

export const metadata: Metadata = { title: "Page not found | Nafaro", robots: { index: false } };

export default function NotFound() {
  return <Stop title="This page doesn't exist" body="The address may have a typing mistake, or the page has moved."><a href="/" className={stopLink}>Go to the home page</a></Stop>;
}
