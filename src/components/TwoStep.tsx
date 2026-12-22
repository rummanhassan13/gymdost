"use client";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { act, api } from "@/lib/api";
import { useMe } from "./session";
import { Button, Field, inputCls } from "./ui";

/** Turning 2-step login on and off. Used under My account and before the admin area opens. */
export function TwoStep() {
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
