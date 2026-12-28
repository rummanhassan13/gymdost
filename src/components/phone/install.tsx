"use client";
import { Check, Copy, Download, Ellipsis, Menu, Share, SquarePlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cx } from "@/components/ui";
import { LogoMark } from "../Logo";
import { watchInstall, type InstallOffer } from "./install-watch";
import { IconTile, Row } from "./kit";
import { Sheet } from "./sheet";
import { deviceOf, stepsFor, type Device, type Step } from "./which";

const LATER = "nafaro-install-later", QUIET = 14 * 86_400_000;
type Browser = Navigator & { standalone?: boolean; getInstalledRelatedApps?: () => Promise<unknown[]> };
export type Install = { device: Device; /** This is the installed app itself */ app: boolean; /** It is on this phone, and this is the browser */ installed: boolean; /** One tap is enough: the browser asks the rest */ offer: InstallOffer | null };

/** What can be offered here. Nothing until the page runs on the device itself, because the server can't know. */
export function useInstall() {
  const [state, setState] = useState<Install | null>(null);
  useEffect(() => {
    watchInstall();
    const nav = navigator as Browser, device = deviceOf(nav.userAgent, nav.maxTouchPoints), now = () => window.nafaroInstall!;
    const look = () => setState({ device, app: nav.standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches, installed: now().done, offer: now().offer });
    look();
    window.addEventListener("nafaro-install", look);
    // Chrome on Android can say whether the app is already there
    nav.getInstalledRelatedApps?.().then((apps) => { if (apps.length && !now().offer) { now().done = true; look(); } }, () => {});
    return () => window.removeEventListener("nafaro-install", look);
  }, []);
  /** Opens the phone's own question. False where that isn't possible, so the steps have to be shown. */
  const ask = useCallback(async () => {
    const s = window.nafaroInstall, offer = s?.offer;
    if (!s || !offer) return false;
    s.offer = null; // it works once
    try { await offer.prompt(); await offer.userChoice; } catch { return false; } finally { window.dispatchEvent(new Event("nafaro-install")); }
    return true;
  }, []);
  return { state, ask };
}

/* ---------- the steps, drawn ---------- */
/** The browser's address bar, with a dot on the button that is meant */
const Bar = ({ at }: { at: "left" | "right" }) => (
  <svg width={46} height={20} viewBox="0 0 46 20"><rect x="1" y="2" width="44" height="16" rx="8" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M17 10h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity=".4" /><circle cx={at === "left" ? 9 : 37} cy="10" r="4.5" fill="#f2a900" /></svg>
);
const Switch = () => <span className="flex h-6 w-10 items-center justify-end rounded-full bg-paid p-[3px]"><span className="size-[18px] rounded-full bg-white" /></span>;
function Pic({ pic }: { pic: Step["pic"] }) {
  switch (pic) {
    case "share": return <Share size={22} />;
    case "add": return <SquarePlus size={22} />;
    case "dots": return <Ellipsis size={24} />;
    case "menu": return <Menu size={24} />;
    case "switch": return <Switch />;
    case "bar-left": return <Bar at="left" />;
    case "bar-right": return <Bar at="right" />;
    case "open": return <span className="flex size-8 items-center justify-center rounded-[9px] bg-iron"><LogoMark size={20} onDark /></span>;
    default: return null;
  }
}
const Words = ({ text }: { text: string }) => <>{text.split("**").map((t, i) => (i % 2 ? <strong key={i} className="font-semibold text-ink">{t}</strong> : t))}</>;

export function Steps({ device }: { device: Device }) {
  const { steps, note, leave } = useMemo(() => stepsFor(device), [device]);
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(`${location.origin}/get-app`); setCopied(true); } catch { /* the address is written on the button */ } };
  return (
    <>
      {leave && <p className="mb-2 text-[16px] leading-snug text-ink-2">This page is open inside another app, and apps can&apos;t be installed from there. Open it in your browser first.</p>}
      <ol className="divide-y divide-line">
        {steps.map((s, i) => (
          <li key={i} className="flex min-h-[60px] items-center gap-3.5 py-2.5">
            <span aria-hidden className="num flex size-8 shrink-0 items-center justify-center rounded-full bg-marigold text-[15px] font-bold text-iron">{i + 1}</span>
            <span className="min-w-0 flex-1 text-[16px] leading-snug text-ink-2"><Words text={s.text} /></span>
            {s.pic && <span aria-hidden className="flex w-[46px] shrink-0 justify-center text-ink"><Pic pic={s.pic} /></span>}
          </li>
        ))}
      </ol>
      {note && <p className="mt-2 text-[14px] leading-snug text-ink-3"><Words text={note} /></p>}
      {leave && <button type="button" onClick={copy} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-iron px-4 text-[16px] font-medium text-white">{copied ? <><Check size={18} aria-hidden /> Copied</> : <><Copy size={18} aria-hidden /> Copy the address</>}</button>}
    </>
  );
}

const title = (d: Device) => (d.kind === "ipad" ? "Put Nafaro on your iPad" : "Put Nafaro on your phone");

/** The button and what it opens, shared by the row and the card. */
function useOffer() {
  const { state, ask } = useInstall();
  const [open, setOpen] = useState(false);
  // `contents` keeps the sheet out of the lines a Group draws between its rows
  const sheet = open && state && <div className="contents"><Sheet title={title(state.device)} onClose={() => setOpen(false)}><Steps device={state.device} /></Sheet></div>;
  return { state, sheet, start: async () => { if (!(await ask())) setOpen(true); } };
}

/** For the More screen. */
export function InstallRow() {
  const { state, sheet, start } = useOffer();
  if (!state || state.app || state.device.kind === "computer") return null;
  if (state.installed) return <Row lead={<IconTile><Check size={20} /></IconTile>} title="Nafaro is on this phone" sub="Open it from your home screen" />;
  return <><Row onClick={start} lead={<IconTile tone="yellow"><Download size={20} /></IconTile>} title="Install the app" sub="Opens in one tap from your home screen" />{sheet}</>;
}

/** For the Today screen: says it once, then stays away for two weeks when somebody taps "Not now". */
export function InstallCard() {
  const { state, sheet, start } = useOffer();
  const [later, setLater] = useState(true);
  useEffect(() => { try { setLater(Date.now() - Number(localStorage.getItem(LATER) ?? 0) < QUIET); } catch { setLater(false); } }, []);
  if (!state || later || state.app || state.installed || state.device.kind === "computer") return null;
  const wait = () => { try { localStorage.setItem(LATER, String(Date.now())); } catch { /* then it asks again next time */ } setLater(true); };
  return (
    <section aria-label="Install the app" className="mb-5 rounded-[18px] bg-iron p-4 text-white">
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-[14px] bg-iron-3"><LogoMark size={36} onDark /></span>
        <p className="min-w-0 flex-1 text-[16px] leading-snug">Put Nafaro on your home screen and open it in one tap.</p>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={start} className="h-12 min-w-0 flex-1 rounded-[12px] bg-marigold px-3 text-[16px] font-semibold text-iron transition-transform active:scale-[.97]">{state.offer ? "Install the app" : "Show me how"}</button>
        <button type="button" onClick={wait} className="h-12 shrink-0 rounded-[12px] px-4 text-[16px] font-medium text-white/75 active:bg-white/10">Not now</button>
      </div>
      {sheet}
    </section>
  );
}

/** For /get-app: the button, or the steps for the phone in your hand, or the code to scan from a computer. */
export function GetApp({ qr }: { /** The page's address as an SVG picture */ qr: string }) {
  const { state, ask } = useInstall();
  const [steps, setSteps] = useState(false);
  const box = "rounded-panel border border-line bg-paper p-6 md:p-8";
  if (!state) return <div className={cx(box, "min-h-[340px]")} />;
  const { device, offer } = state;
  if (state.app || state.installed)
    return (
      <div className={box}>
        <h2 className="text-[24px] font-bold leading-tight">{state.app ? "You're in the app" : "Nafaro is on this phone"}</h2>
        <p className="mt-2 text-[16px] text-ink-2">{state.app ? "Nothing left to do here." : "Open it from your home screen, like any other app."}</p>
        {/* A full page load, so the dashboard starts the way it does for everyone */}
        {state.app && <a href="/app" className="mt-5 inline-flex h-12 items-center rounded-[12px] bg-marigold px-6 text-[16px] font-semibold text-iron">Open Today</a>}
      </div>
    );
  if (device.kind === "computer")
    return (
      <div className={cx(box, "flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-9")}>
        <div role="img" aria-label="QR code that opens this page on your phone" className="w-[196px] shrink-0 [&_svg]:block [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <h2 className="text-[24px] font-bold leading-tight">Scan this with your phone</h2>
          <p className="mt-2 max-w-[40ch] text-[16px] text-ink-2">Point the phone&apos;s camera at the code and tap the link that appears. This page then shows what to tap on your phone.</p>
        </div>
      </div>
    );
  return (
    <div className={box}>
      <h2 className="text-[24px] font-bold leading-tight">{title(device)}</h2>
      {offer && !steps
        ? <button type="button" onClick={async () => { await ask(); setSteps(true); }} className="mt-5 flex h-14 w-full items-center justify-center gap-2.5 rounded-[14px] bg-marigold text-[17px] font-semibold text-iron active:bg-[#dda000]"><Download size={20} aria-hidden /> Install the app</button>
        : <div className="mt-3"><Steps device={device} /></div>}
    </div>
  );
}
