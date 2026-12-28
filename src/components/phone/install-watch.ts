/** Chrome's offer to install, as it hands it to the page */
export interface InstallOffer extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
/** `offer`: ready to be used, once. `done`: the app is on this phone. */
export interface InstallState { offer: InstallOffer | null; done: boolean }
declare global { interface Window { nafaroInstall?: InstallState } }

/**
 * Keeps Chrome's offer for our own button. It can come before the page's program has loaded, so AppStart copies this
 * function into the page as text: nothing from outside itself. Calling it twice does nothing.
 */
export function watchInstall() {
  if (window.nafaroInstall) return;
  const state: InstallState = (window.nafaroInstall = { offer: null, done: false });
  const tell = () => window.dispatchEvent(new Event("nafaro-install"));
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); state.offer = e as InstallOffer; state.done = false; tell(); });
  window.addEventListener("appinstalled", () => { state.offer = null; state.done = true; tell(); });
}
