import type { Glyphs, introLogo } from "../landing/intro";

/**
 * Plays the logo animation when the installed app is opened: every time it starts, but not on a reload or while moving
 * around in it, and never in an ordinary browser tab. The first time on a phone it runs as on the website; after that it is
 * over in 1.7 seconds. Like the website's playIntro, this is copied into the page as text: nothing from outside itself.
 */
export function playOpening(make: typeof introLogo, glyphs: Glyphs) {
  const root = document.documentElement, box = document.getElementById("nafaro-opening"), canvas = box?.querySelector("canvas"), back = box?.querySelector<HTMLElement>("[data-back]"), c = canvas?.getContext("2d");
  // Until this is set, the installed app is charcoal all over, like the phone's own splash: see AppStart.
  const show = () => root.setAttribute("data-open", "");
  let first = false;
  try {
    const app = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!box || !canvas || !back || !c || !app || sessionStorage.getItem("nafaro-open")) return show();
    sessionStorage.setItem("nafaro-open", "1");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return show();
    first = !localStorage.getItem("nafaro-opened");
    if (first) localStorage.setItem("nafaro-opened", "1");
  } catch { return show(); }

  // Where in the animation to begin, how fast, how long to rest on the finished logo, and how long its last move takes
  const FROM = first ? 0 : 0.12, SPEED = first ? 1.2 : 1.85, REST = first ? 0.34 : 0.2, FLY = first ? 0.55 : 0.42;
  let frame = 0, over = false, leaving = false;
  const end = () => { if (over) return; over = true; cancelAnimationFrame(frame); removeEventListener("keydown", skip); box.hidden = true; show(); };
  const skip = () => { if (leaving || over) return; leaving = true; box.style.transition = "opacity 180ms"; box.style.opacity = "0"; setTimeout(end, 200); };
  try {
    box.hidden = false;
    show();
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    const logo = make(w, h, Math.min(w * 0.78, 760, h * 1.6), glyphs), flyAt = (logo.pop + REST - FROM) / SPEED;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    /** The place in the screen's header made for this logo: in view, and of the same shape */
    const home = () => {
      for (const el of Array.from(document.querySelectorAll("[data-intro-home]"))) {
        const r = el.getBoundingClientRect();
        if (r.width && r.top >= 0 && r.bottom < h && Math.abs(r.width / r.height - logo.width / logo.height) < 1) return r;
      }
      return null;
    };
    let clock = 0, last = 0;
    const step = (now: number) => {
      if (over) return;
      try {
        // A slow moment while the screen loads makes the picture wait instead of jump.
        if (last) clock += Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        const f = Math.max(0, Math.min(1, (clock - flyAt) / FLY)), t = FROM + clock * SPEED;
        if (f >= 1) return end();
        let v = logo.view(t);
        if (f > 0) {
          const to = home(), e = f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2;
          back.style.opacity = String(1 - Math.max(0, f - 0.4) / 0.6);
          if (to) {
            const z = to.width / logo.width, k = v.z * (z / v.z) ** e, x = w / 2 + (to.left + to.width / 2 - w / 2) * e, y = h / 2 + (to.top + to.height / 2 - h / 2) * e;
            v = { x: v.x + (w / 2 - x) / k, y: v.y + (h / 2 - y) / k, z: k };
          } else canvas.style.opacity = String(1 - Math.min(1, f / 0.6));
        }
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
        logo.draw(c, t, v);
        frame = requestAnimationFrame(step);
      } catch { end(); }
    };
    box.addEventListener("pointerdown", skip);
    addEventListener("keydown", skip);
    // However slow the phone is, nobody waits longer than this.
    setTimeout(skip, first ? 4000 : 2600);
    frame = requestAnimationFrame(step);
  } catch { end(); }
}
