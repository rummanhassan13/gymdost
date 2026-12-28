"use client";
import { Check, Copy } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { act, api } from "@/lib/api";
import { toast } from "@/lib/toast";
import { usePhone } from "./phone/use-phone";
import { useMe } from "./session";
import { Button, cx, Field, inputCls } from "./ui";

function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { toast({ tone: "warn", title: "Copying didn't work", body: "Press and hold the text to copy it by hand." }); }
    }}>{done ? <><Check size={16} /> Copied</> : <><Copy size={16} /> {label}</>}</Button>
  );
}

/** Turning 2-step login on and off. Used under My account and before the admin area opens. `onCodes` says whether the recovery codes, shown only once, are on screen. */
export function TwoStep({ onCodes }: { onCodes?: (open: boolean) => void } = {}) {
  const { user } = useMe();
  const phone = usePhone();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => { if (setup) void QRCode.toDataURL(setup.uri, { margin: 1, width: 200 }).then(setQr); }, [setup]);
  useEffect(() => { onCodes?.(!!codes); }, [codes, onCodes]);
  const clear = () => { setPassword(""); setCode(""); };

  if (codes)
    return (
      <div className="space-y-3 p-5">
        <p className="font-medium">2-step login is on. Save these recovery codes.</p>
        <p className="text-sm text-ink-2 app:text-[15px]">Each one signs you in once if you lose your phone. They won&apos;t be shown again.{phone && " Keep them somewhere other than this phone."}</p>
        <ul className="grid select-text grid-cols-2 gap-2 rounded-[12px] bg-chalk p-4 font-mono text-sm sm:grid-cols-4 app:gap-y-3 app:text-[16px]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="flex flex-wrap gap-2 app:[&>*]:flex-1">
          <CopyButton text={`Nafaro recovery codes\n${codes.join("\n")}`} label="Copy the codes" />
          <Button variant="dark" onClick={() => setCodes(null)}>I&apos;ve saved them</Button>
        </div>
      </div>
    );
  if (user.totpEnabled)
    return (
      <form className="grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end app:gap-4 app:sm:grid-cols-1" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.put("/api/account/totp", { password, code }), { title: "2-step login is off" })) clear(); }}>
        <Field label="Password"><input type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="Current code"><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></Field>
        <Button variant="danger" type="submit" disabled={!password || !code}>Turn off</Button>
      </form>
    );
  if (setup) {
    // eslint-disable-next-line @next/next/no-img-element
    const picture = qr && <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-xl border border-line" />;
    const key = <span className="select-all break-all font-mono text-ink">{setup.secret.match(/.{1,4}/g)!.join(" ")}</span>;
    const turnOn = async () => { const r = await act(() => api.patch<{ recoveryCodes: string[] }>("/api/account/totp", { code })); if (r) { setCodes(r.recoveryCodes); setSetup(null); clear(); } };
    const field = <Field label="6-digit code from the app"><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done" /></Field>;
    // The authenticator app is usually on this same phone, and a phone can't scan its own screen.
    if (phone)
      return (
        <form className="space-y-6 p-5" onSubmit={(e) => { e.preventDefault(); void turnOn(); }}>
          <div className="space-y-3">
            <p className="text-[17px] font-bold">1. Add Nafaro to your authenticator app</p>
            <a href={setup.uri} className="flex h-14 items-center justify-center rounded-[12px] bg-marigold px-5 text-[17px] font-medium text-iron active:scale-[.98]">Open my authenticator app</a>
            <p className="text-[15px] leading-relaxed text-ink-2">Nothing opened? Copy this key. In Google Authenticator or a similar app, choose to enter a key and paste it.</p>
            <p className="rounded-[12px] bg-chalk p-3.5 text-[16px] leading-relaxed">{key}</p>
            <CopyButton text={setup.secret} label="Copy the key" className="w-full" />
            <button type="button" aria-expanded={showQr} onClick={() => setShowQr(!showQr)} className="min-h-11 text-left text-[15px] text-ink-2 underline underline-offset-2">The app is on another phone. {showQr ? "Hide" : "Show"} the code to scan</button>
            {showQr && <div className="flex justify-center">{picture}</div>}
          </div>
          <div className="space-y-4">
            <p className="text-[17px] font-bold">2. Type the code it shows</p>
            {field}
            <Button variant="dark" size="lg" type="submit" className="w-full" disabled={code.trim().length < 6}>Turn on</Button>
          </div>
        </form>
      );
    return (
      <div className="flex flex-wrap gap-6 p-5">
        {picture}
        <form className="min-w-[240px] flex-1 space-y-3" onSubmit={(e) => { e.preventDefault(); void turnOn(); }}>
          <p className="text-sm text-ink-2">Scan this with Google Authenticator or a similar app. Or type this key: {key}</p>
          {field}
          <div className="flex flex-wrap gap-2"><Button variant="dark" type="submit" disabled={code.length < 6}>Turn on</Button><CopyButton text={setup.secret} label="Copy the key" /></div>
        </form>
      </div>
    );
  }
  return (
    <form className={cx("flex flex-wrap items-end gap-3 p-5", phone && "flex-col items-stretch")} onSubmit={async (e) => { e.preventDefault(); const r = await act(() => api.post<{ secret: string; uri: string }>("/api/account/totp", { password })); if (r) { setSetup(r); setPassword(""); } }}>
      <div className="min-w-[220px] flex-1"><Field label="Password" hint="We ask again before changing how you sign in. Turning it on signs you out on your other devices."><input type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field></div>
      <Button variant="dark" type="submit" disabled={!password}>Set up</Button>
    </form>
  );
}
