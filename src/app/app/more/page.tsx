"use client";
import { ChevronsUpDown, LogOut, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { signOut } from "@/components/AppShell";
import { InstallRow } from "@/components/phone/install";
import { FootSheet } from "@/components/phone/form";
import { AppHeader, Group, IconTile, Row } from "@/components/phone/kit";
import { navFor } from "@/components/nav";
import { tabsFor } from "@/components/phone/tabs";
import { useMe } from "@/components/session";
import { Avatar, Button } from "@/components/ui";
import { act, api } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/types";

const SETUP = ["/app/import", "/app/billing", "/app/settings"];
const WHAT: Record<string, string> = {
  "/app/renewals": "Who is due, overdue or lapsed", "/app/payments": "Every rupee, and who took it", "/app/approvals": "Freezes, free days and door passes",
  "/app/attendance": "Who came in, who was turned away", "/app/whatsapp": "Reminders and receipts to send", "/app/import": "Bring in your register",
  "/app/billing": "What you pay Nafaro", "/app/settings": "Plans, staff and gym details", "/app/account": "Password, 2-step login, devices",
};
const RUN: Record<string, (n: number) => string> = { "/app/approvals": (n) => `${n} waiting`, "/app/whatsapp": (n) => `${n} to send` };

/** Everything that has no place of its own in the bar at the bottom. */
export default function MorePage() {
  const me = useMe(), [leaving, setLeaving] = useState(false), [busy, setBusy] = useState(false);
  const inBar = tabsFor(me).map((t) => t.href);
  const items = navFor(me).filter((n) => !inBar.includes(n.href) && n.href !== "/app/account" && !(me.role === "trainer" && n.href === "/app"));
  const row = ({ href, label, icon: Icon, count }: (typeof items)[number]) => {
    const n = count?.(me) ?? 0;
    return <Row key={href} href={href} lead={<IconTile><Icon size={20} /></IconTile>} title={label} sub={WHAT[href]} trail={n > 0 && <span className="rounded-full bg-marigold px-2.5 py-1 text-[13px] font-semibold text-iron">{RUN[href]?.(n) ?? n}</span>} />;
  };
  const gym = me.gym!;
  return (
    <>
      <AppHeader title="More">
        <Link href="/app/account" className="mt-4 flex items-center gap-3 rounded-[16px] bg-iron-2 p-3.5 active:bg-iron-3">
          <Avatar name={me.user.name} size={46} />
          <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-semibold">{me.user.name}</span><span className="block truncate text-[14px] text-white/65">{ROLE_LABEL[me.role!]} at {gym.name}</span></span>
          <span className="shrink-0 text-[14px] font-medium text-marigold">Account</span>
        </Link>
      </AppHeader>
      <Group>{items.filter((i) => !SETUP.includes(i.href)).map(row)}</Group>
      {items.some((i) => SETUP.includes(i.href)) && <Group title="Your gym">{items.filter((i) => SETUP.includes(i.href)).map(row)}</Group>}
      <Group>
        <InstallRow />
        {me.gyms.length > 1 && me.role !== "support" && (
          <label className="relative flex min-h-[64px] items-center gap-3 px-4 active:bg-chalk">
            <IconTile><ChevronsUpDown size={20} /></IconTile>
            <span className="min-w-0 flex-1"><span className="block text-[16px] font-medium">Change gym</span><span className="block truncate text-[14px] text-ink-3">{gym.name}</span></span>
            <select aria-label="Gym" className="absolute inset-0 size-full cursor-pointer text-base opacity-0" value={gym.id} onChange={async (e) => { if (await act(() => api.post("/api/account/gym", { gymId: e.target.value }))) location.href = "/app"; }}>
              {me.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        )}
        {me.user.isPlatformAdmin && <Row href="/admin" lead={<IconTile><ShieldCheck size={20} /></IconTile>} title="Nafaro admin" />}
        <Row onClick={() => setLeaving(true)} chevron={false} lead={<IconTile><LogOut size={20} /></IconTile>} title="Sign out" sub="On this phone only" />
      </Group>
      {leaving && (
        <FootSheet title="Sign out of this phone?" onClose={() => setLeaving(false)} foot={<div className="space-y-2"><Button variant="danger" size="lg" className="w-full" disabled={busy} onClick={() => { setBusy(true); void signOut(); }}>{busy ? "Signing out…" : "Sign out"}</Button><Button className="w-full" disabled={busy} onClick={() => setLeaving(false)}>Stay signed in</Button></div>}>
          <p className="pb-2 text-[16px] leading-snug text-ink-2">Next time, you&apos;ll need your password to open Nafaro here. Other phones and computers stay signed in.</p>
        </FootSheet>
      )}
    </>
  );
}
