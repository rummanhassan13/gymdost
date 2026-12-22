"use client";
import { KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { signOut } from "@/components/AppShell";
import { useMe } from "@/components/session";
import { TwoStep } from "@/components/TwoStep";
import { Button, Field, inputCls, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, timeAgo } from "@/lib/format";

interface Device { id: string; ip: string; userAgent: string; lastSeenAt: string; current: boolean }
const deviceName = (ua: string) => `${/Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device"} · ${/Edg/.test(ua) ? "Edge" : /Chrome/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "browser"}`;

export default function AccountPage() {
  const { user } = useMe();
  const { data: devices } = useApi<Device[]>("/api/account/sessions");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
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
          <form className="grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post("/api/account/password", { current, next }), { title: "Password changed" })) { setCurrent(""); setNext(""); } }}>
            <Field label="Current password"><input type="password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>
            <Field label="New password"><input type="password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
            <Button variant="dark" type="submit" disabled={!current || next.length < 8}>Change</Button>
          </form>
        </Panel>
        <Panel>
          <PanelHead title={<span className="flex items-center gap-2"><MonitorSmartphone size={18} /> Signed-in devices</span>} action={(devices?.length ?? 0) > 1 && <Button size="sm" onClick={() => act(() => api.del("/api/account/sessions"), { title: "Other devices signed out" })}>Sign out the others</Button>} />
          <ul className="divide-y divide-line">
            {devices?.map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"><span>{deviceName(d.userAgent)} {d.current && <Pill tone="ok">This device</Pill>}</span><span className="text-ink-3">{d.ip} · {timeAgo(d.lastSeenAt)}</span></li>)}
          </ul>
        </Panel>
      </div>
    </>
  );
}
