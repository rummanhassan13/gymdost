"use client";
import { KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { describeDevice, useChangePassword, useDevices } from "@/components/account";
import { signOut } from "@/components/AppShell";
import { AccountPhone } from "@/components/phone/screens/Account";
import { usePhone } from "@/components/phone/use-phone";
import { useMe } from "@/components/session";
import { TwoStep } from "@/components/TwoStep";
import { Button, Field, inputCls, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { displayPhone, timeAgo } from "@/lib/format";

export default function AccountPage() { return usePhone() ? <AccountPhone /> : <AccountWide />; }

function AccountWide() {
  const { user } = useMe();
  const { devices, signOutOne, signOutOthers } = useDevices();
  const pw = useChangePassword();
  return (
    <>
      <PageHead title="My account" sub={`${user.name} · ${user.phone ? displayPhone(user.phone) : ""}${user.phone && user.email ? " · " : ""}${user.email ?? ""}`} action={<Button onClick={signOut}>Sign out</Button>} />
      <div className="grid gap-4">
        <Panel>
          <PanelHead title={<span className="flex items-center gap-2"><ShieldCheck size={18} /> 2-step login {user.totpEnabled ? <Pill tone="ok">On</Pill> : <Pill>Off</Pill>}</span>} sub="Asks for a code from your phone as well as your password. Owners and managers should turn it on." />
          <TwoStep />
        </Panel>
        <Panel>
          <PanelHead title={<span className="flex items-center gap-2"><KeyRound size={18} /> Change password</span>} sub="Signs you out on your other devices." />
          <form className="grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); void pw.save(); }}>
            <Field label="Current password"><input type="password" className={inputCls} value={pw.current} onChange={(e) => pw.setCurrent(e.target.value)} autoComplete="current-password" /></Field>
            <Field label="New password"><input type="password" className={inputCls} value={pw.next} onChange={(e) => pw.setNext(e.target.value)} autoComplete="new-password" /></Field>
            <Button variant="dark" type="submit" disabled={!pw.ready}>Change</Button>
          </form>
        </Panel>
        <Panel>
          <PanelHead title={<span className="flex items-center gap-2"><MonitorSmartphone size={18} /> Signed-in devices</span>} sub="Lost a phone, or see one you don't know? Sign it out here, then change your password." action={(devices?.length ?? 0) > 1 && <Button size="sm" onClick={signOutOthers}>Sign out the others</Button>} />
          <ul className="divide-y divide-line">
            {devices?.map((d) => {
              const { name } = describeDevice(d);
              return (
                <li key={d.id} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2.5 text-sm">
                  <span>{name} {d.current && <Pill tone="ok">This device</Pill>}</span>
                  <span className="flex items-center gap-4 text-ink-3">{[d.ip, d.current ? "in use now" : `last used ${timeAgo(d.lastSeenAt)}`].filter(Boolean).join(" · ")}{!d.current && <Button size="sm" aria-label={`Sign out ${name}`} onClick={() => signOutOne(d)}>Sign out</Button>}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}
