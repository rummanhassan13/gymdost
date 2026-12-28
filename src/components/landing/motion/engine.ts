/**
 * Moves the website while it is scrolled. One loop for the whole page, only transform and opacity, and it sleeps when nothing moves.
 *   data-in="x y turn size tilt"  where a piece comes from, in pixels, degrees and scale; it settles as it reaches the middle of the screen.
 *                               With data-solid (whole sections) it only moves and never fades
 *   data-out="x y turn size"    where it goes once it has passed the top
 *   data-leave="x y turn size"  the same for the first screen, which starts to come apart with the first scroll
 *   data-rise, data-draw        get data-on once they are in view; the CSS does the rest
 *   data-drift="0.2 8"          background drawing: how much slower than the page it moves, and how far it turns
 *   data-dot                    a place where the yellow dot lands. data-dot="hide": the dot disappears into it
 *   data-fill                   a color that spreads from the dot over its section
 *   data-bar                    the barbell (Barbell.tsx)
 */
type V = { x: number; y: number; r: number; s: number; tilt: number };
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const out = (t: number) => 1 - (1 - t) ** 3;
/** Goes a little too far and comes back, like something heavy put down */
const settle = (t: number) => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2;
const io = (t: number) => t * t * (3 - 2 * t);
const vec = (s?: string): V | null => {
  if (!s) return null;
  const [x = 0, y = 0, r = 0, z = 1, tilt = 0] = s.split(" ").map(Number);
  return { x, y, r, s: z, tilt };
};

interface Piece { el: HTMLElement; top: number; h: number; in: V | null; out: V | null; leave: V | null; solid: boolean; panelTop: number; panelH: number; was: string }
interface Stop { el: HTMLElement | null; s: number; x: number; y: number; size: number; hide: boolean; scene?: boolean }

export function startMotion(root: HTMLElement, dot: HTMLElement) {
  let vw = 0, vh = 0, max = 0, k = 1, raf = 0, eased = window.scrollY, last = { x: 0, y: 0 }, dotWas = "";
  let pieces: Piece[] = [], stops: Stop[] = [], once: { el: HTMLElement; top: number }[] = [];
  let drifts: { el: HTMLElement; mid: number; by: number; turn: number }[] = [];
  let fill: { el: HTMLElement; s: number; x: number; y: number; far: number } | null = null;
  let bar: ReturnType<typeof readBar> = null;

  // Places come from the layout, not from where things have been moved to.
  const place = (el: HTMLElement) => {
    let x = 0, y = 0;
    for (let e: HTMLElement | null = el; e && e !== root; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
    return { x, y };
  };
  const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)].filter((e) => e.offsetWidth > 0);

  function readBar() {
    const el = root.querySelector<HTMLElement>("[data-bar]");
    if (!el) return null;
    const one = (q: string) => el.querySelector<HTMLElement>(q)!;
    const css = getComputedStyle(el), px = (n: string) => parseFloat(css.getPropertyValue(n));
    const pin = one(".bar-pin"), stage = one(".bar-stage"), at = { x: stage.offsetLeft + stage.offsetWidth / 2, y: stage.offsetTop + stage.offsetHeight / 2 };
    return { el, top: place(el).y, run: el.offsetHeight - pin.offsetHeight, at, lift: px("--lift"), t: px("--t"), mark: px("--mark"), moving: one("[data-bar-moving]"), arms: one("[data-bar-arms]"), head: one("[data-bar-head]"),
      plates: [...el.querySelectorAll<HTMLElement>(".bar-plate")].sort((a, b) => +a.dataset.n! - +b.dataset.n!), lines: [...el.querySelectorAll<HTMLElement>(".bar-lines > li")] };
  }

  function measure() {
    vw = root.clientWidth; vh = window.innerHeight; max = document.documentElement.scrollHeight - vh; k = clamp(vw / 1200, 0.34, 1);
    pieces = all("[data-in],[data-out],[data-leave]").map((el) => {
      const p = el.closest<HTMLElement>("[data-panel]");
      return { el, top: place(el).y, h: el.offsetHeight, in: vec(el.dataset.in), out: vec(el.dataset.out), leave: vec(el.dataset.leave), solid: el.hasAttribute("data-solid"), panelTop: p ? place(p).y : 0, panelH: p?.offsetHeight ?? vh, was: el.style.transform + el.style.opacity };
    });
    once = all("[data-rise]:not([data-on]),[data-draw]:not([data-on])").map((el) => ({ el, top: place(el).y }));
    drifts = all("[data-drift]").map((el) => { const [by, turn] = el.dataset.drift!.split(" ").map(Number); return { el, mid: place(el).y + el.offsetHeight / 2, by, turn: turn ?? 0 }; });
    bar = readBar();
    stops = all("[data-dot]").map((el) => {
      const { x, y } = place(el), size = el.offsetWidth, cy = y + el.offsetHeight / 2;
      return { el, s: clamp(cy - vh * (el.hasAttribute("data-dot-early") ? 0.86 : 0.52), 0, max), x: x + size / 2, y: cy, size, hide: el.dataset.dot === "hide" };
    });
    if (bar && bar.run > 0) {
      const g = barGeometry(bar);
      stops.push({ el: null, s: bar.top, x: bar.at.x, y: bar.top + bar.at.y + g.rest, size: g.r * 2, hide: true, scene: true }, { el: null, s: bar.top + bar.run, x: bar.at.x, y: bar.top + bar.run + bar.at.y - bar.lift + g.held, size: g.r * 2, hide: false });
    }
    stops.sort((a, b) => a.s - b.s || a.y - b.y);
    const f = root.querySelector<HTMLElement>("[data-fill]"), fs = stops.findLast((s) => s.el?.hasAttribute("data-dot-early"));
    fill = null;
    if (f && fs) { const p = place(f), x = fs.x - p.x, y = fs.y - p.y; fill = { el: f, s: fs.s, x, y, far: Math.hypot(Math.max(x, f.offsetWidth - x), Math.max(y, f.offsetHeight - y)) + 4 }; }
  }

  const barGeometry = (b: NonNullable<typeof bar>) => { const u = b.mark / 798.8, r = 116.6 * u; return { u, r, rest: -(b.t / 2 + r), held: b.t / 2 + 39.5 * u }; };
  function moveBar(s: number) {
    if (!bar || bar.run <= 0) return;
    const raw = (s - bar.top) / bar.run, p = clamp(raw), g = barGeometry(bar), stageH = vh;
    if (s < bar.top - vh || s > bar.top + bar.run + vh) return;
    let dip = 0, hop = 0, now = -1;
    bar.plates.forEach((el, i) => {
      const from = -0.1 + i * 0.122, t = clamp((raw - from) / 0.1), side = el.dataset.side === "l" ? -1 : 1;
      el.style.transform = `translate(${side * (vw * 0.62) * (1 - settle(t))}px, -50%) rotate(${side * 5 * (1 - out(t))}deg)`;
      const u = (raw - from - 0.078) / 0.05;
      if (u > 0) { const e = Math.exp(-2.2 * u); dip += 9 * e * Math.sin(u * 5); hop += 46 * e * Math.abs(Math.sin(u * 3)); }
      if (raw > from + 0.03) now = i;
    });
    // The arms come up, take the bar, and push.
    const come = clamp((p - 0.69) / 0.11), push = settle(clamp((p - 0.82) / 0.1)), lifted = p > 0.84;
    const up = p > 0.82 ? -bar.lift * push : 0;
    bar.moving.style.transform = `translateY(${dip * (1 - come) + up}px)`;
    bar.arms.style.transform = `translate(-50%, ${(1 - out(come)) * stageH * 0.7 + up}px)`;
    const drop = io(clamp((p - 0.74) / 0.06));
    bar.head.style.transform = `translate(-50%, -50%) translateY(${(g.rest - hop * (1 - come)) * (1 - drop) + g.held * drop + up}px)`;
    bar.head.style.opacity = s >= bar.top && s <= bar.top + bar.run ? "1" : "0";
    if (now < 0) now = 0;
    bar.lines.forEach((l, i) => l.toggleAttribute("data-now", lifted ? i === bar!.lines.length - 1 : i === now));
    bar.el.toggleAttribute("data-lifted", lifted);
  }

  function moveDot(s: number) {
    if (!stops.length) return;
    let i = stops.findLastIndex((a) => s >= a.s);
    if (i < 0) i = 0;
    const a = stops[i], b = stops[i + 1], gap = b ? b.s - a.s : 0, stay = Math.min(gap * 0.3, vh * 0.16);
    let { x, y, size } = a, seen = 1, resting = true;
    if (a.scene) seen = 0;
    else if (b && s > a.s + stay) {
      resting = false;
      const t = clamp((s - a.s - stay) / Math.max(1, gap - stay)), e = io(t);
      // Out to the margin, down along it, and in again, so it doesn't run over the text
      const wide = Math.max(30, (vw - 1160) / 2 - 24), margin = vw < 640 ? vw - 17 : i % 2 ? wide : vw - wide, far = Math.min(0.42, (vh * 0.7) / Math.max(1, gap - stay));
      const go = io(clamp(t / far)), back = io(clamp((t - 1 + far) / far));
      x = a.x + (margin - a.x) * go + (b.x - margin) * back;
      y = a.y + (b.y - a.y) * (0.3 * e + 0.7 * t);
      size = a.size + (b.size - a.size) * e + Math.min(1, 6 * t, 6 * (1 - t)) * Math.max(0, (vw < 640 ? 15 : 24) - Math.min(a.size, b.size));
      if (a.hide) seen = clamp(t * 12);
    } else if (a.hide) seen = 0;
    for (const [n, q] of stops.entries()) q.el?.toggleAttribute("data-hit", n === i && resting);
    // Stretches along its way, as the dot of the film does
    const dx = x - last.x, dy = y - s - last.y, v = Math.hypot(dx, dy), long = 1 + Math.min(0.55, v * 0.014);
    last = { x, y: y - s };
    const to = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${v > 1 ? Math.atan2(dy, dx).toFixed(2) : 0}rad) scale(${((size / 100) * long).toFixed(4)},${(size / 100 / long).toFixed(4)})`;
    if (to !== dotWas) dot.style.transform = dotWas = to;
    dot.style.opacity = String(seen);
  }

  const mix = (from: V, t: number, kx: number) => [from.x * kx * t, from.y * k ** 0.5 * t, from.r * t, 1 + (from.s - 1) * t] as const;
  function frame() {
    raf = 0;
    const now = clamp(window.scrollY, 0, Math.max(0, max));
    eased += (now - eased) * (vw < 640 ? 0.32 : 0.16);
    if (Math.abs(now - eased) < 0.4) eased = now;
    const s = eased;
    for (const p of pieces) {
      if (p.top > s + vh * 1.6 || p.top + p.h < s - vh * 0.8) continue;
      let x = 0, y = 0, r = 0, z = 1, o = 1, tilt = 0;
      if (p.in) {
        const end = Math.min(p.top - vh * (p.solid ? 0.5 : 0.64), max), t = clamp((s - (end - vh * 0.4)) / (vh * 0.4)), m = mix(p.in, 1 - (p.solid ? out(t) : settle(t)), k);
        x += m[0]; y += m[1]; r += m[2]; z *= m[3]; tilt = p.in.tilt * (1 - out(t)); if (!p.solid) o *= clamp(t * 2.4);
      }
      if (p.out) {
        const t = clamp((s - (p.top + p.h - vh * 0.36)) / (vh * 0.36)), m = mix(p.out, t * t, k);
        x += m[0]; y += m[1]; r += m[2]; z *= m[3]; o *= 1 - t * t * 0.9;
      }
      if (p.leave) {
        const t = clamp((s - p.panelTop) / (p.panelH * 0.9)), m = mix(p.leave, t ** 1.4, k);
        x += m[0]; y += m[1]; r += m[2]; z *= m[3];
      }
      const still = !x && !y && !r && !tilt && z === 1, to = still ? "" : `${tilt ? "perspective(1500px) " : ""}translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${r.toFixed(2)}deg)${tilt ? ` rotateX(${tilt.toFixed(2)}deg)` : ""} scale(${z.toFixed(4)})`, key = to + o.toFixed(2);
      if (key === p.was) continue;
      p.was = key; p.el.style.transform = to; p.el.style.opacity = o === 1 ? "" : o.toFixed(2);
    }
    for (const d of drifts) {
      const away = (d.mid - s - vh / 2) / vh;
      if (Math.abs(away) < 1.2) d.el.style.transform = `translate3d(0,${(away * vh * d.by).toFixed(1)}px,0) rotate(${(away * d.turn).toFixed(2)}deg)`;
    }
    once = once.filter((o) => { if (o.top > s + vh * 0.86) return true; o.el.setAttribute("data-on", ""); return false; });
    moveBar(now);
    if (fill) { const t = out(clamp((s - fill.s) / (vh * 0.5))); fill.el.style.clipPath = t === 1 ? "" : `circle(${(t * fill.far).toFixed(0)}px at ${fill.x}px ${fill.y}px)`; }
    moveDot(s);
    if (eased !== now) wake();
  }
  const wake = () => { raf ||= requestAnimationFrame(frame); };
  const again = () => { measure(); wake(); };

  const size = new ResizeObserver(again);
  size.observe(root);
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", again);
  document.fonts?.ready.then(again);
  again();
  return () => { size.disconnect(); removeEventListener("scroll", wake); removeEventListener("resize", again); cancelAnimationFrame(raf); };
}
