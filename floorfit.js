/* Finds the same pieces of floor in two pictures, also when the phone hangs differently: points in the wood grain that look the same at any size and turn (SIFT), and the one tilt of the picture that
   moves them all to their new place. Runs in a worker. */
(root => {
'use strict';
const SC = 3, S0 = 1.6;
function blur(a, w, h, s) {
  const r = Math.ceil(s * 3.5), k = new Float32Array(r + 1); let t = 0; for (let i = 0; i <= r; i++) { k[i] = Math.exp(-i * i / (2 * s * s)); t += i ? 2 * k[i] : k[i]; } for (let i = 0; i <= r; i++) k[i] /= t;
  const b = new Float32Array(w * h), c = new Float32Array(w * h), L = new Float32Array(w + 2 * r);
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = -r; x < w + r; x++) L[x + r] = a[o + (x < 0 ? 0 : x >= w ? w - 1 : x)]; for (let x = 0; x < w; x++) { let v = L[x + r] * k[0]; for (let i = 1; i <= r; i++) v += (L[x + r - i] + L[x + r + i]) * k[i]; b[o + x] = v; } }
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) c[o + x] = b[o + x] * k[0]; for (let i = 1; i <= r; i++) { const p = Math.max(0, y - i) * w, q = Math.min(h - 1, y + i) * w, f = k[i]; for (let x = 0; x < w; x++) c[o + x] += (b[p + x] + b[q + x]) * f; } }
  return c;
}
/* brightness against what is round it, so another lamp hardly matters */
function even(g, w, h) {
  const box = (a, r) => { const I = new Float64Array((w + 1) * (h + 1)), o = new Float32Array(w * h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += a[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); o[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / (x1 - x0) / (y1 - y0); } return o; };
  const L = g.map(v => v), m = box(L, 40), q = box(L.map(v => v * v), 40), o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) { const s = Math.sqrt(Math.max(0, q[i] - m[i] * m[i])); o[i] = Math.max(-3, Math.min(3, (L[i] - m[i]) / (s + 3))); } return o;
}
function points(g, w, h, most, inside) {
  let base = blur(even(g, w, h), w, h, Math.sqrt(S0 * S0 - .25)); const K = [], k = 2 ** (1 / SC), PY = [];
  for (let o = 0, W = w, H = h; o < 5 && Math.min(W, H) > 40; o++) {
    const G = [base]; for (let i = 1; i < SC + 3; i++) { const s = S0 * k ** (i - 1); G.push(blur(G[i - 1], W, H, s * Math.sqrt(k * k - 1))); }
    const D = G.slice(1).map((b, i) => { const a = G[i], d = new Float32Array(W * H); for (let j = 0; j < d.length; j++) d[j] = b[j] - a[j]; return d; }); PY.push({ G, W, H });
    for (let s = 1; s <= SC; s++) { const A = D[s - 1], B = D[s], C = D[s + 1]; for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) {
      const i = y * W + x, v = B[i]; if (Math.abs(v) < .03) continue; let e = true; const sg = v > 0; for (let q = -1; q < 2 && e; q++) for (let p = -1; p < 2; p++) { const j = i + q * W + p; if (sg ? (A[j] >= v || C[j] >= v || (j !== i && B[j] >= v)) : (A[j] <= v || C[j] <= v || (j !== i && B[j] <= v))) { e = false; break; } } if (!e) continue;
      const dx = (B[i + 1] - B[i - 1]) / 2, dy = (B[i + W] - B[i - W]) / 2, ds = (C[i] - A[i]) / 2, xx = B[i + 1] + B[i - 1] - 2 * v, yy = B[i + W] + B[i - W] - 2 * v, xy = (B[i + W + 1] - B[i + W - 1] - B[i - W + 1] + B[i - W - 1]) / 4, ss = C[i] + A[i] - 2 * v, det = xx * yy - xy * xy; if (det <= 0 || (xx + yy) ** 2 / det > 17) continue;
      const ox = -(yy * dx - xy * dy) / det, oy = -(xx * dy - xy * dx) / det, os = ss ? Math.max(-.5, Math.min(.5, -ds / ss)) : 0; if (Math.abs(ox) > .8 || Math.abs(oy) > .8) continue; const c = Math.abs(v + .5 * (dx * ox + dy * oy)); const f = 2 ** o, X = (x + ox) * f, Y = (y + oy) * f; if (inside && !inside(X / w, Y / h)) continue; K.push({ o, s, x: x + ox, y: y + oy, X, Y, r: S0 * k ** (s + os), c });
    } }
    const nW = W >> 1, nH = H >> 1, src = G[SC], n = new Float32Array(nW * nH); for (let y = 0; y < nH; y++) for (let x = 0; x < nW; x++) n[y * nW + x] = src[y * 2 * W + x * 2]; base = n; W = nW; H = nH;
  }
  /* the strongest, spread over the picture */
  const cell = new Map(); for (const p of K) { const c = (p.X / w * 12 | 0) + 12 * (p.Y / h * 20 | 0); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(p); } const keep = []; const per = Math.ceil(most / Math.max(1, cell.size)) ; for (const L of cell.values()) { L.sort((a, b) => b.c - a.c); keep.push(...L.slice(0, per)); }
  const P = [], F = []; for (const p of keep) {
    const { G, W, H } = PY[p.o], I = G[p.s], xi = Math.round(p.x), yi = Math.round(p.y), R = Math.round(p.r * 4.5), hist = new Float32Array(36);
    for (let q = -R; q <= R; q++) for (let j = -R; j <= R; j++) { const x = xi + j, y = yi + q; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const i = y * W + x, gx = I[i + 1] - I[i - 1], gy = I[i + W] - I[i - W], m = Math.sqrt(gx * gx + gy * gy) * Math.exp(-(j * j + q * q) / (4.5 * p.r * p.r)); hist[Math.floor((Math.atan2(gy, gx) / (2 * Math.PI) + 1) * 36 + .5) % 36] += m; }
    for (let t = 0; t < 2; t++) { const a = hist.slice(); for (let i = 0; i < 36; i++) hist[i] = (a[(i + 35) % 36] + a[i] * 2 + a[(i + 1) % 36]) / 4; } const mx = Math.max(...hist);
    for (let i = 0; i < 36; i++) { const l = hist[(i + 35) % 36], v = hist[i], r = hist[(i + 1) % 36]; if (v < .8 * mx || v <= l || v < r) continue; const an = (i + .5 * (l - r) / (l - 2 * v + r)) / 36 * 2 * Math.PI, d = describe(I, W, H, p.x, p.y, p.r, an); if (d) { P.push([p.X, p.Y]); F.push(d); } }
  }
  const D = new Float32Array(F.length * 128); F.forEach((d, i) => D.set(d, i * 128)); return { P, D, n: P.length };
}
function describe(I, W, H, X, Y, r, an) {
  const d = new Float32Array(128), c = Math.cos(an), s = Math.sin(an), w = 3 * r, R = Math.round(w * Math.SQRT2 * 2.5), xi = Math.round(X), yi = Math.round(Y); if (xi < 4 || yi < 4 || xi > W - 5 || yi > H - 5) return null;
  for (let q = -R; q <= R; q++) for (let j = -R; j <= R; j++) {
    const x = xi + j, y = yi + q; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const dx = x - X, dy = y - Y, u = (c * dx + s * dy) / w, v = (-s * dx + c * dy) / w, a = u + 1.5, b = v + 1.5; if (a <= -1 || b <= -1 || a >= 4 || b >= 4) continue;
    const i = y * W + x, gx = I[i + 1] - I[i - 1], gy = I[i + W] - I[i - W], m = Math.sqrt(gx * gx + gy * gy) * Math.exp(-(u * u + v * v) / 8); let t = (Math.atan2(gy, gx) - an) / (2 * Math.PI) * 8; t = ((t % 8) + 8) % 8;
    const a0 = Math.floor(a), b0 = Math.floor(b), t0 = Math.floor(t), fa = a - a0, fb = b - b0, ft = t - t0; for (let e = 0; e < 2; e++) { const A = a0 + e; if (A < 0 || A > 3) continue; const wa = m * (e ? fa : 1 - fa); for (let f = 0; f < 2; f++) { const B = b0 + f; if (B < 0 || B > 3) continue; const wb = wa * (f ? fb : 1 - fb), o = (B * 4 + A) * 8; d[o + (t0 & 7)] += wb * (1 - ft); d[o + (t0 + 1 & 7)] += wb * ft; } }
  }
  let n = 0; for (const v of d) n += v * v; n = Math.sqrt(n) + 1e-9; let l = 0; for (let i = 0; i < 128; i++) { d[i] = Math.min(.2, d[i] / n); l += d[i]; } for (let i = 0; i < 128; i++) d[i] = Math.sqrt(d[i] / (l + 1e-9)); return d;
}
function pairs(A, B, ratio = .8) {
  const M = [], a = A.D, b = B.D; for (let i = 0; i < A.n; i++) { let b1 = -1, b2 = -1, k = -1; const o = i * 128; for (let j = 0; j < B.n; j++) { const p = j * 128; let s = 0; for (let q = 0; q < 128; q += 4) s += a[o + q] * b[p + q] + a[o + q + 1] * b[p + q + 1] + a[o + q + 2] * b[p + q + 2] + a[o + q + 3] * b[p + q + 3]; if (s > b1) { b2 = b1; b1 = s; k = j; } else if (s > b2) b2 = s; } if (k >= 0 && 2 - 2 * b1 < ratio * ratio * (2 - 2 * b2)) M.push([...A.P[i], ...B.P[k]]); } return M;
}
/* the tilt [8 numbers, 1] that brings (x, y) to (u, v), least squares over pairs [x, y, u, v, weight] */
function fit(M, W = 1000) {
  const A = Array.from({ length: 8 }, () => new Float64Array(9)); for (const [x0, y0, u0, v0, wt = 1] of M) { const x = x0 / W - .5, y = y0 / W - .8, u = u0 / W - .5, v = v0 / W - .8; for (const r of [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]) for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) A[i][j] += wt * r[i] * r[j]; }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-13) return null; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j < 9; j++) A[r][j] -= f * A[c][j]; } }
  const h = A.map((r, i) => r[8] / r[i]); return h.every(Number.isFinite) ? (x, y) => { x = x / W - .5; y = y / W - .8; const w = h[6] * x + h[7] * y + 1; return [((h[0] * x + h[1] * y + h[2]) / w + .5) * W, ((h[3] * x + h[4] * y + h[5]) / w + .8) * W, w]; } : null;
}
function agree(M, px = 4, tries = 6000) {
  let sd = 7, best = [], F = null; const rnd = n => (sd = sd * 16807 % 2147483647) % n; if (M.length < 12) return null;
  const inl = (f, p) => M.filter(m => { const q = f(m[0], m[1]); return q[2] > 0 && (q[0] - m[2]) ** 2 + (q[1] - m[3]) ** 2 < p * p; });
  for (let t = 0; t < tries; t++) { const s = new Set(); while (s.size < 4) s.add(rnd(M.length)); const f = fit([...s].map(i => M[i])); if (!f) continue; let c = 0; for (const m of M) { const q = f(m[0], m[1]); if (q[2] > 0 && (q[0] - m[2]) ** 2 + (q[1] - m[3]) ** 2 < px * px) c++; } if (c > best.length) { let I = inl(f, px); for (let r = 0; r < 3; r++) { const g = fit(I); if (!g) break; const J = inl(g, px); if (J.length < I.length) break; I = J; } best = I; F = fit(I); } }
  return F && { f: F, M: best };
}
/* brightness of a picture, 1080 points wide at most on its short side */
function gray(p) {
  const { d, W, H } = p, f = Math.min(1, 1080 / Math.min(W, H)), w = Math.round(W * f), h = Math.round(H * f), g = new Float32Array(w * h); if (f === 1) { for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; return { g, w, h }; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.floor(x / f), x1 = Math.min(W, Math.max(x0 + 1, Math.floor((x + 1) / f))), y0 = Math.floor(y / f), y1 = Math.min(H, Math.max(y0 + 1, Math.floor((y + 1) / f))); let s = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * W + u) * 4; s += .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; } g[y * w + x] = s / (x1 - x0) / (y1 - y0); } return { g, w, h };
}
/* The phone hangs differently, the floor is the same. a = the picture in which the spots e [[u, v, x cm, y cm]] were right, b = the picture now, S = places on the track [x, y], w x h = the size of the drawing.
   Gives the spots for b, and how many cm a place on the track can be off: the fit is made again from other halves of the points, and how much that shifts the track says how sure it is */
function refit({ a, b, e, S, w, h, most = 4500 }) {
  const M4 = 40, A = gray(a), B = gray(b), cm = fit(e.map(p => [p[0] * A.w, p[1] * A.h, p[2], p[3]])), px = fit(e.map(p => [p[2], p[3], p[0] * A.w, p[1] * A.h])); if (!cm || !px) return { ok: false, why: 'spots' };
  const up = Math.sign(cm(e[0][0] * A.w, e[0][1] * A.h)[2]) || 1, on = (x, y) => { const q = cm(x, y); return q[2] * up > 0 && q[0] > -M4 && q[0] < w + M4 && q[1] > -M4 && q[1] < h + M4; };
  const P = points(A.g, A.w, A.h, most, (u, v) => on(u * A.w, v * A.h)), Q = points(B.g, B.w, B.h, most * 1.3), L = pairs(P, Q, .82), R = agree(L, 4); if (!R || R.M.length < 25) return { ok: false, why: 'few', n: R ? R.M.length : 0, of: L.length };
  /* in cm: places in the new picture against the same places on the floor. Every pair counts for what a point of the picture is worth there */
  const scale = (x, y) => { const o = cm(x, y), r = cm(x + 1, y), d = cm(x, y + 1); return Math.max(.02, Math.hypot(r[0] - o[0], r[1] - o[1]), Math.hypot(d[0] - o[0], d[1] - o[1])); };
  const G = R.M.map(m => { const c = cm(m[0], m[1]); return [c[0], c[1], m[2], m[3], 1]; }), solve = (I, F) => { for (let r = 0; r < 4; r++) { const g = fit(F ? I.map(m => { const q = F(m[0], m[1]); return [m[0], m[1], m[2], m[3], 1 / (1 + ((q[0] - m[2]) ** 2 + (q[1] - m[3]) ** 2) / 4)]; }) : I); if (!g) return F; F = g; } return F; };
  const F = solve(G); if (!F) return { ok: false, why: 'few', n: G.length }; const back = I => { const f = solve(I); return f; };
  const T = S.map(p => { const q = F(p[0], p[1]); return [p[0], p[1], q[0], q[1], q[2]]; }), sg = Math.sign(F(G[0][0], G[0][1])[2]) || 1, vis = T.filter(q => q[4] * sg > 0 && q[2] > 0 && q[2] < B.w && q[3] > 0 && q[3] < B.h), inv = fit(G.map(m => [m[2], m[3], m[0], m[1]])); if (vis.length < 5 || !inv) return { ok: false, why: 'out', n: G.length };
  let sd = 5; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, off = []; for (let t = 0; t < 16; t++) { const I = G.filter(() => rnd() < .5), f = back(I), g = f && I.length > 11 && fit(I.map(m => { const q = f(m[0], m[1]); return [q[0], q[1], m[0], m[1]]; })); if (!g) continue; for (const q of vis) { const c = g(q[2], q[3]); off.push(Math.min(99, Math.hypot(c[0] - q[0], c[1] - q[1]))); } }
  off.sort((x, y) => x - y); const at = p => off[Math.min(off.length - 1, Math.floor(off.length * p))] ?? 99;
  /* spots spread over the floor that is in the picture now */
  const C = []; for (let x = 5; x < w; x += 12) for (let y = 5; y < h; y += 12) { const q = F(x, y), u = q[0] / B.w, v = q[1] / B.h; if (q[2] * sg > 0 && u > .03 && u < .97 && v > .03 && v < .97) C.push([u, v, x, y]); }
  const E = []; if (C.length) { const D = C.map(() => 1e9); let j = 0; while (E.length < 24) { const p = C[j]; E.push(p.map((v, i) => Math.round(v * (i < 2 ? 1e5 : 10)) / (i < 2 ? 1e5 : 10))); let b1 = 0; C.forEach((c, i) => { D[i] = Math.min(D[i], Math.hypot(c[0] - p[0], c[1] - p[1])); if (D[i] > b1) { b1 = D[i]; j = i; } }); if (b1 < .03) break; } }
  const sure = at(.9), sees = vis.length / S.length; return { ok: E.length > 7 && G.length >= 40 && sure < 4, why: E.length < 8 ? 'out' : 'unsure', spots: E, cm: Math.round(at(.5) * 20) / 10, max: Math.round(sure * 10) / 10, n: G.length, of: L.length, sees };
}
const api = { points, pairs, fit, agree, refit }; if (typeof importScripts === 'function') root.onmessage = e => { let r; try { r = refit(e.data.m); } catch (x) { r = { ok: false, why: 'lost' }; } root.postMessage({ id: e.data.id, r }); }; if (typeof module !== 'undefined') module.exports = api; else root.FloorFit = api;
})(typeof self !== 'undefined' ? self : globalThis);
