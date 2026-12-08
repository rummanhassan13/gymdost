import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "GymDost demo — Iron Republic Fitness",
  robots: { index: false },
};

export default function Layout({ children }: LayoutProps<"/app">) {
  return <AppShell>{children}</AppShell>;
}
