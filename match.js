/* Matching by itself: finds the round foam barriers in a still of the empty track, works out from them where the camera hangs, and lays the drawn track over them.
   Plain sums on pixels, no page needed: TrackMatch.find(picture, layout, options) -> matching spots for mapmode.js, with how well they fit. */
(root => {
'use strict';
const hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
const FOAM = 5.5, ZC = 2.8; // a barrier is a tube about 5.5 cm thick lying on the floor, its middle half that high

/* ---------- 1. barriers in the picture: long shapes of one colour, with the same other colour on both sides ---------- */
/* the picture as three numbers per pixel that hardly change with the light: how red, how blue, and (counting less) how bright. As running sums, so a mean over any square is quick */
function tones(d, W, H) {
  const w1 = W + 1, S = [0, 1, 2].map(() => new Float64Array(w1 * (H + 1)));
  for (let y = 0; y < H; y++) { const r = [0, 0, 0]; for (let x = 0; x < W; x++) { const p = (y * W + x) * 4, a = Math.log(d[p] + 10), g = Math.log(d[p + 1] + 10), b = Math.log(d[p + 2] + 10), v = [a - g, b - g, .3 * g]; for (let c = 0; c < 3; c++) { r[c] += v[c]; S[c][(y + 1) * w1 + x + 1] = S[c][y * w1 + x + 1] + r[c]; } } }
  return { W, H, mean(c, x, y, r) { const x0 = clamp(Math.round(x - r), 0, W - 1), x1 = clamp(Math.round(x + r) + 1, x0 + 1, W), y0 = clamp(Math.round(y - r), 0, H - 1), y1 = clamp(Math.round(y + r) + 1, y0 + 1, H), s = S[c]; return (s[y1 * w1 + x1] - s[y0 * w1 + x1] - s[y1 * w1 + x0] + s[y0 * w1 + x0]) / (x1 - x0) / (y1 - y0); } };
}
function shrink(d, W, H, w) { // to w wide, every new pixel the mean of the old ones
  if (w >= W) return { d, W, H }; const h = Math.round(H * w / W), o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) { const y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h)); for (let x = 0; x < w; x++) { const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)); let r = 0, g = 0, b = 0, n = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = (j * W + i) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; } const q = (y * w + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255; } }
  return { d: o, W: w, H: h };
}
const DIRS = 12;
/* points on the middle of every barrier: {u, v (0 to 1), n (across it, picture), w (thickness as a share of the picture's width), s (how clear)} */
function tubes(src, W0, H0) {
  const { d, W, H } = shrink(src, W0, H0, 800), T = tones(d, W, H), st = 2, gw = Math.floor(W / st), gh = Math.floor(H / st), R = new Float32Array(gw * gh), D = new Uint8Array(gw * gh), Z = new Float32Array(gw * gh);
  const wid = [5, 7, 9.5, 13, 18, 25, 35, 48], cs = [...Array(DIRS)].map((_, i) => [Math.cos(i * Math.PI / DIRS), Math.sin(i * Math.PI / DIRS)]);
  for (const w of wid) {
    const r = Math.max(0, w * .16), step = w > 20 ? 2 : 1, at = new Float32Array(gw * gh * 3); // the picture softened for this thickness
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) for (let c = 0; c < 3; c++) at[(j * gw + i) * 3 + c] = T.mean(c, i * st + .5, j * st + .5, r);
    const off = cs.map(([nx, ny]) => { const o = (a, b) => [Math.round((nx * a - ny * b) * w / st), Math.round((ny * a + nx * b) * w / st)]; return { c1: [-.8, 0, .8].map(b => o(-.24, b)), c2: [-.8, 0, .8].map(b => o(.24, b)), s1: [-.8, 0, .8].map(b => o(-.92, b)), s2: [-.8, 0, .8].map(b => o(.92, b)) }; });
    const m = Math.ceil(w * 1.3 / st); const get = (L, i, j, q) => { q[0] = q[1] = q[2] = 0; for (const [a, b] of L) { const p = ((j + b) * gw + i + a) * 3; q[0] += at[p]; q[1] += at[p + 1]; q[2] += at[p + 2]; } }, A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], E = [0, 0, 0];
    for (let j = m; j < gh - m; j += step) for (let i = m; i < gw - m; i += step) for (let k = 0; k < DIRS; k++) {
      const o = off[k]; get(o.c1, i, j, A); get(o.c2, i, j, B); get(o.s1, i, j, C); get(o.s2, i, j, E); let e0 = A[0] + B[0] - C[0] - E[0], e1 = A[1] + B[1] - C[1] - E[1], e2 = A[2] + B[2] - C[2] - E[2]; const l = hyp(e0, e1, e2); if (l < .12) continue; e0 /= l; e1 /= l; e2 /= l;
      const a = A[0] * e0 + A[1] * e1 + A[2] * e2, b = B[0] * e0 + B[1] * e1 + B[2] * e2, c = C[0] * e0 + C[1] * e1 + C[2] * e2, f = E[0] * e0 + E[1] * e1 + E[2] * e2, s = (Math.min(a, b) - Math.max(c, f)) / 3 - .15 * Math.abs(a - b) / 3 - .1 * Math.abs(c - f) / 3;
      const p = j * gw + i; if (s > R[p]) { R[p] = s; D[p] = k; Z[p] = w; }
    }
  }
  const P = []; for (let j = 2; j < gh - 2; j++) for (let i = 2; i < gw - 2; i++) {
    const p = j * gw + i, s = R[p]; if (s < .05) continue; const [nx, ny] = cs[D[p]]; let top = true; for (const q of [-2, -1, 1, 2]) { const o = Math.round(j + ny * q) * gw + Math.round(i + nx * q); if (R[o] > s || R[o] === s && q < 0) { top = false; break; } } if (!top) continue;
    const e = edges(T, i * st + .5, j * st + .5, nx, ny, Z[p]); if (e) P.push({ u: e.x / W, v: e.y / H, nx: e.nx, ny: e.ny, w: e.w / W, s, e: e.e });
  }
  return { P: chains(P, W, H), all: P, asp: W / H };
}
/* its exact edges: where the colour is halfway between the barrier and the floor. The direction is made exact first, from the middle a bit further on both ways */
function edges(T, x, y, nx, ny, w) {
  const cut = (x, y, nx, ny) => { const L = w * 1.45, n = Math.ceil(L * 2 / .5), A = []; for (let i = 0; i <= n; i++) { const t = -L + i * .5, q = [0, 0, 0]; for (const b of [-.5, 0, .5]) for (let c = 0; c < 3; c++) q[c] += T.mean(c, x + nx * t - ny * b * w, y + ny * t + nx * b * w, .5) / 3; A.push(q); } const m0 = n >> 1, mean = (a, b) => [0, 1, 2].map(c => { let s = 0, k = 0; for (let i = Math.max(0, a); i <= Math.min(n, b); i++) { s += A[i][c]; k++; } return s / k; }), h = Math.round(w * .2 / .5), mid = mean(m0 - h, m0 + h), out = [mean(0, Math.round(w * .35 / .5)), mean(n - Math.round(w * .35 / .5), n)]; const E = [];
    for (const s of [0, 1]) { const e = mid.map((v, c) => v - out[s][c]), l2 = e[0] ** 2 + e[1] ** 2 + e[2] ** 2; if (l2 < .0025) return null; const f = i => A[i].reduce((a, v, c) => a + (v - out[s][c]) * e[c], 0) / l2, g = s ? 1 : -1; let i = m0, a = 1; for (; i > 0 && i < n; i += g) { const b = f(i); if (b < .5) { E.push(-L + (i - g * (.5 - b) / Math.max(.05, a - b)) * .5); break; } a = b; } if (E.length !== s + 1) return null; }
    return { c: (E[0] + E[1]) / 2, w: E[1] - E[0], e: mid.map((v, c) => v - (out[0][c] + out[1][c]) / 2) }; };
  const inside = (x, y) => x > w && y > w && x < T.W - w && y < T.H - w; let m = cut(x, y, nx, ny); if (!m || m.w > w * 2.2 || m.w < 2.5) return null; x += nx * m.c; y += ny * m.c;
  const g = Math.max(4, w * .9), a = [x - ny * g, y + nx * g], b = [x + ny * g, y - nx * g], p = inside(...a) && cut(...a, nx, ny), q = inside(...b) && cut(...b, nx, ny); if (!p && !q) return null;
  const P = p ? [a[0] + nx * p.c, a[1] + ny * p.c] : [x, y], Q = q ? [b[0] + nx * q.c, b[1] + ny * q.c] : [x, y], dx = P[0] - Q[0], dy = P[1] - Q[1], l = hyp(dx, dy) || 1, mx = dy / l, my = -dx / l, sg = mx * nx + my * ny < 0 ? -1 : 1; if (Math.abs(mx * nx + my * ny) < .85) return null;
  if (Math.min(p ? p.w / m.w : 1, q ? q.w / m.w : 1) < .6 || Math.max(p ? p.w / m.w : 1, q ? q.w / m.w : 1) > 1.6) return null; const r = cut(x, y, mx * sg, my * sg); if (!r) return null; return { x: x + mx * sg * r.c, y: y + my * sg * r.c, nx: mx * sg, ny: my * sg, w: r.w, e: r.e };
}
/* only points in a row count: each needs neighbours further along the same barrier, about as thick */
function chains(P, W, H) {
  const C = 16, G = new Map(), k = (i, j) => i * 1000 + j; P.forEach((p, i) => { p.X = p.u * W; p.Y = p.v * H; p.T = p.w * W; const q = k(Math.floor(p.X / C), Math.floor(p.Y / C)); (G.get(q) || G.set(q, []).get(q)).push(i); }); const par = P.map((_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  P.forEach((p, i) => { const a = Math.floor(p.X / C), b = Math.floor(p.Y / C); for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) for (const j of G.get(k(x, y)) || []) { if (j <= i) continue; const q = P[j], dx = q.X - p.X, dy = q.Y - p.Y, l = hyp(dx, dy); if (l > 12 || Math.abs(p.nx * q.nx + p.ny * q.ny) < .94 || Math.abs(p.T / q.T - 1) > .3) continue; if (Math.abs(dx * p.nx + dy * p.ny) > 1.2 + l * .15) continue; if (p.e[0] * q.e[0] + p.e[1] * q.e[1] + p.e[2] * q.e[2] <= 0) continue; par[find(i)] = find(j); } });
  const L = new Map(); P.forEach((p, i) => { const r = find(i); (L.get(r) || L.set(r, []).get(r)).push(p); }); const out = []; let id = 0;
  for (const g of L.values()) { const xs = g.map(p => p.X), ys = g.map(p => p.Y), len = hyp(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), t = median(g.map(p => p.T)); if (len < Math.max(18, t * 2.2)) continue; id++; for (const p of g) { p.id = id; p.len = len / W; out.push(p); } }
  return out;
}

/* ---------- 2. where the camera hangs, from how thick the barriers look ---------- */
/* everything as thick as a barrier looks thinner the further away it is: over a flat floor that thickness runs evenly over the picture. So (a, b, c) in
   w = a x + b y + c gives the slope of the floor and how high the phone hangs, when the lens is known. Random tries, the one most barriers agree with wins */
function slopes(P, asp, n) {
  const Q = P.map(p => [p.u - .5, (p.v - .5) / asp, p.w, p.id]); let q = 11; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, res = []; if (Q.length < 30) return [];
  const ids = [...new Set(Q.map(p => p[3]))], by = ids.map(i => Q.filter(p => p[3] === i)), cum = []; let t = 0; for (const b of by) { t += b.length; cum.push(t); } const pick = () => { const r = rnd() * t, B = by[cum.findIndex(c => c > r)] || by[0]; return B[Math.floor(rnd() * B.length)]; };
  for (let k = 0; k < 6000; k++) {
    const [p1, p2, p3] = [pick(), pick(), pick()], x1 = p2[0] - p1[0], y1 = p2[1] - p1[1], x2 = p3[0] - p1[0], y2 = p3[1] - p1[1], D = x1 * y2 - x2 * y1; if (Math.abs(D) < .01) continue;
    const a = ((p2[2] - p1[2]) * y2 - (p3[2] - p1[2]) * y1) / D, b = (x1 * (p3[2] - p1[2]) - x2 * (p2[2] - p1[2])) / D, c = p1[2] - a * p1[0] - b * p1[1]; if (c < .004 || b < -.02 * c || Math.abs(a) > .8 * Math.max(b, .3 * c)) continue;
    let s = 0; for (let i = k % 3; i < Q.length; i += 3) { const p = Q[i], w = a * p[0] + b * p[1] + c, e = w > 0 ? p[2] / w - 1 : 9; if (e < .15 && e > -.15) s += (1 - (e / .15) ** 2) * Math.sqrt(p[2]); } res.push({ a, b, c, s });
  }
  res.sort((x, y) => y.s - x.s); const out = []; for (const r of res) { if (out.every(o => Math.abs(o.a / o.c - r.a / r.c) + Math.abs(o.b / o.c - r.b / r.c) > .25 || Math.abs(o.c / r.c - 1) > .2)) out.push(r); if (out.length >= n) break; } return out;
}

/* ---------- 3. the drawing: the middle of every barrier it shows ---------- */
/* both edges of the drawn track, without the parts that lie inside another stretch of it, and the loose barriers of the drawing. Points every 4 cm: [x, y, direction] */
function walls(S, bars, closed) {
  const n = S.length, out = [], tx = i => { const a = S[(i - 1 + n) % n], b = S[(i + 1) % n], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hyp(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  for (const s of [1, -1]) { let last = null; for (let i = 0; i < n + (closed ? 1 : 0); i++) { const p = S[i % n], [ux, uy] = tx(i % n), h = p[2] / 2, q = [p[0] - uy * h * s, p[1] + ux * h * s]; if (last) { const l = hyp(q[0] - last[0], q[1] - last[1]), m = Math.max(1, Math.round(l / 4)); if (l > .5 && l < 80) for (let k = 0; k < m; k++) out.push([last[0] + (q[0] - last[0]) * k / m, last[1] + (q[1] - last[1]) * k / m, Math.atan2(q[1] - last[1], q[0] - last[0])]); } last = q; } }
  const keep = out.filter(q => !S.some((p, i) => { const b = S[(i + 1) % n]; if (!closed && i === n - 1) return false; const l2 = (b[0] - p[0]) ** 2 + (b[1] - p[1]) ** 2 || 1, t = clamp(((q[0] - p[0]) * (b[0] - p[0]) + (q[1] - p[1]) * (b[1] - p[1])) / l2, 0, 1); return hyp(p[0] + (b[0] - p[0]) * t - q[0], p[1] + (b[1] - p[1]) * t - q[1]) < (p[2] + (b[2] - p[2]) * t) / 2 - 7; }));
  for (const [x1, y1, x2, y2] of bars || []) { const l = hyp(x2 - x1, y2 - y1), m = Math.max(1, Math.round(l / 4)); for (let k = 0; k <= m; k++) keep.push([x1 + (x2 - x1) * k / m, y1 + (y2 - y1) * k / m, Math.atan2(y2 - y1, x2 - x1)]); } return keep;
}

/* ---------- 4. a camera: [turn (3), place (3), lens, bulge of the lens] ---------- */
function rot(r) { const t = hyp(...r) || 1e-12, [x, y, z] = r.map(v => v / t), c = Math.cos(t), s = Math.sin(t), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }
const mul = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]));
/* cam: R (rows: right, down and forward of the picture), C (place in cm), f (share of the picture's width), k (bulge). A place in the room -> [x, y] with 0 in the middle of the picture, 1 = its width */
function project(c, x, y, z) { const X = x - c.C[0], Y = y - c.C[1], Z = z - c.C[2], R = c.R, d = R[6] * X + R[7] * Y + R[8] * Z; if (d < 5) return null; const a = (R[0] * X + R[1] * Y + R[2] * Z) / d, b = (R[3] * X + R[4] * Y + R[5] * Z) / d, g = c.f * (1 + c.k * (a * a + b * b)); return [a * g, b * g, d]; }
function ground(c, u, v, z) { let a = u / c.f, b = v / c.f; for (let i = 0; i < 4; i++) { const g = 1 + c.k * (a * a + b * b); a = u / c.f / g; b = v / c.f / g; } const R = c.R, X = R[0] * a + R[3] * b + R[6], Y = R[1] * a + R[4] * b + R[7], Z = R[2] * a + R[5] * b + R[8]; if (Z > -.03) return null; const t = (z - c.C[2]) / Z; return [c.C[0] + X * t, c.C[1] + Y * t, t]; }
const nudge = (c, p) => ({ R: mul(rot(p.slice(0, 3)), c.R), C: [c.C[0] + p[3] * 100, c.C[1] + p[4] * 100, c.C[2] + p[5] * 100], f: c.f * Math.exp(p[6]), k: c.k + p[7], D: c.D * Math.exp(p[8]) });
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-14) return null; for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; } } return M.map((r, i) => r[n] / r[i]); }

/* ---------- 5. laying the drawing over it ---------- */
/* how far every place in the room is from the nearest drawn barrier that runs about that way (8 ways), and which one it is */
function field(Wl, C, T) {
  const xs = Wl.map(w => w[0]), ys = Wl.map(w => w[1]), x0 = Math.min(...xs) - T, y0 = Math.min(...ys) - T, w = Math.ceil((Math.max(...xs) + T - x0) / C) + 1, h = Math.ceil((Math.max(...ys) + T - y0) / C) + 1, F = [...Array(8)].map(() => new Float32Array(w * h).fill(T)), N = [...Array(8)].map(() => new Int32Array(w * h).fill(-1)), r = Math.ceil(T / C);
  Wl.forEach(([x, y, a], i) => { const b = a / Math.PI * 8, ci = Math.round((x - x0) / C), cj = Math.round((y - y0) / C); for (const k of [Math.floor(b), Math.floor(b) + 1, Math.floor(b) - 1, Math.floor(b) + 2]) { if (Math.abs(k - b) > 1.1) continue; const m = ((k % 8) + 8) % 8, f = F[m], n = N[m]; for (let q = Math.max(0, cj - r); q <= Math.min(h - 1, cj + r); q++) for (let p = Math.max(0, ci - r); p <= Math.min(w - 1, ci + r); p++) { const d = hyp(x0 + p * C - x, y0 + q * C - y); if (d < f[q * w + p]) { f[q * w + p] = d; n[q * w + p] = i; } } } });
  return { T, at(x, y, a) { const i = Math.round((x - x0) / C), j = Math.round((y - y0) / C); if (i < 0 || j < 0 || i >= w || j >= h) return -1; const m = ((Math.round(a / Math.PI * 8) % 8) + 8) % 8; return m * w * h + j * w + i; }, d(p) { return p < 0 ? T : F[Math.floor(p / w / h)][p % (w * h)]; }, n(p) { return p < 0 ? -1 : N[Math.floor(p / w / h)][p % (w * h)]; } };
}
/* seen from a guessed camera: where on the floor each barrier point lies and which way the barrier runs there */
function lay(c, P, asp) { const o = []; for (const p of P) { const x = p.u - .5, y = (p.v - .5) / asp, a = ground(c, x, y, ZC), b = ground(c, x - p.ny * .012, y + p.nx * .012, ZC); if (!a || !b || a[2] > 900) continue; o.push({ p, x: a[0], y: a[1], a: Math.atan2(b[1] - a[1], b[0] - a[0]) }); } return o; }
/* how thick a barrier should look at a spot of the drawing, and the way across it in the picture */
function look(c, x, y, a) { const q = project(c, x, y, ZC), r = project(c, x + Math.cos(a) * 3, y + Math.sin(a) * 3, ZC); if (!q || !r) return null; const l = hyp(r[0] - q[0], r[1] - q[1]) || 1e-9, V = [x - c.C[0], y - c.C[1], ZC - c.C[2]], t = [Math.cos(a), Math.sin(a), 0], n = [V[1] * t[2] - V[2] * t[1], V[2] * t[0] - V[0] * t[2], V[0] * t[1] - V[1] * t[0]], m = hyp(...n) || 1, e = 3 / m, p1 = project(c, x + n[0] * e, y + n[1] * e, ZC + n[2] * e); if (!p1) return null; const nx = -(r[1] - q[1]) / l, ny = (r[0] - q[0]) / l; return { q, nx, ny, w: Math.abs((p1[0] - q[0]) * nx + (p1[1] - q[1]) * ny) * 2 / 6 * c.D }; }

/* turn, shift and stretch until the most barriers lie on drawn ones. Coarse first, the best few get finer steps */
function place(P, asp, Wl, slope, f, o) {
  const n = [slope.a, slope.b, slope.c / f], l = hyp(...n), h = FOAM / l * 1; const N = n.map(v => -v / l), out = []; // N: up, seen from the camera; h: cm from the camera to the middle height of the barriers
  if (h < 45 || h > 420) return out; let ex = [1, 0, 0]; const dt = ex[0] * N[0]; ex = [1 - dt * N[0], -dt * N[1], -dt * N[2]]; const el = hyp(...ex); if (el < .2) return out; ex = ex.map(v => v / el); const ey = [ex[1] * N[2] - ex[2] * N[1], ex[2] * N[0] - ex[0] * N[2], ex[0] * N[1] - ex[1] * N[0]]; // the map is seen from above with y down
  const base = { R: [ex[0], ey[0], N[0], ex[1], ey[1], N[1], ex[2], ey[2], N[2]], C: [0, 0, h + ZC], f, k: 0, D: FOAM }; const step = Math.max(1, Math.floor(P.length / 260)), Q = lay(base, P.filter((_, i) => i % step === 0), asp).filter(q => hyp(q.x, q.y) < 650); if (Q.length < 25) return out;
  const F = o.F, xs = Wl.map(w => w[0]), ys = Wl.map(w => w[1]), bx = [Math.min(...xs), Math.max(...xs)], by = [Math.min(...ys), Math.max(...ys)], cand = [];
  const score = (r, z, X, Y, st) => { const co = Math.cos(r) * z, si = Math.sin(r) * z; let s = 0, n = 0; for (let i = 0; i < Q.length; i += st) { const q = Q[i]; s += 1 - F.d(F.at(X + co * q.x - si * q.y, Y + si * q.x + co * q.y, q.a + r)) / F.T; n++; } return s / n; };
  for (const z of [.82, .92, 1.03, 1.15, 1.28]) for (let g = 0; g < 360; g += 6) { const r = g * Math.PI / 180, co = Math.cos(r) * z, si = Math.sin(r) * z; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of Q) { const x = co * q.x - si * q.y, y = si * q.x + co * q.y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } let b = null; for (let X = bx[0] - x1 + 40; X < bx[1] - x0 - 40; X += 14) for (let Y = by[0] - y1 + 40; Y < by[1] - y0 - 40; Y += 14) { const s = score(r, z, X, Y, 5); if (!b || s > b.s) b = { s, r, z, X, Y }; } if (b) cand.push(b); }
  cand.sort((a, b) => b.s - a.s); for (const c of cand.slice(0, 14)) { let b = { ...c, s: score(c.r, c.z, c.X, c.Y, 1) }; for (const k of [1, .5, .25]) for (let go = 0; go < 3; go++) { let m = b; for (const dr of [-.05, 0, .05]) for (const dz of [-.05, 0, .05]) for (const dx of [-8, 0, 8]) for (const dy of [-8, 0, 8]) { const t = { r: b.r + dr * k, z: b.z * (1 + dz * k), X: b.X + dx * k, Y: b.Y + dy * k }; t.s = score(t.r, t.z, t.X, t.Y, 1); if (t.s > m.s) m = t; } if (m === b) break; b = m; }
    const co = Math.cos(b.r), si = Math.sin(b.r), T = [co, -si, 0, si, co, 0, 0, 0, 1], R = mul(base.R, [T[0], T[3], T[6], T[1], T[4], T[7], T[2], T[5], T[8]]); out.push({ s: b.s, cam: { R, C: [b.X, b.Y, h * b.z + ZC], f, k: 0, D: FOAM * b.z } }); }
  return out;
}

/* every barrier point goes to the drawn barrier next to it, and the camera moves until they lie on each other. Points further off count less and less */
function refine(cam, P, asp, Wl, o, rounds) {
  let c = cam, prev = null; const f0 = o.f; for (let it = 0; it < rounds; it++) {
    const T = Math.max(7, 30 * .78 ** it), M = pairs(c, P, asp, Wl, o.F, T * 1.6); if (M.length < 25) return null; const n = 9, A = [...Array(n)].map(() => new Float64Array(n)), b = new Float64Array(n); const res = (k, m) => { const l = look(k, m.w[0], m.w[1], m.w[2]); if (!l) return null; const x = m.p.u - .5, y = (m.p.v - .5) / asp; return [(x - l.q[0]) * l.nx + (y - l.q[1]) * l.ny, l.w - m.p.w, l.w / k.D]; };
    for (const m of M) { const r0 = res(c, m); if (!r0) continue; const cm = r0[0] / r0[2], wt = m.k / (1 + (cm / T) ** 2) ** 2, s1 = 3 * r0[2] + .0008, s2 = .16 * m.p.w + .0015, J = []; for (let j = 0; j < n; j++) { const p = Array(n).fill(0); p[j] = 1e-4; const r = res(nudge(c, p), m); if (!r) { J.length = 0; break; } J.push([(r[0] - r0[0]) / 1e-4, (r[1] - r0[1]) / 1e-4]); } if (!J.length) continue; for (const [q, s, g] of [[0, s1, wt], [1, s2, wt * .3]]) for (let i = 0; i < n; i++) { const e = J[i][q] / s / s * g; b[i] -= e * r0[q]; for (let j = 0; j < n; j++) A[i][j] += e * J[j][q]; } }
    /* what is known beforehand: a normal phone lens, hardly bulging, barriers about that thick */
    const know = [[6, Math.log(c.f / f0), .05], [7, c.k, .02], [8, Math.log(c.D / FOAM), .1]], k0 = M.length * .15; for (const [i, v, s] of know) { A[i][i] += k0 / s / s; b[i] -= k0 * v / s / s; } for (let i = 0; i < 6; i++) A[i][i] *= 1.0005, A[i][i] += 1e-6;
    const d = solve(A.map(r => [...r]), [...b]); if (!d) return null; const big = Math.max(...d.slice(0, 3).map(Math.abs), ...d.slice(3, 6).map(v => Math.abs(v) / 2)), g = Math.min(1, .25 / big); c = nudge(c, d.map(v => v * g)); if (c.C[2] < 40 || c.C[2] > 450) return null; if (it > 8 && big < 2e-4) break;
  } return c;
}
function pairs(c, P, asp, Wl, F, T) { const M = []; for (const q of lay(c, P, asp)) { const i = F.n(F.at(q.x, q.y, q.a)); if (i < 0) continue; const w = Wl[i], ca = Math.cos(w[2]), sa = Math.sin(w[2]), d = -(q.x - w[0]) * sa + (q.y - w[1]) * ca, al = (q.x - w[0]) * ca + (q.y - w[1]) * sa; if (Math.abs(al) > 7 || Math.abs(d) > T) continue; M.push({ p: q.p, w: [w[0] + ca * al, w[1] + sa * al, w[2]], d, i, k: 1, q }); } const n = new Map(); for (const m of M) n.set(m.i, (n.get(m.i) || 0) + 1); for (const m of M) m.k = 1 / n.get(m.i); return M; }
/* how well it all fits: share = the part of the drawn barriers in view that a real one lies on, told = the part of what looks like barriers on the track that is drawn, off = how far (cm) */
function judge(c, P, asp, Wl, F) {
  const M = pairs(c, P, asp, Wl, F, 14), hit = new Map(), on = new Set(M.map(m => m.p)); for (const m of M) (hit.get(m.i) || hit.set(m.i, []).get(m.i)).push(m); let view = 0, ok = 0; const off = [];
  Wl.forEach((w, i) => { const q = project(c, w[0], w[1], ZC); if (!q || Math.abs(q[0]) > .47 || Math.abs(q[1]) > .47 / asp || q[2] > 650) return; const g = q[2] < 150 ? 1 : 150 / q[2]; view += g; const L = hit.get(i) || hit.get(i - 1) || hit.get(i + 1); if (L) { ok += g; off.push(median(L.map(m => Math.abs(m.d)))); } });
  const xs = Wl.map(w => w[0]), ys = Wl.map(w => w[1]), x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8; let all = 0, told = 0; for (const q of lay(c, P, asp)) { if (q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1) continue; const l = look(c, q.x, q.y, q.a); if (!l || Math.abs(q.p.w / l.w - 1) > .3) continue; all += q.p.w; if (on.has(q.p)) told += q.p.w; }
  const share = view ? ok / view : 0, t = all ? told / all : 0; return { share, told: t, view, off: median(off), M, score: Math.min(ok, 120) ** .5 * share * t };
}

/* a drawing is never exactly the real track. What is left after the camera is right is a smooth shift in cm: worked out on a grid of 40 cm, from how far the real barriers lie
   beside the drawn ones, nearer and nearer. Returns (x, y) -> [dx, dy]: real place + shift = place on the drawing */
function shift(c, P, asp, Wl, F) {
  const G = 40, L = lay(c, P, asp), xs = Wl.map(w => w[0]), ys = Wl.map(w => w[1]), x0 = Math.min(...xs) - 60, y0 = Math.min(...ys) - 60, w = Math.ceil((Math.max(...xs) + 60 - x0) / G) + 1, h = Math.ceil((Math.max(...ys) + 60 - y0) / G) + 1, N = w * h; let V = new Float64Array(N * 2), M = [];
  const cell = (x, y) => { const u = clamp((x - x0) / G, 0, w - 1.001), v = clamp((y - y0) / G, 0, h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * w + i; return [[o, (1 - a) * (1 - b)], [o + 1, a * (1 - b)], [o + w, (1 - a) * b], [o + w + 1, a * b]]; }, at = (x, y) => { let a = 0, b = 0; for (const [o, k] of cell(x, y)) { a += V[o] * k; b += V[N + o] * k; } return [a, b]; };
  for (const [T, stiff] of [[26, 14], [24, 7], [20, 3], [16, 1.5], [13, .8], [10, .5], [8, .35]]) {
    M = []; const cnt = new Map(); for (const q of L) { const s = at(q.x, q.y), x = q.x + s[0], y = q.y + s[1], i = F.n(F.at(x, y, q.a)); if (i < 0) continue; const W = Wl[i], ca = Math.cos(W[2]), sa = Math.sin(W[2]), d = -(x - W[0]) * sa + (y - W[1]) * ca; if (Math.abs((x - W[0]) * ca + (y - W[1]) * sa) > 6 || Math.abs(d) > T) continue; const l = look(c, q.x, q.y, q.a); if (!l || Math.abs(q.p.w / l.w - 1) > .35) continue; M.push({ q, i, n: [-sa, ca], d: d + sa * s[0] - ca * s[1], r: d }); cnt.set(i, (cnt.get(i) || 0) + 1); }
    if (M.length < 20) return null; const n = N * 2, A = [...Array(n)].map(() => new Float64Array(n)), b = new Float64Array(n); for (const m of M) { const k = cell(m.q.x, m.q.y), g = 1 / cnt.get(m.i) / (1 + (m.r / T * 1.5) ** 2) ** 2, J = [...k.map(([o, z]) => [o, z * m.n[0]]), ...k.map(([o, z]) => [N + o, z * m.n[1]])]; for (const [i, p] of J) { b[i] -= g * p * m.d; for (const [j, q] of J) A[i][j] += g * p * q; } }
    for (const o of [0, N]) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = o + j * w + i; A[p][p] += .02; for (const q of [i < w - 1 ? p + 1 : -1, j < h - 1 ? p + w : -1]) if (q >= 0) { A[p][p] += stiff; A[q][q] += stiff; A[p][q] -= stiff; A[q][p] -= stiff; } }
    const r = solve(A, b); if (!r) return null; V = r;
  }
  return { at, M };
}
/* matching spots for the map: the foot of real barriers in the picture (0 to 1), and their place on the drawing. Spread out as far as they go */
function spots(c, sh, asp, n) {
  const A = []; const by = new Map(); for (const m of sh.M) (by.get(m.i) || by.set(m.i, []).get(m.i)).push(m); for (const L of by.values()) { const x = median(L.map(m => m.q.x)), y = median(L.map(m => m.q.y)), p = project(c, x, y, 0), s = sh.at(x, y); if (!p) continue; const u = p[0] + .5, v = p[1] * asp + .5; if (u < .01 || u > .99 || v < .01 || v > .99) continue; A.push([u, v, x + s[0], y + s[1]]); }
  if (!A.length) return A; const out = [A.reduce((a, p) => p[0] + p[1] < a[0] + a[1] ? p : a)], d = A.map(p => hyp(p[2] - out[0][2], p[3] - out[0][3])); while (out.length < n) { let b = 0; d.forEach((v, i) => { if (v > d[b]) b = i; }); if (d[b] < 14) break; out.push(A[b]); A.forEach((p, i) => { d[i] = Math.min(d[i], hyp(p[2] - A[b][2], p[3] - A[b][3])); }); } return out.map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, Math.round(p[2] * 10) / 10, Math.round(p[3] * 10) / 10]);
}

/* a camera from spots that were matched before: the search then starts there too */
function fromSpots(L, asp, f) {
  if (!Array.isArray(L) || L.length < 4) return null; const A = [...Array(8)].map(() => new Float64Array(8)), b = new Float64Array(8); for (const [u, v, x, y] of L) { const X = x / 100, Y = y / 100, p = (u - .5) / f, q = (v - .5) / asp / f; for (const [r, t] of [[[X, Y, 1, 0, 0, 0, -p * X, -p * Y], p], [[0, 0, 0, X, Y, 1, -q * X, -q * Y], q]]) for (let i = 0; i < 8; i++) { b[i] += r[i] * t; for (let j = 0; j < 8; j++) A[i][j] += r[i] * r[j]; } }
  const h = solve(A, b); if (!h || h.some(v => !Number.isFinite(v))) return null; const c = [[h[0], h[3], h[6]], [h[1], h[4], h[7]], [h[2], h[5], 1]], m = (hyp(...c[0]) + hyp(...c[1])) / 2, sg = L.reduce((a, p) => a + h[6] * p[2] / 100 + h[7] * p[3] / 100 + 1, 0) < 0 ? -1 : 1, [a, d, t] = c.map(q => q.map(v => v / m * sg)), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], one = v => { const l = hyp(...v) || 1; return v.map(x => x / l); };
  const r1 = one(a), k = dot(r1, d), r2 = one(d.map((v, i) => v - k * r1[i])), r3 = [r1[2] * r2[1] - r1[1] * r2[2], r1[0] * r2[2] - r1[2] * r2[0], r1[1] * r2[0] - r1[0] * r2[1]], C = [r1, r2, r3].map(r => -dot(r, t) * 100); if (C[2] < 30 || C[2] > 500) return null;
  return { R: [r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]], C, f, k: 0, D: FOAM };
}

/* the whole job. src: RGBA pixels, S: the drawn track as points [x, y, width], o: { bars, closed, f (lens), near: matching spots that were about right } */
function find(src, W, H, S, o = {}) {
  const t0 = Date.now(), { P, asp } = o.tubes || tubes(src, W, H), f = o.f || .68, Wl = walls(S, o.bars, o.closed !== false); if (P.length < 40) return { ok: false, why: 'none', P }; if (Wl.length < 30) return { ok: false, why: 'drawing', P }; const q = { f, F: field(Wl, 4, 45) }; let C = [];
  for (const s of slopes(P, asp, 5)) { const near = P.filter(p => { const w = s.a * (p.u - .5) + s.b * (p.v - .5) / asp + s.c; return w > 0 && Math.abs(p.w / w - 1) < .25; }); C.push(...place(near, asp, Wl, s, f, q)); } C.sort((a, b) => b.s - a.s);
  const st = Math.max(1, Math.floor(P.length / 900)), few = P.filter((_, i) => i % st === 0); let R = []; const was = fromSpots(o.near, asp, f); C = C.slice(0, 30); if (was) C.unshift({ cam: was }); for (const c of C) { const k = refine(c.cam, few, asp, Wl, q, 12); if (k) R.push({ cam: k, ...judge(k, few, asp, Wl, q.F) }); } R.sort((a, b) => b.score - a.score); if (!R.length) return { ok: false, why: 'lost', P };
  const best = R[0], k = refine(best.cam, few, asp, Wl, q, 26) || best.cam, j = judge(k, P, asp, Wl, q.F), sh = shift(k, P, asp, Wl, q.F), next = R.find(r => hyp(r.cam.C[0] - best.cam.C[0], r.cam.C[1] - best.cam.C[1]) > 40);
  return { ok: !!sh && j.share > .72 && j.told > .72 && j.view > 25, cam: k, share: j.share, told: j.told, all: R, view: j.view, off: j.off, M: j.M, sh, spots: sh ? spots(k, sh, asp, 30) : [], next: next ? next.score / best.score : 0, P, asp, Wl, ms: Date.now() - t0 };
}
const api = { tubes, shrink, tones, slopes, walls, field, project, ground, look, refine, judge, find, fromSpots, FOAM, ZC }; root.TrackMatch = api; if (typeof module === 'object') module.exports = api;
/* in a worker, so the screen goes on while it looks (a few seconds) */
if (typeof importScripts === 'function') root.onmessage = e => { const { id, d, W, H, S, o } = e.data; let r; try { r = find(new Uint8ClampedArray(d), W, H, S, o); } catch (x) { r = { ok: false, why: 'lost' }; } root.postMessage({ id, ok: r.ok, why: r.why || '', spots: r.spots || [], share: r.share || 0, told: r.told || 0, left: r.sh ? median(r.sh.M.map(m => Math.abs(m.r))) : null, high: r.cam ? r.cam.C[2] : 0, most: r.sh ? Math.max(0, ...(r.spots || []).map(p => hyp(...r.sh.at(p[2], p[3])))) : 0, seen: (r.P || []).filter((_, i) => i % 3 === 0).map(p => [p.u, p.v]) }); };
})(typeof window === 'object' ? window : globalThis);
