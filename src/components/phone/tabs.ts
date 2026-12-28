import { DoorOpen, Inbox, LayoutDashboard, LayoutGrid, UserRound, Users } from "lucide-react";
import type { Me } from "@/lib/types";

export interface Tab { href: string; label: string; icon: typeof Users; count?: (m: Me) => number }
/** The bar at the bottom. The yellow button sits in the middle for people at the desk. */
export function tabsFor(me: Me): Tab[] {
  if (me.role === "trainer") return [
    { href: "/app/members", label: "Clients", icon: Users },
    { href: "/app/attendance", label: "Check-ins", icon: DoorOpen },
    { href: "/app/account", label: "Account", icon: UserRound },
  ];
  return [
    { href: "/app", label: "Today", icon: LayoutDashboard },
    { href: "/app/inbox", label: "Receipts", icon: Inbox, count: (m) => m.pendingInbox },
    { href: "/app/members", label: "Members", icon: Users },
    { href: "/app/more", label: "More", icon: LayoutGrid, count: (m) => m.pendingApprovals + m.toSend },
  ];
}
