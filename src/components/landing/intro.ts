/**
 * The logo animation that opens the website on a first visit: the mark hauls the name up on two ropes, the ropes
 * break, the mark lands beside the name, and the finished logo moves to its place in the header.
 *
 * Both functions are copied into the page as text (see Intro.tsx) so they run before anything else has loaded.
 * That is why neither may use anything from outside itself: no imports, no shared constants.
 */

export interface Glyphs { letters: string[]; o: string }
interface View { x: number; y: number; z: number }
export interface IntroLogo { pop: number; still: number; width: number; height: number; view(t: number): View; draw(c: CanvasRenderingContext2D, t: number, v?: View): void }

/**
 * Draws the animation at any moment. A port of nafaro-logo/source/logo_anim.py ("side by side", white letters), with the
 * same units, poses and timings. `size` is the width of the finished logo in pixels.
 */
export function introLogo(w: number, h: number, size: number, glyphs: Glyphs): IntroLogo {
  type P = [number, number];
  type Line = P[];
  const { PI, sin, cos, exp, hypot, min, max, sqrt, log } = Math;
  const INK = "#ffffff", YEL = "#f2a900", TWIST = "#a86f00";
  const CX = 626.7, MW = 134, MB = [227.3, 344.9, 1026.1, 949.2], WB = [185.5, 371, 1353.3, 653.8], WC = 769.4, GAP = 112;
  const T = { arms: 0.08, armsE: 0.42, g1: 0.46, g2e: 1.62, snap: 1.56, snapR: 1.577, pop: 2.26 };
  const clamp = (t: number) => max(0, min(1, t));
  const sm = (v: number) => { const t = clamp(v); return t * t * t * (t * (6 * t - 15) + 10); };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const mix = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const bez = (t: number, x1: number, y1: number, x2: number, y2: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (3 * (1 - m) ** 2 * m * x1 + 3 * (1 - m) * m * m * x2 + m ** 3 < t) lo = m; else hi = m; }
    const m = (lo + hi) / 2;
    return 3 * (1 - m) ** 2 * m * y1 + 3 * (1 - m) * m * m * y2 + m ** 3;
  };

  /* The mark as a person. hand x and y, elbow from the hand, chest handle, chest, head; x is measured from the middle. */
  const HX = 0, HY = 1, AX = 2, AY = 3, CXH = 4, BY = 5, DY = 6;
  const REST = [CX - 294.5, 489, -19.3, 186, 217.6, 882.2, 461.5];
  const KN = [0, 0.3, 0.62, 1];
  const POSES = [[392, 1075, 20, -205, 232, 800, 505], [452, 880, 62, -95, 236, 850, 512], [432, 672, 54, 110, 232, 900, 486], [322, 425, -2, 236, 222, 905, 446]];
  // a natural cubic spline through the four poses
  const H = [KN[1] - KN[0], KN[2] - KN[1], KN[3] - KN[2]];
  const BEND = REST.map((_, k) => {
    const s = H.map((d, i) => (POSES[i + 1][k] - POSES[i][k]) / d);
    const a = 2 * (H[0] + H[1]), b = H[1], c = 2 * (H[1] + H[2]), r1 = 6 * (s[1] - s[0]), r2 = 6 * (s[2] - s[1]), det = a * c - b * b;
    return [0, (r1 * c - b * r2) / det, (a * r2 - b * r1) / det, 0];
  });
  const pose = (v: number) => {
    const u = max(-0.06, min(1.05, v)), i = u < KN[1] ? 0 : u < KN[2] ? 1 : 2, d = H[i], A = (KN[i + 1] - u) / d, B = 1 - A;
    return REST.map((_, k) => A * POSES[i][k] + B * POSES[i + 1][k] + ((A ** 3 - A) * BEND[k][i] + (B ** 3 - B) * BEND[k][i + 1]) * d * d / 6);
  };

  /* Where things sit: the stacked logo first, then side by side */
  const KS = 0.66, KB = 0.6, mw = MB[2] - MB[0], mh = MB[3] - MB[1];
  const lw = mw * KB + GAP + (WB[2] - WB[0]), lh = mh * KB, S = size / lw;
  const m0: P = [WC, WB[1] - 78 - mh * KS], m1: P = [WB[0] - GAP - mw * KB / 2, 692 - mh * KB];
  const c1: P = [WB[0] - GAP - mw * KB + lw / 2, m1[1] + lh / 2], c0: P = [WC, m0[1] + (760 - MB[1]) * KS + 60];
  const z0 = h > w ? 1.2 : 1, W0 = (h / 2 + 26) / (S * z0) - (WB[1] - c0[1]);

  const hang = (t: number) => { const e = bez((t - T.g1) / (T.g2e - T.g1), 0.46, 0, 0.24, 1); return [e, lerp(W0, 0, e)]; };
  const strain = (t: number) => (t < T.snap ? 0.9 * sm((t - T.g1) / 0.4) * (1 - 0.35 * sm((t - T.snap + 0.45) / 0.4)) : 0);
  /** Pose, then the mark's middle x, top y, size, turn and squash */
  const body = (t: number): { q: number[]; b: number[] } => {
    const tau = t - T.snap, q = pose(hang(t)[0]), ahead = pose(hang(t + 0.05)[0]);
    for (const k of [AX, AY, CXH, BY]) q[k] = lerp(q[k], ahead[k], 0.8);
    q[DY] = lerp(q[DY], pose(hang(t - 0.05)[0])[DY], 0.9);
    const dip = 46 * sm((t - 0.24) / 0.4) * (1 - sm((t - T.g1 - 0.12) / 0.85));
    if (tau <= 0) return { q, b: [m0[0], m0[1] + dip * KS, KS, 0, 1] };
    const m = sm(tau / 0.46);
    for (let k = 0; k < 7; k++) q[k] = lerp(q[k], REST[k], m);
    const r = (f: number, d: number, lag = 0) => { const z = tau - lag; return z > 0 ? sm(z / 0.16) * exp(-d * z) * sin(2 * PI * f * z) * (1 - sm((z - 0.75) / 0.35)) : 0; };
    q[HY] -= 300 * r(1.5, 5.2); q[HX] += 170 * r(1.35, 5); q[AY] += 70 * r(1.5, 5.2); q[BY] -= 70 * r(1.6, 5.4, 0.02); q[DY] -= 190 * r(1.45, 5, 0.035);
    const p = t - T.pop, pulse = p > 0 ? sm(p / 0.07) * exp(-7.5 * p) * sin(6 * PI * p) * (1 - sm((p - 0.45) / 0.35)) : 0;
    const v = clamp((tau - 0.03) / (T.pop - T.snap - 0.03));
    const y = lerp(m0[1], m1[1], bez(v, 0.78, 0, 0.44, 1)) - 122 * sin(PI * v ** 0.95) ** 2 * (1 - 0.25 * v);
    return { q, b: [lerp(m0[0], m1[0], bez(v, 0.27, 0, 0.44, 1)), y, lerp(KS, KB, sm(v)) * (1 + 0.075 * pulse), -13 * sin(PI * v) ** 2, 1 - 0.1 * pulse] };
  };
  /** How far the name, or letter i of it, hangs below its place, and its tilt */
  const word = (t: number, i = 0): P => {
    const a = 1.1 * sin(2 * PI * 0.78 * (t - T.g1) + 0.3) * sm((t - T.g1) / 0.4) * (1 - sm((t - T.g1 - 0.35) / 0.65)), tau = t - T.snap - i * 0.012;
    return [hang(t)[1] + (tau > 0 ? 11 * sm(tau / 0.14) * exp(-6.5 * tau) * sin(2 * PI * 1.9 * tau) * (1 - sm((tau - 0.6) / 0.35)) : 0), a];
  };
  const view = (t: number): View => {
    const e = bez((t - T.g1 + 0.04) / (T.g2e - T.g1), 0.42, 0, 0.3, 1), f = bez((t - T.snap + 0.1) / (T.pop - T.snap + 0.28), 0.42, 0, 0.3, 1);
    const group = mh * KS + 78 + WB[3] - WB[1], z = lerp(log(z0), 0, e) + log(min(1, h * 0.72 / (group * S))) * (1 - f) * e;
    return { x: lerp(c0[0], lerp(WC, c1[0], f), e), y: lerp(c0[1], lerp(m0[1] + group / 2, c1[1], f), e), z: exp(z) * S };
  };

  /* Lines made of points */
  const smooth = (p: Line): Line => {
    const o: Line = [p[0]];
    let from = p[0];
    for (let i = 1; i < p.length - 1; i++) { const to = mix(p[i], p[i + 1], 0.5); for (let k = 1; k <= 4; k++) o.push(mix(mix(from, p[i], k / 4), mix(p[i], to, k / 4), k / 4)); from = to; }
    o.push(p[p.length - 1]);
    return o;
  };
  const len = (p: Line) => { let n = 0; for (let i = 1; i < p.length; i++) n += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return n; };
  const cut = (p: Line, a: number, b: number): Line => {
    const n = len(p), A = n * clamp(a), B = n * clamp(b), o: Line = [];
    let at = 0;
    for (let i = 1; i < p.length; i++) {
      const l = hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) || 1e-9;
      if (at + l >= A && at <= B) { if (!o.length) o.push(mix(p[i - 1], p[i], clamp((A - at) / l))); o.push(mix(p[i - 1], p[i], clamp((B - at) / l))); }
      at += l;
    }
    return o;
  };
  const armPoints = (q: number[]): P[] => [[0, q[BY]], [q[CXH], q[BY]], [q[HX] + q[AX], q[HY] + q[AY]], [q[HX], q[HY]]];
  const armLength = (q: number[]) => {
    const [a, b, c, d] = armPoints(q), o: Line = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, s = 1 - t; o.push([0, 1].map((k) => s ** 3 * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t ** 3 * d[k]) as P); }
    return 2 * len(o);
  };
  const L0 = armLength(REST);

  /* The ropes */
  const hand = (t: number, m: number): P => {
    const { q, b: [mx, my, k, rot, sq] } = body(t), X = m * q[HX] * k / sqrt(sq), Y = (q[HY] - MB[3]) * k * sq, a = rot * PI / 180;
    return [mx + X * cos(a) - Y * sin(a), my + mh * k + X * sin(a) + Y * cos(a)];
  };
  const anchor = (t: number, m: number): P => {
    const [W, r] = word(t), a = r * PI / 180, X = (m < 0 ? 398 : 1140) - WC, Y = (m < 0 ? 404 : 468) - 520;
    return [WC + X * cos(a) - Y * sin(a), 520 + W + X * sin(a) + Y * cos(a)];
  };
  const rope = (t: number, m: number, n = 15): Line => {
    const a = hand(t, m), b = anchor(t, m), dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy);
    const slack = m * 30 * (1 - sm((t - T.g1 + 0.06) / 0.26)) + 1.6 * strain(t) * sin(26 * PI * t + m);
    return Array.from({ length: n }, (_, i) => { const u = i / (n - 1), s = slack * sin(PI * u); return [a[0] + dx * u - dy / l * s, a[1] + dy * u + dx / l * s] as P; });
  };
  /** A loose piece: points on springs, stepped 480 times a second from the moment it is cut */
  const loose = (pts: Line, vel: Line, pin: (t: number) => P, free: number, seg: number): Line[] => {
    // Plain number arrays (x, y, x, y, ...), because this runs while the page is still loading.
    const dt = 1 / 480, n = pts.length * 2, out: Line[] = [], x = new Float64Array(n), old = new Float64Array(n), move = new Float64Array(n);
    const keep = () => out.push(pts.map((_, i) => [x[2 * i], x[2 * i + 1]] as P));
    pts.forEach((p, i) => { for (const k of [0, 1]) { x[2 * i + k] = p[k]; old[2 * i + k] = p[k] - vel[i][k] * dt; } });
    /** Neighbours pull together or push apart; points two apart keep the rope from folding */
    const relax = (gap: number) => {
      move.fill(0);
      for (let i = 0; i + gap < n; i += 2) {
        const dx = x[i + gap] - x[i], dy = x[i + gap + 1] - x[i + 1], l = sqrt(dx * dx + dy * dy) + 1e-9;
        const f = gap === 4 ? -max(0, seg * 1.9 - l) / l * 0.22 : (l - seg) / l * 0.5 * (l > seg * 0.55 ? 1 : 0.3);
        move[i] += f * dx; move[i + 1] += f * dy; move[i + gap] -= f * dx; move[i + gap + 1] -= f * dy;
      }
      for (let i = 0; i < n; i++) x[i] += move[i];
    };
    keep();
    for (let k = 1; k <= 204; k++) {
      const hold = k * dt < free ? pin(k * dt) : null;
      for (let i = 0; i < n; i++) { const v = (x[i] - old[i]) * 0.9965; old[i] = x[i]; x[i] += v + (i % 2 ? 3600 * dt * dt : 0); }
      for (let r = 0; r < 14; r++) { if (hold) [x[0], x[1]] = hold; relax(4); relax(2); }
      if (hold) [x[0], x[1]] = hold;
      if (k % 4 === 0) keep();
    }
    return out;
  };
  let seed = 5;
  const rnd = (a: number, b: number) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
  const breaks = [{ m: -1, tc: T.snap, at: 0.5 }, { m: 1, tc: T.snapR, at: 0.56 }];
  const pieces: { tc: number; upper: boolean; frames: Line[] }[] = [];
  const fibres: { tc: number; o: P; v: P; ln: number; a: number; w: number; life: number }[] = [];
  let ready = false;
  /** Worked out once, on the first picture, before anything moves */
  const breakRopes = () => {
    ready = true;
    for (const { m, tc, at } of breaks) {
      const q = rope(T.snap, m, 29), j = Math.floor(at * 28), dx = q[28][0] - q[0][0], dy = q[28][1] - q[0][1], L = hypot(dx, dy), d: P = [dx / L, dy / L], nr: P = [-d[1], d[0]];
      for (const upper of [true, false]) {
        const part = upper ? q.slice(0, j + 1) : q.slice(j).reverse(), sg = upper ? -1 : 1;
        const vel = part.map((_, i) => { const u = i / (part.length - 1), a = u ** 1.3 * 1500 * sg, b = u * u * sin(u * 5 + 0.6) * (upper ? 900 : -600) * -m; return [d[0] * a + nr[0] * b + (upper ? m * 250 * u : 0), d[1] * a + nr[1] * b + (upper ? -300 * u : 0)] as P; });
        pieces.push({ tc, upper, frames: loose(part, vel, (s) => (upper ? hand(tc + s, m) : anchor(tc + s, m)), upper ? 0.16 : 0.6, L / 28 * (upper ? 0.93 : 0.9)) });
      }
      for (let i = 0; i < 6; i++) { const a = rnd(0, 2 * PI), v = rnd(200, 650), s = rnd(-14, 14); fibres.push({ tc, o: [q[j][0] + d[0] * s, q[j][1] + d[1] * s], v: [cos(a) * v, sin(a) * v - 250], ln: rnd(10, 26), a: rnd(0, 6.28), w: rnd(-16, 16), life: rnd(0.22, 0.4) }); }
    }
  };

  const LET = glyphs.letters.map((d) => new Path2D(d)), O = new Path2D(glyphs.o);
  const draw = (c: CanvasRenderingContext2D, time: number, v: View = view(time)) => {
    const t = min(time, T.pop + 0.82), { q, b: [mx, my, k, rot, sq] } = body(t);
    const line = (p: Line, width: number, color = YEL, cap: CanvasLineCap = "round") => { if (p.length < 2) return; c.beginPath(); p.forEach((a, i) => (i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]))); c.lineWidth = width; c.lineCap = cap; c.lineJoin = "round"; c.strokeStyle = color; c.stroke(); };
    const twisted = (p: Line, width: number) => {
      line(p, width);
      const st = width * 1.05, hw = width * 0.46;
      let next = st * 0.5, at = 0;
      c.beginPath();
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], l = hypot(dx, dy) || 1e-9, tx = dx / l, ty = dy / l;
        for (; next < at + l; next += st) { const x = p[i - 1][0] + tx * (next - at), y = p[i - 1][1] + ty * (next - at), ox = ty * hw + tx * hw * 0.62, oy = -tx * hw + ty * hw * 0.62; c.moveTo(x - ox, y - oy); c.lineTo(x + ox, y + oy); }
        at += l;
      }
      c.lineWidth = width * 0.2; c.lineCap = "butt"; c.strokeStyle = TWIST; c.stroke();
    };
    c.save();
    c.translate(w / 2, h / 2); c.scale(v.z, v.z); c.translate(-v.x, -v.y);

    const grown = bez((t - T.arms) / (T.armsE - T.arms), 0.3, 0, 0.25, 1), RW = 19;
    if (!ready) breakRopes();
    for (const { m, tc, at } of breaks) if (t < tc && grown > 0.98) {
      const e = sm((t - T.armsE + 0.05) / 0.12), p = smooth(rope(t, m)), width = RW * (1 - 0.16 * strain(t));
      if (t > T.snap - 0.16) {
        // the strands go one by one just before it breaks
        twisted(cut(p, 0, at - 0.02), width); twisted(cut(p, at + 0.02, 1), width);
        line(cut(p, at - 0.03, at + 0.03), width * (1 - 0.62 * clamp((t - T.snap + 0.16) / 0.16)));
      } else twisted(e < 1 ? cut(p, 0, e) : p, width);
    }
    for (const { tc, upper, frames } of pieces) {
      const tau = t - tc, g = 1 - sm((tau - 0.02) / (upper ? 0.4 : 0.3));
      if (tau >= 0 && g > 0.02) twisted(cut(smooth(frames[min(frames.length - 1, Math.round(tau * 120))]), 0, g), RW * (0.35 + 0.65 * g));
    }

    // the name
    c.save(); c.translate(WC, 520); c.rotate(word(t)[1] * PI / 180); c.translate(-WC, -520);
    [...LET, O].forEach((path, i) => {
      const p = t - T.pop - i * 0.022, nudge = p > 0 ? 17 * sm(p / 0.09) * exp(-7 * p - 0.22 * i) * sin(2 * PI * 2.3 * p) * (1 - sm((p - 0.45) / 0.25)) : 0;
      c.save(); c.translate(nudge, word(t, i)[0]); c.fillStyle = path === O ? YEL : INK; c.fill(path); c.restore();
    });
    c.restore();

    // the mark
    c.save(); c.translate(mx, my + mh * k); c.rotate(rot * PI / 180); c.scale(k / sqrt(sq), k * sq); c.translate(0, -MB[3]);
    const stretch = MW * max(0.8, min(1.06, sqrt(L0 / armLength(q)))), thick = t < T.snap + 1 ? lerp(MW, stretch, 1 - sm((t - T.snap - 0.2) / 0.5)) : MW;
    if (grown > 0) {
      let [a, b1, b2, e] = armPoints(q);
      if (grown < 1) { const g = max(0.001, grown), p = mix(a, b1, g), r = mix(b1, b2, g), s = mix(b2, e, g), u = mix(p, r, g), x = mix(r, s, g); [b1, b2, e] = [p, u, mix(u, x, g)]; }
      c.beginPath(); c.moveTo(-e[0], e[1]); c.bezierCurveTo(-b2[0], b2[1], -b1[0], b1[1], a[0], a[1]); c.bezierCurveTo(b1[0], b1[1], b2[0], b2[1], e[0], e[1]);
      c.lineWidth = thick * (0.55 + 0.45 * grown); c.lineCap = c.lineJoin = "round"; c.strokeStyle = INK; c.stroke();
    }
    const wrap = (1 - sm((t - T.snap - 0.01) / 0.09)) * sm((t - T.armsE + 0.04) / 0.08);
    if (wrap > 0) for (const m of [-1, 1]) {
      const n = hypot(q[AX], q[AY]), ax = m * q[AX] / n, ay = q[AY] / n, hw = thick * 0.49;
      for (const o of [-16, 14, 44]) {
        const x = m * q[HX] + ax * o, y = q[HY] + ay * o, turn: Line = [[x - ay * hw - ax * 9, y + ax * hw - ay * 9], [x + ay * hw + ax * 9, y - ax * hw + ay * 9]];
        c.globalAlpha = wrap; line(turn, 23, YEL, "butt"); c.globalAlpha = 0.55 * wrap; line(turn, 3.2, TWIST, "butt");
      }
      c.globalAlpha = 1;
    }
    const st = t - 0.02, wv = 2 * PI * 2.1, p = t - T.pop;
    const grow = st <= 0 ? 0 : st >= 0.6 ? 1 : 1 + exp(-9 * st) * (-cos(wv * st) - 9 / wv * sin(wv * st)) * (1 - sm((st - 0.4) / 0.2));
    const bump = p > 0 ? sm(p / 0.07) * exp(-7 * p) * sin(6 * PI * p) * (1 - sm((p - 0.45) / 0.35)) : 0;
    if (grow > 0) { c.beginPath(); c.arc(0, q[DY], 116.6 * grow * (1 + 0.13 * bump), 0, 2 * PI); c.fillStyle = YEL; c.fill(); }
    c.restore();

    for (const f of fibres) {
      const tau = t - f.tc;
      if (tau <= 0 || tau >= f.life) continue;
      const left = 1 - tau / f.life, s = tau * (1 - 0.5 * tau / f.life), x = f.o[0] + f.v[0] * s, y = f.o[1] + f.v[1] * tau + 1300 * tau * tau, g = f.a + f.w * tau, dx = cos(g) * f.ln / 2, dy = sin(g) * f.ln / 2;
      line([[x - dx, y - dy], [x + dx, y + dy]], 5 * left + 0.5);
    }
    c.restore();
  };
  return { pop: T.pop, still: T.pop + 0.82, width: lw, height: lh, view, draw };
}

/** Shows the animation once per visitor. Whatever goes wrong, the page underneath is what stays. */
export function playIntro(make: typeof introLogo, glyphs: Glyphs) {
  const SEEN = "nafaro-intro", SPEED = 1.2, FLY = 0.55;
  const box = document.getElementById("nafaro-intro"), canvas = box?.querySelector("canvas"), back = box?.querySelector<HTMLElement>("[data-back]"), button = box?.querySelector("button"), c = canvas?.getContext("2d");
  if (!box || !canvas || !back || !c) return;
  try {
    // Not for someone who asked for less movement, who came for one section of the page, or whose browser can't remember seeing it.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || location.hash || document.visibilityState === "hidden" || localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, "1");
  } catch { return; }

  let frame = 0, over = false, leaving = false;
  const events = ["pointerdown", "wheel", "touchmove", "keydown"] as const;
  const end = () => { if (over) return; over = true; cancelAnimationFrame(frame); events.forEach((e) => removeEventListener(e, skip)); box.hidden = true; };
  const skip = () => { if (leaving) return; leaving = true; box.style.transition = "opacity 180ms"; box.style.opacity = "0"; setTimeout(end, 200); };
  try {
    box.hidden = false;
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    const logo = make(w, h, Math.min(w * 0.78, 760, h * 1.6), glyphs);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const flyAt = (logo.pop + 0.34) / SPEED;
    let clock = 0, last = 0;
    const step = (now: number) => {
      if (over) return;
      try {
        // A slow moment while the page loads makes the picture wait instead of jump.
        if (last) clock += Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        const t = clock * SPEED, f = Math.max(0, Math.min(1, (clock - flyAt) / FLY));
        if (f >= 1) return end();
        let v = logo.view(t);
        if (f > 0) {
          const home = document.querySelector("[data-intro-home]")?.getBoundingClientRect(), e = f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2;
          // The page comes up once the logo has passed the headline.
          back.style.opacity = String(1 - Math.max(0, f - 0.45) / 0.55);
          if (button) button.style.visibility = "hidden";
          if (home?.width) {
            // where the finished logo has to be drawn to cover the one in the header
            const z = home.width / logo.width, k = v.z * (z / v.z) ** e, x = w / 2 + (home.left + home.width / 2 - w / 2) * e, y = h / 2 + (home.top + home.height / 2 - h / 2) * e;
            v = { x: v.x + (w / 2 - x) / k, y: v.y + (h / 2 - y) / k, z: k };
          } else canvas.style.opacity = String(1 - f);
        }
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
        logo.draw(c, t, v);
        frame = requestAnimationFrame(step);
      } catch { end(); }
    };
    events.forEach((e) => addEventListener(e, skip, { passive: true }));
    setTimeout(end, 5000);
    frame = requestAnimationFrame(step);
  } catch { end(); }
}
