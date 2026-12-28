"use client";
import { digitsOnly } from "@/lib/format";
import { Ban, CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { EntranceResult } from "@/lib/door";
import { Button, cx, Field, inputCls } from "./ui";

/** After this the screen turns grey, so an old check-in can't be shown at the desk. */
const FRESH_SECONDS = 180;

export function Entrance({ slug, token, gym, known }: { slug: string; token: string; gym: string; known: boolean }) {
  const [result, setResult] = useState<EntranceResult | null>(null);
  const [ask, setAsk] = useState(!known);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const go = useCallback(async (who?: { phone: string; code: string }) => {
    setBusy(true); setError(null);
    try { setResult(await api.post<EntranceResult>("/api/checkins/entrance", { slug, k: token, ...who })); setAsk(false); }
    catch (e) {
      const x = e as ApiError;
      if (x.code === "who") setAsk(true); else setError(x.message);
    } finally { setBusy(false); }
  }, [slug, token]);
  // A phone that has been here before checks in by itself, once per scan.
  useEffect(() => { if (known && !started.current) { started.current = true; void go(); } }, [known, go]);

  if (result) return <Shown r={result} onAgain={() => { setResult(null); void go(); }} onOther={async () => { await fetch("/api/checkins/entrance", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, k: token }) }).catch(() => {}); setResult(null); setPhone(""); setCode(""); setAsk(true); }} />;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-chalk p-5">
      <div className="w-full max-w-[400px] rounded-[20px] border border-line bg-paper p-6">
        <h1 className="text-[26px] font-extrabold tracking-[-0.028em] leading-tight">{gym}</h1>
        {ask ? (
          <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); void go({ phone, code }); }}>
            <p className="text-sm text-ink-2">Check in with your mobile number and member number. This phone remembers you for next time.</p>
            <Field label="Mobile number"><input className={cx(inputCls, "h-12 text-base")} type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03…" /></Field>
            <Field label="Member number" hint="The desk can tell you. It's also your number on the door machine."><input className={cx(inputCls, "h-12 text-base")} inputMode="numeric" value={code} onChange={(e) => setCode(digitsOnly(e.target.value).slice(0, 9))} /></Field>
            {error && <p className="text-sm text-overdue" role="alert">{error}</p>}
            <Button variant="dark" size="lg" className="w-full" type="submit" disabled={busy || phone.trim().length < 7 || !code}>{busy ? "Checking…" : "Check in"}</Button>
          </form>
        ) : error ? (
          <div className="mt-4 space-y-4"><p className="text-sm text-overdue" role="alert">{error}</p><Button variant="dark" size="lg" className="w-full" disabled={busy} onClick={() => go()}>Try again</Button></div>
        ) : <p className="mt-4 text-ink-2" role="status">Checking you in…</p>}
      </div>
    </main>
  );
}

function Shown({ r, onAgain, onOther }: { r: EntranceResult; onAgain: () => void; onOther: () => void }) {
  // The phone's own clock may be wrong, so we count on from the server's time.
  const [start] = useState(() => performance.now());
  const [t, setT] = useState(0);
  useEffect(() => { const i = setInterval(() => setT(performance.now() - start), 250); return () => clearInterval(i); }, [start]);
  const time = (iso: string | number, seconds = false) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: seconds ? "2-digit" : undefined, timeZone: r.timezone });
  const live = Date.parse(r.now) + t;
  const old = live - Date.parse(r.now) > FRESH_SECONDS * 1000;
  return (
    <main className={cx("relative flex min-h-screen flex-col items-center justify-center overflow-hidden p-6 text-center text-white", old ? "bg-ink-3" : r.ok ? "bg-paid" : "bg-overdue")} data-state={old ? "old" : r.ok ? "ok" : "stop"}>
      {/* Moves all the time: a screenshot stands still. */}
      {!old && <div aria-hidden className="absolute inset-y-0 w-1/3 bg-white/15" style={{ left: `${((t / 25) % 160) - 40}%`, transform: "skewX(-14deg)", transition: "left 250ms linear" }} />}
      <div className="relative" role="status">
        {r.ok ? <CheckCircle2 size={96} className="mx-auto" /> : <Ban size={96} className="mx-auto" />}
        <h1 className="mt-4 text-[44px] font-extrabold tracking-[-0.028em] leading-tight">{old ? "Scan again" : r.ok ? "Checked in" : "Not checked in"}</h1>
        <p className="mt-1 text-[22px]">{r.name}</p>
        {r.reason && <p className="mt-2 text-[18px]">{r.reason}</p>}
        {!r.ok && <p className="mt-1">Please speak to the desk.</p>}
        <p className="num mt-6 text-[34px] font-semibold" aria-label="Time now">{time(live, true)}</p>
        <p className="mt-1 text-white/85">{r.gym} · {r.ok ? "in at" : "tried at"} {time(r.at)}{r.repeat && " · same visit"}</p>
        <div className="mt-8 flex justify-center gap-5 text-sm underline">
          {old && <button onClick={onAgain}>Check in again</button>}
          <button onClick={onOther}>Not {r.name}?</button>
        </div>
      </div>
    </main>
  );
}
