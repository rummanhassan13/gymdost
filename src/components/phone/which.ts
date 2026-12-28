/** Which phone and which browser this is, and what to tap there to get the app. The sources are in docs/PHONE-APP.md. */
export type Device = {
  kind: "iphone" | "ipad" | "android" | "computer";
  browser: "safari" | "chrome" | "samsung" | "firefox" | "other" | /** opened inside Instagram, Facebook or another app: nothing can be installed there */ "in-app";
  /** Safari's own number; 0 when it isn't Safari */
  safari: number;
};

const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Snapchat|LinkedInApp|Twitter|Pinterest|musical_ly|Bytedance|TikTok|Line\/|MicroMessenger|GSA\//i;

export function deviceOf(ua: string, touchPoints = 0): Device {
  // An iPad says it is a Mac. Macs have no touch screen.
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1), iphone = /iPhone|iPod/.test(ua);
  if (ipad || iphone) {
    const kind = ipad ? "ipad" : "iphone";
    if (IN_APP.test(ua) || !/Safari\//.test(ua)) return { kind, browser: "in-app", safari: 0 };
    if (/CriOS/.test(ua)) return { kind, browser: "chrome", safari: 0 };
    if (/FxiOS|EdgiOS|OPT\/|OPiOS|DuckDuckGo|YaBrowser|Brave/.test(ua)) return { kind, browser: "other", safari: 0 };
    return { kind, browser: "safari", safari: Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0) };
  }
  if (/Android/.test(ua)) {
    const browser = IN_APP.test(ua) || /; wv\)/.test(ua) ? "in-app" : /SamsungBrowser/.test(ua) ? "samsung" : /Firefox\//.test(ua) ? "firefox" : /EdgA|OPR\/|OPX|YaBrowser|DuckDuckGo|UCBrowser|MiuiBrowser|HuaweiBrowser|VivoBrowser|HeyTapBrowser/.test(ua) ? "other" : /Chrome\//.test(ua) ? "chrome" : "other";
    return { kind: "android", browser, safari: 0 };
  }
  return { kind: "computer", browser: "other", safari: 0 };
}

/** One line of the instructions. Words between ** are what is written on the phone's screen. */
export type Step = { text: string; pic?: "share" | "add" | "switch" | "dots" | "menu" | "bar-left" | "bar-right" | "open" };

const ADD: Step = { text: "Scroll down and tap **Add to Home Screen**", pic: "add" };
const OPEN: Step = { text: "Open Nafaro from your home screen. If it asks, sign in once more", pic: "open" };
const HOW = "Safari's newest look keeps **Share** in that small menu. If you already see the Share button, just tap it.";

export function stepsFor(d: Device): { steps: Step[]; note?: string; /** Must first leave the app this page is in */ leave?: boolean } {
  if (d.browser === "in-app") {
    const to = d.kind === "android" ? "Chrome" : "Safari";
    return { leave: true, steps: [{ text: "Tap the three dots in the corner of this screen", pic: "dots" }, { text: `Choose **Open in external browser** or **Open in ${to}**`, pic: "open" }, { text: "Get the app from the page that opens" }], note: `Can't find it? Copy the address and paste it into ${to}.` };
  }
  if (d.kind === "android") {
    const open: Step = { text: "Open Nafaro from your home screen", pic: "open" };
    if (d.browser === "samsung") return { steps: [{ text: "Tap the menu at the bottom right of the screen", pic: "menu" }, { text: "Tap **Add page to**, then **Home screen**", pic: "add" }, { text: "Tap **Add** or **Install**" }, open], note: "Is there a plus or a download sign in the address bar? Tapping that does the same." };
    if (d.browser === "firefox") return { steps: [{ text: "Tap the three dots", pic: "dots" }, { text: "Tap **Add app to Home screen** or **Install**", pic: "add" }, open], note: "Nafaro works best when you install it from Chrome." };
    return { steps: [{ text: "Tap the three dots at the top right", pic: "dots" }, { text: "Tap **Add to home screen**, then **Install**", pic: "add" }, open], note: d.browser === "other" ? "No such line in the menu? Open this page in Chrome." : undefined };
  }
  if (d.browser === "chrome") return { steps: [{ text: "Tap **Share** at the right end of the address bar", pic: "share" }, ADD, { text: "Tap **Add**" }, OPEN] };
  if (d.browser === "other") return { steps: [{ text: "Open the browser's menu and tap **Share**", pic: "share" }, ADD, { text: "Tap **Add**" }, OPEN], note: "No such line? Open this page in Safari." };
  const add: Step = d.safari >= 26 ? { text: "Leave **Open as Web App** switched on and tap **Add**", pic: "switch" } : { text: "Tap **Add**" };
  if (d.kind === "ipad") return { steps: [{ text: "Tap **Share** at the top of the screen", pic: "share" }, ADD, add, OPEN] };
  if (d.safari >= 27) return { steps: [{ text: "Tap the small button at the left end of the address bar", pic: "bar-left" }, { text: "Tap **Share**", pic: "share" }, ADD, add, OPEN], note: HOW };
  if (d.safari === 26) return { steps: [{ text: "Tap the three dots at the right end of the address bar", pic: "bar-right" }, { text: "Tap **Share**", pic: "share" }, ADD, add, OPEN], note: HOW };
  return { steps: [{ text: "Tap **Share** at the bottom of the screen", pic: "share" }, ADD, add, OPEN] };
}
