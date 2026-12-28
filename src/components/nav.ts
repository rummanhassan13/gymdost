import { BadgeCheck, CalendarClock, CreditCard, DoorOpen, FileUp, Inbox, LayoutDashboard, MessageCircle, ReceiptText, Settings, UserRound, Users } from "lucide-react";
import type { Me, Role } from "@/lib/types";

const ALL = ["owner", "manager", "receptionist", "trainer", "support"] as const;
const DESK = ["owner", "manager", "receptionist", "support"] as const;
export type NavItem = { href: string; label: string; icon: typeof Users; roles: readonly (Role | "support")[]; count?: (m: Me) => number };

/** Every screen of the dashboard: the side menu on a computer, the bottom bar and More on a phone. */
export const NAV: NavItem[] = [
  { href: "/app", label: "Today", icon: LayoutDashboard, roles: DESK },
  { href: "/app/inbox", label: "Payment inbox", icon: Inbox, roles: DESK, count: (m) => m.pendingInbox },
  { href: "/app/renewals", label: "Renewals", icon: CalendarClock, roles: DESK },
  { href: "/app/members", label: "Members", icon: Users, roles: ALL },
  { href: "/app/payments", label: "Payments", icon: ReceiptText, roles: DESK },
  { href: "/app/approvals", label: "Requests", icon: BadgeCheck, roles: DESK, count: (m) => m.pendingApprovals },
  { href: "/app/attendance", label: "Door & check-ins", icon: DoorOpen, roles: ALL },
  { href: "/app/whatsapp", label: "WhatsApp", icon: MessageCircle, roles: DESK, count: (m) => m.toSend },
  { href: "/app/import", label: "Import members", icon: FileUp, roles: ["owner", "manager"] },
  { href: "/app/billing", label: "Billing", icon: CreditCard, roles: ["owner", "support"] },
  { href: "/app/settings", label: "Settings", icon: Settings, roles: ["owner", "manager", "support"] },
  { href: "/app/account", label: "My account", icon: UserRound, roles: ALL },
];
export const navFor = (me: Me) => NAV.filter((n) => me.role && n.roles.includes(me.role));
export const isActive = (href: string, path: string) => (href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`));
