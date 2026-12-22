"use client";
import { KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { signOut } from "@/components/AppShell";
import { useMe } from "@/components/session";
import { Button, Field, inputCls, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, timeAgo } from "@/lib/format";

interface Device { id: string; ip: string; userAgent: string; lastSeenAt: string; current: boolean }
const deviceName = (ua: string) => `${/Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device"} · ${/Edg/.test(ua) ? "Edge" : /Chrome/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "browser"}`;

function TwoStep() {
  const { user } = useMe();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [qr, setQr] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => { if (setup) void QRCode.toDataURL(setup.uri, { margin: 1, width: 200 }).then(setQr); }, [setup]);
  const clear = () => { setPassword(""); setCode(""); };

  if (codes)
    return (
      <div className="space-y-3 p-5">
        <p className="font-medium">2-step login is on. Save these recovery codes.</p>
        <p className="text-sm text-ink-2">Each one signs you in once if you lose your phone. They won&apos;t be shown again.</p>
        <ul className="grid grid-cols-2 gap-2 rounded-[12px] bg-chalk p-4 font-mono text-sm sm:grid-cols-4">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <Button variant="dark" onClick={() => setCodes(null)}>I&apos;ve saved them</Button>
      </div>
    );
  if (user.totpEnabled)
    return (
      <form className="grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await act(() => fetchPut({ password, code }), { title: "2-step login is off" })) clear(); }}>
        <Field label="Password"><input type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="Current code"><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></Field>
        <Button variant="danger" type="submit" disabled={!password || !code}>Turn off</Button>
      </form>
    );
  if (setup)
    return (
      <div className="flex flex-wrap gap-6 p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-xl border border-line" />}
        <form className="min-w-[240px] flex-1 space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await act(() => api.patch<{ recoveryCodes: string[] }>("/api/account/totp", { code })); if (r) { setCodes(r.recoveryCodes); setSetup(null); clear(); } }}>
          <p className="text-sm text-ink-2">Scan this with Google Authenticator or a similar app. Or type this key: <span className="break-all font-mono text-ink">{setup.secret}</span></p>
          <Field label="6-digit code from the app"><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" /></Field>
          <Button variant="dark" type="submit" disabled={code.length < 6}>Turn on</Button>
        </form>
      </div>
    );
  return (
    <form className="flex flex-wrap items-end gap-3 p-5" onSubmit={async (e) => { e.preventDefault(); const r = await act(() => api.post<{ secret: string; uri: string }>("/api/account/totp", { password })); if (r) { setSetup(r); setPassword(""); } }}>
      <div className="min-w-[220px] flex-1"><Field label="Password" hint="We ask again before changing how you sign in."><input type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field></div>
      <Button variant="dark" type="submit" disabled={!password}>Set up</Button>
    </form>
  );
}
const fetchPut = async (body: unknown) => {
  const r = await fetch("/api/account/totp", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) { const { ApiError } = await import("@/lib/api"); throw new ApiError(r.status, j.error.code, j.error.message); }
  return j;
};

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
