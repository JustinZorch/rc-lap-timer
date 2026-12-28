/* Floor: finds and follows one car. One camera anywhere above a free floor, no track and no matching spots.
   The car stands somewhere in the picture. Its size there gives the first guess of how big everything is, as if the camera looks
   straight down. When it drives, it looks smaller far away than close by, and that tells how the camera really hangs.
   After that it is followed with the app's own eye and tracker.
   Lengths in cm on the floor, u and v = place in the picture (0 to 1), t in ms.
   fit    the sizes of the car -> how the camera looks at the floor
   Floor  st: floor (learns the picture) > find (looks for the car) > ready, or moved (the camera moved or a lamp went on).
          real = the angle of the camera is known too, from driving around by hand */
(root => {
'use strict';
const hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.round(q * (s.length - 1))]; };
const CAR = 55, TALL = 20, LONG = 140, SHORT = 80, ROOM = [195, 115];   // cm2 of a 1:43 car from above, and how much its height adds seen from the side; the smallest box, and one with enough room

/* weighted least squares of y = a + b x + c z */
function plane(R) {
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; for (const [x, z, y, w] of R) { const q = [1, x, z, y]; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) M[i][j] += w * q[i] * q[j]; }
  for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < 3; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 4; j++) M[r][j] -= k * M[c][j]; } }
  return M.map((r, i) => r[3] / r[i]);
}
/* S = [{u, v, a}], a = size of the car as part of the picture's width squared; asp = height / width of the picture.
   Seen by a camera at height h, a patch of floor looks f2 (n.r)3 / h2 as big, so the third root of the size is a flat plane over the picture.
   Gives {F, n, h, to(u, v) -> [x, y] or null}, or null when it can't be told */
function fit(S, asp) {
  if (S.length < 12) return null; const F = .72 * Math.max(1, asp), P = S.map(s => [s.u - .5, (s.v - .5) * asp, s.a]); let n = [0, 0, 1], k = 1, w = P.map(() => 1);
  for (let i = 0; i < 8; i++) {
    const R = P.map(([x, y, a], j) => { const c = (n[0] * x / F + n[1] * y / F + n[2]) / hyp(x / F, y / F, 1), t = Math.sqrt(Math.max(0, 1 / Math.max(.1, c) ** 2 - 1)); return [x, y, Math.cbrt(a / (CAR + TALL * Math.min(3, t))), w[j]]; }), q = plane(R); if (!q) return null;
    k = hyp(q[1] * F, q[2] * F, q[0]); n = [q[1] * F / k, q[2] * F / k, q[0] / k]; if (!(n[2] > .15)) return null;
    const e = R.map(r => Math.abs(r[2] / (q[0] + q[1] * r[0] + q[2] * r[1]) - 1)), m = Math.max(.02, median(e) * 2.5); w = e.map(v => v < m ? 1 : (m / v) ** 2);   // a hand or a shadow counts less
  }
  const h = F / Math.sqrt(k ** 3), l = hyp(1 - n[0] * n[0], n[0] * n[1], n[0] * n[2]), e1 = [(1 - n[0] * n[0]) / l, -n[0] * n[1] / l, -n[0] * n[2] / l], e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const near = (u, v) => dot(n, [(u - .5) / F, (v - .5) * asp / F, 1]);
  return { F, n, h, near, to(u, v) { const r = [(u - .5) / F, (v - .5) * asp / F, 1], d = dot(n, r); return d > .05 ? [dot(r, e1) * h / d, dot(r, e2) * h / d] : null; } };
}
const world = (w, h) => ({ D: { w, h, items: [] }, S: [[0, 0, 1], [w, 0, 1], [w, h, 1], [0, h, 1]], L: 1, lines: [], pit: null, dir: 1, closed: true, free: true, zone: (x, y) => clamp(Math.floor(x / w * 4), 0, 3) + 4 * clamp(Math.floor(y / h * 3), 0, 2), frac: () => 0 });
/* the app's eye only makes its view of the floor when a picture comes in; the learned floor of the first eye goes along, because the car stands on it now */
const LEARNED = 40;

/* hue (0 to 360), strength and brightness of a colour */
function hue(r, g, b) { const m = Math.max(r, g, b), d = m - Math.min(r, g, b); return [d ? (60 * (m === r ? (g - b) / d : m === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 360) % 360 : 0, m ? d / m : 0, m]; }

/* the eye's own canvas, but on the graphics card: getting a big video picture off the card is what takes the most time. The last
   picture stays here, so the parts around the car can be renewed in it */
function onCard(E) {
  E.c = document.createElement('canvas'); const x = E.c.getContext('2d', { willReadFrequently: false }); E.last = null;
  /* somebody in the picture: only the part around the car is worked out, the rest can wait */
  const cars = E.cars; E.cars = function (F, ...a) { const o = this.focus, W = this.W, I = this.I; if (o && F.length > CROWD) F = F.filter(i => { const x = I[i] % W, y = (I[i] / W) | 0; return x > o[0] && x < o[2] && y > o[1] && y < o[3]; }); return cars.call(this, F, ...a); };
  E.x = { drawImage(a, ...b) { x.drawImage(a.real || a, ...b); E.last = null; }, getImageData(a, b, w, h) {
    const L = E.last; if (!L || L.width !== E.c.width || L.height !== E.c.height) { const q = x.getImageData(a, b, w, h); if (!a && !b && w === E.c.width && h === E.c.height) E.last = q; return q; }
    if (!a && !b && w === L.width && h === L.height) return L;
    const o = new ImageData(w, h); for (let j = Math.max(0, -b); j < h && b + j < L.height; j++) { const f = Math.max(0, a), e = Math.min(L.width, a + w); if (e > f) o.data.set(L.data.subarray(((b + j) * L.width + f) * 4, ((b + j) * L.width + e) * 4), (j * w + f - a) * 4); } return o;
  } }; return E;
}
const PIXELS = 730000, CROWD = 15000;   // 640 x 1138 is sharp enough for a car of 4 cm, and a slow laptop or phone keeps up with it
const FULL_MS = 500;   // the whole picture at least this often: for the light, things that lie still and a pushed camera. A slow computer does it less often, or it would do nothing else

class Floor {
  /* color = '#rrggbb' of the car, to find it by itself */
  constructor(app, color) { this.app = app; this.E = onCard(new app.Eye()); this.slow = 0; this.st = 'floor'; this.real = null; this.S = []; this.T = []; this.at = 0; this.born = Date.now(); const c = /^#([0-9a-f]{6})$/i.exec(color || ''); this.want = c ? hue(...[16, 8, 0].map(k => parseInt(c[1], 16) >> k & 255)) : null; }
  frame(src, t, got) {
    const w = src.videoWidth || src.width, h = src.videoHeight || src.height; if (w < 100) return; this.at = got; if (this.st === 'moved') return;
    /* a video link sends a smaller picture when it is busy, and a bigger one later. It shows the same, so it is looked at in the size that was learned.
       Another shape is another view: a phone that was turned */
    const B = this.base; let big = src; if (this.st === 'ready' || this.st === 'find') { if (Math.abs(h / w / this.asp - 1) > .02) { this.st = 'moved'; return; } if (this.st === 'find' && w > B[0] * 1.3) this.st = 'floor'; /* better: learn that one */ else if (w !== B[0] || h !== B[1]) big = { width: B[0], height: B[1], real: src }; }
    if (this.st === 'ready') { this.src = src; let D = this.quick(src, t); this.part = !!D; if (!D && got - (this.full || -1e9) < this.slow * 2) return; /* leave time for the rest of the page */ if (!D) { const T = this.tr.T[0], a = performance.now(); this.E.focus = T && T.n > 2 && t - T.t < 1000 ? this.around(T.x, T.y, 60) : null; D = this.E.step(big, t, [this.ref], true); this.full = got; const ms = performance.now() - a; this.slow += (ms - this.slow) * .4; this.held = ms; } if (this.E.n < LEARNED) { this.st = 'moved'; return; } for (const g of this.E.ghosts) if (g.hit) g.t0 = t; this.tr.add(0, D, t); if (!this.real) this.look(t); return; }
    if (this.st === 'floor' && this.size !== w + 'x' + h) { this.size = w + 'x' + h; this.asp = h / w; this.base = [w, h]; this.E.maxW = Math.round(Math.min(1280, Math.sqrt(PIXELS * w / h))); const W = Math.min(w, 1280) * 1.17, H = W * this.asp; this.E.set([[0, 0, 0, 0], [1, 0, W, 0], [1, 1, W, H], [0, 1, 0, H]], world(W, H)); }
    this.E.step(big, t, [], true); if (this.E.n <= LEARNED + 21) { this.st = 'floor'; return; } this.st = 'find'; this.src = src;   // 21: by then the eye knows if this laptop needs a smaller picture
    if (t - (this.tried || 0) > 350) { this.tried = t; const p = this.search(); if (p && this.near && hyp(p[0] - this.near[0], p[1] - this.near[1]) < .01) this.pick(...p); else this.near = p; }
  }
  /* the piece of the picture up to r cm around a spot, in pixels */
  around(x, y, r) { const { E } = this, P = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]].map(q => E.toPic(...q)); if (P.some(q => !q)) return null; const U = P.map(q => q[0] * E.W), V = P.map(q => q[1] * E.H); return [Math.min(...U), Math.min(...V), Math.max(...U), Math.max(...V)]; }
  /* only the part of the picture around the car: a fraction of the work. Null = look at the whole picture (car not found there, or it is time to) */
  quick(src, t) {
    const { E } = this, W = E.W, H = E.H, T = this.tr.T[0]; if (!T || T.n < 3 || this.at - (this.full || -1e9) > Math.max(FULL_MS, this.slow * 8) || !E.last || E.last.width !== W || E.c.width !== W ||  t - T.t > 300 + Math.min(300, this.held || 0) || t <= T.t) return null;
    const dt = (t - T.t) / 1000, x = T.x + T.vx * dt, y = T.y + T.vy * dt, r = 22 + 150 * dt, P = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]].map(q => E.toPic(...q)); if (P.some(q => !q)) return null;
    const x0 = Math.max(0, Math.floor(Math.min(...P.map(q => q[0])) * W)), x1 = Math.min(W, Math.ceil(Math.max(...P.map(q => q[0])) * W)), y0 = Math.max(0, Math.floor(Math.min(...P.map(q => q[1])) * H)), y1 = Math.min(H, Math.ceil(Math.max(...P.map(q => q[1])) * H)), w = x1 - x0, h = y1 - y0; if (w < 12 || h < 12 || w * h > W * H * .3) return null;
    const c = this.pc ||= document.createElement('canvas'), X = this.px ||= c.getContext('2d', { willReadFrequently: false }), cw = (w + 63) & ~63, ch = (h + 63) & ~63; if (c.width < cw || c.height < ch) { c.width = Math.max(cw, c.width); c.height = Math.max(ch, c.height); }
    X.setTransform(1, 0, 0, 1, -x0, -y0); X.drawImage(src, 0, 0, W, H); const g = X.getImageData(0, 0, w, h).data, d = E.last.data; for (let j = 0; j < h; j++) d.set(g.subarray(j * w * 4, (j + 1) * w * 4), ((y0 + j) * W + x0) * 4);
    const { I, bg, nz, gain: [g0, g1, g2] } = E, F = [], from = (a, lo) => { let hi = I.length; while (lo < hi) { const m = (lo + hi) >> 1; if (I[m] < a) lo = m + 1; else hi = m; } return lo; };
    for (let j = y0 + 1, i = 0; j < y1 - 1; j++) for (i = from(j * W + x0 + 1, i); i < I.length && I[i] < j * W + x1 - 1; i++) {   // the same test as the eye's own
      let a = 0, b = 0, e = 0; for (let k = Math.max(0, i - 1); k <= i + 1 && k < I.length; k++) { const p = I[k] * 4, q = k * 3; a += d[p] - bg[q] * g0; b += d[p + 1] - bg[q + 1] * g1; e += d[p + 2] - bg[q + 2] * g2; }
      if ((Math.abs(a) + Math.abs(b) + Math.abs(e)) / 3 > 12 + 2 * nz[i]) F.push(i);
    }
    if (F.length > w * h * .5) return null; const old = E.ghosts, t1 = E.t; E.t = t; const D = E.cars(F, d, t, [this.ref], true), cut = B => B.g.some(i => { const p = I[i], a = p % W, b = (p / W) | 0; return a <= x0 + 2 || a >= x1 - 3 || b <= y0 + 2 || b >= y1 - 3; }), now2 = E.ghosts;
    if (!D.some(o => !o.minor) || D.some(o => cut(o.B))) { E.ghosts = old; E.t = t1; return null; }
    E.blobs = E.blobs.filter(B => !cut(B)); E.ghosts = [...now2, ...old.filter(o => !now2.some(n => hyp(n.x - o.x, n.y - o.y) < 2.5) && !(Math.abs(o.x - x) < r && Math.abs(o.y - y) < r))]; return D;
  }
  /* a spot with the colour of the car and about the size of one */
  search() {
    const { E, want } = this; if (!want || want[1] < .35) return null; const Z = 3, W = E.W, H = E.H, w = Math.floor(W / Z), h = Math.floor(H / Z), d = E.x.getImageData(0, 0, W, H).data, on = new Uint8Array(w * h), C = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y * Z * W + x * Z) * 4, q = hue(d[j], d[j + 1], d[j + 2]), e = Math.abs((q[0] - want[0] + 540) % 360 - 180); if (e < 16 && q[1] > .45 && q[2] > 70) on[y * w + x] = 1; }
    for (let i = 0; i < on.length; i++) { if (on[i] !== 1) continue; const Q = [i]; on[i] = 2; let mx = 0, my = 0; for (let k = 0; k < Q.length; k++) { const p = Q[k], x = p % w, y = (p / w) | 0; mx += x; my += y; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < w && v < h && on[v * w + u] === 1) { on[v * w + u] = 2; Q.push(v * w + u); } } } if (Q.length >= 6 && Q.length < w * h * .01) C.push([Q.length, (mx / Q.length + .5) / w, (my / Q.length + .5) / h]); }
    C.sort((a, b) => b[0] - a[0]); if (!C.length || C[1] && C[1][0] > C[0][0] * .6) return null; const c = this.cut(C[0][1], C[0][2]); return c && c.n < W * H * .015 ? [C[0][1], C[0][2]] : null;   // two that look alike: you have to click
  }
  /* the thing at a spot in the picture, cut loose from the floor around it */
  cut(u, v) {
    const { E } = this, W = E.W, H = E.H, R = Math.round(W * .12), cx = Math.round(u * W), cy = Math.round(v * H), x0 = Math.max(0, cx - R), y0 = Math.max(0, cy - R), w = Math.min(W, cx + R) - x0, h = Math.min(H, cy + R) - y0; if (w < 20 || h < 20) return null;
    const d = E.x.getImageData(x0, y0, w, h).data, all = [[], [], []]; for (let i = 0; i < w * h; i += 7) for (let c = 0; c < 3; c++) all[c].push(d[i * 4 + c]); const m = all.map(median), off = i => Math.abs(d[i] - m[0]) + Math.abs(d[i + 1] - m[1]) + Math.abs(d[i + 2] - m[2]), A = []; for (let i = 0; i < w * h; i += 7) A.push(off(i * 4)); let th = Math.max(45, median(A) * 4);
    for (let k = 0; k < 6; k++, th *= 1.3) {
      const on = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) on[i] = off(i * 4) > th ? 1 : 0; let from = -1, b = 25 * 25; for (let i = 0; i < w * h; i++) if (on[i]) { const e = (i % w + x0 - cx) ** 2 + (((i / w) | 0) + y0 - cy) ** 2; if (e < b) { b = e; from = i; } } if (from < 0) return null;
      const Q = [from]; on[from] = 2; let a0 = w, a1 = 0, b0 = h, b1 = 0; for (let q = 0; q < Q.length; q++) { const p = Q[q], x = p % w, y = (p / w) | 0; a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const z = (y + j) * w + x + i; if (x + i >= 0 && y + j >= 0 && x + i < w && y + j < h && on[z] === 1) { on[z] = 2; Q.push(z); } } }
      const inside = (a0 > 1 || x0 === 0) && (b0 > 1 || y0 === 0) && (a1 < w - 2 || x0 + w >= W) && (b1 < h - 2 || y0 + h >= H); if (inside && Q.length >= 40 && Math.max(a1 - a0, b1 - b0) < 7 * Math.sqrt(Q.length)) return { n: Q.length, x0: x0 + a0, y0: y0 + b0, x1: x0 + a1, y1: y0 + b1 };
    }
    return null;
  }
  /* this is the car. keep = the size of everything stays as it was. False when it can't be told from the floor */
  pick(u, v, keep) {
    const { E, src } = this; if (!['find', 'ready'].includes(this.st) || !src) return false; if (this.st === 'ready') E.x.drawImage(src, 0, 0, E.W, E.H); const c = this.cut(u, v); if (!c) return false; const W = E.W, H = E.H, at = new Int32Array(W * H).fill(-1); E.I.forEach((p, i) => at[p] = i);
    /* the eye learned the car as a piece of floor: put the floor beside it there */
    const g = 6, xa = Math.max(0, c.x0 - g), xb = Math.min(W - 1, c.x1 + g), M = [0, 1, 2]; for (let y = Math.max(0, c.y0 - g); y <= Math.min(H - 1, c.y1 + g); y++) { const mean = (a, b, k) => { let s = 0, n = 0; for (let x = Math.max(0, a); x <= Math.min(W - 1, b); x++) { const i = at[y * W + x]; if (i >= 0) { s += E.bg[i * 3 + k]; n++; } } return n ? s / n : null; }, L = M.map(k => mean(xa - 6, xa - 1, k)), R = M.map(k => mean(xb + 1, xb + 6, k)); for (let x = xa; x <= xb; x++) { const i = at[y * W + x], f = (x - xa) / (xb - xa || 1); if (i < 0) continue; for (const k of M) { const l = L[k] ?? R[k], r = R[k] ?? L[k]; if (l != null) E.bg[i * 3 + k] = l + (r - l) * f; } E.nz[i] = Math.min(E.nz[i], 25); } }
    E.focus = null; E.step(src, E.t + 1, this.ref ? [this.ref] : [], true); const mx = (c.x0 + c.x1) / 2, my = (c.y0 + c.y1) / 2; let b = null, bd = 1e9; for (const B of E.blobs || []) { let x = 0, y = 0; for (const i of B.g) { x += E.I[i] % W; y += (E.I[i] / W) | 0; } x /= B.g.length; y /= B.g.length; const e = hyp(x - mx, y - my); if (B.g.length > .3 * c.n && e < bd) { bd = e; b = B; } } if (!b || bd > .8 * Math.sqrt(c.n) + 8) return false; if (keep) return true;
    const a = Math.max(20, b.g.length - this.shade(b.g, c.x0, c.y0, c.x1, c.y1) - 1.5 * (c.y1 - c.y0 + 1)) / W / W, cm = Math.sqrt(CAR / a), g0 = { near: () => 1, to: (u, v) => [u * cm, v * this.asp * cm] };
    this.ref = b.f; this.ref.z = null; this.real = null; this.S = []; this.T = []; this.spot = [mx / W, my / H]; return this.use(g0, 0, [0, 0, cm, cm * this.asp]);
  }
  /* everything that isn't floor, from picture to picture; what drives a long way and stays the size of a car is the car */
  look(t) {
    const { E } = this, W = E.W, H = E.H; this.T = this.T.filter(T => t - T.t < 600);
    if (E.fg < .35) for (const B of E.blobs || []) {
      const n = B.g.length; if (n < 24 || n > W * H * .04) continue; let mx = 0, my = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; for (const i of B.g) { const p = E.I[i], x = p % W, y = (p / W) | 0; mx += x; my += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const c = Math.sqrt(n), u = mx / n + .5, v = my / n + .5; if (Math.max(x1 - x0, y1 - y0) > 5 * c) continue; const edge = x0 < 3 || y0 < 3 || x1 > W - 4 || y1 > H - 4;
      let T = null, d = 1e9; for (const o of this.T) { const e = hyp(o.x - u, o.y - v); if (o.t < t && e < d && e < 3.5 * c + 20) { d = e; T = o; } } if (!T) this.T.push(T = { way: 0, x: u, y: v, sx: u, sy: v, S: [] });
      T.t = t; T.x = u; T.y = v; T.c = c; const step = hyp(u - T.sx, v - T.sy); if (step < .5 * c) continue; T.sx = u; T.sy = v; T.way += step;
      if (!edge) T.S.push({ u: u / W, v: v / H, a: Math.max(8, n - this.shade(B.g, x0, y0, x1, y1) - 1.5 * (y1 - y0 + 1)) / W / W, f: B.f, t }); if (T.way > 8 * c && T.S.length) this.S.push(...T.S.splice(0));   // the eye sees a car about 1.5 pixels too wide
    }
    if (this.S.length > 900) this.S.splice(0, 200);
  }
  /* how many pixels are only the car's shadow: the floor's own colour, somewhat darker */
  shade(g, x0, y0, x1, y1) {
    const E = this.E, W = E.W; for (const i of g) { const p = E.I[i], x = p % W, y = (p / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const w = x1 - x0 + 1, d = E.x.getImageData(x0, y0, w, y1 - y0 + 1).data; let n = 0;
    for (const i of g) { const p = E.I[i], j = ((((p / E.W) | 0) - y0) * w + p % E.W - x0) * 4, r = [0, 1, 2].map(c => (d[j + c] + 4) / (E.bg[i * 3 + c] * E.gain[c] + 4)), lo = Math.min(...r), hi = Math.max(...r); if (lo > .4 && hi < .97 && hi / lo < 1.12) n++; }
    return Math.min(n, g.length * .6);
  }
  /* driven far enough, by hand too, to know the angle of the camera? */
  enough() { const S = this.S; if (S.length < 80) return false; const c = Math.sqrt(median(S.map(s => s.a))) / 7.8, X = (pct(S.map(s => s.u), .95) - pct(S.map(s => s.u), .05)) / c, Y = (pct(S.map(s => s.v), .95) - pct(S.map(s => s.v), .05)) * this.asp / c; return Math.max(X, Y) > 110 && Math.min(X, Y) > 60; }
  /* the real centimetres, for what is saved for the game. The box and the driving stay on the straight-down map, so nothing on
     the screen ever changes shape */
  learn() { const g = this.enough() ? fit(this.S, this.asp) : null, o = g && g.to(0, 0); if (o) this.real = { born: Date.now(), h: g.h, at: (x, y) => { const p = this.E.toPic(x, y), q = p && g.to(...p); return q ? [q[0] - o[0], q[1] - o[1]] : null; } }; return !!o; }
  /* from now on: this view of the floor, for this piece of it. What the eye learned goes along, because the car stands or drives on it now */
  use(g, lo, [x0, y0, x1, y1]) {
    const old = this.E, w = x1 - x0, h = y1 - y0, G = world(w, h), E = onCard(new this.app.Eye()), S = this.S, r = (k, a, b) => S.length ? [pct(S.map(s => s[k]), .05), pct(S.map(s => s[k]), .95)] : [a, b], u = r('u', .1, .9), v = r('v', .1, .9), pts = [[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]].map(([u, v]) => { const q = g.to(u, v); return [u, v, q[0] - x0, q[1] - y0]; });
    E.maxW = old.maxW; E.asp = 1 / this.asp; E.set(pts, G); if (!E.h) return false; E.c.width = old.W; E.c.height = old.H; E.prep(old.W, old.H); if (E.I.length < 5000) return false;
    const at = new Int32Array(old.W * old.H).fill(-1); old.I.forEach((p, i) => at[p] = i); E.I.forEach((p, i) => { const o = at[p]; if (o < 0) { E.nz[i] = 60; return; } E.nz[i] = old.nz[o]; for (let c = 0; c < 3; c++) E.bg[i * 3 + c] = old.bg[o * 3 + c]; }); E.gain = [...old.gain]; E.n = LEARNED + 100; E.t = old.t;
    const C = S.filter(s => s.f), mid = A => [0, 1, 2].map(k => median(A.map(s => s.f[k])));   // its colour, also apart for each part of the floor
    if (C.length > 20) { const by = Array.from({ length: 12 }, () => []); for (const s of C) { const q = E.to(s.u, s.v); by[G.zone(q[0], q[1])].push(s); } this.ref = mid(C); this.ref.z = by.map(A => A.length > 9 ? mid(A) : null); }
    this.E = E; this.G = G; this.g = g; this.lo = lo; this.tr = new this.app.Tracker(G, { line() {}, pit() {}, need: () => 0 }); this.st = 'ready'; return true;
  }
  /* is this whole box in the picture? */
  fits([a, b, c, d]) { const m = .015; return a >= 0 && b >= 0 && c <= this.G.D.w && d <= this.G.D.h && [[a, b], [c, b], [c, d], [a, d]].every(([x, y]) => { const q = this.E.toPic(x, y); return q && q[0] > m && q[1] > m && q[0] < 1 - m && q[1] < 1 - m && this.g.near(q[0], q[1]) >= this.lo; }); }
  /* the first box: the middle of the picture, about 2.6 by 1.6 metres when there is room, with the car in it */
  box() {
    const { w, h } = this.G.D, m = Math.min(w, h) < 170 ? .02 : .04, W = Math.min(w * (1 - 2 * m), w >= h ? 280 : 180), H = Math.min(h * (1 - 2 * m), w >= h ? 180 : 280), c = this.E.to(...(this.spot || [.5, .5])), p = (c, s, z) => clamp(c - s / 2, z * m, z * (1 - m) - s), x = p(clamp(w / 2, c[0] - W / 2 + 20, c[0] + W / 2 - 20), W, w), y = p(clamp(h / 2, c[1] - H / 2 + 20, c[1] + H / 2 - 20), H, h);
    return [x, y, x + W, y + H].map(Math.round);
  }
}
root.RBFloor = { Floor, fit, LONG, SHORT, ROOM };
})(typeof window === 'undefined' ? globalThis : window);
