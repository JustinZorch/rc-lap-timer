/* Whole-track tracking: two phones up high see the whole track together, and every car is followed on one map.
   Eye      one camera: knows where each pixel lies on the floor (from matching spots tapped in the picture and on the track map),
            learns the empty track and finds the cars by their colour, compared with the floor right behind them.
   Tracker  joins the sightings of both cameras into one position per car and reports line crossings and pit stops.
   Demo     an invented room with two pretend cameras; their pictures go through exactly the same Eye and Tracker.
   The page gives a set of functions (H) and gets back an object that runs the test screen, the set-up, the demo and the race. */
(() => {
'use strict';
if (typeof window === 'undefined') self.window = self; // this file also runs as its own worker, see the end
const canvas = () => typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hyp = Math.hypot, now = () => performance.now();
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
const CAR_L = 12, CAR_W = 5, CAR_Z = 1.8, AREA = 55, ALIKE = 50, ONE = [6 ** 2, 2.5 ** 2]; // a 1:43 car in cm; the middle of what a camera sees of it is about 1.8 cm above the floor
const FAR = 1.6, SHADOW = [0, 0, -.13], LEARN = 40, ZONES = 12, MINI = 12;

/* ---------- geometry ---------- */
/* best fit of (u,v) -> (x,y) over 4 or more pairs [u,v,x,y]; null when the spots are (nearly) on one line */
function homog(P) {
  if (!P || P.length < 4) return null; const N = P.length, X0 = P.reduce((m, p) => m + p[2], 0) / N, Y0 = P.reduce((m, p) => m + p[3], 0) / N, S = Math.max(1, ...P.map(p => Math.max(Math.abs(p[2] - X0), Math.abs(p[3] - Y0))));
  const Q = P.map(p => [p[0] - .5, p[1] - .5, (p[2] - X0) / S, (p[3] - Y0) / S]), sum = () => Array.from({ length: 8 }, () => new Float64Array(9)), solve = M => {
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-10) return null; [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 9; j++) M[r][j] -= k * M[c][j]; }
    }
    const g = M.map((r, i) => r[8] / r[i]); return g.every(Number.isFinite) ? g : null;
  };
  const M = sum(); for (const [u, v, x, y] of Q) for (const r of [[u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]]) for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) M[i][j] += r[i] * r[j];
  let g = solve(M); if (!g) return null;
  /* that sum is quick but leans to one side as soon as the spots are a cm or 2 off: a phone looking far along the track came out metres from where it hangs. From there on the real distances
     are made small: how far each spot ends up from its place, in units of how well it can be known there (far away a tiny bit of picture is many cm) */
  if (N > 4) {
    const look = g => { let e = 0; const L = Q.map(([u, v, x, y]) => { const w = g[6] * u + g[7] * v + 1, X = (g[0] * u + g[1] * v + g[2]) / w, Y = (g[3] * u + g[4] * v + g[5]) / w, a = hyp(g[0] - X * g[6], g[3] - Y * g[6], g[1] - X * g[7], g[4] - Y * g[7]) / w * .0015, k = 1 / (1.5 / S * (1.5 / S) + a * a); e += w > .02 ? k * ((x - X) ** 2 + (y - Y) ** 2) : 1e9; return [u, v, w, X, Y, x - X, y - Y, k]; }); return { L, e: e + L.reduce((m, q) => m - 2 * Math.log(q[7]), 0) }; };
    let A = look(g), m = 1e-3; for (let n = 0; n < 25 && m < 1e6; n++) {
      const M = sum(); for (const [u, v, w, X, Y, a, b, k] of A.L) for (const r of [[u, v, 1, 0, 0, 0, -u * X, -v * X, a * w], [0, 0, 0, u, v, 1, -u * Y, -v * Y, b * w]]) for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) M[i][j] += k * r[i] * r[j] / w / w;
      for (let i = 0; i < 8; i++) M[i][i] *= 1 + m; const d = solve(M); if (!d) break; const h = g.map((v, i) => v + d[i]), B = look(h); if (B.e < A.e) { const end = A.e - B.e < 1e-6 * Math.abs(A.e); g = h; A = B; m /= 5; if (end) break; } else m *= 8;
    }
  }
  const z = 1 - g[6] / 2 - g[7] / 2, a = [g[0] * S + X0 * g[6], g[1] * S + X0 * g[7], g[2] * S + X0, g[3] * S + Y0 * g[6], g[4] * S + Y0 * g[7], g[5] * S + Y0], h = [a[0], a[1], a[2] - a[0] / 2 - a[1] / 2, a[3], a[4], a[5] - a[3] / 2 - a[4] / 2, g[6], g[7], z];
  return Math.abs(z) > 1e-9 ? h.map(v => v / z) : h;
}
/* what one flat view can't explain (the drawing is a bit off, the lens bends) is added on top of it: a smooth shift in cm that brings every tapped spot
   to its place on the map and fades out away from it. From 6 spots; returns (x, y) -> [dx, dy], looked up in a grid of 4 cm */
const BEND = 6, REACH = 55, MAXP = 40;
function bend(h, P, G) {
  if (!h || P.length < BEND) return null; const Q = P.map(p => { const q = apply(h, p[0], p[1]); return [q[0], q[1], p[2] - q[0], p[3] - q[1]]; }), n = Q.length, k = (a, x, y) => Math.exp(-((a[0] - x) ** 2 + (a[1] - y) ** 2) / (2 * REACH * REACH));
  const M = Q.map((a, i) => [...Q.map((b, j) => k(b, a[0], a[1]) + (i === j ? .1 : 0)), a[2], a[3]]); // the .1 keeps a slightly wrong tap from pulling hard
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j < n + 2; j++) M[r][j] -= f * M[c][j]; } }
  const A = M.map((r, i) => [r[n] / r[i], r[n + 1] / r[i]]), top = Math.max(...Q.map(q => hyp(q[2], q[3]))) * 1.2, xs = [...G.S.map(s => s[0]), ...P.map(p => p[2])], ys = [...G.S.map(s => s[1]), ...P.map(p => p[3])], C = 4, x0 = Math.min(...xs) - 60, y0 = Math.min(...ys) - 60, w = Math.ceil((Math.max(...xs) + 60 - x0) / C) + 1, hh = Math.ceil((Math.max(...ys) + 60 - y0) / C) + 1, D = new Float32Array(w * hh * 2);
  for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) { let a = 0, b = 0; for (let m = 0; m < n; m++) { const z = k(Q[m], x0 + i * C, y0 + j * C); a += A[m][0] * z; b += A[m][1] * z; } const l = hyp(a, b), f = l > top ? top / l : 1; D[(j * w + i) * 2] = a * f; D[(j * w + i) * 2 + 1] = b * f; }
  return (x, y) => { const u = clamp((x - x0) / C, 0, w - 1.001), v = clamp((y - y0) / C, 0, hh - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = (j * w + i) * 2, g = c => (D[o + c] * (1 - a) + D[o + 2 + c] * a) * (1 - b) + (D[o + 2 * w + c] * (1 - a) + D[o + 2 * w + 2 + c] * a) * b; return [g(0), g(1)]; };
}
const apply = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, w]; };
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; if (Math.abs(D) < 1e-15) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
}
/* where the camera hangs [x, y, height in cm], worked out from how the picture is distorted; null when it can't be told */
function camPos(h, asp) {
  const g = inv3(h); if (!g) return null; const W = 1, Hh = 1 / asp;
  const G = [0, 1, 2].map(j => [(g[j] - .5 * g[6 + j]) * W, (g[3 + j] - .5 * g[6 + j]) * Hh, g[6 + j]]); let best = null;
  const wide = .714 * Math.max(1, 1 / asp); for (let f = wide * .63; f < wide * 3.4; f *= 1.03) { // upright pictures are narrower, zoom makes the lens longer
    const B = G.map(c => [c[0] / f, c[1] / f, c[2]]), n1 = hyp(...B[0]), n2 = hyp(...B[1]), dot = (B[0][0] * B[1][0] + B[0][1] * B[1][1] + B[0][2] * B[1][2]) / n1 / n2, e = dot * dot + Math.log(n1 / n2) ** 2 + .02 * Math.log(f / wide) ** 2;
    if (!best || e < best.e) best = { e, f, B, n: (n1 + n2) / 2 };
  }
  if (!best) return null; // the shape of the picture is not known for a moment
  const [r1, r2, t] = best.B.map(c => c.map(v => v / best.n)), r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]], d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = Math.abs(d(r3, t)); return z > 40 && z < 500 ? Object.assign([-d(r1, t), -d(r2, t), z], { f: best.f }) : null;
}
/* A phone that got a knock mostly points somewhere else: then its whole picture moves in one way that only depends on how far it turned, not on what is in it. q = [turned sideways, up or down,
   round (radians), zoomed (share)], f = its lens, asp = the shape of its picture. to = where something seen at (u, v) is seen now, from = the other way round */
function knock(q, f, asp) {
  const [a, b, c, z] = q, H = 1 / asp, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c), g = f * (1 + z);
  const R = [cc * ca + sc * sb * sa, sc * cb, -cc * sa + sc * sb * ca, -sc * ca + cc * sb * sa, cc * cb, sc * sa + cc * sb * ca, cb * sa, -sb, cb * ca];
  return { to(u, v) { const x = u - .5, y = (v - .5) * H, w = R[6] * x + R[7] * y + R[8] * f; return [.5 + g * (R[0] * x + R[1] * y + R[2] * f) / w, .5 + g * (R[3] * x + R[4] * y + R[5] * f) / w / H]; },
    from(u, v) { const x = u - .5, y = (v - .5) * H, w = R[2] * x + R[5] * y + R[8] * g; return [.5 + f * (R[0] * x + R[3] * y + R[6] * g) / w, .5 + f * (R[1] * x + R[4] * y + R[7] * g) / w / H]; } };
}
/* the knock that fits best: res(q) gives how far everything is off, in units of what is normal. Outliers count less */
function fitKnock(res, q) {
  q = [...q]; for (let n = 0; n < 15; n++) {
    const r = res(q), w = r.map(v => 1 / (1 + v * v / 6)), J = q.map((v, i) => { const p = [...q]; p[i] += 1e-5; return res(p).map((o, j) => (o - r[j]) / 1e-5); }), M = q.map((_, i) => [...q.map((_, j) => J[i].reduce((m, o, k) => m + o * J[j][k] * w[k], i === j ? 1e-6 : 0)), -J[i].reduce((m, o, k) => m + o * r[k] * w[k], 0)]);
    for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) if (i !== c) { const g = M[i][c] / M[c][c]; for (let j = c; j < 5; j++) M[i][j] -= g * M[c][j]; }
    const d = M.map((m, i) => m[4] / m[i]); if (!d.every(Number.isFinite)) return null; q = q.map((v, i) => clamp(v + clamp(d[i], -.1, .1), -.35, .35)); if (hyp(...d) < 1e-6) break;
  } return q;
}
/* one knock after the other, as one */
const chain = (f, asp, ...F) => fitKnock(q => { const K = knock(q, f, asp); return [.1, .5, .9].flatMap(u => [.1, .5, .9].flatMap(v => { let a = [u, v]; for (const o of F) a = o(...a); const b = K.to(u, v); return [(b[0] - a[0]) / .001, (b[1] - a[1]) / .001]; })); }, [0, 0, 0, 0]);
/* the slow part of keeping two phones in line. It runs in a worker: on the page it held everything up for half a second or more, also a car that the computer was driving. m = { look: [[still, live] or null], or cams, both, own, D, S, dir } */
function lineWork(m) {
  if (m.look) return m.look.map(p => { try { const g = p && new Ghost(p[0]).look(p[1]); return g ? { ok: g.ok, n: g.a.length, dx: median(g.a.map(q => q.dx)), dy: median(g.a.map(q => q.dy)) } : null; } catch (e) { return null; } });
  const G = layout(m.D, () => m.S, m.dir), cams = m.cams.map(c => { let seen = null; if (c.still) try { seen = new Ghost(c.still).knocked(c.live, c.f); if (seen && c.was) seen = chain(c.f, c.asp, knock(c.was, c.f, c.asp).from, knock(seen, c.f, c.asp).to); } catch (e) {} return { ...c, seen }; });
  const lane = (x, y) => { let b = 1e9, w = 0; for (const q of G.S) { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < b) { b = d; w = q[2]; } } if (Math.sqrt(b) < w / 2 + 3) return true; const q = G.pit && G.pit.proj(x, y); return !!q && q.d < G.pit.hw + 3; };
  const R = lineUp(cams, m.both, m.own, lane, G); return R && { Q: R.Q, cm: R.cm, was: R.was.cm };
}
/* Two phones that no longer agree: which of them got a knock, and which? cams = per phone { pts, asp, f, seen: the knock the old still shows or null }, both = [[u0, v0, u1, v1]] where they saw one car at the
   same moment, own = per phone [[u, v]] of the driving car, lane(x, y) = is that on the drawn track. A knock only counts when afterwards both phones put the car in the same place AND on the track. */
function lineUp(cams, both, own, lane, G) {
  if (both.length < 30) return null; const eye = cams.map(c => { const h = homog(c.pts), p = h && camPos(h, c.asp); return p && { ...c, h, p, f: p.f, bend: G && c.pts.length >= BEND ? bend(h, c.pts, G) : null }; }); if (!eye[0] || !eye[1]) return null;
  const at = (k, K, u, v) => { const e = eye[k], a = K ? K.from(u, v) : [u, v], g = apply(e.h, ...a), z = CAR_Z / e.p[2]; if (e.bend) { const m = e.bend(g[0], g[1]); g[0] += m[0]; g[1] += m[1]; } return [g[0] + (e.p[0] - g[0]) * z, g[1] + (e.p[1] - g[1]) * z]; };
  const judge = Q => { const K = Q.map((q, k) => q && knock(q, eye[k].f, eye[k].asp)), e = both.map(b => { const p = at(0, K[0], b[0], b[1]), q = at(1, K[1], b[2], b[3]); return hyp(p[0] - q[0], p[1] - q[1]); }).sort((a, b) => a - b), on = own.map((L, k) => L.length < 20 ? 1 : L.filter(p => lane(...at(k, K[k], ...p))).length / L.length); return { Q, cm: e[e.length >> 1], far: e[Math.floor(e.length * .9)], on: Math.min(...on) }; };
  const was = judge([null, null]), C = [], few = both.filter((_, i) => i % Math.ceil(both.length / 60) === 0), cars = (k, q0, sg, oth) => { const e = eye[k], K1 = oth && knock(oth, eye[1 - k].f, eye[1 - k].asp), T = few.map(b => at(1 - k, K1, ...(k ? b.slice(0, 2) : b.slice(2)))); return fitKnock(q => { const K = knock(q, e.f, e.asp), o = []; few.forEach((b, i) => { const p = at(k, K, ...(k ? b.slice(2) : b.slice(0, 2))); o.push((p[0] - T[i][0]) / 3, (p[1] - T[i][1]) / 3); }); return [...o, ...q.map((v, i) => (v - q0[i]) / sg)]; }, q0); };
  const S = cams.map(c => c.seen); for (const k of [0, 1]) if (S[k]) { const q = cars(k, S[k], .006), Q = [null, null]; Q[k] = q; if (q) C.push({ ...judge(Q), still: true }); } if (S[0] && S[1]) { const q = cars(1, S[1], .006, S[0]); if (q) C.push({ ...judge([S[0], q]), still: true }); }
  const good = c => c.cm < 4 && c.far < 10 && c.cm < was.cm * .4 && c.on > .93, two = c => c.Q[0] && c.Q[1] ? 1 : 0, A = C.filter(good).sort((a, b) => two(a) - two(b) || a.cm - b.cm)[0]; if (A) return { ...A, was };
  /* no still to go by: only the cars. Then it must be clear from the drawn track which phone it was */
  const B = [0, 1].map(k => { const q = cars(k, [0, 0, 0, 0], .05), Q = [null, null]; Q[k] = q; return q ? judge(Q) : null; }), ok = B.map(b => !!b && good(b)), i = ok[0] && ok[1] ? (B[0].on - B[1].on > .05 ? 0 : B[1].on - B[0].on > .05 ? 1 : -1) : ok[0] ? 0 : ok[1] ? 1 : -1;
  return i < 0 ? null : { ...B[i], still: false, was };
}

/* the track as a chain of points with its finish line, sector lines and pit lane, all in cm on the map */
function layout(D, samples, dir) {
  const S = samples(D), n = S.length, cum = [0], closed = D.closed !== false; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + hyp(S[i % n][0] - S[i - 1][0], S[i % n][1] - S[i - 1][1]));
  const L = closed ? cum[n] : cum[n - 1];
  const at = f => { const s = ((f % 1) + 1) % 1 * L; let i = 0, j = n; while (j - i > 1) { const m = (i + j) >> 1; if (cum[m] <= s) i = m; else j = m; } const a = S[i], b = S[(i + 1) % n], k = (s - cum[i]) / (cum[i + 1] - cum[i] || 1), l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, ux: (b[0] - a[0]) / l * dir, uy: (b[1] - a[1]) / l * dir, w: a[2] }; };
  const free = !!(D.mt && D.mt.open), wide = !!(D.mt && D.mt.wide), pit = pitLane(D.mt && D.mt.pit), lines = []; // free: driving on the open floor, without a real track
  const own = D.mt && D.mt.ln || {}, more = D.mt && Array.isArray(D.mt.ms) ? D.mt.ms.filter(Number.isFinite).slice(0, MINI) : [];
  for (const [k, f] of [['fin', D.sf || 0], ['s1', D.sec], ['s2', D.sec2], ...more.map((f, i) => ['m' + i, f])]) {
    /* a line may have its own length to both sides and its own angle: ln[k] = [cm to the left, cm to the right, turned (radians)] */
    if (f == null) continue; const p = at(f), o = Array.isArray(own[k]) && own[k].length === 3 && own[k].every(Number.isFinite) ? own[k] : null, c = Math.cos(o ? o[2] : 0), z = Math.sin(o ? o[2] : 0), a = o ? clamp(o[0], 4, 300) : p.w / 2, b = o ? clamp(o[1], 4, 300) : p.w / 2, over = free && !o ? 40 : wide && !o ? 15 : 5;
    const l = { k, f, x: p.x, y: p.y, ux: p.ux * c - p.uy * z, uy: p.ux * z + p.uy * c, a, b, hi: a + over, lo: b + over, pit: false }; l.A = [l.x - l.uy * a, l.y + l.ux * a]; l.B = [l.x + l.uy * b, l.y - l.ux * b];
    if (pit) for (const [p0, p1] of pit.segs) { const a = side(l, ...p0), b = side(l, ...p1); if (a.s < 0 && b.s >= 0 && Math.abs(a.d + (b.d - a.d) * a.s / (a.s - b.s)) < 90) l.pit = true; }
    lines.push(l);
  }
  /* the part of the track a spot belongs to: 0 to ZONES - 1 in driving order */
  const zone = (x, y) => { let b = 0, m = 1e9; for (let i = 0; i < n; i++) { const d = (S[i][0] - x) ** 2 + (S[i][1] - y) ** 2; if (d < m) { m = d; b = i; } } const z = Math.floor(b / n * ZONES); return dir < 0 ? ZONES - 1 - z : z; };
  /* the place along the track (0 to 1) closest to a spot */
  const frac = (x, y) => { let f = 0, m = 1e9; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = S[i], b = S[(i + 1) % n], l = cum[i + 1] - cum[i] || 1, k = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l / l, 0, 1), d = hyp(a[0] + (b[0] - a[0]) * k - x, a[1] + (b[1] - a[1]) * k - y); if (d < m) { m = d; f = (cum[i] + l * k) / L; } } return f % 1; };
  /* the lines in driving order from the finish: small sectors run from each one to the next */
  const from = l => (((l.f - (D.sf || 0)) * dir) % 1 + 1) % 1, order = more.length ? [...lines].sort((a, b) => (a.k === 'fin' ? -1 : from(a)) - (b.k === 'fin' ? -1 : from(b))).map(l => l.k) : [];
  /* does a line reach into another part of the track? Then cars driving there would count too */
  for (const l of lines) l.other = [[l.A, l.a], [l.B, l.b]].some(([e, w]) => { for (let q = 4; q <= w; q += 4) { const x = l.x + (e[0] - l.x) * q / w, y = l.y + (e[1] - l.y) * q / w, g = frac(x, y), d = Math.abs(g - l.f) % 1, p = at(g); if (Math.min(d, 1 - d) * L > 40 + 1.5 * q && hyp(p.x - x, p.y - y) < p.w / 2) return true; } return false; });
  /* starting grid: [x, y] per spot, pointing the way the track goes there */
  const grid = (D.mt && Array.isArray(D.mt.grid) ? D.mt.grid : []).filter(g => Array.isArray(g) && g.length === 2 && g.every(Number.isFinite)).slice(0, 6).map(g => { const p = at(frac(...g)); return { x: g[0], y: g[1], a: Math.atan2(p.uy, p.ux) }; });
  return { D, S, L, at, lines, pit, dir, closed, zone, frac, free, wide, order, grid };
}
const side = (l, x, y) => ({ s: (x - l.x) * l.ux + (y - l.y) * l.uy, d: (y - l.y) * l.ux - (x - l.x) * l.uy });
/* pit lane: the line where cars drive in, 1 to 3 boxes, the line where they drive out. li and lo = [cm to the left, cm to the right, turned (radians)] of those two lines, bx = [length, width] of the boxes, sd = the boxes lie beside each other: each has its own way in and out, and they point from the in line to the out line */
function pitLane(p) {
  if (!p || !p.on || !Array.isArray(p.P) || p.P.length < 3) return null; const P = p.P.map(q => [+q[0], +q[1]]), n = P.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const [bl, bw] = boxSize(p), sd = !!p.sd && n > 3, hw = clamp(Math.max(+p.hw || 9, bw / 2 + 2, sd ? 22 : 0), 5, 25), ways = (sd ? P.slice(1, -1).map(b => [P[0], b, P[n - 1]]) : [P]).map(Q => { const c = [0]; for (let i = 1; i < Q.length; i++) c.push(c[i - 1] + hyp(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); return { Q, c }; });
  const boxes = P.slice(1, -1).map((q, i) => { const a = sd ? P[0] : P[i], b = sd ? P[n - 1] : P[i + 2], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return { x: q[0], y: q[1], ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l, s: sd ? ways[i].c[1] : cum[i + 1] }; });
  const gate = (k, q, a, b, own) => { const l = hyp(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, o = Array.isArray(own) && own.length === 3 && own.every(Number.isFinite) ? own : [hw, hw, 0], c = Math.cos(o[2]), z = Math.sin(o[2]), g = { k, x: q[0], y: q[1], tx: ux, ty: uy, ux: ux * c - uy * z, uy: ux * z + uy * c, a: clamp(o[0], 4, 150), b: clamp(o[1], 4, 150), t: o[2] }; g.A = [g.x - g.uy * g.a, g.y + g.ux * g.a]; g.B = [g.x + g.uy * g.b, g.y - g.ux * g.b]; return g; };
  const gates = [gate('li', P[0], P[0], P[1], p.li), gate('lo', P[n - 1], P[n - 2], P[n - 1], p.lo)];
  const proj = (x, y) => { let best = null; for (const { Q, c } of ways) for (let i = 1, m = Q.length; i < m; i++) { const a = Q[i - 1], b = Q[i], l = c[i] - c[i - 1] || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; let k = (x - a[0]) * ux + (y - a[1]) * uy; if (i > 1) k = Math.max(0, k); if (i < m - 1) k = Math.min(l, k); const d = hyp(x - a[0] - ux * k, y - a[1] - uy * k); if (!best || d < best.d) best = { s: c[i - 1] + k, d }; } return best; };
  return { P, L: Math.max(...ways.map(w => w.c[w.c.length - 1])), hw, boxes, proj, gates, bl, bw, sd, ways: ways.map(w => w.Q), segs: ways.flatMap(({ Q }) => Q.slice(1).map((b, i) => [Q[i], b])) };
}
const BOX = [18, 11], boxSize = p => { const b = p && Array.isArray(p.bx) && p.bx.length === 2 && p.bx.every(Number.isFinite) ? p.bx : BOX; return [clamp(b[0], 14, 60), clamp(b[1], 8, 40)]; };
/* where on line l a car drove from p to q in the driving direction (0 to 1 of the way), or null */
const through = (l, p, q, more = 3) => { const a = side(l, p.x, p.y), b = side(l, q.x, q.y); if (a.s >= 0 || b.s < 0) return null; const u = a.s / (a.s - b.s), at = a.d + (b.d - a.d) * u; return at < l.a + more && at > -l.b - more ? u : null; };

/* the colour a car is remembered by, from all pixels of one blob (car, windows, wheels and a bit of shadow): its paint if it has a clear colour, else its lightest part, or all of it when the car is dark */
/* how strong the colour of a car is there: 1 = as clear as it was learned, half of that is as far as it may be off. Cars of no clear colour (white, black, grey) give 1: they are judged by brightness */
const vivid = (r, f0, f1) => { const l = r[0] * r[0] + r[1] * r[1]; return l < .12 ? 1 : (f0 * r[0] + f1 * r[1]) / l; };
/* the direction of a colour (degrees), or null for a car without a clear colour. Weaker light, a small picture or a fast car mix in some floor: that makes a colour weaker but hardly turns it */
const tint = r => r && r[0] * r[0] + r[1] * r[1] >= .12 ? Math.atan2(r[1], r[0]) * 180 / Math.PI : null, turn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const stands = f => hyp(f[0], f[1], f[2] * 2); // how clearly something stands out from the floor. In a dark video whole patches of floor change a little (up to .2)
function look(F) {
  const vivid = F.filter(f => f[0] * f[0] + f[1] * f[1] > .12).sort((p, q) => q[0] * q[0] + q[1] * q[1] - p[0] * p[0] - p[1] * p[1]);
  const use = vivid.length > .2 * F.length ? vivid.slice(0, Math.max(4, Math.ceil(vivid.length * .6))) : median(F.map(f => f[2])) < -.4 ? F : [...F].sort((p, q) => q[3] - p[3]).slice(0, Math.max(4, Math.round(F.length * .4)));
  return [0, 1, 2].map(k => median(use.map(f => f[k])));
}

/* ---------- one camera ---------- */
const lower = (I, v) => { let a = 0, b = I.length; while (a < b) { const m = (a + b) >> 1; if (I[m] < v) a = m + 1; else b = m; } return a; }; // the first pixel of the list that is at or after v
class Eye {
  constructor() { this.c = document.createElement('canvas'); this.x = this.c.getContext('2d', { willReadFrequently: true }); this.maxW = 1920; this.least = 960; this.most = 24; this.ms = 0; this.pts = null; this.reset(); }
  reset() { this.n = 0; this.sig = ''; this.lampSig = ''; this.ghosts = []; this.flood = 0; this.gain = [1, 1, 1]; }
  /* what this camera has to know: matching spots, and the layout to watch */
  set(pts, G) { this.pts = pts; this.G = G; this.h = homog(pts); this.gsig = JSON.stringify([pts, G.free, !!G.wide, G.S.length, G.L, G.pit && [G.pit.P, G.pit.hw, G.pit.sd], G.S[0], G.S[G.S.length >> 1]]); this.err = this.h ? Math.sqrt(pts.reduce((m, p) => { const q = apply(this.h, p[0], p[1]); return m + (q[0] - p[2]) ** 2 + (q[1] - p[3]) ** 2; }, 0) / pts.length) : null; this.inv = this.h && inv3(this.h); if (this.h) this.sg = Math.sign(pts.reduce((m, p) => m + apply(this.h, p[0], p[1])[2], 0)) || 1; this.bend = bend(this.h, pts, G); this.off = this.h ? pts.map(p => { const q = apply(this.h, p[0], p[1]); return hyp(q[0] - p[2], q[1] - p[3]); }) : []; this.hang(); }
  /* where the phone hangs can only be told with the shape of its picture, which is not known before the first one. With the wrong shape an upright phone seemed much lower, and then every car was put up to 20 cm off */
  hang() { this.pos = this.h && camPos(this.h, this.asp || 16 / 9); }
  /* far: what the phone says when it looks for the cars itself (see Seer); then its learned floor counts */
  get ready() { return !!this.h && (this.far ? this.far.n : this.n) >= LEARN; }
  /* a spot in the picture (0 to 1) -> its place on the map */
  to(u, v) { const q = apply(this.h, u, v); if (this.bend) { const b = this.bend(q[0], q[1]); q[0] += b[0]; q[1] += b[1]; } return q; }
  toPic(x, y) { if (!this.inv) return null; if (this.bend) { let b = this.bend(x, y); b = this.bend(x - b[0], y - b[1]); x -= b[0]; y -= b[1]; } const q = apply(this.inv, x, y); const w = apply(this.h, q[0], q[1])[2]; return w * this.sg > 0 ? q : null; }
  /* which pixels show the track: only those are looked at */
  prep(W, H) {
    this.lampOff(); this.lampSig = ''; const old = this.hold && this.n >= LEARN && this.W === W && this.H === H && this.bg ? { I: this.I, bg: this.bg, nz: this.nz, nc: this.nc } : null; this.hold = false; // hold: only the spots shifted a bit, so the floor it learned stays, or cars standing on the track would be learned as floor
    this.sig = W + 'x' + H + this.gsig; this.W = W; this.H = H; this.n = 0; const { S, pit, free, wide, D } = this.G, h = this.h, C = 2, xs = [...S.map(s => s[0]), ...(free ? [0, D.w] : [])], ys = [...S.map(s => s[1]), ...(free ? [0, D.h] : [])], x0 = Math.min(...xs) - 90, y0 = Math.min(...ys) - 90, gw = Math.ceil((Math.max(...xs) + 90 - x0) / C), gh = Math.ceil((Math.max(...ys) + 90 - y0) / C), g = new Uint8Array(gw * gh);
    const stamp = (x, y, r) => { for (let j = Math.max(0, Math.floor((y - r - y0) / C)); j < Math.min(gh, (y + r - y0) / C); j++) for (let i = Math.max(0, Math.floor((x - r - x0) / C)); i < Math.min(gw, (x + r - x0) / C); i++) if ((x0 + i * C - x) ** 2 + (y0 + j * C - y) ** 2 < r * r) g[j * gw + i] = 1; };
    if (free) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = x0 + i * C, y = y0 + j * C; if (x > -10 && y > -10 && x < D.w + 10 && y < D.h + 10) g[j * gw + i] = 1; }
    for (const s of S) stamp(s[0], s[1], s[2] / 2 + (wide ? 30 : 10)); /* wide: nothing lies on the floor to stop a car, so it runs wide more */ if (pit) for (const [a, b] of pit.segs) { const m = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 4) || 1; for (let k = 0; k <= m; k++) stamp(a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, pit.hw + 7); }
    this.sg = Math.sign(this.pts.reduce((m, p) => m + apply(h, p[0], p[1])[2], 0)) || 1; const I = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = this.to((x + .5) / W, (y + .5) / H); if (q[2] * this.sg <= 0) continue; const i = Math.floor((q[0] - x0) / C), j = Math.floor((q[1] - y0) / C); if (i >= 0 && j >= 0 && i < gw && j < gh && g[j * gw + i]) I.push(y * W + x); }
    this.I = Int32Array.from(I); const N = I.length; this.bg = new Float32Array(N * 3); this.nz = new Float32Array(N); this.nc = new Float32Array(N); this.calm = 0; this.up = null; this.r9 = this.c9 = 0; this.lab = new Int32Array(W * H).fill(-1); this.par = new Int32Array(N); this.pos = camPos(h, W / H); this.ghosts = []; this.in = null;
    if (old) { const at = new Int32Array(W * H).fill(-1), d = this.x.getImageData(0, 0, W, H).data, mid = median(Array.from(old.nz.filter((_, i) => i % 97 === 0))); old.I.forEach((p, i) => at[p] = i); for (let i = 0; i < N; i++) { const j = at[I[i]]; for (let c = 0; c < 3; c++) this.bg[i * 3 + c] = j < 0 ? d[I[i] * 4 + c] : old.bg[j * 3 + c]; this.nz[i] = j < 0 ? mid : old.nz[j]; this.nc[i] = j < 0 ? mid / 2 : old.nc[j]; } this.n = LEARN; }
  }
  /* the area somebody chose in the picture, [[u, v], ...] or null: the floor is learned everywhere, but what changes outside the area doesn't count */
  only(area) { const s = JSON.stringify(area || null); if (s === this.onlyS) return; this.onlyS = s; this.area = area || null; this.in = null; }
  within(F) {
    if (this.muted) { const m = this.mute; F = F.filter(i => !m[i]); }
    const { area: A, I, W, H } = this; if (!A) return F;
    if (!this.in) { const N = I.length, q = this.in = new Uint8Array(N); this.inN = 0; for (let k = 0; k < N; k++) { const u = (I[k] % W + .5) / W, v = (((I[k] / W) | 0) + .5) / H; let c = 0; for (let i = 0, j = A.length - 1; i < A.length; j = i++) if (A[i][1] > v !== A[j][1] > v && u < (A[j][0] - A[i][0]) * (v - A[i][1]) / (A[j][1] - A[i][1]) + A[i][0]) c ^= 1; q[k] = c; this.inN += c; } }
    return F.filter(i => this.in[i]);
  }
  /* ----- pictures of a projector on the floor -----
     To a camera a bright picture looks just like a car, and a car on it has another floor behind it. So the main device tells which pictures there can be and which are lit now:
     { L: [[id, x, y, angle, length, width], ...] in cm, on: { id: 'name of the picture' } }. The floor under each picture is learned once with it (with no car there, that spot
     is not looked at meanwhile) and swapped when it goes on or off. A change shows up in the camera a little later than it is told, or half: how far it is follows from the
     spot itself, so the floor behind a car that takes a pick-up stays right all the time. Pictures called 'live' change all the time (a countdown): nobody looks there */
  beam(o) {
    const L = (o && Array.isArray(o.L) ? o.L : []).filter(b => Array.isArray(b) && b.length === 6 && /^\w{1,8}$/.test(b[0]) && b.slice(1).every(Number.isFinite)).slice(0, 12), s = JSON.stringify(L), on = o && o.on || {}, t = now();
    if (s !== this.lampS) { this.lampOff(); this.lampS = s; this.lampSig = ''; this.lamp = L.length ? new Map(L.map(b => [b[0], { b, I: null, S: {}, cur: '', seq: [['', -1e9]], at: -1e9, ok: true }])) : null; if (this.mute) this.mute.fill(0); this.muted = false; }
    if (this.lamp) for (const [id, q] of this.lamp) { const c = /^\w{1,8}$/.test(on[id] || '') ? on[id] : ''; if (c === q.cur) continue; this.lampKeep(q); if (q.cur && !q.S[q.cur]) { q.until = t + 500; q.seq = []; } /* what was lit in the last second, in order: the camera can still be a few pictures behind */ q.seq = q.seq.filter((e, i, L) => i === L.length - 1 || L[i + 1][1] > t - 900); q.seq.push([c, t]); q.cur = c; q.at = this.lampAt = t; q.ok = false; q.learn = null; }
  }
  /* is a picture on, or was one just now? */
  lit() { if (!this.lamp) return false; if (now() - (this.lampAt || -1e9) < 500) return true; for (const q of this.lamp.values()) if (q.cur) return true; return false; }
  /* what is known by now: 'id:picture', or 'id:*' for a spot this camera doesn't see */
  lampKnown() { const K = []; if (this.lamp && this.lampSig && this.lampSig === this.sig) for (const [id, q] of this.lamp) if (q.I.length < 20) K.push(id + ':*'); else for (const k in q.S) if (k) K.push(id + ':' + k); return K; }
  get learning() { if (this.lamp) for (const q of this.lamp.values()) if (q.cur && q.cur !== 'live' && !q.S[q.cur] && !(q.I && q.I.length < 20)) return true; return false; }
  lampCopy(q) { const { bg, nz } = this, I = q.I, b = new Float32Array(I.length * 3), z = new Float32Array(I.length); for (let k = 0; k < I.length; k++) { const i = I[k]; b[k * 3] = bg[i * 3]; b[k * 3 + 1] = bg[i * 3 + 1]; b[k * 3 + 2] = bg[i * 3 + 2]; z[k] = nz[i]; } return { b, z }; }
  /* the floor followed the light since this picture went on: keep it as it is now */
  lampKeep(q) { if (q.I && this.bg && q.ok && q.S[q.cur]) q.S[q.cur] = this.lampCopy(q); }
  lampPut(q, A, B, a) { const { bg, nz } = this, I = q.I; for (let k = 0; k < I.length; k++) { const i = I[k] * 3, e = k * 3; bg[i] = A.b[e] + (B.b[e] - A.b[e]) * a; bg[i + 1] = A.b[e + 1] + (B.b[e + 1] - A.b[e + 1]) * a; bg[i + 2] = A.b[e + 2] + (B.b[e + 2] - A.b[e + 2]) * a; nz[I[k]] = Math.max(A.z[k], B.z[k]); } }
  lampOff() { if (this.lamp && this.bg && this.lampSig) for (const q of this.lamp.values()) { const o = q.S['']; if (q.I && o && (q.cur || !q.ok)) this.lampPut(q, o, o, 1); } }
  lampHide(q, v) { if (!!q.hid === v) return; q.hid = v; for (const i of q.I) this.mute[i] = v ? 1 : 0; this.muted = [...this.lamp.values()].some(q => q.hid); }
  /* which pixels belong to each picture */
  lampPix() {
    const { I, W, H } = this; this.lampSig = this.sig; this.mute = new Uint8Array(I.length); this.muted = false;
    for (const q of this.lamp.values()) {
      const [, x, y, a, l, w] = q.b, c = Math.cos(a), s = Math.sin(a), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(e => this.toPic(x + c * l / 2 * e[0] - s * w / 2 * e[1], y + s * l / 2 * e[0] + c * w / 2 * e[1])), J = []; q.S = {}; q.hid = false; q.learn = null; q.seq = [[q.cur, -1e9]]; q.ok = !q.cur; q.at = now();
      if (P.every(p => p)) { const X = P.map(p => p[0] * W), Y = P.map(p => p[1] * H), x0 = Math.min(...X) - 2, x1 = Math.max(...X) + 2, y0 = Math.max(0, Math.floor(Math.min(...Y)) - 2), y1 = Math.min(H, Math.max(...Y) + 2); for (let i = lower(I, y0 * W); i < I.length && I[i] < y1 * W; i++) { const u = I[i] % W, v = (I[i] / W) | 0; if (u < x0 || u > x1) continue; const p = this.to((u + .5) / W, (v + .5) / H), dx = p[0] - x, dy = p[1] - y; if (Math.abs(dx * c + dy * s) <= l / 2 && Math.abs(dy * c - dx * s) <= w / 2) J.push(i); } }
      q.I = Int32Array.from(J);
    }
  }
  /* one look at the pictures, before the cars are looked for. R = the pieces of the picture that were read just now, or null for all of it */
  lampLook(d, R, again) {
    if (this.lampSig !== this.sig) this.lampPix(); const { I, W } = this, g = this.gain, t = now(), read = p => { if (!R) return true; const x = p % W, y = (p / W) | 0; return R.some(b => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]); };
    for (const q of this.lamp.values()) {
      const N = q.I.length; if (N < 20) continue; if (!q.S['']) q.S[''] = this.lampCopy(q); if (q.ok && !q.cur) continue; if (q.cur === 'live' || t < q.until) { this.lampHide(q, true); continue; } // a picture nobody knows can still be in the camera's picture for a moment after it went out
      const to = q.S[q.cur];
      if (!to) { // a picture that was never seen here: learn the floor with it
        this.lampHide(q, true); if (R || again || t - q.at < 400) continue; const L = q.learn || (q.learn = { n: 0, b: new Float32Array(N * 3), z: new Float32Array(N) }), k = 1 / (L.n + 1); let bad = 0;
        for (let j = 0; j < N; j++) { const p = I[q.I[j]] * 4, e = j * 3; let s = 0; for (let c = 0; c < 3; c++) { const v = d[p + c] / g[c] - L.b[e + c]; s += Math.abs(v); L.b[e + c] += v * k; } if (L.n) { L.z[j] += s; if (s > 90) bad++; } }
        if (bad > .06 * N) { q.learn = null; continue; } if (++L.n < 12) continue; // something moved there: start again
        for (let j = 0; j < N; j++) { L.z[j] /= L.n - 1; const n = j + 1; if (n < N && q.I[n] === q.I[j] + 1 && I[q.I[n]] === I[q.I[j]] + 1) { const s = .15 * (Math.abs(L.b[n * 3] - L.b[j * 3]) + Math.abs(L.b[n * 3 + 1] - L.b[j * 3 + 1]) + Math.abs(L.b[n * 3 + 2] - L.b[j * 3 + 2])); L.z[j] += s; } } // the edges of a bright picture tremble a little
        q.S[q.cur] = { b: L.b, z: L.z }; q.learn = null; q.ok = true; this.lampPut(q, L, L, 1); this.lampHide(q, false); continue;
      }
      this.lampHide(q, false); const X = [], st = Math.max(1, N / 700 | 0); for (let j = (this.lampN = (this.lampN || 0) + 1) % st; j < N; j += st) if (read(I[q.I[j]])) X.push(j); if (X.length < 25) continue; // not read this time
      /* between which two pictures is it, and how far? The pair that explains the spot best; a car on a part of it doesn't count for much */
      const L = q.ok || q.seq.length < 2 ? [['', 0], [q.cur, q.at]] : q.seq; let best = null;
      for (let i = L.length - 1; i > 0; i--) {
        const A = q.S[L[i - 1][0]], B = q.S[L[i][0]]; if (!A || !B) continue; const M = []; for (const j of X) { const p = I[q.I[j]] * 4, e = j * 3, a = B.b[e] - A.b[e], b = B.b[e + 1] - A.b[e + 1], c = B.b[e + 2] - A.b[e + 2], l = a * a + b * b + c * c; if (l > 900) M.push(((d[p] / g[0] - A.b[e]) * a + (d[p + 1] / g[1] - A.b[e + 1]) * b + (d[p + 2] / g[2] - A.b[e + 2]) * c) / l); }
        const a = M.length < 8 ? 1 : clamp(median(M), 0, 1.3); let w = 0; for (const j of X) { const p = I[q.I[j]] * 4, e = j * 3; let v = 0; for (let c = 0; c < 3; c++) v += Math.abs(d[p + c] / g[c] - A.b[e + c] - (B.b[e + c] - A.b[e + c]) * a); w += Math.min(v, 90); } w /= X.length; if (!best || w < best.w - 1) best = { A, B, a, w, end: i === L.length - 1 };
      }
      if (!best) best = { A: to, B: to, a: 1, end: true }; const { A, B, a, end } = best;
      if (end && Math.abs(a - 1) < .1) { if (!q.ok) { this.lampPut(q, to, to, 1); if (!R && t - q.at > 400) q.ok = true; /* a whole look goes in pieces and can be a few pictures older than the quick ones in between */ } } else if (!q.ok || q.cur && Math.abs(a - 1) > .2) { q.ok = false; this.lampPut(q, A, B, a); }
    }
  }
  /* the size to look at. The video of a phone shrinks and grows with the Wi-Fi: as long as its shape stays the same the learned size is kept, otherwise the empty
     track would have to be learned again with the cars on it. A much sharper picture is only taken over when nothing has been on the track for a while */
  /* maxW is the width of a picture that lies on its side. An upright one gets as many pixels, not three times as many: that made a phone manage only 4 pictures a second */
  widest(a) { return a < 1 ? Math.round(this.maxW * Math.sqrt(a * 9 / 16) / 2) * 2 : this.maxW; }
  size(sw, sh) {
    const max = this.widest(sw / sh), W = Math.min(sw, max), H = Math.round(W * sh / sw); if (!this.sig || !this.W || this.W > max) return [W, H];
    if (Math.abs(sw / sh / (this.W / this.H) - 1) > .02) return [W, H]; // the phone was turned
    const more = W > this.W * 1.3; this.calm = more && !(this.blobs || []).length ? (this.calm || 0) + 1 : 0; return more && !(this.far && this.n >= LEARN) /* the phone looks: a bigger picture here only costs time, and it never got smaller again */ && (this.n < LEARN || this.calm > 150) ? [W, H] : [this.W, this.H];
  }
  /* look at one picture. refs = colour of each car (or null), with .z = its colour in each part of the track as this camera sees it.
     Returns [{c, x, y, q (share of a whole car), a (angle), px, minor}] */
  step(src, t, refs, keep) { const g = this.look(src, t, refs, keep); for (;;) { const v = g.next(); if (v.done) return v.value; } }
  /* the same in three pieces (take the pixels, compare them with the floor, find the cars), each shorter than the time between two pictures: Seer does a quick look at every picture in between */
  *look(src, t, refs, keep) { const raw = this.rawOf(src); if (raw) raw.held = true; try { return yield* this.looks(src, t, refs, keep, raw); } finally { if (raw) raw.held = false; } }
  /* a picture straight from the camera (Raw) gives its pixels without a canvas, once the empty track was learned */
  rawOf(src) { const { W, H } = this; return src.into && this.n >= LEARN && this.h && this.sig === W + 'x' + H + this.gsig && this.buf && this.buf.length === W * H * 4 && this.size(src.videoWidth, src.videoHeight)[0] === W ? src : null; }
  *looks(src, t, refs, keep, raw) {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (sw < 16) return []; let t0 = now(); // a phone that just connected first shows an empty 2 x 2 picture

    this.live = null; const [W, H] = this.size(sw, sh), X = this.x; if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; } if (!raw) X.drawImage(src.img || src, 0, 0, W, H); const asp = this.asp; this.asp = W / H; if (!asp || Math.abs(asp / this.asp - 1) > .01) this.hang(); this.t = t;
    if (!this.h) return []; if (this.sig !== W + 'x' + H + this.gsig) { this.prep(W, H); if (this.last === undefined) { this.quickest(src.img || src, W, H); return []; } }
    this.raw = raw; if (raw) raw.rows(this.buf, W, H, this.runs()); const d = this.buf = raw ? this.buf : X.getImageData(0, 0, W, H).data, { I, bg, nz } = this, N = I.length; this.rd = (this.rd || 0) + (now() - t0 - (this.rd || 0)) * .1; // the share of the time that only reading the picture takes
    if (N < 50) return [];
    if (this.n < LEARN && this.lit()) return []; // never learn a floor with the pictures of the projector on it
    if (this.n < LEARN) { // learn the empty track: first its colour, then how much every pixel flickers
      const n = this.n++, half = LEARN >> 1, k = 1 / (n < half ? n + 1 : n - half + 1);
      for (let i = 0, b = 0; i < N; i++, b += 3) { const p = I[i] * 4; if (n >= half) { const e0 = d[p] - bg[b], e1 = d[p + 1] - bg[b + 1], e2 = d[p + 2] - bg[b + 2]; nz[i] += (Math.abs(e0) + Math.abs(e1) + Math.abs(e2) - nz[i]) * k; this.nc[i] += (Math.abs(e0 - e1) + Math.abs(e2 - e1) - this.nc[i]) * k; } const w = n < half ? k : .05; bg[b] += (d[p] - bg[b]) * w; bg[b + 1] += (d[p + 1] - bg[b + 1]) * w; bg[b + 2] += (d[p + 2] - bg[b + 2]) * w; }
      this.cost(t0); return [];
    }
    const sig = this.sig, rest = function* (E) { const n = now() - t0; yield; t0 = now() - n; return E.sig === sig && E.I === I; }; if (!(yield* rest(this))) return []; // the track or the spots changed in between: this look is no use any more
    /* the camera's own brightness changes: the picture as a whole against the learned floor */
    { const r = [[], [], []]; for (let i = this.n % 199; i < N; i += Math.max(199, N >> 9)) { const p = I[i] * 4, b = i * 3; for (let c = 0; c < 3; c++) r[c].push((d[p + c] + 4) / (bg[b + c] + 4)); } for (let c = 0; c < 3; c++) this.gain[c] += (clamp(median(r[c]), .3, 3) - this.gain[c]) * .3; }
    if (this.lamp) this.lampLook(d, null);
    let F = []; const [g0, g1, g2] = this.gain, ph = this.n++ & 3, pace = this.pace = this.quick ? clamp((t - (this.tf ?? t)) / 33, 1, 5) * .03 : .03; this.tf = t; this.quick = false; // with quick looks in between, every whole look counts for more
    /* each pixel is judged together with its left and right neighbour, which calms the grain of a dim picture; the floor itself keeps following slow changes of light */
    if (ph === 0) { const q = []; for (let i = this.n % 97; i < N; i += Math.max(97, N >> 9)) q.push(nz[i]); this.grain = median(q); } const dim = this.grain > (this.dim ? 11 : 13); this.dim = dim;
    if (dim) this.grainy(d, F, ph); else {
    let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0, b = 0; i <= N; i++, b += 3) {
      let c0 = 0, c1 = 0, c2 = 0; if (i < N) { const p = I[i] * 4; c0 = d[p] - bg[b] * g0; c1 = d[p + 1] - bg[b + 1] * g1; c2 = d[p + 2] - bg[b + 2] * g2; }
      if (i > 0) {
        const r0 = a0 + b0 + c0, r1 = a1 + b1 + c1, r2 = a2 + b2 + c2, s = ((r0 < 0 ? -r0 : r0) + (r1 < 0 ? -r1 : r1) + (r2 < 0 ? -r2 : r2)) / 3, j = i - 1;
        if (s > 12 + 2 * nz[j]) F.push(j); else if ((j & 3) === ph) { const e = b - 3; bg[e] += b0 * pace; bg[e + 1] += b1 * pace; bg[e + 2] += b2 * pace; nz[j] += (s * 1.6 - nz[j]) * pace / 3; }
      }
      a0 = b0; a1 = b1; a2 = b2; b0 = c0; b1 = c1; b2 = c2;
    }
    }
    if (!(yield* rest(this))) return [];
    if (this.lamp) this.lampLook(d, null, true); // quick looks in between may have set the floor to a newer picture
    F = this.within(F); this.fg = F.length / (this.area ? this.inN || 1 : N); if (this.fg > .35) { if (++this.flood > 30) this.reset(); this.cost(t0); return []; } this.flood = 0; // the phone moved or a lamp went on: learn again
    const out = this.cars(F, d, t, refs || [], keep); this.cost(t0); return out;
  }
  /* the pieces of every row that the watched part of the picture needs, one pixel wider all round: only those are taken out of a raw picture */
  runs() {
    const { I, W, H } = this; if (this.rs && this.rs.of === I) return this.rs; const m = new Uint8Array(W * H), R = []; for (const p of I) { m[p] = 1; if (p % W) m[p - 1] = 1; if (p % W < W - 1) m[p + 1] = 1; if (p >= W) m[p - W] = 1; if (p < W * H - W) m[p + W] = 1; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { let e = x + 1, z = e; while (z < W && z - e < 9) if (m[y * W + z++]) e = z; R.push(y, x, e); x = e; } const A = this.rs = Int32Array.from(R); A.of = I; return A;
  }
  /* a grainy picture: every pixel is judged together with all 8 around it, so half the difference already stands out. Grain is mostly brightness, so a change of colour counts sooner */
  grainy(d, F, ph) {
    const { I, bg, nz, nc, W, pace } = this, N = I.length, [g0, g1, g2] = this.gain;
    if (!this.up) { const up = this.up = new Int32Array(N), dn = this.dn = new Int32Array(N); this.hs = new Float32Array(N * 3); this.df = new Float32Array(N * 3); for (let i = 0; i < N; i++) up[i] = dn[i] = i; for (let i = 0, k = 0; i < N; i++) { while (k < N && I[k] < I[i] - W) k++; if (I[k] === I[i] - W) { up[i] = k; dn[k] = i; } } }
    const { up, dn, hs, df } = this; for (let i = 0, b = 0; i < N; i++, b += 3) { const p = I[i] * 4; df[b] = d[p] - bg[b] * g0; df[b + 1] = d[p + 1] - bg[b + 1] * g1; df[b + 2] = d[p + 2] - bg[b + 2] * g2; }
    const M = N * 3; for (let b = 3; b < M - 3; b++) hs[b] = df[b - 3] + df[b] + df[b + 3];
    /* how much the grain calms down by taking 9 pixels together is measured: in the video of a phone neighbours look alike, so it helps less there than in the camera's own picture */
    const A = [], B = []; for (let i = this.n % 89; i < N; i += Math.max(89, N >> 9)) { const b = i * 3, u = up[i] * 3, v = dn[i] * 3, r0 = Math.abs(hs[u] + hs[b] + hs[v]), r1 = Math.abs(hs[u + 1] + hs[b + 1] + hs[v + 1]), r2 = Math.abs(hs[u + 2] + hs[b + 2] + hs[v + 2]); A.push((r0 + r1 + r2) / 9 / (nz[i] + 1)); B.push((Math.abs(hs[u] + hs[b] + hs[v] - hs[u + 1] - hs[b + 1] - hs[v + 1]) + Math.abs(hs[u + 2] + hs[b + 2] + hs[v + 2] - hs[u + 1] - hs[b + 1] - hs[v + 1])) / 9 / (nc[i] + 1)); }
    const a9 = median(A), b9 = median(B), w9 = this.r9 ? .2 : 1; this.r9 = (this.r9 || 0) + (a9 - (this.r9 || 0)) * w9; this.c9 = (this.c9 || 0) + (b9 - (this.c9 || 0)) * w9; const kn = clamp(3.6 * this.r9, 1.15, 2.4), kc = clamp(3.6 * this.c9, 1.1, 3.6); this.kn = kn; this.kc = kc;
    for (let i = 0, b = 0; i < N; i++, b += 3) {
      const u = up[i] * 3, v = dn[i] * 3, r0 = hs[u] + hs[b] + hs[v], r1 = hs[u + 1] + hs[b + 1] + hs[v + 1], r2 = hs[u + 2] + hs[b + 2] + hs[v + 2], s = ((r0 < 0 ? -r0 : r0) + (r1 < 0 ? -r1 : r1) + (r2 < 0 ? -r2 : r2)) / 9;
      if (s > 12 + kn * nz[i]) F.push(i); else { const c0 = r0 - r1, c1 = r2 - r1; if (((c0 < 0 ? -c0 : c0) + (c1 < 0 ? -c1 : c1)) / 9 > 5 + kc * nc[i]) F.push(i); else if ((i & 3) === ph) { bg[b] += df[b] * pace; bg[b + 1] += df[b + 1] * pace; bg[b + 2] += df[b + 2] * pace; const q = (hs[b] < 0 ? -hs[b] : hs[b]) + (hs[b + 1] < 0 ? -hs[b + 1] : hs[b + 1]) + (hs[b + 2] < 0 ? -hs[b + 2] : hs[b + 2]); nz[i] += (q / 3 * 1.6 - nz[i]) * pace / 3; } }
    }
  }
  /* getting the pixels out of a video picture is the slowest step on a phone, and which way is fastest differs per phone: with the graphics chip or without. Try both on this picture and keep the winner. (floor.js brings its own way) */
  quickest(src, W, H) {
    const go = fr => { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: fr }), T = []; c.width = W; c.height = H; for (let i = 0; i < 4; i++) { const t = now(); x.drawImage(src, 0, 0, W, H); x.getImageData(0, 0, W, H); T.push(now() - t); } return { c, x, t: median(T.slice(1)) }; };
    const a = go(true), b = go(false), w = b.t < a.t * .8 ? b : a; this.c = w.c; this.x = w.x; this.grab = w.t; this.chip = w === b;
  }
  /* only the picture, for the screen */
  /* only for watching: the picture stays where it is, and the screen draws it straight from the video. Copying every picture of two phones to memory took more than half of the page's time */
  show(src) { const w = src.videoWidth || src.width, h = src.videoHeight || src.height; if (w < 16 || !this.W) return; this.live = src; const a = this.asp; this.asp = w / h; if (!a || Math.abs(a / this.asp - 1) > .01) this.hang(); }
  /* what to draw on the screen, and the same as a canvas for who needs its pixels */
  get pic() { const v = this.live; return v && (v.videoWidth ? v.readyState > 1 : v.width) ? v : this.c; }
  shot() { const v = this.pic; if (v !== this.c && this.W) { if (this.c.width !== this.W || this.c.height !== this.H) { this.c.width = this.W; this.c.height = this.H; } this.x.drawImage(v, 0, 0, this.W, this.H); } return this.c; }
  /* too slow for this device: look at a smaller picture (only while still setting up, a change means learning the track again) */
  cost(t0) {
    this.ms += (now() - t0 - this.ms) * .1; if (this.n < LEARN + 20 || this.n >= LEARN + 60 || this.ms <= this.most || this.maxW <= this.least) return;
    const as = this.asp < 1 ? this.W / Math.sqrt(this.asp * 9 / 16) : this.W, wait = this.wait ? Math.min(this.wait, this.ms * .6) : 0, to = [1280, 960, 800, 640].find(w => w < as - 8 && wait + (this.ms - wait) * (w / as) ** 2 < this.most) || 640; // a phone waits a while for every picture, however small it is (wait): only the rest gets shorter if (to < as - 8 && to >= this.least) { this.maxW = to; this.ms = 0; this.reset(); }
  }
  /* only the pieces of the picture round the given spots [{x, y, r}] (cm): a fraction of the reading and the counting of a whole look, judged by the same rules. The floor itself is only
     learned in whole looks. Returns the same list as step(), without cars that stick out of their piece (then .cut is true), or null when a whole look is needed */
  near(src, t, refs, spots) {
    /* too much to look at quickly: then without the spot that is known least well (a car that was lost), the whole look finds that one. The other cars don't wait for it */
    let D = this.pieces(src, t, refs, spots); for (let S = spots; D === 0 && S.length > 1;) { S = [...S].sort((a, b) => a.r - b.r).slice(0, -1); D = this.pieces(src, t, refs, S); if (D) D.cut = true; } return D || null;
  }
  pieces(src, t, refs, spots) {
    const { W, H, I, bg, nz } = this, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!this.h || this.n < LEARN || !this.buf || this.buf.length !== W * H * 4 || this.sig !== W + 'x' + H + this.gsig || Math.abs(sw / sh / (W / H) - 1) > .02) return null;
    const t0 = now(), d = this.nb && this.nb.length === W * H * 4 ? this.nb : this.nb = new Uint8ClampedArray(W * H * 4) /* pixels of its own: a whole look may be halfway */; let R = [];
    for (const s of spots) {
      const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(q => this.toPic(s.x + q[0] * s.r, s.y + q[1] * s.r)); if (P.some(q => !q)) return null; const X = P.map(q => q[0] * W), Y = P.map(q => q[1] * H);
      const b = [Math.max(0, Math.floor(Math.min(...X)) - 3), Math.max(0, Math.floor(Math.min(...Y)) - 3), Math.min(W, Math.ceil(Math.max(...X)) + 3), Math.min(H, Math.ceil(Math.max(...Y)) + 3)]; if (b[2] - b[0] > 8 && b[3] - b[1] > 8) R.push(b);
    }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) { R[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; R.splice(j, 1); i = -1; break; } }
    const out = []; if (!R.length) return out; const w = Math.max(...R.map(b => b[2] - b[0])), h = R.reduce((m, b) => m + b[3] - b[1], 0); if (src.into ? R.reduce((m, b) => m + (b[2] - b[0]) * (b[3] - b[1]), 0) > W * H * .25 : w * h > W * H * .4) return 0;
    /* all pieces go on one small canvas, so the picture is read only once. With or without the graphics chip: the quickest of the first looks stays */
    if (src.into) { for (const b of R) src.into(d, W, H, b); } else {
    if (!this.pk) this.pk = [false, true].map(fr => { const c = document.createElement('canvas'); c.width = c.height = 64; return { c, x: c.getContext('2d', { willReadFrequently: fr }), T: [] }; });
    const n = this.pn = (this.pn || 0) + 1, K = this.pk[this.pw ?? n & 1]; if (K.c.width < w || K.c.height < h) { K.c.width = Math.max(K.c.width, (w + 63) & ~63); K.c.height = Math.max(K.c.height, (h + 63) & ~63); }
    let y = 0; for (const b of R) { const a = b[2] - b[0], e = b[3] - b[1]; K.x.drawImage(src, b[0] * sw / W, b[1] * sh / H, a * sw / W, e * sh / H, 0, y, a, e); y += e; } const g = K.x.getImageData(0, 0, w, h).data;
    if (this.pw == null) { K.T.push(now() - t0); if (n >= 24) { const [a, b] = this.pk.map(k => median(k.T.slice(3))); this.pw = b < a ? 1 : 0; } }
    y = 0; for (const b of R) { const a = b[2] - b[0]; for (let j = b[1]; j < b[3]; j++, y++) d.set(g.subarray(y * w * 4, (y * w + a) * 4), (j * W + b[0]) * 4); } }
    this.pr = (this.pr || 0) + (now() - t0 - (this.pr || 0)) * .1; if (this.lamp) this.lampLook(d, R);
    const [g0, g1, g2] = this.gain, F = [], { up, dn, nc } = this, dim = this.dim && up, from = (a, lo) => { let hi = I.length; while (lo < hi) { const m = (lo + hi) >> 1; if (I[m] < a) lo = m + 1; else hi = m; } return lo; }, last = I.length - 1;
    /* first the difference with the floor, summed over 3 pixels in a row, then (dark) over 3 rows: the same sums as in a whole look */
    const hs = this.hq && this.hq.length === I.length * 3 ? this.hq : this.hq = new Float32Array(I.length * 3), df = (m, c, v) => d[I[m] * 4 + c] - bg[m * 3 + c] * v;
    for (const b of R) for (let j = b[1] + (dim ? 0 : 1), i = 0; j < b[3] - (dim ? 0 : 1); j++) {
      i = from(j * W + b[0] + 1, i); const end = j * W + b[2] - 1; if (i > last || I[i] >= end) continue; const z = Math.max(0, i - 1); let a0 = i ? df(z, 0, g0) : 0, a1 = i ? df(z, 1, g1) : 0, a2 = i ? df(z, 2, g2) : 0, b0 = df(i, 0, g0), b1 = df(i, 1, g1), b2 = df(i, 2, g2);
      for (; i <= last && I[i] < end; i++) { let c0 = 0, c1 = 0, c2 = 0; if (i < last) { const p = I[i + 1] * 4, q = i * 3 + 3; c0 = d[p] - bg[q] * g0; c1 = d[p + 1] - bg[q + 1] * g1; c2 = d[p + 2] - bg[q + 2] * g2; } const q = i * 3; hs[q] = a0 + b0 + c0; hs[q + 1] = a1 + b1 + c1; hs[q + 2] = a2 + b2 + c2; a0 = b0; a1 = b1; a2 = b2; b0 = c0; b1 = c1; b2 = c2; }
    }
    const off = new Set(); for (const b of R) for (let j = b[1] + 1, i = 0; j < b[3] - 1; j++) for (i = from(j * W + b[0] + 1, i); i <= last && I[i] < j * W + b[2] - 1; i++) {
      const q = i * 3; let r0 = hs[q], r1 = hs[q + 1], r2 = hs[q + 2]; if (dim) { const u = up[i] * 3, v = dn[i] * 3; r0 += hs[u] + hs[v]; r1 += hs[u + 1] + hs[v + 1]; r2 += hs[u + 2] + hs[v + 2]; } const s = (Math.abs(r0) + Math.abs(r1) + Math.abs(r2)) / (dim ? 9 : 3);
      if (dim ? s > 12 + this.kn * nz[i] || (Math.abs(r0 - r1) + Math.abs(r2 - r1)) / 9 > 5 + this.kc * nc[i] : s > 12 + 2 * nz[i]) { F.push(i); const x = I[i] % W; if (x < b[0] + 3 && b[0] || x > b[2] - 4 && b[2] < W || j < b[1] + 3 && b[1] || j > b[3] - 4 && b[3] < H) off.add(i); }
    }
    const D = this.cars(this.within(F), d, t, refs || [], false, true), whole = B => !B.g.some(i => off.has(i)); for (const o of D) if (whole(o.B)) out.push(o); else out.cut = true; this.blobs = this.blobs.filter(whole); this.t = t; this.quick = true; return out;
  }
  cars(F, d, t, refs, keep, part) {
    const { I, W, bg, lab, par } = this, find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, [g0, g1, g2] = this.gain;
    for (let k = 0; k < F.length; k++) { const p = I[F[k]]; par[k] = k; let a = k; for (const o of [p - 1, p - 2, p - W - 1, p - W, p - W + 1, p - 2 * W]) { const q = o >= 0 ? lab[o] : -1; if (q >= 0) { const r = find(q), s = find(a); if (r !== s) { par[Math.max(r, s)] = Math.min(r, s); a = Math.min(r, s); } } } lab[p] = k; }
    const G = new Map(); for (let k = 0; k < F.length; k++) { const r = find(k); let g = G.get(r); if (!g) G.set(r, g = []); g.push(F[k]); } for (const i of F) lab[I[i]] = -1;
    const out = [], nc = refs.length, blobs = [], cx = this.pos;
    for (const g of this.dim ? this.join([...G.values()]) : G.values()) {
      if (g.length < 5) continue; let mx = 0, my = 0; for (const i of g) { mx += I[i] % W; my += (I[i] / W) | 0; } mx = mx / g.length + .5; my = my / g.length + .5;
      const P = (x, y) => this.to(x / W, y / this.H), a = P(mx - .5, my), b = P(mx + .5, my), c = P(mx, my - .5), e = P(mx, my + .5), one = AREA / (Math.abs((b[0] - a[0]) * (e[1] - c[1]) - (b[1] - a[1]) * (e[0] - c[0])) || 1); // pixels of a whole car here
      if (g.length < .12 * one) continue; const B = { x: a[0], y: a[1], n: g.length, q: g.length / one, g, hit: false, px: [mx / W, my / this.H, Math.sqrt(one) / W] };
      const fix = q => { if (!cx) return q; const k = CAR_Z / cx[2]; return [q[0] + (cx[0] - q[0]) * k, q[1] + (cx[1] - q[1]) * k]; }; [B.x, B.y] = fix(P(mx, my)); blobs.push(B);
      const zn = this.G.zone(B.x, B.y), look1 = refs.map(r => r && r.z && r.z[zn] || r); const hue = look1.map(tint), feat = keep || hue.some((h, i) => h != null && hue.some((o, j) => j > i && o != null && turn(h, o) < ALIKE)) ? [] : null, acc = Array.from({ length: nc }, () => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, px: 0, py: 0, f0: 0, f1: 0 })), all = { n: 0, x: 0, y: 0 }, two = nc > 1 && g.length < 3 * one ? [] : null, glow = new Map(), near2 = 1.6 ** 2 * one / AREA, cell = Math.max(1, Math.sqrt(near2) / 2), small = g.length < 3 * one, lit = (x, y, m = 1) => { for (const p of glow.values()) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < near2 * m) return true; return false; }; let glows = 0; // one point per bit of lamp, and never for something bigger than a few cars: every point is compared with every other
      for (const i of g) {
        const p = I[i], b = i * 3, e = p * 4, ab = e - W * 4 >= 0 ? e - W * 4 : e, be = e + W * 4 < d.length ? e + W * 4 : e, le = e >= 4 ? e - 4 : e, ri = e + 4 < d.length ? e + 4 : e, ch = c => (2 * d[e + c] + d[ab + c] + d[be + c] + d[le + c] + d[ri + c]) / 6 + 4; // a little blurred: calms the grain
        const l0 = Math.log(ch(0) / (bg[b] * g0 + 4)), l1 = Math.log(ch(1) / (bg[b + 1] * g1 + 4)), l2 = Math.log(ch(2) / (bg[b + 2] * g2 + 4)), f0 = l0 - l1, f1 = l2 - l1, f2 = .1167 * (l0 + l1 + l2);
        if (feat) feat.push([f0, f1, f2, d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2], p]); if (small && l0 > .12 && l1 > .12 && l2 > -.1) { const gx = p % W, gy = (p / W) | 0, id = ((gx / cell) | 0) * 1e5 + ((gy / cell) | 0); glows++; if (!glow.has(id)) glow.set(id, [gx, gy]); } /* brighter than the floor in every colour: a lamp, or white */
        const sh = (f0 - SHADOW[0]) ** 2 + (f1 - SHADOW[1]) ** 2 + (f2 - SHADOW[2]) ** 2; let bd = Math.min(FAR, sh), bc = -1; for (let c = 0; c < nc; c++) { const r = look1[c]; if (!r) continue; const q = (f0 - r[0]) ** 2 + (f1 - r[1]) ** 2 + (f2 - r[2]) ** 2; if (q < bd) { bd = q; bc = c; } }
        if (bc < 0 && sh <= FAR) continue; if (two && bc >= 0) two.push(p, bc); const px = p % W + .5, py = ((p / W) | 0) + .5, q = P(px, py); all.n++; all.x += q[0]; all.y += q[1]; if (bc < 0) continue; const A = acc[bc]; A.n++; A.x += q[0]; A.y += q[1]; A.xx += q[0] * q[0]; A.yy += q[1] * q[1]; A.xy += q[0] * q[1]; A.px += px; A.py += py; A.f0 += f0; A.f1 += f1;
      }
      const dry = () => !feat || !glow.size || glows > .5 * g.length ? feat : [3.2, 2, 1].map(m => feat.filter(v => !lit(v[4] % W, (v[4] / W) | 0, m))).find(L => L.length > .25 * feat.length) || feat; if (feat && keep) B.f = look(dry()); // its lights are not its paint
      if (all.n > .25 * one) { const o = fix([all.x / all.n, all.y / all.n]); B.own = { x: o[0], y: o[1], q: all.n / one }; } // without its shadow
      /* the lights of a car, its indicators most of all, shine in the colour of another car. What lies round a lamp doesn't count for whose car it is: the paint further away does */
      if (two && glow.size && acc.filter(a => a.n >= Math.max(4, .1 * one)).length > 1) {
        const n = acc.map(() => 0); for (let i = 0; i < two.length; i += 2) { if (!lit(two[i] % W, (two[i] / W) | 0)) n[two[i + 1]]++; }
        const c = n.indexOf(Math.max(...n)), A = acc[c]; if (n[c] >= Math.max(3, .06 * one)) acc.forEach((B, i) => { if (i !== c && n[i] < .3 * n[c]) for (const k in A) { A[k] += B[k]; B[k] = 0; } });
      }
      /* two cars of nearly the same colour (pink and red): pixel by pixel one car can show both. A blob of one car's size is one car, also when it is drawn out by its speed (its spread tells: two cars are longer or wider), so its colour as a whole decides whose it is */
      if (feat && B.q < 3 && ((S => { for (const q of acc) for (const k in S) S[k] += q[k]; if (!S.n) return false; const mx = S.x / S.n, my = S.y / S.n, a = S.xx / S.n - mx * mx, b = S.yy / S.n - my * my, c = S.xy / S.n - mx * my, m = (a + b) / 2, d = hyp((a - b) / 2, c); return m + d < ONE[0] && m - d < ONE[1]; })({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0 }))) {
        const top = acc.reduce((m, a, i) => a.n > (m < 0 ? 0 : acc[m].n) ? i : m, -1), L = top >= 0 && hue[top] != null ? hue.map((h, i) => i).filter(i => hue[i] != null && turn(hue[i], hue[top]) < ALIKE) : [];
        if (L.length > 1) { const w = tint(B.f || look(dry())); if (w != null) { const c = L.reduce((m, i) => turn(hue[i], w) < turn(hue[m], w) ? i : m), A = acc[c]; for (const i of L) if (i !== c) { for (const k in A) { A[k] += acc[i][k]; acc[i][k] = 0; } } } }
      }
      const most = Math.max(0, ...acc.map(a => a.n));
      /* one car on its own: its place is the middle of the whole car, not of the part that has its colour, which changes with the light */
      const alone = B.q < 1.7 && acc.filter(a => a.n * 2.5 >= most).length === 1;
      acc.forEach((A, c) => {
        if (A.n < Math.max(4, .1 * one) || A.n > 3 * one) return; const x = A.x / A.n, y = A.y / A.n, [fx, fy] = fix(alone && A.n === most ? [all.x / all.n, all.y / all.n] : [x, y]); B.hit = true;
        out.push({ c, x: fx, y: fy, q: Math.min(1, A.n / one), a: .5 * Math.atan2(2 * (A.xy / A.n - x * y), A.xx / A.n - x * x - A.yy / A.n + y * y), l: ((a, b, c) => { const m = (a + b) / 2, e = hyp((a - b) / 2, c); return Math.sqrt((m + e) / Math.max(.1, m - e)); })(A.xx / A.n - x * x, A.yy / A.n - y * y, A.xy / A.n - x * y) /* how many times longer than wide */, px: [A.px / A.n / W, A.py / A.n / this.H, Math.sqrt(one) / W], minor: A.n * 2.5 < most, s: vivid(look1[c], A.f0 / A.n, A.f1 / A.n), B });
      });
    }
    if (!part) { const O0 = this.holes || [], H0 = blobs.filter(B => { const o = O0.find(q => hyp(q.x - B.x, q.y - B.y) < 1.5); if (!this.hole(B, d, o && t - o.t0 > 350)) return false; B.t0 = o ? o.t0 : t; return true; }); this.holes = H0.map(B => ({ x: B.x, y: B.y, t0: B.t0 })); if (H0.length) { blobs.splice(0, blobs.length, ...blobs.filter(B => !H0.includes(B))); out.splice(0, out.length, ...out.filter(o => !H0.includes(o.B))); } }
    this.blobs = blobs; if (!part) this.absorb(blobs, d, t, out); return out;
  }
  /* a car that stood still while the floor was learned leaves a spot behind when it drives off: the bare floor there differs from what was learned, and the floor under a yellow car then looks pink.
     It gives itself away: the picture there is like the floor round it, and what was learned is not. Then the floor is put right at once */
  hole(B, d, still) {
    if (B.q > 3 || B.g.length < 12) return false; const { I, W, H, bg, gain } = this; let x0 = W, x1 = 0, y0 = H, y1 = 0; for (const i of B.g) { const p = I[i], x = p % W, y = (p / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const w = Math.max(3, Math.round((x1 - x0) * .4)), h = Math.max(3, Math.round((y1 - y0) * .4)), R = [[], [], []], L = [[], [], []], K = [[], [], []], sx = Math.max(1, (x1 - x0) >> 4), sy = Math.max(1, (y1 - y0) >> 4), gap = Math.max(1, Math.round(w / 4)); if (this.raw) this.raw.into(d, W, H, [Math.max(0, x0 - w), Math.max(0, y0 - h), Math.min(W, x1 + w + 1), Math.min(H, y1 + h + 1)]); // the floor round it may lie outside the watched part
    for (let y = Math.max(0, y0 - h); y <= Math.min(H - 1, y1 + h); y += sy) for (let x = Math.max(0, x0 - w); x <= Math.min(W - 1, x1 + w); x += sx) { if (x >= x0 - gap && x <= x1 + gap && y >= y0 - gap && y <= y1 + gap) continue; const p = (y * W + x) * 4; for (let c = 0; c < 3; c++) R[c].push(d[p + c]); }
    if (R[0].length < 12) return false; for (let j = 0, s = Math.max(1, B.g.length >> 7); j < B.g.length; j += s) { const i = B.g[j], p = I[i] * 4; for (let c = 0; c < 3; c++) { L[c].push(d[p + c]); K[c].push(bg[i * 3 + c] * gain[c]); } }
    const r = R.map(median), far = Q => { const l = Q.map((q, c) => Math.log((median(q) + 4) / (r[c] + 4))); return stands([l[0] - l[1], l[2] - l[1], .1167 * (l[0] + l[1] + l[2])]); }, was = far(K); if (was < .15 || far(L) > .4 * was) return false;
    /* only what stays put is put right: a car that drives past an arch or a post can look like this for one picture, and would be learned as floor */
    if (still) for (const i of B.g) { const p = I[i] * 4, b = i * 3; for (let c = 0; c < 3; c++) bg[b + c] = d[p + c] / gain[c]; } return true;
  }
  /* was there only bare floor round this spot when the empty track was learned, and no arch, barrier or post? */
  plain(B) {
    const { I, W, bg } = this; let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; for (const i of B.g) { const p = I[i], x = p % W, y = (p / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const L = []; for (let i = 0; i < I.length; i++) { const y = (I[i] / W) | 0; if (y < y0) continue; if (y > y1) break; const x = I[i] % W; if (x >= x0 && x <= x1) L.push(i * 3); } if (L.length < 12) return false;
    const m = [0, 1, 2].map(c => median(L.map(b => bg[b + c]))); let odd = 0; for (const b of L) { const l = m.map((v, c) => Math.log((bg[b + c] + 4) / (v + 4))); if (stands([l[0] - l[1], l[2] - l[1], .1167 * (l[0] + l[1] + l[2])]) > .3 || Math.abs(l[0] + l[1] + l[2]) > 1.5) odd++; } return odd < L.length * .08;
  }
  /* in a grainy picture a dark window can cut a car in two or three: loose parts within one car's length are taken together, as long as they are not more than one car */
  join(L) {
    const { I, W, H } = this, C = []; for (const g of L) { if (g.length < 5) continue; let x = 0, y = 0; for (const i of g) { x += I[i] % W; y += (I[i] / W) | 0; } x = x / g.length + .5; y = y / g.length + .5; const P = (a, b) => this.to(a / W, b / H), a = P(x - .5, y), b = P(x + .5, y), c = P(x, y - .5), e = P(x, y + .5), one = AREA / (Math.abs((b[0] - a[0]) * (e[1] - c[1]) - (b[1] - a[1]) * (e[0] - c[0])) || 1); if (g.length > .04 * one) C.push({ g, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, q: g.length / one }); }
    C.sort((a, b) => b.q - a.q); const out = []; for (const c of C) { const o = out.find(o => o.q + c.q < 1.1 && hyp(o.x - c.x, o.y - c.y) < 8); if (o) { o.g = o.g.concat(c.g); o.x += (c.x - o.x) * c.q / (o.q + c.q); o.y += (c.y - o.y) * c.q / (o.q + c.q); o.q += c.q; } else out.push(c); } return out.map(o => o.g);
  }
  /* something that lies still and is no car (a spot where a car stood while the empty track was learned, a shadow, a toy) becomes floor after 4 s; a car that never moves after 2 minutes */
  absorb(blobs, d, t, out = []) {
    const keep = [], mine = B => out.filter(o => o.B === B).sort((a, b) => b.q - a.q)[0], M = blobs.map(B => [B, mine(B)]).filter(([B, o]) => o && o.q >= .5 && B.q > .5 && B.q < 1.7);
    /* the real car of this colour drives somewhere else at that moment: then this is no car, but an arch or a barrier that got a push. It becomes floor at once */
    const drives = (B, o) => { const c = (mine(B) || {}).c; if (c == null) return; const e = M.find(([A, m]) => A !== B && m.c === c && !out.some(q => q.B === A && q !== m && q.q > m.q * .4) && hyp(A.x - B.x, A.y - B.y) > 25); if (!e) return; const l = o.at; if (l && t - l[2] < 1000) { const s = hyp(e[0].x - l[0], e[0].y - l[1]); if (s > 4 && s < 20 + (t - l[2]) * .5) { o.way = (o.way || 0) + s; o.many = (o.many || 0) + 1; } } o.at = [e[0].x, e[0].y, t]; };
    for (const B of blobs) {
      const o = this.ghosts.find(q => hyp(q.x - B.x, q.y - B.y) < 2.5), G = { x: B.x, y: B.y, t0: o ? o.t0 : t, hit: B.hit, at: o && o.at, way: o && o.way, many: o && o.many }; keep.push(G); if (B.hit) drives(B, G); G.plain = o && o.plain; const seen = B.hit && G.many >= 3 && G.way > 30; if (B.hit && G.plain == null && (seen || t - G.t0 > 115000)) G.plain = this.plain(B); const no = !B.hit || seen && !G.plain;
      if (t - G.t0 > (!B.hit ? 4000 : no ? 500 : G.plain ? 1e9 /* a car that stands on bare floor stays a car, however long it waits */ : 120000)) for (const i of B.g) { const p = this.I[i] * 4, b = i * 3; for (let c = 0; c < 3; c++) this.bg[b + c] += (d[p + c] / this.gain[c] - this.bg[b + c]) * (no && B.hit ? 1 : .3); }
    }
    this.ghosts = keep;
  }
}

/* ---------- a phone that looks for the cars itself ----------
   The main device sends what to look for: the drawing, the matching spots and how the cars look. The phone sends back only the places, with the moment each picture was
   taken. That is much sooner than a video picture arrives, every picture counts, and no video compression blurs the cars. Both sides use the same Eye. */
class Seer {
  constructor(samples) { this.samples = samples; this.E = new Eye(); this.E.maxW = 1280; this.E.least = 640; this.E.most = 55; this.t = this.full = -1e9; this.sig = ''; this.q = 0; this.spots = []; this.ms = 0; this.gap = []; }
  ask(o) {
    if (o.beam) this.E.beam(o.beam); if (!o.D) return; const A = Array.isArray(o.area) && o.area.length > 2 && o.area.length < 13 && o.area.every(q => Array.isArray(q) && [0, 1].every(i => q[i] >= -1 && q[i] <= 2)) ? o.area.map(q => [+q[0], +q[1]]) : null;
    if (o.D) { const s = JSON.stringify([o.D, o.pts, o.dir]); if (s !== this.sig) { this.sig = s; this.E.hold = !!o.hold; this.G = layout(o.D, this.samples, o.dir < 0 ? -1 : 1); this.E.set(o.pts, this.G); this.spots = []; } }
    this.E.only(A);
    if (o.again !== this.again) { if (this.again != null) this.E.reset(); this.again = o.again; } this.refs = o.refs || []; this.keep = !!o.keep; this.slow = !!o.rest; this.use = Array.isArray(o.use) ? o.use : null; this.q = o.q; this.on = now();
  }
  /* A whole look at the track finds every car, but takes long. So once cars are found only the pieces of the picture round them are looked at, which is quick, and the whole track
     is looked at a few times a second, after the places have been sent: for cars that come into view, that were lost, or that somebody put back. t = when the picture was taken (this phone's clock), sure = the camera told so itself */
  frame(src, t, sure) {
    const e = this.E; if (!this.G || !e.h || now() - this.on > 9000) return null; const quick = !this.keep && e.n >= LEARN + 60 && this.spots.length && !e.learning; this.due = false;
    const m = quick ? this.ms : e.ms; if (t - this.t < (this.resting(t) ? 190 : m < 34 ? 28 : m * 1.3)) return null; this.gap.push(t - this.t); if (this.gap.length > 12) this.gap.shift(); this.t = t; // every picture of a camera that takes 30 a second. Most of the time is waiting for the picture, so that is not hard work
    if (e.h && e.n >= 20 && !this.tried && !src.into) { this.tried = true; this.tryOut(src).catch(() => {}); }
    /* it is time for a whole look: it waits until the quick look has been sent, and goes in pieces, unless it is very quick here */
    this.due = quick && !this.job && t - this.full > (this.lost ? Math.max(100, e.ms * 3) : Math.max(250, e.ms * 6)); let D = null;
    if (quick && !(this.due && e.ms < (!src.into || Math.min(...this.gap) > 50 ? 34 : 12))) { const t0 = now(), L = this.spots.map(s => { const h = (t - s.t) / 1000, g = Math.min(h, .25); return s.at = { x: s.x + s.vx * g, y: s.y + s.vy * g, r: Math.min(60, s.n > 3 ? 10 + 130 * h : 14 + 420 * h) }; }); D = e.near(src, t, this.refs, L); if (D) { this.known(D, t); this.ms += (now() - t0 - this.ms) * .1; this.lost = this.follow(D, t) || !!D.cut; if (this.lost && t - this.full > Math.max(100, e.ms * 3)) this.due = true; } }
    const near = this.short = !!D; if (!D) { D = this.whole(src, t); this.due = false; }
    const r = (v, n = 1e3) => Math.round(v * n) / n, f = b => this.keep && b.f ? b.f.map(v => r(v)) : 0;
    return { q: this.q, t: r(t, 10), x: sure ? 1 : 0, n: e.n, ms: r(near ? this.ms : e.ms, 10), a: r(e.asp, 1e4), g: [r(e.grab || 0, 10), e.chip ? 1 : 0, e.W || 0], ...(this.how ? { w: this.how.tells.map(v => r(v, 10)), y: this.how.why.slice(0, 80) } : {}), p: [r(e.rd || 0, 10), e.I ? e.I.length : 0, parseFloat(self.RCLT_V) || 0], l: [r(e.ms, 10), r(this.ms, 10), r(e.pr || 0, 10), e.pw ?? 2], ...(this.tries ? { T: this.tries } : {}), b: e.blobs ? e.blobs.length : 0, ...(e.lamp ? { K: e.lampKnown() } : {}), d: D.slice(0, 24).map(d => [d.c, r(d.x, 100), r(d.y, 100), r(d.q), r(d.a), r(d.px[0], 1e5), r(d.px[1], 1e5), r(d.px[2], 1e5), d.minor ? 1 : 0, f(d.B), r(d.s, 100), r(d.l || 0, 100)]), B: this.keep ? (e.blobs || []).slice(0, 12).map(b => [r(b.x, 100), r(b.y, 100), r(b.q), b.n, f(b)]) : 0 };
  }
  /* nothing has driven for a while, says the main device: then five looks a second are enough, or the phone gets hot. As soon as something here moves every picture counts again */
  resting(t) { for (const s of this.spots) if (!s.home) s.home = { x: s.x, y: s.y }; else if (hyp(s.x - s.home.x, s.y - s.home.y) > 3) { s.home = { x: s.x, y: s.y }; if (s.n > 2) this.moved = t; } return !!this.slow && !this.keep && this.E.n >= LEARN + 60 && t - (this.moved || -1e9) > 4000; }
  /* a picture that needn't even be read: see frame() */
  skips(t) { return this.slow && !this.keep && this.E.n >= LEARN + 60 && t - this.t < 190 && t - (this.moved || -1e9) > 4000; }
  /* nobody asks for a while: the pictures of a projector it knows stay known, but none counts as lit until the main device says so again */
  dark() { const l = this.E.lamp; if (l) this.E.beam({ L: [...l.values()].map(q => q.b), on: {} }); }
  /* the whole look between the quick ones, once their places are on their way */
  rest(src, t) {
    if (!src.into) { if (this.due) this.whole(src, t); this.due = false; return; } // through a canvas every look waits for the graphics chip: then it goes in one piece, and a quick one takes the place of the look round the cars
    if (this.due && !this.job) { this.job = { t, g: this.E.look(src, t, this.refs, this.keep) }; this.full = t; } this.due = false; const J = this.job; if (!J) return;
    /* as many pieces as fit before the next picture comes: a camera that takes fewer pictures leaves more time, and a car that was lost is found sooner */
    const t0 = now(), room = Math.min(...this.gap) - this.ms - 6, one = this.E.ms / 3; let v; do v = J.g.next(); while (!v.done && now() - t0 + one < room); if (v.done) { this.job = null; this.after(v.value, J.t); }
  }
  drop() { if (this.job) this.job.g.return(); this.job = null; }
  /* while the empty floor is learned: how long does this phone need for other ways of reading a small piece? Only measured, to choose the next step with. [canvas straight away, canvas after
     a short wait (only the last part blocks), VideoFrame piece, how much its pixels differ, VideoFrame whole, its width, height, turn] in ms, -1 = can't */
  async tryOut(src) {
    const vw = src.videoWidth || src.width, vh = src.videoHeight || src.height, w = 160, x0 = (vw - w >> 2) * 2, y0 = (vh - w >> 2) * 2, c = document.createElement('canvas'), x = c.getContext('2d'), rest = ms => new Promise(r => setTimeout(r, ms)), T = [[], [], [], [], []], B = new Uint8Array(w * w * 4); let F = [0, 0, 0]; c.width = c.height = w; if (vw < w || vh < w) return;
    const cut = () => { x.drawImage(src, x0, y0, w, w, 0, 0, w, w); };
    for (let i = 0; i < 6; i++) {
      let t0 = now(); cut(); const d = x.getImageData(0, 0, w, w).data; T[0].push(now() - t0); let f = null;
      try { f = new VideoFrame(src, { timestamp: Math.round(t0 * 1000) }); F = [f.codedWidth, f.codedHeight, f.rotation || 0]; t0 = now(); await f.copyTo(B, { rect: { x: x0, y: y0, width: w, height: w }, format: 'RGBA' }); T[2].push(now() - t0); let s = 0; for (let j = 0; j < d.length; j += 64) s += Math.abs(d[j] - B[j]); T[3].push(s / (d.length / 64)); const W = new Uint8Array(f.allocationSize()); t0 = now(); await f.copyTo(W); T[4].push(now() - t0); } catch (e) {} if (f) f.close();
      await rest(30); cut(); await rest(14); t0 = now(); x.getImageData(0, 0, w, w); T[1].push(now() - t0); await rest(30);
    }
    this.tries = [...T.map(a => a.length ? Math.round(median(a) * 10) / 10 : -1), ...F]; this.E.wait = Math.max(0, median(T[0]) - 2);
  }
  whole(src, t) { this.drop(); const D = this.E.step(src, t, this.refs, this.keep); this.full = t; return this.after(D, t); }
  after(D, t) { for (const s of this.spots) { const h = Math.min((t - s.t) / 1000, .25); s.at = { x: s.x + s.vx * h, y: s.y + s.vy * h, r: 15 + 150 * h }; } this.known(D, t); this.follow(D, t); return D; }
  /* on some parts of the floor (far away, other light) a car loses its colour for a few pictures. Something of a car's size, right where a car that was seen well a moment ago has to be now, is that car:
     it keeps its name for half a second. After that only its colour counts again, so nothing else can run off with the name */
  known(D, t) {
    const mine = d => !this.use || this.use[d.c], S = this.spots.filter(s => s.at); if (!this.E.blobs) return;
    for (const s of S) {
      if (!(s.k > 5) || t - s.seen > 500 || !mine(s) || D.some(d => d.c === s.c && !d.minor && hyp(d.x - s.at.x, d.y - s.at.y) < 40)) continue;
      const r = Math.min(s.at.r, 8 + 60 * (t - s.t) / 1000), L = this.E.blobs.filter(b => !D.some(d => d.B === b && mine(d))).map(b => ({ B: b, ...(b.own || { x: b.x, y: b.y, q: b.q }) })).filter(b => b.q > .25 && b.q < 2.4 && hyp(b.x - s.at.x, b.y - s.at.y) < r); if (L.length !== 1) continue;
      const b = L[0]; if (S.some(o => o !== s && hyp(o.at.x - b.x, o.at.y - b.y) < 12)) continue; D.push({ c: s.c, x: b.x, y: b.y, q: Math.min(1, b.q), a: s.a, px: b.B.px, minor: true, s: 0, B: b.B, guess: true });
    }
  }
  /* every spot goes along with what was found close to where it should be; what belongs to no spot becomes a new one. True when a spot was not found again */
  follow(D, t) {
    const S = this.spots, had = new Set();
    for (const d of D.filter(d => !this.use || this.use[d.c]).sort((a, b) => b.q - a.q)) { // a car nobody uses gets no quick looks
      let s = null, m = 1e9; for (const o of S) if (o.at) { const e = hyp(o.at.x - d.x, o.at.y - d.y); if (e < o.at.r && e < m) { m = e; s = o; } } if (s && had.has(s)) { if (hyp(s.x - d.x, s.y - d.y) < 8) continue; s = null; }
      if (!s) { if (S.length < 10) { S.push(s = { x: d.x, y: d.y, vx: 0, vy: 0, t, n: 1 }); had.add(s); } continue; }
      const h = (t - s.t) / 1000, k = s.n > 1 ? .5 : 1; if (h > .004) { s.vx += ((d.x - s.x) / h - s.vx) * k; s.vy += ((d.y - s.y) / h - s.vy) * k; s.t = t; s.x = d.x; s.y = d.y; s.n++; } if (!d.guess && !d.minor) { s.k = s.c === d.c ? s.k + 1 : 1; s.c = d.c; s.a = d.a; s.seen = t; } had.add(s);
    }
    this.spots = S.filter(s => t - s.t < 700); return this.spots.some(s => !had.has(s));
  }
}
/* its message, checked: whatever comes in must be numbers of a sensible size */
function heard(m, cars) {
  const N = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, f3 = f => Array.isArray(f) && f.length === 3 && f.every(v => N(v, -9, 9)) ? f : null; if (!m || !N(m.t, 0, 1e13) || !N(m.n, 0, 1e12) || !N(m.a, .2, 5) || !Array.isArray(m.d) || m.d.length > 24) return null; const d = [];
  for (const v of m.d) { if (!Array.isArray(v) || !Number.isInteger(v[0]) || v[0] < 0 || v[0] >= cars || !N(v[1], -2e3, 5e3) || !N(v[2], -2e3, 5e3) || !N(v[3], 0, 1) || !N(v[4], -4, 4) || ![5, 6, 7].every(i => N(v[i], 0, 1))) continue; d.push({ c: v[0], x: v[1], y: v[2], q: v[3], a: v[4], px: [v[5], v[6], v[7]], minor: !!v[8], ...(N(v[10], -9, 9) ? { s: v[10] } : {}), ...(N(v[11], 0, 99) ? { l: v[11] } : {}), B: { x: v[1], y: v[2], f: f3(v[9]) } }); }
  return { t: m.t, sure: !!m.x, n: m.n, ms: +m.ms || 0, grab: Array.isArray(m.g) && m.g.length === 3 && m.g.every(v => N(v, 0, 1e5)) ? m.g : null, part: Array.isArray(m.p) && m.p.length === 3 && m.p.every(v => N(v, 0, 1e8)) ? m.p : null, look: Array.isArray(m.l) && m.l.length === 4 && m.l.every(v => N(v, 0, 1e5)) ? m.l : null, way: Array.isArray(m.w) && m.w.length === 3 && m.w.every(v => N(v, -1, 1e4)) ? [...m.w, typeof m.y === 'string' ? m.y.replace(/[^\w .:,-]/g, '').slice(0, 80) : ''] : null, tries: Array.isArray(m.T) && m.T.length === 8 && m.T.every(v => N(v, -1, 1e5)) ? m.T : null, asp: m.a, d, known: Array.isArray(m.K) ? m.K.slice(0, 99).filter(s => typeof s === 'string' && /^\w{1,8}:(\w{1,8}|\*)$/.test(s)) : null, b: Array.isArray(m.B) ? m.B.slice(0, 12).filter(b => Array.isArray(b) && [0, 1].every(i => N(b[i], -2e3, 5e3)) && N(b[2], 0, 1e3) && N(b[3], 0, 1e7)).map(b => ({ x: b[0], y: b[1], q: b[2], n: b[3], f: f3(b[4]) })) : [] };
}

/* ---------- the picture straight from the camera ----------
   The video on the page hands out a picture only when it is about to be shown, and getting its pixels through a canvas means waiting for the graphics chip. The browser can also give the camera's own
   pictures, as soon as they are there: brightness of every pixel and colour of every four. Raw is one such picture: it makes the pixels the eye asks for, the way a canvas of W x H would */
const YUV = [[0, .299, .114], [0, .2126, .0722], [1, .299, .114], [1, .2126, .0722]].map(([full, r, b]) => { const g = 1 - r - b, k = full ? 1 : 255 / 224; return { y: full ? 1 : 255 / 219, o: full ? 0 : 16, rv: 2 * (1 - r) * k, bu: 2 * (1 - b) * k, gu: -2 * b * (1 - b) / g * k, gv: -2 * r * (1 - r) / g * k }; });
class Raw {
  constructor() { this.b = new Uint8Array(0); this.m = YUV[0]; this.sig = ''; }
  static takes(f) { return (f.format === 'I420' || f.format === 'NV12') && !(f.rotation > 0) && !f.flip; }
  async take(f) {
    const n = f.allocationSize(); if (this.b.length !== n) this.b = new Uint8Array(n); const L = await f.copyTo(this.b), v = f.visibleRect || { width: f.codedWidth, height: f.codedHeight }; this.w = this.videoWidth = v.width; this.h = this.videoHeight = v.height;
    this.yo = L[0].offset; this.ys = L[0].stride; this.uo = L[1].offset; this.us = L[1].stride; if (f.format === 'NV12') { this.vo = this.uo + 1; this.st = 2; } else { this.vo = L[2].offset; this.st = 1; } this.img = null; return this;
  }
  /* where every column and row of a W x H copy lies in the picture: the pixel before it and how far on to the next (of 256) */
  size(W, H) { const s = [W, H, this.w, this.h, this.st].join(); if (s === this.sig) return; this.sig = s; const go = (n, m) => { const a = new Int32Array(n), f = new Int32Array(n), c = new Int32Array(n); for (let i = 0; i < n; i++) { const p = clamp((i + .5) * m / n - .5, 0, m - 1); a[i] = Math.min(m - 2, p | 0); f[i] = Math.round((p - a[i]) * 256); c[i] = Math.min((m + 1 >> 1) - 1, (p + .5) / 2 | 0); } return { a, f, c }; }; this.X = go(W, this.w); this.Y = go(H, this.h); }
  row(d, W, y, x0, x1) {
    const { b, X, Y, st } = this, { a, f, c } = X, m = this.m, k = m.y / 65536, o = m.o * m.y, r0 = this.yo + Y.a[y] * this.ys, r1 = r0 + this.ys, fy = Y.f[y], gy = 256 - fy, u0 = this.uo + Y.c[y] * this.us, v0 = this.vo + Y.c[y] * this.us, { rv, bu, gu, gv } = m;
    for (let x = x0, e = (y * W + x0) * 4; x < x1; x++, e += 4) { const p = r0 + a[x], q = r1 + a[x], fx = f[x], gx = 256 - fx, l = ((b[p] * gx + b[p + 1] * fx) * gy + (b[q] * gx + b[q + 1] * fx) * fy) * k - o, j = c[x] * st, u = b[u0 + j] - 128, v = b[v0 + j] - 128; d[e] = l + rv * v; d[e + 1] = l + gu * u + gv * v; d[e + 2] = l + bu * u; d[e + 3] = 255; }
  }
  into(d, W, H, [x0, y0, x1, y1]) { this.size(W, H); for (let y = y0; y < y1; y++) this.row(d, W, y, x0, x1); }
  rows(d, W, H, R) { this.size(W, H); for (let i = 0; i < R.length; i += 3) this.row(d, W, R[i], R[i + 1], R[i + 2]); }
  /* which of the usual ways to mix colours does this camera use? The one that looks like a canvas with the same picture. Returns how much they still differ, 0 to 255 */
  mix(f) {
    const W = Math.round(this.w / 3), H = Math.round(this.h / 3), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), s = 24, d = new Uint8ClampedArray(W * H * 4); let best = null; c.width = c.height = s;
    const P = []; for (const u of [.2, .5, .8]) for (const v of [.2, .5, .8]) { const X = Math.round(u * this.w) & ~1, Y = Math.round(v * this.h) & ~1; x.drawImage(f, X, Y, s, s, 0, 0, s, s); P.push([X, Y, x.getImageData(0, 0, s, s).data]); }
    for (const m of YUV) { let e = 0, n = 0; for (const [X, Y, g] of P) for (let j = 0; j < s; j += 2) for (let i = 0; i < s; i += 2) { const y = this.b[this.yo + (Y + j) * this.ys + X + i], q = (Y + j >> 1) * this.us + (X + i >> 1) * this.st, u = this.b[this.uo + q] - 128, v = this.b[this.vo + q] - 128, l = (y - m.o) * m.y, z = (j * s + i) * 4, a = [l + m.rv * v, l + m.gu * u + m.gv * v, l + m.bu * u]; for (let k = 0; k < 3; k++) e += Math.abs(clamp(a[k], 0, 255) - g[z + k]); n += 3; } e /= n; if (!best || e < best.e) best = { e, m }; }
    this.m = best.m; return best.e;
  }
}
/* takes the pictures of a camera straight away, once it is sure when each one was made and that this is quicker here. Until then, and whenever something is off, the page's video goes on as before.
   The camera's pictures carry a clock of their own: the same picture is looked up in the video, which knows the real moment (seen(t, sure) is called for each picture the video shows) */
class Direct {
  constructor(video, track, use) { this.v = video; this.k = track; this.use = use; this.on = false; this.why = ''; this.S = []; this.T = []; this.O = []; this.a = [[], []]; this.miss = 0; this.raws = [new Raw(), new Raw()]; this.at = -1e9; if (typeof MediaStreamTrackProcessor === 'undefined' || typeof VideoFrame === 'undefined') this.end('no'); else this.run(); }
  end(why) { this.why = why; this.on = false; this.over = true; if (this.rd) this.rd.cancel().catch(() => {}); this.rd = null; }
  async patch(f) { const s = 48, r = f.visibleRect, b = new Uint8Array(s * s * 4); await f.copyTo(b, { rect: { x: (r.x + (r.width - s) / 2) & ~1, y: (r.y + (r.height - s) / 2) & ~1, width: s, height: s }, format: 'RGBA' }); return b; }
  async run() {
    try { this.rd = new MediaStreamTrackProcessor({ track: this.k, maxBufferSize: 1 }).readable.getReader(); } catch (e) { return this.end('no'); }
    while (!this.over) {
      let q; try { q = await this.rd.read(); } catch (e) { return this.end('stopped'); } if (q.done) return this.end('stopped'); const f = q.value, t0 = now(), ts = f.timestamp / 1000; this.at = t0;
      try {
        if (this.over) return; if (!Raw.takes(f)) return this.end(`kind ${f.format} ${f.rotation || 0}`); this.T.push(ts); if (this.T.length > 12) this.T.shift();
        if (this.off == null) { const b = await this.patch(f); this.S.push([ts, b]); if (this.S.length > 6) this.S.shift(); continue; } if (this.d == null) { const R = this.raws[0]; await R.take(f); this.d = R.mix(f); this.raws[1].m = R.m; if (this.d > 4) return this.end('colours ' + Math.round(this.d)); }
        if (!this.on || now() - this.asked > 1500 || this.use.skip && this.use.skip(ts + this.off)) continue; // nobody asks for places, or the phone rests: then the picture isn't even copied
        const r = await (this.raws.find(r => !r.held) || Object.assign(new Raw(), { m: this.raws[0].m })).take(f); if (!this.on || this.over) continue; r.img = f; const t = ts + this.off; this.use(r, t); this.last = t;
      } catch (e) { return this.end('error ' + String(e && e.message || e).slice(0, 60)); } finally { try { f.close(); } catch (e) {} }
    }
  }
  /* the video shows a picture made at t. True: the camera's own pictures are used, so this one was looked at already */
  seen(t, sure) {
    if (this.over || !sure) return false; const n = this.asked = now();
    if (this.off == null) { this.find(t).catch(() => {}); return false; } if (this.wait && n > this.wait) { this.wait = 0; this.a = [[], []]; } if (!this.on) return false;
    const T = this.T, w = t - this.off, i = T.findIndex(s => s > w); /* the video may show a picture this way skipped: then there is a gap where it should be, which says nothing */
    if (T.some(s => Math.abs(s - w) < 3)) this.miss = 0; else if (i > 0 && T[i] - T[i - 1] < 45) this.miss++; else if (Math.abs(w - T[T.length - 1]) > 1000) this.miss++; if (this.miss > 8 || n - this.at > 400) { this.why = this.miss > 8 ? 'other clock' : 'no pictures'; this.on = this.sure = false; this.off = this.d = null; this.S = []; this.O = []; this.a = [[], []]; this.miss = 0; if ((this.again = (this.again || 0) + 1) > 5) this.end('clock'); return false; } return true;
  }
  async find(t) {
    if (this.busy) return; this.busy = true; this.tried = (this.tried || 0) + 1; let f = null; try { f = new VideoFrame(this.v, { timestamp: 0 }); const b = await this.patch(f), same = this.S.filter(([, c]) => { for (let i = 0; i < b.length; i++) if (b[i] !== c[i]) return false; return true; }); if (same.length === 1) this.O.push(t - same[0][0]); if (this.O.length > 9) this.O.shift(); const m = median(this.O); if (this.O.length > 7 && this.O.filter(o => Math.abs(o - m) < 2).length > 6) { this.off = m; this.S = []; this.tried = 0; } else if (this.tried > 300) this.end('no match'); } finally { if (f) f.close(); this.busy = false; }
  }
  /* the places of the picture made at t are on their way: how long that took, 15 pictures by the video, 15 by this way, three times. The quicker one stays. Measured with nothing else going on, as each way keeps the other waiting */
  sent(t) {
    if (this.over || this.off == null || this.d == null || this.wait || this.sure) return; const k = this.on ? 1 : 0, a = this.a[k]; a.push(now() - t); if (a.length % 15) return; if (this.a[1].length < 45) { this.on = !this.on; this.miss = 0; return; }
    [this.was, this.is] = this.a.map(L => median(L.filter((_, i) => i % 15 > 2))); if (this.is <= this.was) { this.sure = true; return; } this.on = false; if ((this.lost = (this.lost || 0) + 1) > 3) this.end('not quicker'); else this.wait = now() + 30000;
  }
  /* for the laptop: how old a picture is when its places leave the phone, by the video and by this way (ms), and how it stands: 1 = used, 0 = not (yet) */
  get tells() { return [this.on ? 1 : 0, this.was || -1, this.is || -1]; }
}

/* ---------- a phone back in place ----------
   An old still lies half see-through over the live picture. In five parts of the picture the edges of both are compared, so arrows can show which way the live picture still has to go:
   all the same way = aim or move it, round the middle = turn it, in or out = the height */
class Ghost {
  constructor(still) { this.s = still; this.w = still.naturalWidth || still.width; this.h = still.naturalHeight || still.height; this.at = -1e9; this.A = [0, 1].map(i => this.edges(still, 80 << 2 * i)); this.is = { a: [], ok: false, why: 'wait' }; }
  /* where the brightness changes, on a small copy with the shape of the still. As a share of the brightness there, so another light hardly matters */
  edges(src, long) {
    const k = long / Math.max(this.w, this.h), W = Math.round(this.w * k), H = Math.round(this.h * k), c = this.c || (this.c = canvas()), x = this.x || (this.x = c.getContext('2d', { willReadFrequently: true })); c.width = W; c.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), X = new Float32Array(W * H), Y = new Float32Array(W * H); for (let i = 0; i < L.length; i++) L[i] = Math.log(d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2] + 40);
    for (let y = 1; y < H - 1; y++) for (let q = 1; q < W - 1; q++) { const i = y * W + q; X[i] = clamp(L[i + 1] - L[i - 1], -.5, .5); Y[i] = clamp(L[i + W] - L[i - W], -.5, .5); } return { W, H, X, Y };
  }
  /* how far the part round (u, v) of the live picture lies from its place in the still, in pixels of B, looked for within n pixels round (sx, sy); q = how alike they are (1 = the same) */
  part(A, B, u, v, sx, sy, n) {
    const { W, H } = A, a = Math.round(W * .19), b = Math.round(H * .19), cx = Math.round(W * u), cy = Math.round(H * v); let best = null;
    for (let dy = sy - n; dy <= sy + n; dy++) for (let dx = sx - n; dx <= sx + n; dx++) {
      let ab = 0, aa = 0, bb = 0, m = 0; for (let y = cy - b; y <= cy + b; y++) { const y2 = y + dy; if (y < 1 || y >= H - 1 || y2 < 1 || y2 >= H - 1) continue; for (let x = cx - a; x <= cx + a; x++) { const x2 = x + dx; if (x < 1 || x >= W - 1 || x2 < 1 || x2 >= W - 1) continue; const i = y * W + x, j = y2 * W + x2, p = A.X[i], q = A.Y[i], r = B.X[j], s = B.Y[j]; ab += p * r + q * s; aa += p * p + q * q; bb += r * r + s * s; m++; } }
      if (m < a * b * 2) continue; const q = ab / (Math.sqrt(aa * bb) + 1e-6); if (!best || q > best.q) best = { q, dx, dy };
    } return best;
  }
  look(src) {
    const w = src.videoWidth || src.width, h = src.videoHeight || src.height; this.at = now(); if (w < 16) return this.is; if (Math.abs(w / h / (this.w / this.h) - 1) > .04) return this.is = { a: [], ok: false, why: 'turn' };
    /* in another light, or with the track gone from the floor, a part alone is not sure. But parts that all say the same are */
    const B = [0, 1].map(i => this.edges(src, 80 << 2 * i)), C = [], a = []; for (const v of [.24, .5, .76]) for (const u of [.24, .5, .76]) { const p = this.part(this.A[0], B[0], u, v, 0, 0, 13); if (p && p.q > .3) C.push({ u, v, p }); }
    const W0 = this.A[0].W, H0 = this.A[0].H, n = Math.max(W0, H0) * .07, near = p => C.filter(o => hyp(o.p.dx - p.dx, o.p.dy - p.dy) < n).length, most = C.length > 3 && C.some(o => near(o.p) > C.length / 2); for (const { u, v, p } of C) {
      const L = near(p); if (most && L < 2) continue; const f = this.part(this.A[1], B[1], u, v, p.dx * 4, p.dy * 4, 4); if (f && f.q > (most && L > C.length / 2 ? .2 : .3)) a.push({ u, v, dx: f.dx / B[1].W, dy: f.dy / B[1].H, far: hyp(f.dx, f.dy) / Math.max(B[1].W, B[1].H) });
    }
    return this.is = { a, ok: a.length > 2 && a.filter(p => p.far < .006).length >= a.length * .75 && a.every(p => p.far < .012), why: a.length > 2 ? '' : 'far' };
  }
  /* the knock between the still and now, with more parts compared; null when they don't clearly show the same */
  knocked(src, f) {
    this.look(src); if (this.is.why) return null; const B = [0, 1].map(i => this.edges(src, 80 << 2 * i)), P = []; for (const v of [.2, .5, .8]) for (const u of [.2, .4, .6, .8]) { const p = this.part(this.A[0], B[0], u, v, 0, 0, 13), g = p && p.q > .3 && this.part(this.A[1], B[1], u, v, p.dx * 4, p.dy * 4, 4); if (g && g.q > .3) P.push([u, v, u + g.dx / B[1].W, v + g.dy / B[1].H]); }
    if (P.length < 5) return null; const asp = this.w / this.h, res = q => { const K = knock(q, f, asp); return P.flatMap(p => { const a = K.to(p[0], p[1]); return [(a[0] - p[2]) / .003, (a[1] - p[3]) / asp / .003]; }); }, q = fitKnock(res, [0, 0, 0, 0]); if (!q) return null;
    const e = res(q), l = P.map((_, i) => hyp(e[2 * i], e[2 * i + 1])); return l.filter(v => v < 2).length >= Math.max(5, P.length * .6) ? q : null;
  }
  /* both pictures, the arrows, and green all round when it hangs right */
  paint(x, src, ox, oy, W, H, d) {
    if (now() - this.at > 250) this.look(src); x.drawImage(src, ox, oy, W, H); x.globalAlpha = .5; if (this.is.why !== 'turn') x.drawImage(this.s, ox, oy, W, H); x.globalAlpha = 1; const { a, ok } = this.is;
    if (ok) { x.strokeStyle = '#22c55e'; x.lineWidth = 8 * d; x.strokeRect(ox + 4 * d, oy + 4 * d, W - 8 * d, H - 8 * d); return; }
    for (const p of a) { const fx = ox + (p.u + p.dx) * W, fy = oy + (p.v + p.dy) * H, tx = ox + p.u * W, ty = oy + p.v * H, l = hyp(tx - fx, ty - fy); if (p.far < .006) { x.fillStyle = '#22c55e'; x.beginPath(); x.arc(tx, ty, 7 * d, 0, 7); x.fill(); continue; } const g = Math.max(1, 26 * d / l), ex = fx + (tx - fx) * g, ey = fy + (ty - fy) * g, n = Math.atan2(ty - fy, tx - fx); for (const [col, wd] of [['#000', 8], ['#f5b800', 4]]) { x.strokeStyle = col; x.lineWidth = wd * d; x.lineCap = 'round'; x.beginPath(); x.moveTo(fx, fy); x.lineTo(ex, ey); for (const s of [2.6, -2.6]) { x.moveTo(ex, ey); x.lineTo(ex + Math.cos(n + s) * 12 * d, ey + Math.sin(n + s) * 12 * d); } x.stroke(); } }
  }
  get says() { return this.is.ok ? 'back in place. Fix it well, then press Phone back in place again.' : { turn: 'the picture has another shape. Turn the phone the way it hung before.', far: 'the two pictures don\'t look alike yet. Move the phone until you see the same things in the same spots.', wait: 'comparing the pictures…' }[this.is.why] || 'move the phone the way the arrows point, until they turn into green dots.'; }
}

/* ---------- both cameras together ---------- */
/* only a part of the car is in the picture: its middle is then a few cm off */
const cut = d => { const p = d && d.px; if (!p) return false; const m = p[2] * .8; return p[0] < m || p[0] > 1 - m || p[1] < m * 1.6 || p[1] > 1 - m * 1.6; };
class Tracker {
  constructor(G, o) { this.G = G; this.o = o; this.T = []; this.lag = 0; this.lags = []; this.pits = {}; this.fit = new Map(); this.exact = false; this.how = ''; this.known = {}; this.maybe = {}; this.cam = [null, null]; this.spots = [[], []]; this.gaps = []; this.split = null; this.both = []; this.own = [[], []]; this.use = null; this.odd = {}; this.mix = {}; }
  /* what is known about how much later camera 2 comes, for each combination: the next race starts with it, or its first lap would be that much off */
  lagsOf() { return this.how ? { ...this.known, [this.how]: this.lag } : { ...this.known }; }
  /* which kind of times come in: x = the moment the phone took the picture, on one clock for both; v = when its video arrived, so an unknown bit later. The difference between
     the cameras is learned for each combination */
  clocks(s) { if (s === this.how) return; if (this.how) this.known[this.how] = this.lag; this.how = s; this.exact = s === 'xx'; this.lag = this.exact ? 0 : this.known[s] || 0; this.lags = []; for (const T of this.T) if (T) { T.m = []; T.hist = [[], []]; T.raw = [[], []]; } }
  /* a phone that was moved or zoomed after it was matched puts every car somewhere else. That shows when both see one car drive, the same way and as fast, in two places. (A toy of the same
     colour doesn't drive along.) split = { cm } from a second of that until the two agree again; one of them then can't be trusted */
  apart(c, k, t, ds) {
    if (!this.exact && this.lags.length < 15) return; const far = s => { const p = s.P[0], h = (s.t - p[0]) / 1000; return [(s.x - p[1]) / h, (s.y - p[2]) / h]; }, run = j => { const L = this.spots[j].filter(s => s.c === c && s.q >= .5 && t - s.t < 130 && s.P.length > 3 && s.t - s.P[0][0] > 350 && hyp(...far(s)) > 20); return L.length === 1 && L[0]; }, a = run(k); if (!a || a.t !== t) return; const d = ds.find(d => d.x === a.x && d.y === a.y); if (!d || d.minor || cut(d)) return;
    const O = this.own[k], l = O[O.length - 1], b = run(1 - k); if (d.px && (!l || hyp(l[2] - d.x, l[3] - d.y) > 4)) { O.push([d.px[0], d.px[1], d.x, d.y]); if (O.length > 300) O.shift(); } if (!b) return;
    const u = far(a), v = far(b), sp = Math.max(hyp(...u), hyp(...v)); if (hyp(u[0] - v[0], u[1] - v[1]) > sp * .6) return;
    const q = b.P[b.P.length - 2], h = Math.max(20, b.t - q[0]), e = (t - b.t) / h, cm = hyp(a.x - b.x - (b.x - q[1]) * e, a.y - b.y - (b.y - q[2]) * e) - (this.exact ? 0 : sp * .06), G = this.gaps; if (d.px) { const m = i => b.P[b.P.length - 1][i] + (b.P[b.P.length - 1][i] - q[i]) * e, o = k ? [m(3), m(4), d.px[0], d.px[1]] : [d.px[0], d.px[1], m(3), m(4)], z = this.both[this.both.length - 1]; if (!z || hyp(z[4] - d.x, z[5] - d.y) > 2) { this.both.push([...o, d.x, d.y]); if (this.both.length > 400) this.both.shift(); } }
    G.push([t, cm]); while (G.length > 10 && t - G[0][0] > 1000 || t - G[0][0] > 20000) G.shift(); // a second of it, or 10 sightings when they see the car together only now and then
    if (G.length < 10 || t - G[0][0] < 600) return; const m = median(G.map(g => g[1])); if (m > 15 && G.filter(g => g[1] > 12).length >= G.length * .8) this.split = { cm: Math.round(m), t }; else if (m < 10) this.split = null;
  }
  /* the two maps were lined up: everything remembered about how they differ is old */
  lined() { if (!this.exact) { this.lag = 0; this.lags = []; } /* a map that is off looks like a phone that is late: learned again */ this.fit.clear(); this.odd = {}; this.gaps = []; this.both = []; this.own = [[], []]; this.split = null; this.spots = [[], []]; for (const T of this.T) if (T) { T.m = []; T.b = null; T.raw = [[], []]; T.hist = [[], []]; T.last = null; } }
  /* something that looks like the car but never moves (a reflection, a toy, a bit of foam) must not win over the car that really drives. Every sighting belongs to a path: when one
     path of this colour travels and another has been still for a second somewhere else, the still one is left out, whichever camera sees it */
  moving(c, k, t, ds) {
    const rides = g => this.T.some((T, o) => T && o !== c && T.n > 8 && t - T.t < 500 && hyp(T.x - g.x - T.vx * (T.t - g.t) / 1000, T.y - g.y - T.vy * (T.t - g.t) / 1000) < 9); /* what goes along with another followed car is that car */
    for (const j of [0, 1]) this.spots[j] = this.spots[j].filter(s => t - s.t < 1500); const odd = (d, z = t - 6e5) => (this.odd[c] || []).some(o => hyp(o[0] - d.x, o[1] - d.y) < 3.5 && o[2] > z), L = this.spots[k], of = ds.map(d => {
      let s = null, m = 1e9; for (const o of L) if (o.c === c && o.t < t) { const e = hyp(o.x - d.x, o.y - d.y) - (o.still ? 0 : 1e-3); if (e < (t - o.at < 1000 || o.go ? 10 + 200 * Math.min(.5, (t - o.t) / 1000) : 4) && e < m) { m = e; s = o; } }
      const T = this.T[c], f = T && T.f, h = f ? (t - f.t) / 1000 : 9, v = f ? hyp(f.vx, f.vy) : 0, off = T && T.n > 8 && h < 3 && h > -.2 && v > 30 && hyp(d.x - f.x - f.vx * Math.min(h, .3), d.y - f.y - f.vy * Math.min(h, .3)) > 25 + v * Math.max(0, h) * 1.3 && Math.min(hyp(d.x - f.x, d.y - f.y), hyp(d.x - T.x, d.y - T.y)) > 14 + v * Math.max(0, h) * 1.3; if (s && off && !s.leap && m > Math.max(15, 3 + v * (t - s.t) / 770) && hyp(s.x - f.x, s.y - f.y) < 40) s = null; /* the path of the car itself doesn't go on over there */ if (!s) { L.push(s = { c, x: d.x, y: d.y, P: [], at: t, go: false }); s.from = [d.x, d.y]; if (off) s.leap = [t, d.x, d.y]; else if (odd(d)) s.leap = [1e15, d.x, d.y]; /* it was a false one before: first it has to move */ } if (s.leap && (hyp(d.x - s.leap[1], d.y - s.leap[2]) > 4 || t - s.leap[0] > 10000 && !odd(d))) s.leap = null; /* it turned up right beside the passing car and took over its path: proven false since it stands still there. A car that stops on such a spot later has no such proof and stays */ if (!s.leap && t - s.at > 200 && odd(d, s.at)) s.leap = [1e15, d.x, d.y]; s.t = t; s.x = d.x; s.y = d.y; s.q = d.minor || d.lent ? 0 : d.q; s.P.push([t, d.x, d.y, d.px ? d.px[0] : 0, d.px ? d.px[1] : 0]); while (t - s.P[0][0] > 1000) s.P.shift();
      if (s.P.some(p => hyp(p[1] - d.x, p[2] - d.y) > 5)) s.at = t; s.go = s.P.length > 4 && hyp(s.P[0][1] - d.x, s.P[0][2] - d.y) > 30; return s; });
    /* a driving car can't be somewhere else at once and stand there: such a spot has to move first, or be all there is for 10 s (a car that was put down) */
    if (of.some(s => s.leap)) { const K = ds.map((d, i) => !of[i].leap); of.forEach(q => { if (q.leap && [...this.spots[0], ...this.spots[1]].some(g => g.c === c && g.go && g.q >= .4 && !rides(g) && g.t > q.leap[0] + 100 && t - g.t < 400 && hyp(g.x - q.x, g.y - q.y) > 30)) this.wrongAt(c, q, t); }); ds = ds.filter((d, i) => K[i]); for (let i = K.length; i--;) if (!K[i]) of.splice(i, 1); if (!ds.length) return ds; }
    const go = [...this.spots[0], ...this.spots[1]].filter(s => s.c === c && s.go && s.q >= .4 && t - s.t < 400 && !rides(s)); if (!go.length) return ds; for (const q of of) if (!q.go && t - q.at > 200 && !go.some(g => hyp(g.x - q.x, g.y - q.y) < 30)) this.wrongAt(c, q, t);
    const out = ds.filter((d, i) => t - of[i].at < 1000 || go.some(s => hyp(s.x - d.x, s.y - d.y) < 30)); if (out.length < ds.length) { const T = this.T[c], g = ds.find(d => !out.includes(d)); if (T && hyp(T.x - g.x, T.y - g.y) < 8) { T.t = -1e9; T.m = []; T.f = null; T.b = null; T.trail = []; } } return out;
  }
  /* here something of its colour stood still while the car itself drove: remembered for ten minutes, or until the two maps are lined up again */
  wrongAt(c, q, t) { const L = this.odd[c] = (this.odd[c] || []).filter(o => t - o[2] < 6e5 && hyp(o[0] - q.x, o[1] - q.y) > 3); L.push([q.x, q.y, t]); if (L.length > 12) L.shift(); }
  /* how sure a camera is of a place, in cm2: far away one pixel covers much more floor, and mostly in the direction it looks. [xx, xy, yy] */
  blur(k, x, y) { const p = this.cam[k]; if (!p) return [.25, 0, .25]; const dx = x - p[0], dy = y - p[1], g = Math.max(1, hyp(dx, dy)), D2 = g * g + p[2] * p[2], a = (.0014 * D2 / p[2]) ** 2, b = .0014 ** 2 * D2, ux = dx / g, uy = dy / g; return [.1 + a * ux * ux + b * uy * uy, (a - b) * ux * uy, .1 + a * uy * uy + b * ux * ux]; }
  /* a car doesn't become another car on the spot. Another colour where a followed car is (its lights, a reflection) is that car itself, unless the other one is followed there too, or both are clearly there side by side */
  stay(t, dets) {
    const at = (T, d) => { const g = this.ahead(T, Math.max(0, Math.min(.4, (t - T.t) / 1000))); return hyp(d.x - T.x - g[0], d.y - T.y - g[1]); }, L = Object.keys(this.T).map(c => [+c, this.T[c]]).filter(([, T]) => T && T.n > 8 && t - T.t < 500); if (!L.length) return dets;
    const out = []; for (const d of dets) {
      if (L.some(([c, T]) => c === d.c && at(T, d) < 25)) { out.push(d); continue; } const O = L.filter(([c, T]) => c !== d.c && at(T, d) < 8 + .03 * hyp(T.vx, T.vy) && t - (T.real || -1e9) < 3000).sort((a, b) => at(a[1], d) - at(b[1], d))[0]; if (!O) { out.push(d); continue; }
      const own = dets.filter(e => e.c === O[0] && at(O[1], e) < 14); if (own.some(e => e.q >= .3 && !e.minor && d.q >= .35 && hyp(e.x - d.x, e.y - d.y) >= 5)) { out.push(d); continue; }
      if (own.length) for (const e of own) e.minor = false; else if (dets.some(e => e.c === O[0] && at(O[1], e) < 45)) out.push(d); /* its own colour shows a bit further on */ else if (!out.some(e => e.was != null && e.c === O[0])) { const o = d.B && d.B.own || d; out.push({ ...d, c: O[0], was: d.c, x: o.x, y: o.y, q: Math.min(.45, d.q), minor: false }); }
    } return out;
  }
  /* how far a car moves in h seconds from where it was seen last, [x, y] in cm. On the track it follows the bend: straight on it would leave the track, and was not known again when it came out of a tight bend */
  ahead(T, h) {
    const on = [T.vx * h, T.vy * h], v = hyp(T.vx, T.vy), G = this.G; if (h < .05 || v < 50 || G.free || !G.frac) return on; let K = T.lane;
    if (!K || K.t !== T.t || K.x !== T.x) { const f = G.frac(T.x, T.y), p = G.at(f), o = (T.y - p.y) * p.ux - (T.x - p.x) * p.uy, a = T.vx * p.ux + T.vy * p.uy; K = T.lane = { t: T.t, x: T.x, f, o, v: a, ok: a > .7 * v && Math.abs(o) < p.w / 2 + 4 }; }
    if (!K.ok) return on; const q = G.at(K.f + K.v * Math.min(h, .6) * G.dir / G.L); return [q.x - q.uy * K.o - T.x, q.y + q.ux * K.o - T.y];
  }
  /* one thing on the floor is one car. A white car looks so much like the floor that bits of every other car count as white too: where another followed car is, and its own colour shows, such a bit
     is no sign of this car, as long as this car is followed somewhere else or not at all */
  lent(t, dets) {
    const at = (c, d) => { const T = this.T[c]; if (!T || T.n < 9 || t - T.t > 400) return 99; const g = this.ahead(T, Math.max(0, t - T.t) / 1000); return hyp(d.x - T.x - g[0], d.y - T.y - g[1]); };
    for (const d of dets) { const a = at(d.c, d); d.lent = dets.some(o => o.c !== d.c && o.q >= .4 * d.q && hyp(o.x - d.x, o.y - d.y) < 7 && at(o.c, o) < Math.min(12, a - 4) && !dets.some(e => e !== o && e.c === o.c && at(e.c, e) + 3 < at(o.c, o))); } return dets;
  }
  /* two cars that came close together can have got each other's name. Whenever one picture shows both, each place is asked which name fits best there: when the names fit better the other way round for a while, they are put back.
     The laps of each name stay as they were counted */
  mixed(t, dets) {
    const L = []; for (const c in this.T) { const T = this.T[c]; if (!T || T.n < 9 || t - T.t > 400) continue; const g = this.ahead(T, Math.max(0, t - T.t) / 1000); L.push([+c, T.x + g[0], T.y + g[1]]); }
    const fit = (c, p) => { let m = 0; for (const d of dets) if (d.c === c && hyp(d.x - p[1], d.y - p[2]) < 6) m = Math.max(m, d.q * (d.minor ? .4 : 1)); return m; }, any = p => dets.some(d => hyp(d.x - p[1], d.y - p[2]) < 6);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], k = a[0] + '-' + b[0]; if (hyp(a[1] - b[1], a[2] - b[2]) < 9 || !any(a) || !any(b)) continue; const e = clamp(fit(a[0], b) + fit(b[0], a) - fit(a[0], a) - fit(b[0], b), -.6, .6), M = this.mix[k] || (this.mix[k] = { s: 0, n: 0 });
      M.s = Math.max(0, M.s * .97 + e); M.n = M.s > 0 ? M.n + 1 : 0; if (M.s < 2.5 || M.n < 8) continue; const A = this.T[a[0]], B = this.T[b[0]]; [A.L, B.L] = [B.L, A.L]; [A.seq, B.seq] = [B.seq, A.seq]; this.T[a[0]] = B; this.T[b[0]] = A; this.mix = {}; this.spots = this.spots.map(S => S.filter(s => s.c !== a[0] && s.c !== b[0])); return;
    }
  }
  /* the sightings of one camera (k = 0, 1) at time t */
  add(k, dets, t0) {
    const t = k ? t0 - this.lag : t0, by = {}; this.mixed(t, dets); dets = this.lent(t, this.stay(t, dets)); for (const d of dets) (by[d.c] || (by[d.c] = [])).push(d);
    for (const c in by) {
      if (this.use && !this.use(+c)) continue; // its colour is still known, so it isn't taken for another car, but it isn't followed
      let T = this.T[c], ds = by[c], b;
      ds = this.moving(+c, k, t, ds); this.apart(+c, k, t, by[c]); if (!ds.length) { if (T) T.odd = (T.odd || 0) + 1; continue; } T = this.T[c];
      /* a red car can show some pink. Whoever is followed where its colour is only a part of another car, while its colour clearly drives somewhere else, was mixed up: start again there */
      const part = d => d.minor || d.lent || dets.some(o => o.c !== d.c && o.q > d.q && hyp(o.x - d.x, o.y - d.y) < 9);
      if (T && t - T.t < 1200) {
        const dt = (t - T.t) / 1000, X = T.x + T.vx * dt, Y = T.y + T.vy * dt; let here = 0, there = 0; for (const d of ds) { const e = hyp(d.x - X, d.y - Y), p = part(d); if (e < 15) here = Math.max(here, d.q * (p ? .3 : 1)); else if (e > 30 && !p) there = Math.max(there, d.q); }
        T.odd = there >= .4 && here < there * .5 ? (T.odd || 0) + 1 : 0; if (T.odd > 7) { T.t = -1e9; T.trail = []; }
      }
      const fresh = T && t - T.t < 1200;
      if (fresh) {
        const sure = this.exact || this.lag || this.lags.length > 14, m = T.m[k], own = m && t - m.t < 200, base = own ? m : T, dt = (t - base.t) / 1000, go = this.ahead(T, dt), px = base.x + go[0], py = base.y + go[1], gate = Math.min(130, 14 + 270 * Math.abs(dt) + (own ? 0 : (sure ? .03 : .12) * hyp(T.vx, T.vy)));
        /* the other camera sees this car right now: then this sighting has to be in the same place */
        const o = T.m[1 - k], bk = (t - T.t) / 1000, gb = this.ahead(T, bk); if (o && sure && Math.abs(t - o.t) < 250) ds = ds.filter(d => hyp(d.x - T.x - gb[0], d.y - T.y - gb[1]) < (this.exact ? 22 : 12) + (.06 + Math.max(0, bk - .05) * .8) * hyp(T.vx, T.vy));
        const val = d => (d.minor || d.lent ? .3 : 1) * d.q * Math.exp(-(((d.x - px) ** 2 + (d.y - py) ** 2) / gate / gate) * 2); const way = Math.min(130, 14 + 1.25 * hyp(T.vx, T.vy) * Math.abs(dt)); /* unseen for a moment in a bend: it is not straight on, but never further than it drives */ ds = ds.filter(d => ((hyp(d.x - px, d.y - py) < gate || dt > .08 && hyp(d.x - base.x, d.y - base.y) < way && (hyp(d.x - base.x, d.y - base.y) < 42 || (d.x - base.x) * T.vx + (d.y - base.y) * T.vy > 0)) /* it can turn round in a tight bend, but not drive back a long way */ || bk > .25 && !part(d) && d.q >= .45 && hyp(d.x - T.x, d.y - T.y) < Math.min(130, 14 + 330 * bk) /* the speed it was lost with may be wrong: after a quarter of a second its own clear colour counts for more */) && !(d.minor && (t - T.t > 300 || this.taken(c, d, t))) && !d.lent); if (!ds.length) continue; b = ds.reduce((a, d) => val(d) > val(a) ? d : a);
      } else { ds = ds.filter(d => !part(d) && d.q >= .2 && !this.taken(c, d, t)); if (!ds.length) continue; b = ds.reduce((a, d) => d.q > a.q ? d : a); if (!this.real(+c, t, b)) continue; }
      if (cut(b)) { const o = T && T.m[1 - k]; if (o && Math.abs(t - o.t) < 150 && !cut(o.d) && !o.d.minor && o.d.q >= .5) continue; } // the other camera sees all of it
      let x = 0, y = 0, w = 0; for (const d of ds) if (hyp(d.x - b.x, d.y - b.y) < 9) { x += d.x * d.q; y += d.y * d.q; w += d.q; } this.see(+c, k, t, x / w, y / w, b);
    }
    this.pitTick(t);
  }
  /* a car turns up where none was followed. A clear colour counts at once. A weak one can be the coloured grain of a dark picture or a hand in warm light: then it first has to drive like a car, or stand still for a while */
  real(c, t, d) {
    if (d.s == null || d.s >= .66 && d.q >= .3) { this.maybe[c] = null; return true; }
    let L = (this.maybe[c] || []).filter(p => t - p.t < 1600); const l = L[L.length - 1]; if (l && hyp(d.x - l.x, d.y - l.y) > 12 + .35 * Math.abs(t - l.t)) L = []; L.push({ t, x: d.x, y: d.y, q: d.q }); this.maybe[c] = L;
    const a = L[0], span = t - a.t, far = hyp(d.x - a.x, d.y - a.y); let way = 0, leap = 0; for (let i = 1; i < L.length; i++) { const e = hyp(L[i].x - L[i - 1].x, L[i].y - L[i - 1].y); way += e; leap = Math.max(leap, e); }
    const ok = L.length >= 6 && span >= 450 && far > 28 && way < far * 1.3 && leap < far * .45 || L.length >= 8 && span >= 1200 && far < 3 && way < 1.2 * L.length && median(L.map(p => p.q)) >= .4; if (ok) this.maybe[c] = null; return ok;
  }
  /* is another car already followed right here? then a bit of colour is no new car */
  taken(c, d, t) { return this.T.some((T, o) => T && o !== +c && T.n > 5 && Math.abs(t - T.t) < 250 && hyp(T.x + T.vx * (t - T.t) / 1000 - d.x, T.y + T.vy * (t - T.t) / 1000 - d.y) < 9); }
  see(c, k, t, x, y, d) {
    [x, y] = this.agree(c, k, t, x, y, d); const X = x, Y = y, real = d && d.was == null; [x, y] = this.blend(c, k, t, x, y, d); let T = this.T[c]; if (!T || t - T.t >= 1200) T = this.T[c] = { x, y, vx: 0, vy: 0, t, m: [], n: 0, hist: [[], []], L: T ? T.L : {}, trail: T ? T.trail : [], a: 0, still: 0 };
    if (real) T.real = t; const own = T.m[k] && t - T.m[k].t < 200 ? T.m[k] : null, prev = own || (T.last && T.last.t < t ? T.last : null); T.n++;
    if (own && t > own.t) { const dt = (t - own.t) / 1000, g = Math.min(.5, dt * 14); T.vx += ((x - own.x) / dt - T.vx) * g; T.vy += ((y - own.y) / dt - T.vy) * g; }
    else if (prev && !own) { const dt = Math.max(.02, (t - prev.t) / 1000); const g = T.n < 4 || t - prev.t > 200 ? 1 : t - prev.t > 75 ? .5 : 0; /* seen only now and then, by turns: the speed would stay what it was before the bend */ T.vx += ((x - prev.x) / dt - T.vx) * g; T.vy += ((y - prev.y) / dt - T.vy) * g; }
    const v = hyp(T.vx, T.vy); if (v > 25) T.a = Math.atan2(T.vy, T.vx);
    this.nose(T, t, d, v);
    /* the pictures of one phone can arrive later than those of the other: a car seen by both tells how much */
    const H = T.hist; H[k].push([t, x, y]); while (H[k].length && t - H[k][0][0] > 700) H[k].shift(); if (v > 50 && T.n > 5) this.late(H[1 - k], k, t, x, y);
    const P = { t, x, y, k, d, X, Y }; /* a line is timed with the places of one camera as it sees them: the gliding shift between two cameras would move the moment */ if (prev && t > prev.t && T.n > 1) for (const l of this.G.lines) this.line(c, T, l, prev, P); T.m[k] = P; if (!T.last || t >= T.last.t) T.last = P;
    this.steady(T, t, x, y, d, k); if (t >= T.t) { T.x = x; T.y = y; T.t = t; T.trail.push([T.f.x, T.f.y, t]); if (T.trail.length > 70) T.trail.shift(); } if (T.n > 1) this.pit(c, T, t, x, y, d);
  }
  /* which way the nose of the car points (T.h). T.a is the way it travels: a sliding car points somewhere else. The camera sees how the long side of the car lies, but not which end is the front: that
     is where it drove to when it was found, and from then on it turns along. A car that drives backwards at speed for a third of a second had its ends mixed up */
  nose(T, t, d, v) {
    const half = a => Math.atan2(Math.sin(2 * a), Math.cos(2 * a)) / 2, turn = a => Math.atan2(Math.sin(a), Math.cos(a)); if (T.h == null) { if (v <= 25) return; T.h = T.a; T.hv = 0; T.ht = t; T.back = 0; return; }
    const dt = clamp(t - T.ht, 0, 400) / 1000, w = !d || d.a == null || d.minor || cut(d) ? 0 : clamp((d.q - .45) / .3, 0, 1) * (d.l == null ? 1 : clamp((d.l - 1.5) / .5, 0, 1)) /* half hidden behind another car it looks round */; const a0 = T.a0 ?? T.a; T.a0 = T.a; if (!w) { if (t - T.ht > 100 && v > 25) { T.h = turn(T.h + turn(T.a - a0)); T.hv = 0; T.ht = t - 101; } return; } /* not seen well for a moment: it turns along with the way it drives */ T.ht = Math.max(T.ht, t); T.h += T.hv * dt;
    const e = half(d.a - T.h), far = Math.abs(e) > .5 && dt < .3; T.off = far ? (T.off || 0) + 1 : 0; if (far && T.off < 4) return; const g = dt > .3 || far ? 1 : .45 * w; T.h = turn(T.h + e * g); if (far && v > 60 && Math.cos(T.h - T.a) < 0) T.h = turn(T.h + Math.PI); /* starting again: the end that goes first is the front */ if (dt > .005) T.hv = clamp(T.hv + e * .12 * w / dt, -25, 25) * (dt > .3 ? 0 : 1);
    if (v > 60 && Math.cos(T.h - T.a) < -.2) { T.back += dt; if (T.back > .3) { T.h = turn(T.h + Math.PI); T.back = 0; } } else T.back = 0;
  }
  /* the matching spots are never perfect, so the two cameras put the same car a few cm apart. Every car they both see tells how much, there on the track: this is remembered
     per place and shared between them (the camera that sees the car biggest is trusted most), so a car doesn't jump when one takes over from the other */
  agree(c, k, t, x, y, d) {
    const T = this.T[c], R = T && T.raw || [[], []], C = 25, i = Math.round(x / C), j = Math.round(y / C), u0 = this.cam[k] && this.blur(k, x, y), s = u0 ? 1 / Math.sqrt(u0[0] + u0[2]) : d && d.px ? d.px[2] : 1, H = R[k], ok = !!d && !d.minor && d.q >= .75 && !cut(d); if (T) { T.raw = R; H.push([t, x, y, s, ok]); if (H.length > 4) H.shift(); }
    const o = R[1 - k], b = o[o.length - 1], a = o[o.length - 2]; if (T && ok && b && b[4] && (!a || a[4]) && t >= b[0] && t - b[0] < 70 && (this.exact || this.lags.length > 14)) {
      const e = a && b[0] - a[0] < 120 ? (t - b[0]) / (b[0] - a[0]) : t - b[0] < 2 ? 0 : null; if (e != null) {
        const q = [x - b[1] - (b[1] - a?.[1] || 0) * e, y - b[2] - (b[2] - a?.[2] || 0) * e]; if (hyp(...q) < 25) { const m = i + ',' + j, g = this.fit.get(m) || { i, j, n: 0, x: 0, y: 0, w: .5 }; g.n = Math.min(60, g.n + 1); const u = 1 / g.n, z = k ? -1 : 1, w = k ? b[3] ** 2 / (s * s + b[3] ** 2) : s * s / (s * s + b[3] ** 2); g.x += (q[0] * z - g.x) * u; g.y += (q[1] * z - g.y) * u; g.w += (w - g.w) * u; this.fit.set(m, g); }
      } }
    if (!this.fit.size) return [x, y]; let X = 0, Y = 0, S = .35, Z = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const g = this.fit.get((i + u) + ',' + (j + v)); if (!g) continue; const f = Math.exp(-((g.i * C - x) ** 2 + (g.j * C - y) ** 2) / 900) * Math.min(1, g.n / 8), h = k ? g.w : g.w - 1; X += g.x * f * h; Y += g.y * f * h; S += f; }
    return [x + X / S, y + Y / S];
  }
  /* what is still left between the two cameras: the one that sees the car worst (far away, only a part) moves over to the other. When only one of them sees the car that shift
     fades away slowly, so the place glides from one camera to the other and never jumps */
  blend(c, k, t, x, y, d) {
    const T = this.T[c], f = T && T.f; if (!f || t - T.t >= 1200) return [x, y]; const B = T.b || (T.b = [[0, 0, t], [0, 0, t]]), b = B[k], o = T.m[1 - k], dt = clamp(t - b[2], 0, 500) / 1000; b[2] = t;
    const both = o && Math.abs(t - o.t) < 300; if (!both) { const z = Math.exp(-dt / .8); b[0] *= z; b[1] *= z; return [x - b[0], y - b[1]]; }
    /* against where the other camera has it, not against the steady place: in a fast corner that one runs behind, which is no difference between the cameras */
    const h = (t - o.t) / 1000, z1 = B[1 - k], ex = x - b[0] - (o.X - z1[0]) - f.vx * h, ey = y - b[1] - (o.Y - z1[1]) - f.vy * h, R = q => { const r = this.blur(q ? 1 - k : k, x, y), e = q ? o.d : d; return (r[0] + r[2]) * (cut(e) ? 20 : 1) * (e && e.minor ? 9 : 1); }, r0 = R(0), r1 = R(1);
    /* the further apart in time, the less it says: the car may have turned in between */
    if (hyp(ex, ey) < 30) { const g = Math.min(.5, dt * 5) / (1 + (750 * h * h) ** 2) / (r0 + r1), g0 = g * r0, g1 = g * r1; b[0] += ex * g0; b[1] += ey * g0; z1[0] -= ex * g1; z1[1] -= ey * g1; }
    /* both see the car: what the two shifts have in common is no difference between the cameras. Left alone it stays for good (a car standing in the pit was shown 5 cm further), so it glides away while the car stands (nearly) still; on a driving car that would only add wobble */
    const z = Math.min(1, dt * 4) * clamp(1.5 - hyp(f.vx, f.vy) / 20, 0, 1), u = B[1 - k], w = r0 / (r0 + r1); for (const i of [0, 1]) { const m = (b[i] * (1 - w) + u[i] * w) * z; b[i] -= m; u[i] -= m; } return [x - b[0], y - b[1]];
  }
  /* one steady place and speed per car out of all sightings: a car can't change its speed at once, so a single sighting that is a bit off only counts partly, and least in the
     direction in which that camera sees worst */
  steady(T, t, x, y, d, k) {
    const m = 1 + (d && d.q < .5 ? 4 : 0) + (d && d.minor ? 12 : 0) + (cut(d) ? 16 : 0), r = this.blur(k, x, y).map(v => v * m), f = T.f; if (!f || t - f.t > 400 || t < f.t - 60) { T.f = { t, x, y, vx: T.vx, vy: T.vy, a: r, b: [0, 0, 0], c: [9e4, 0, 9e4], far: 0 }; return; }
    /* a, b, c: how unsure place, place with speed, and speed are, each as [xx, xy, yy] */
    const h = Math.max(0, t - f.t) / 1000, A = 5e5, I = [1, 0, 1], a = I.map((i, j) => f.a[j] + 2 * h * f.b[j] + h * h * f.c[j] + i * A * h ** 4 / 4), b = I.map((i, j) => f.b[j] + h * f.c[j] + i * A * h ** 3 / 2), c = I.map((i, j) => f.c[j] + i * A * h * h);
    const ex = x - f.x - f.vx * h, ey = y - f.y - f.vy * h; if (hyp(ex, ey) > 25 && ++f.far > 2) { T.f = null; return this.steady(T, t, x, y, d, k); }
    const s = a.map((v, j) => v + r[j]), n = s[0] * s[2] - s[1] * s[1], S = [s[2] / n, -s[1] / n, s[0] / n], far = hyp(ex, ey) > 25 ? 0 : 1, mul = (p, q) => [p[0] * q[0] + p[1] * q[1], p[0] * q[1] + p[1] * q[2], p[1] * q[0] + p[2] * q[1], p[1] * q[1] + p[2] * q[2]], K = mul(a, S).map(v => v * far), V = mul(b, S).map(v => v * far);
    const less = (M, L, N) => [M[0] - L[0] * N[0] - L[1] * N[1], M[1] - (L[0] * N[1] + L[1] * N[2] + L[2] * N[0] + L[3] * N[1]) / 2, M[2] - L[2] * N[1] - L[3] * N[2]];
    T.f = { t: Math.max(t, f.t), x: f.x + f.vx * h + K[0] * ex + K[1] * ey, y: f.y + f.vy * h + K[2] * ex + K[3] * ey, vx: f.vx + V[0] * ex + V[1] * ey, vy: f.vy + V[2] * ex + V[3] * ey, a: less(a, K, a), b: less(b, K, b), c: less(c, V, b), far: far ? 0 : f.far };
  }
  late(h, k, t, x, y) {
    if (this.exact) return; // both give the moment itself on one clock. A phone that hangs differently puts a car further along the track: that was taken for a phone that is late, and spoiled the places even more
    let b = null; for (let i = 1; i < h.length; i++) { const p = h[i - 1], q = h[i], dx = q[1] - p[1], dy = q[2] - p[2], l = dx * dx + dy * dy; if (l < 1 || q[0] - p[0] > 120) continue; const u = ((x - p[1]) * dx + (y - p[2]) * dy) / l; if (u < 0 || u > 1) continue; const e = hyp(x - p[1] - dx * u, y - p[2] - dy * u); if (e < 6 && (!b || e < b.e)) b = { e, t: p[0] + (q[0] - p[0]) * u }; }
    if (!b) return; const s = (t - b.t) * (k ? 1 : -1); this.lags.push(s + this.lag); if (this.lags.length > 61) this.lags.shift(); if (this.lags.length >= 15) this.lag += clamp(median(this.lags) - this.lag, -20, 20);
  }
  /* a line counts once the car is 2.5 cm past it; the time is when its middle was on it. Going back over the line has to be undone first */
  line(c, T, l, p, q) {
    const own = p.k === q.k && p.X != null, a = side(l, own ? p.X : p.x, own ? p.Y : p.y), b = side(l, own ? q.X : q.x, own ? q.Y : q.y), S = T.L[l.k] || (T.L[l.k] = { pend: null, last: 0, dir: 0, owe: 0 });
    if ((a.s < 0) !== (b.s < 0)) {
      const u = a.s / (a.s - b.s), at = a.d + (b.d - a.d) * u, lat = Math.abs(at), inPit = !!this.pits[c] && this.pits[c].ph !== 'maybe';
      if (inPit ? l.pit && lat < 95 : at < l.hi && at > -l.lo) { const dir = b.s >= 0 ? 1 : -1, P = S.pend;
        /* by: which cameras saw it cross. One that sees it a bit further back again takes back only its own word: the lap was lost when it then didn't see the car any more. near: it was past the line just before, so this is a car backing up */
        if (P && P.dir === -dir) { P.by[q.k] = 0; if (!P.by[0] && !P.by[1]) S.pend = dir < 0 && S.dir > 0 && P.t - (S.near || 0) < 3000 ? { dir, t: p.t + (q.t - p.t) * u, by: [+!q.k, +!!q.k] } : null; } else { const by = P ? P.by : [0, 0]; by[q.k] = 1; S.pend = { dir, t: p.t + (q.t - p.t) * u, by }; } }
      else if (this.G.free && !inPit && b.s >= 0 && at < l.hi + 40 && at > -l.lo - 40 && this.o.wrong) this.o.wrong(c, l.k, true);
    }
    /* it was well before the line after it was counted last: only then it can count again. A car that crashed and stands on the line, a bit to and fro for two phones, counts once */
    if ((b.s < -12 || hyp(q.x - l.x, q.y - l.y) > 70) && q.t - S.last > 700) S.arm = true; // or it has been well away from it: in a hairpin a car may come only a few cm behind the line
    /* one phone takes over from the other right on the line: the first saw it just before the line, the second just past it, so neither saw it cross. That lost a lap now and then */
    if (b.d < l.hi && b.d > -l.lo && !this.pits[c]) {
      if (b.s < 0) S.pre = { t: q.t, s: b.s }; else if (S.pre && !S.pre.up) S.pre.up = { t: q.t, s: b.s };
      const f = S.pre, g = f && f.up; if (!S.pend && b.s > 2.5 && b.s < 60 && g && g.t - f.t < 500 && f.s > -60) { const t = f.t + (g.t - f.t) * f.s / (f.s - g.s); S.pre = null; if (!S.last || t - S.last > 700 && S.arm) S.pend = { dir: 1, t, by: [1, 1] }; }
    }
    if (!S.pend && b.s > 2.5 && b.s < 60 && b.d < l.hi && b.d > -l.lo) S.near = q.t;
    /* the same for a step back that only one camera saw */
    if (S.pend && S.pend.dir < 0 && q.t - S.pend.t > 100 && b.s > 8 && b.s < 60 && b.d < l.hi && b.d > -l.lo) S.pend = null;
    /* it owes a crossing because it went back over the line, but here it drives well past it: one camera only put it back for a moment, or nobody saw it return. Left standing, that swallowed the next real lap */
    if (S.owe && !S.pend && b.s > 8 && b.s < 60 && b.d < l.hi && b.d > -l.lo && q.t > S.owe) S.owe = 0;
    if (!S.pend || b.s * S.pend.dir < 2.5) return; const { dir, t } = S.pend; S.pend = null; if (dir === S.dir && Math.abs(t - S.last) < 700) return;
    if (dir < 0) { const o = T.m[1 - q.k]; if (o && Math.abs(q.t - o.t) < 300 && side(l, o.X ?? o.x, o.Y ?? o.y).s > 0 || t - S.last < 700 && T.vx * l.ux + T.vy * l.uy > 20) return; } // it stands or drives on past the line: only one camera puts it a bit further back
    const lastT = S.last; S.last = t; S.dir = dir; const Q = T.seq || (T.seq = []); // the lines it counted at, newest last
    /* back over the line it counted at last: it still has to return, and that return is no new lap. Back over another line is how a tight bend looks when its line cuts the lane before the bend too: the crossing that follows is the real one */
    if (dir < 0) { const own = !Q.length || Q[Q.length - 1] === l.k; T.back = (T.back || 0) + 1; if (own) { Q.pop(); S.owe = t; } if ((own || T.back > 1) && this.o.wrong) this.o.wrong(c, l.k); return; } T.back = 0; if (S.owe && t - S.owe < 20000 && lastT) { S.owe = 0; Q.push(l.k); return; } S.owe = 0; if (lastT && !S.arm) return; S.arm = false; Q.push(l.k); if (Q.length > 6) Q.shift();
    /* it got here, so it drove on after it went back over another line: through a tight bend, or past the end of a line beside its lane, nobody sees it return there. That swallowed the next real one */
    for (const k in T.L) if (k !== l.k && T.L[k].owe && T.L[k].owe < t) T.L[k].owe = 0; this.o.line(c, l.k, t);
  }
  /* pit lane: the same messages the pit lane under a camera of its own sends */
  pit(c, T, t, x, y, d) {
    const L = this.G.pit; if (!L) return; const q = L.proj(x, y), send = m => this.o.pit(c, m), pv = T.pq; T.pq = { s: q.s, d: q.d, t, x, y }; const [GI, GO] = L.gates, me = { x, y }, wide = Math.max(L.hw, GI.a, GI.b); let S = this.pits[c];
    if (!S) { const u = pv && t - pv.t < 1500 ? through(GI, pv, me) : null; if (u == null || q.s > L.L) return; S = this.pits[c] = { ph: 'maybe', tIn: pv.t + (t - pv.t) * u, P: [], vmax: 0, box: -1, need: 0, moves: 0 }; }
    S.seen = t; if (S.ph === 'maybe') { if (q.d > (q.s < 12 ? wide : L.hw) + 2 || side(GI, x, y).s < 0) { delete this.pits[c]; return; } if (q.s < Math.min(18, L.boxes[0].s * .45)) return; S.ph = 'lane'; send({ k: 'in', t: S.tIn }); }
    S.P.push([t, x, y, d.a]); while (t - S.P[0][0] > 700) S.P.shift(); const w = S.P.filter(p => t - p[0] <= 330), sp = t - w[0][0];
    if (S.ph !== 'lock' && sp >= 150) { const v = hyp(x - w[0][1], y - w[0][2]) / sp * 1000; if (v < 1500) { S.vmax = Math.max(S.vmax, v); if (t - (S.vT || 0) > 250) { S.vT = t; send({ k: 'spd', v }); } } }
    const mean = j => median(S.P.map(p => p[j])), sx = mean(1), sy = mean(2), still = t - S.P[0][0] > 480 && S.P.every(p => hyp(p[1] - sx, p[2] - sy) < 1.3), away = b => { const q = side(b, x, y); return [Math.abs(q.s), Math.abs(q.d)]; }, k = L.boxes.findIndex(b => { const [l, w] = away(b); return l < L.bl / 2 && w < Math.max(L.bw / 2, 7); }), taken = Object.entries(this.pits).some(([o, z]) => +o !== c && z.box === k && (z.ph === 'lock' || z.ph === 'go'));
    const fit = () => { const b = L.boxes[k], m = side(b, sx, sy), off = Math.max(0, hyp(Math.max(0, Math.abs(m.s) - (L.bl - BOX[0]) / 2), Math.max(0, Math.abs(m.d) - (L.bw - BOX[1]) / 2)) - .7), // a bigger box leaves more room for a good stop
         as = S.P.map(p => { let e = p[3] - Math.atan2(b.uy, b.ux); e = ((e + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2; return e; }), ang = Math.max(0, Math.abs(median(as)) * 180 / Math.PI - 4); return { fit: Math.round(clamp(100 - 10 * off - 1.5 * ang, 0, 100)), off: Math.round(off * 10) / 10, ang: Math.round(ang), over: 0 }; };
    if (S.ph === 'lane' && k >= 0 && !taken) { if (still) { const f = fit(); Object.assign(S, { ph: 'lock', box: k, tLock: S.P[0][0], lk: [sx, sy], fit: f.fit, need: this.o.need(f.fit, 0) }); send({ k: 'lock', box: k, t: S.tLock, need: S.need, ...f }); } else if (t - (S.lT || 0) > 250) { S.lT = t; send({ k: 'live', box: k, fit: fit().fit }); } }
    else if (S.ph === 'lock') {
      const m = hyp(x - S.lk[0], y - S.lk[1]); if (k !== S.box && m > CAR_L * .8) { S.ph = 'left'; send({ k: 'early', t, owe: Math.max(0, S.need - (t - S.tLock)) }); }
      else if (still && k === S.box && hyp(sx - S.lk[0], sy - S.lk[1]) > 1.5) { const f = fit(); S.lk = [sx, sy]; S.moves++; S.fit = f.fit; S.need = this.o.need(f.fit, S.moves); send({ k: 'move', need: S.need, moves: S.moves, fit: f.fit }); }
    }
    const u = pv && S.ph !== 'maybe' ? through(GO, pv, me, 6) : null;
    if (u != null) this.out(c, S, pv.t + (t - pv.t) * u); else if (S.ph !== 'maybe' && q.s > L.L + 25) this.out(c, S, t); // drove out beside the line
    else if (q.d > L.hw + 8 || q.s < -8) { if (!S.away) S.away = t; else if (t - S.away > 600) { delete this.pits[c]; send({ k: 'lost' }); } } else S.away = 0;
  }
  out(c, S, t) { delete this.pits[c]; this.o.pit(c, { k: 'out', t, lane: Math.round(t - S.tIn), vmax: Math.round(S.vmax), stop: S.tLock != null, box: Math.max(0, S.box), fit: S.fit ?? null, need: S.need, moves: S.moves }); }
  pitTick(t) { for (const c in this.pits) { const S = this.pits[c]; if (S.ph === 'lock' && t - S.tLock >= S.need) { S.ph = 'go'; this.o.pit(+c, { k: 'go', t: S.tLock + S.need }); } if (t - S.seen > (S.ph === 'lock' ? 8000 : 2000)) { delete this.pits[c]; if (S.ph !== 'maybe') this.o.pit(+c, { k: 'lost' }); } } }
  /* where a car is right now, for drawing; null when no camera has seen it for a while */
  pos(c, t) { const T = this.T[c]; if (!T || T.n < 2 || t - T.t > 1500) return null; const f = T.f || T, dt = clamp(t - f.t, 0, 120) / 1000; return { x: f.x + f.vx * dt, y: f.y + f.vy * dt, a: T.a, h: T.h == null ? T.a : T.h + (T.hv || 0) * dt, v: hyp(f.vx, f.vy), age: t - T.t, k: T.last ? T.last.k : 0, m: T.m, trail: T.trail }; }
}

/* ---------- the demo: an invented room, two pretend phones ---------- */
const DEMO_D = () => ({ w: 425, h: 265, width: 32, closed: true, dir: 1, pts: [[70, 100], [215, 94], [350, 102], [388, 158], [345, 220], [268, 204], [215, 158], [162, 176], [130, 230], [66, 228], [38, 162]], sf: 0, sec: .45, sec2: .72, mt: { pit: { on: true, P: [[112, 74], [185, 52], [235, 52], [318, 76]], hw: 9 } } });
const DEMO_CARS = [['Yellow', '#f5d000'], ['White', '#f2f2f0'], ['Pink', '#ff5fa8'], ['Red', '#c8161c']];
class Demo {
  constructor(samples, o = {}) {
    this.o = o; this.D = DEMO_D(); this.D.sf = .1; this.G = layout(this.D, samples, 1); this.t = 0; this.W = o.W || 1280; this.H = Math.round(this.W * 9 / 16); this.lag = o.lag ?? 70; this.hist = [];
    this.cams = [[70, -40, 200, 125, 150], [345, -40, 200, 300, 150]].map(c => this.cam(...c)); this.path();
    this.cars = DEMO_CARS.map(([name, color], i) => ({ name, color, s: this.G.L * (.95 - i * .06), v: 0, top: [205, 211, 200, 194][i], off: [-5, 5, -4, 6][i], ph: 'race', cross: [], want: 0 })); this.wall();
  }
  cam(x, y, z, tx, ty) {
    const n = v => { const l = hyp(...v); return v.map(a => a / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], f = n([tx - x, ty - y, -z]), r = n(X([0, 0, 1], f)), d = X(r, f), F = .714; // d points down in the picture: what is close to the phone is at the bottom
    const pr = (px, py, pz = 0) => { const q = [px - x, py - y, pz - z], c = q[0] * f[0] + q[1] * f[1] + q[2] * f[2]; return [.5 + F * (q[0] * r[0] + q[1] * r[1] + q[2] * r[2]) / c, .5 + F * (this.W / this.H) * (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / c]; };
    const pts = [[38, 110], [385, 110], [388, 215], [40, 225], [215, 94], [215, 160], [130, 230], [300, 212], [150, 60], [280, 60]].map(p => [...pr(...p), ...p]).filter(p => p[0] > .03 && p[0] < .97 && p[1] > .03 && p[1] < .97);
    const c = document.createElement('canvas'); c.width = this.W; c.height = this.H; return { pr, pts, c, x: c.getContext('2d'), pos: [x, y, z] };
  }
  /* the floor and the track seen from each phone: drawn once from above, then put in perspective */
  wall() {
    const K = 4, X0 = -140, Y0 = -30, w = 720, h = 420, c = document.createElement('canvas'); c.width = w * K; c.height = h * K; const x = c.getContext('2d'), { S, lines, pit } = this.G; let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647;
    for (let j = 0; j < h; j += 14) for (let i = -((j / 14) % 3) * 30; i < w; i += 90) { const l = 118 + rnd() * 26; x.fillStyle = `rgb(${l * 1.12 | 0},${l * .98 | 0},${l * .8 | 0})`; x.fillRect(i * K, j * K, 90 * K, 14 * K); x.fillStyle = 'rgba(40,28,16,.35)'; x.fillRect(i * K, j * K, 90 * K, 2); x.fillRect(i * K, j * K, 2, 14 * K); }
    x.scale(K, K); x.translate(-X0, -Y0); x.lineCap = x.lineJoin = 'round'; const road = (P, wd, col) => { x.strokeStyle = col; x.lineWidth = wd; x.beginPath(); P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); };
    if (pit) { road(this.lane, 23, '#e9e6de'); } road([...S, S[0]], 38, '#e9e6de'); road([...S, S[0]], 32, '#77777a'); if (pit) { road(this.lane, 18, '#6c6e76'); x.lineWidth = 1; for (const b of pit.boxes) { x.save(); x.translate(b.x, b.y); x.rotate(Math.atan2(b.uy, b.ux)); x.strokeStyle = '#fff'; x.strokeRect(-9, -5.5, 18, 11); x.restore(); } }
    for (const l of lines) { x.save(); x.translate(l.x, l.y); x.rotate(Math.atan2(l.uy, l.ux)); if (l.k === 'fin') for (let i = -16; i < 16; i += 4) for (const j of [0, 1]) { x.fillStyle = ((i / 4 + j) & 1) ? '#111' : '#fff'; x.fillRect(j * 3 - 3, i, 3, 4); } else { x.fillStyle = '#f5b800'; x.fillRect(-1, -16, 2, 32); } x.restore(); }
    const tex = x.getImageData(0, 0, c.width, c.height).data, dim = this.o.dim || 1;
    for (const C of this.cams) {
      const G = homog(C.pts), im = new ImageData(this.W, this.H), o = im.data;
      for (let j = 0, p = 0; j < this.H; j++) for (let i = 0; i < this.W; i++, p += 4) { const m = apply(G, (i + .5) / this.W, (j + .5) / this.H), u = ((m[0] - X0) * K) | 0, v = ((m[1] - Y0) * K) | 0, ok = u >= 0 && v >= 0 && u < c.width && v < c.height, s = (v * c.width + u) * 4, L = dim * (.62 + .5 * Math.exp(-((m[0] - 90) ** 2 + (m[1] - 90) ** 2) / 26000)); for (let e = 0; e < 3; e++) o[p + e] = (ok ? tex[s + e] : [52, 50, 48][e]) * L * [1.04, 1, .93][e]; o[p + 3] = 255; }
      C.im = im;
    }
    this.light = (px, py) => dim * (.62 + .5 * Math.exp(-((px - 90) ** 2 + (py - 90) ** 2) / 26000)); const g = this.grain = document.createElement('canvas'); g.width = g.height = 512; const gx = g.getContext('2d'), gi = gx.createImageData(512, 512); for (let i = 0; i < gi.data.length; i += 4) { const v = rnd() < .5 ? 0 : 255; gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = v; gi.data[i + 3] = rnd() * (this.o.noise || 16); } gx.putImageData(gi, 0, 0);
    for (const C of this.cams) { const b = document.createElement('canvas'); b.width = this.W; b.height = this.H; b.getContext('2d').putImageData(C.im, 0, 0); C.b = b; C.im = null; }
  }
  /* the way through the pit lane: off the track before the entry, along the boxes, back on after the exit */
  path() {
    const { at, L, S, pit } = this.G, near = (x, y) => { let b = 0, m = 1e9; for (let f = 0; f < 1; f += .002) { const p = at(f), d = hyp(p.x - x, p.y - y); if (d < m) { m = d; b = f; } } return b * L; }; const P = pit.P; this.sIn = near(...P[0]) - 45; this.sOut = near(...P[P.length - 1]) + 45;
    const a = at(this.sIn / L), b = at(this.sOut / L), K = [[a.x - a.ux * 30, a.y - a.uy * 30], [a.x, a.y], ...P, [b.x, b.y], [b.x + b.ux * 30, b.y + b.uy * 30]], out = []; for (let i = 1; i < K.length - 2; i++) for (let k = 0; k < 24; k++) { const u = k / 24, [p, q, r, s] = [K[i - 1], K[i], K[i + 1], K[i + 2]]; out.push([0, 1].map(j => .5 * (2 * q[j] + (r[j] - p[j]) * u + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * u * u + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * u * u * u))); } out.push([b.x, b.y]);
    const cum = [0]; for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + hyp(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1])); this.lane = out; this.lcum = cum; this.lstop = pit.boxes.map(q => { let m = 1e9, s = 0; out.forEach((p, i) => { const d = hyp(p[0] - q.x, p[1] - q.y); if (d < m) { m = d; s = cum[i]; } }); return s; });
  }
  pitStop(c) { const k = this.cars[c]; if (k && k.ph === 'race') k.want = 1; }
  place(k) {
    if (k.ph === 'race') { const p = this.G.at(k.s / this.G.L), o = k.off; return { x: p.x - p.uy * o, y: p.y + p.ux * o, a: Math.atan2(p.uy, p.ux) }; }
    let i = 1; while (i < this.lcum.length - 1 && this.lcum[i] < k.s) i++; const a = this.lane[i - 1], b = this.lane[i], u = clamp((k.s - this.lcum[i - 1]) / (this.lcum[i] - this.lcum[i - 1] || 1), 0, 1), end = this.lcum[this.lcum.length - 1], o = k.off * Math.max(0, 1 - Math.min(k.s, end - k.s) / 40), an = Math.atan2(b[1] - a[1], b[0] - a[0]); return { x: a[0] + (b[0] - a[0]) * u - Math.sin(an) * o, y: a[1] + (b[1] - a[1]) * u + Math.cos(an) * o, a: an };
  }
  /* go() of the pit stop comes from the tracker, like the driver hearing the tone */
  step(ms) {
    const dt = ms / 1000, L = this.G.L, l = this.G.lines[0]; this.t += ms;
    for (const [i, k] of this.cars.entries()) {
      if (k.hide) continue; const p0 = this.place(k), h = 14, bend = f => { const a = this.G.at(f / L), b = this.G.at((f + h) / L); return Math.abs(Math.atan2(a.ux * b.uy - a.uy * b.ux, a.ux * b.ux + a.uy * b.uy)) / h; }; let goal = (k.still ? 0 : k.top) * (k.wob = clamp((k.wob || 1) + (Math.random() - .5) * .03, .9, 1.08));
      if (k.ph === 'race') {
        const c = Math.max(bend(k.s), bend(k.s + 14), bend(k.s + 28)); goal *= 1 / (1 + 22 * c); for (const o of this.cars) if (o !== k && !o.hide && o.ph === 'race') { const g = ((o.s - k.s) % L + L) % L; if (g < 22) goal = Math.min(goal, o.v * .9); }
        const toIn = ((this.sIn - k.s) % L + L) % L; if (k.want && toIn < 60) goal = Math.min(goal, 90); const s1 = k.s + k.v * dt; if (k.want && toIn > 0 && toIn < 12) { k.ph = 'pit'; k.want = 0; k.s = 0; k.box = this.cars.some(o => o !== k && o.ph === 'pit' && o.box === 1) ? 0 : 1; k.stop = this.lstop[k.box] + (Math.random() - .5) * 2.4; k.go = 0; } else k.s = s1 % L;
      } else {
        const left = k.stop - k.s; if (!k.go) { goal = Math.min(70, Math.max(6, left * 3.2)); if (left < .3) { goal = 0; k.v = 0; k.w = (k.w || 0) + ms; if (k.w > 12000) k.go = 1; } } else { goal = 85; k.w = 0; }
        k.s += k.v * dt; if (k.s >= this.lcum[this.lcum.length - 1]) { k.ph = 'race'; k.s = this.sOut; }
      }
      k.v += clamp(goal - k.v, -500 * dt, 260 * dt); const p = this.place(k), a = side(l, p0.x, p0.y), b = side(l, p.x, p.y); if (a.s < 0 && b.s >= 0 && a.s > -30 && Math.abs(b.d) < 90) k.cross.push(this.t - ms * b.s / (b.s - a.s));
    }
    this.hist.push({ t: this.t, p: this.cars.map(k => ({ ...this.place(k), v: k.v })) }); if (this.hist.length > 60) this.hist.shift();
  }
  /* phone 2 sends its picture a little late, like over real Wi-Fi */
  draw(n) {
    const C = this.cams[n], x = C.x, W = this.W, H = this.H, want = this.t - (n ? this.lag : 0), F = [...this.hist].reverse().find(f => f.t <= want) || this.hist[0]; x.drawImage(C.b, 0, 0);
    const poly = (P, col) => { x.fillStyle = col; x.beginPath(); P.forEach(([u, v], i) => i ? x.lineTo(u * W, v * H) : x.moveTo(u * W, v * H)); x.closePath(); x.fill(); };
    if (F) for (const [i, p] of F.p.map((p, i) => [i, p]).sort((a, b) => hyp(b[1].x - C.pos[0], b[1].y - C.pos[1]) - hyp(a[1].x - C.pos[0], a[1].y - C.pos[1]))) {
      if (!this.cars[i] || this.cars[i].hide) continue; const blur = p.v / 60 * .6, co = Math.cos(p.a), si = Math.sin(p.a), at = (l, w, z) => C.pr(p.x + co * l - si * w, p.y + si * l + co * w, z), L = this.light(p.x, p.y), rgb = [1, 3, 5].map(k => parseInt(this.cars[i].color.slice(k, k + 2), 16)), tint = f => `rgb(${rgb.map((v, e) => clamp(v * L * f * [1.04, 1, .93][e], 0, 255) | 0)})`, hl = CAR_L / 2 + blur / 2, hw = CAR_W / 2;
      poly([[-hl - 1, -hw - 1], [hl + 1, -hw - 1], [hl + 1, hw + 2], [-hl - 1, hw + 2]].map(q => at(q[0], q[1], 0)), 'rgba(0,0,0,.28)'); const base = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]];
      for (let e = 0; e < 4; e++) { const a = base[e], b = base[(e + 1) % 4]; poly([at(...a, .4), at(...b, .4), at(b[0] * .96, b[1] * .9, 2.2), at(a[0] * .96, a[1] * .9, 2.2)], tint(.55 + .1 * e)); } poly(base.map(q => at(q[0] * .96, q[1] * .9, 2.2)), tint(1));
      poly([[-3.6, -2], [1.8, -2], [1.8, 2], [-3.6, 2]].map(q => at(q[0], q[1], 2.3)), `rgb(${24 * L | 0},${26 * L | 0},${30 * L | 0})`); poly([[-2.8, -1.7], [.2, -1.7], [.2, 1.7], [-2.8, 1.7]].map(q => at(q[0], q[1], 3.3)), tint(1.02));
    }
    x.save(); x.fillStyle = x.createPattern(this.grain, 'repeat'); x.translate(-(Math.random() * 512 | 0), -(Math.random() * 512 | 0)); x.fillRect(0, 0, W + 512, H + 512); x.restore(); return C.c;
  }
}

/* ---------- the screen ---------- */
const CSS = `#mapMode{position:fixed;inset:0;z-index:60;background:#0e0f13;color:#f2f1ee;display:flex;flex-direction:column;gap:8px;padding:8px;font-family:Saira,sans-serif;overflow:auto;color-scheme:dark}
#mapMode.in{position:static;z-index:auto;border-radius:14px;overflow:visible}#mapMode.in .mg{flex:none;height:clamp(300px,56dvh,600px)}#mapMode.in .msg{order:0}#mapMode.in .mx{order:1}#mapMode.in .mg{order:2}#mapMode.in .mt2{order:3}#mapMode.in .mx:empty,#mapMode.in .mh:empty{display:none}
#mapMode .mh{display:flex;flex-wrap:wrap;gap:6px;align-items:center}#mapMode .mh b{font-size:18px}#mapMode button{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid #30333b;background:#1d1f25;color:inherit;font:600 14px Saira,sans-serif;cursor:pointer}#mapMode button[aria-pressed=true]{background:#f2f1ee;color:#121317}#mapMode button.go{background:#e8202a;border-color:#e8202a;color:#fff}#mapMode button:disabled{opacity:.45}
#mapMode .sp{flex:1}#mapMode .mx label,#mapMode .mx span{font-size:14px;display:flex;align-items:center;gap:6px}#mapMode .mx input{width:120px}#mapMode .mx .sv{border:1px solid #30333b;border-radius:10px;padding:4px 4px 4px 10px}#mapMode .mx .wh{display:block}#mapMode .mx .wh small{display:block;color:#9a9ca5}#mapMode .mx em{font-style:normal;color:#22c55e;font-weight:600}#mapMode[data-big] .mc:not(.mm){display:none!important}#mapMode[data-big] .mm{grid-column:1/-1!important;grid-row:1/-1!important}#mapMode[data-big] .mg{flex-basis:60vh}.mtRace.big>div:not(.rm){display:none}.mtRace .cg{position:absolute;right:6px;top:52px;z-index:3;min-width:40px;min-height:40px;border-radius:8px;border:1px solid #30333b;background:#000a;color:#fff;font:600 14px Saira,sans-serif}.mtRace .cg[aria-pressed=true]{border-color:#5eead4;color:#5eead4}.mtRace .bg{position:absolute;right:6px;top:6px;z-index:3;min-width:40px;min-height:40px;border-radius:8px;border:1px solid #30333b;background:#000a;color:#fff;font:600 14px Saira,sans-serif}#mapMode .msg{font-size:14px;margin:0;color:#c9ccd3;min-height:20px}#mapMode .mg{flex:1 0 270px;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
#mapMode .mc{position:relative;min-height:0;min-width:0;background:#17191f;border-radius:10px;overflow:hidden}#mapMode .mc canvas,.mtRace canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}#mapMode .mc video,.mtRace>div>video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}#mapMode .mc span,.mtRace span{position:absolute;left:8px;top:6px;font:600 12px Saira,sans-serif;background:#000a;color:#fff;border-radius:6px;padding:2px 7px;z-index:1;pointer-events:none}
#mapMode .mm{grid-column:2;grid-row:1/3}#mapMode .mt2{overflow-x:auto}#mapMode table{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}#mapMode th{font-size:11px;text-align:right;color:#9a9ca5;font-weight:600;padding:2px 8px}#mapMode td{text-align:right;padding:4px 8px;border-top:1px solid #30333b;white-space:nowrap}#mapMode th:first-child,#mapMode td:first-child{text-align:left}#mapMode td i{display:inline-block;width:10px;height:16px;border-radius:3px;margin-right:7px;vertical-align:-3px}#mapMode .pu,#mapMode td.lp{color:#c77dff}#mapMode td.lg{color:#22d36b}#mapMode td.ly{color:#ffd21f}#mapMode td.lp,#mapMode td.lg,#mapMode td.ly{font-weight:700}
#mapMode.set .mg{grid-template-columns:1fr 1fr;grid-template-rows:1fr}#mapMode.set .mm{grid-column:2;grid-row:1}#mapMode .hid,.mtHold{position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:.02;pointer-events:none}
:where(.vbox){position:relative}.mtRace{position:absolute;inset:0;display:flex;gap:4px;background:#0e0f13;z-index:2}.mtRace>div{position:relative;flex:1;min-width:0;min-height:0}.mtRace>.rm{flex:2}@media(orientation:portrait){.mtRace{flex-wrap:wrap}.mtRace>div{flex:1 1 40%}.mtRace>.rm{flex:1 1 100%;min-height:50%}}.mtRace .why{position:absolute;left:6px;right:6px;bottom:6px;margin:0;padding:6px 10px;border-radius:8px;background:#000c;color:#fff;font:600 14px Saira,sans-serif;text-align:center;z-index:2}body.tv .mtRace .rm{display:none}body.tv #stageBox .mtRace .rm{display:block}#stageBox .mtRace{flex-wrap:wrap}#stageBox .mtRace>div{flex:1 1 40%}#stageBox .mtRace .rm{flex:1 1 100%;flex-grow:1.6;min-height:55%}
@media(orientation:portrait){#mapMode .mg{flex-basis:320px;grid-template-columns:1fr 1fr;grid-template-rows:minmax(110px,.55fr) minmax(200px,1fr)}#mapMode .mm{grid-column:1/3;grid-row:2}#mapMode.set .mg{grid-template-columns:1fr;grid-template-rows:1fr 1fr}#mapMode.set .mm{grid-column:1;grid-row:2}.mtRace{flex-wrap:wrap}.mtRace>div{flex:1 1 40%}.mtRace .rm{flex-basis:100%}}`;

window.MapMode = H => {
  const E = [new Eye(), new Eye()], v2 = document.createElement('video'); v2.muted = v2.playsInline = v2.autoplay = true; let on = null, root = null, tr = null, G = null, lay = '', st2 = null, tab = 'drive', demo = null, sel = null, table = [], msg = '', raf = 0, teach = null, box = null, watch = 0, lagKeep = {}, drive = null, host = null, hop = null;
  if (!document.querySelector('#mtCss')) { const s = document.createElement('style'); s.id = 'mtCss'; s.textContent = CSS; document.head.append(s); }
  let temp = null; // { name, d }: a track for this session only, see place()
  const D = () => temp ? temp.d : H.design(), cfg = () => { if (demo) return demo.m; const d = D(); if (!d) return null; const m = d.mt || (d.mt = {}); if (!Array.isArray(m.e)) m.e = [[], []]; return m; };
  const cars = () => demo ? demo.cars : H.race() ? H.race().cars : H.cars(), refOf = c => demo ? c.mk : (c.src || c).mk || null;
  const list = () => demo ? demo.cars : H.cars(), valid = r => Array.isArray(r) && r.length === 3 && r.every(Number.isFinite) ? r : null;
  /* spots that contradict each other by more than half a lane say nothing about where the cars are: such a camera is not set up */
  const WRONG = 25, offOf = P => { const h = homog(P); return h ? Math.sqrt(P.reduce((m, p) => { const q = apply(h, p[0], p[1]); return m + Math.min(1e6, (q[0] - p[2]) ** 2 + (q[1] - p[3]) ** 2); }, 0) / P.length) : 1e3; };
  const camOk = k => { const m = D() && D().mt; return !!(m && Array.isArray(m.e) && offOf(m.e[k]) < WRONG); };
  const need = (fit, moves) => H.need(fit, moves);

  /* the layout and each camera's spots; the learned empty track stays as long as nothing changed */
  /* no barriers on the floor, only the drawing: the laptop panel asks that (Pipes on the floor: No) and keeps the answer in this browser */
  let bareT = -1e9, bareIs = false; const bare = () => { if (now() - bareT > 1000) { bareT = now(); try { bareIs = !!JSON.parse(localStorage.getItem('racebox_cam') || '{}').bare; } catch (e) { bareIs = false; } } return bareIs; };
  const layKey = (d, dir) => JSON.stringify([d.pts, d.sf, d.sec, d.sec2, d.width, d.closed, dir, ...(m => [m.e, m.pit, m.open, !demo && bare(), m.ln, m.ms, m.grid])((demo ? demo.m : d.mt) || {})]);
  function build() {
    const d = demo ? demo.D : D(); if (!d) return; const dir = d.dir === -1 ? -1 : 1, s = layKey(d, dir); if (s === lay && tr) return; lay = s;
    G = layout(demo ? { ...d, mt: demo.m } : bare() ? { ...d, mt: { ...d.mt, wide: true } } : d, H.samples, dir); if (tr && !demo) lagKeep = tr.lagsOf(); tr = new Tracker(G, { line, pit, need, wrong }); if (!demo) tr.known = { ...lagKeep }; E.forEach((e, k) => e.set(cfg().e[k], G)); table = [];
  }
  const hit = {}; // when each line was last crossed: it lights up on the map
  /* crossings and pit messages go to the race, or to the table of the test screen */
  function line(c, k, t) {
    const R = H.race(); if (!root && R) { if (G.order.length && H.mini) H.mini(c, G.order.indexOf(k), G.order.length, t); if (k[0] === 'm') return; if (k === 'fin') H.fin(c, t); else H.sec(c, k === 's1' ? 1 : 2, t); return; }
    /* every line shows its sector time straight away, also before the first finish crossing */
    const r = table[c] || (table[c] = { laps: [], sp: [] }), sec = v => (v / 1000).toFixed(2), last = r.b ?? r.a, keep = j => { if (r.sp[j] != null) { const A = (r.all || (r.all = [[], [], []]))[j]; A.push(r.sp[j]); r.sc = r.sc || []; r.sc[j] = H.colOf(A, A.length - 1); } }; let ev; if (k[0] === 'm') { r.ev = `Extra line ${+k.slice(1) + 1} ✓`; hit[k] = now(); return tableUI(); }
    if (k === 'fin') {
      if (r.t != null && t - r.t > 700) { r.laps.push(t - r.t); ev = `Finish: lap ${sec(t - r.t)}`; } else ev = 'Finish: clock started';
      if (last != null) { r.sp[2] = t - last; if (r.b != null || !G.lines.some(l => l.k === 's2')) keep(2); } r.t = t; r.a = r.b = null;
    } else if (k === 's1') { r.sp = [r.t != null ? t - r.t : null, null, null]; keep(0); r.a = t; r.b = null; ev = r.t != null ? `Sector line 1: ${sec(t - r.t)}` : 'Sector line 1 ✓, laps start at the finish'; }
    else { if (r.a == null) r.sp = [null, null, null]; else { r.sp[1] = t - r.a; keep(1); } ev = r.a != null ? `Sector line 2: ${sec(t - r.a)}` : 'Sector line 2 ✓, line 1 was not seen'; r.b = t; }
    r.ev = ev; hit[k] = now(); if (!demo) H.beep(); tableUI();
  }
  function pit(c, m) {
    if (!root && H.race()) return H.pit(c, m); const r = table[c] || (table[c] = { laps: [], sp: [] }), s = v => (v / 1000).toFixed(1) + ' s';
    if (m.k === 'in') r.pit = 'in the lane'; else if (m.k === 'spd' && /lane/.test(r.pit)) r.pit = `in the lane ${(m.v * .036).toFixed(1)} km/h`; else if (m.k === 'lock') r.pit = `box ${m.box + 1}, fit ${m.fit}%`; else if (m.k === 'go') { r.pit = 'GO'; if (demo) setTimeout(() => { if (demo) demo.cars[c].go = 1; }, 250); } else if (m.k === 'early') r.pit = 'left too early'; else if (m.k === 'out') r.pit = m.stop ? `stop ${s(m.need)}, lane ${s(m.lane)}` : `drove through ${s(m.lane)}`; else if (m.k === 'lost') r.pit = ''; tableUI();
  }
  /* how the cars look to camera k right now, for the step the screen is in */
  const wanted = k => drive ? cars().map((c, i) => i === drive.i ? look(c, k) : null) : tab === 'cars' && teach || root && tab.startsWith('c') && tab !== 'cars' ? [] : cars().map((c, i) => demo && demo.cur != null && i !== demo.cur || !demo && gone(i) ? null : look(c, k));
  /* a car that is not on the track: its colour may not take the lights of another car. One that looks much like a car on the track stays known, or it would get that name if it is there after all */
  const gone = i => { if (!H.used || using(i)) return false; const L = cars(); if ((L[i].src || L[i]).out || H.used(L[i].src || L[i]) === -1) return true; const h = tint(valid(L[i].mk)); return !L.some((c, j) => j !== i && using(j) && h != null && tint(valid(c.mk)) != null && turn(h, tint(valid(c.mk))) < ALIKE); };
  /* which cars to look for: the ones in use (H.used: chosen for today and, with a Race Box, connected). One that was in use and drove less than a minute ago stays: a controller falls asleep while the computer drives */
  const drove = new WeakMap(), using = i => {
    if (demo || !H.used || drive && drive.i === i) return true; const c = cars()[i]; if (!c) return true; const o = c.src || c, T = tr && tr.T[i], t = now(), u = H.used(o), at = drove.get(o); if (u === -1) return false; // off the track for now
    if ((u === 2 || at && t - at < 6e4) && T && T.f && t - T.t < 1000 && hyp(T.f.vx, T.f.vy) > 20) drove.set(o, t); return !!u || !o.out && !!at && t - at < 6e4;
  };
  const keeps = () => probing || !!teach || !!hop || !!drive || !!demo && !demo.taught;
  const OWN = 2000; // ms between two looks of this device itself, while the phone does the looking
  function frame(k, src, t, sure) {
    if (!tr) return; const e = E[k]; if (stills[k].want) grab(k, src); vt[k] = t; if (far(k)) { // the phone does the looking. Its video is for watching, and now and then for keeping this device's own idea of the empty floor fresh, should the phone's places stop coming
      if (e.n < LEARN || t - (e.own || 0) > OWN && !driven()) { e.own = t; e.quick = true; e.step(src, t, [], false); e.live = src; } else e.show(src); e.at = now(); return; }
    const d = e.step(src, t, wanted(k), keeps()); kind[k] = sure ? 'x' : 'v'; took(k, d, t);
  }
  /* sightings of camera k, found here or by the phone itself */
  function took(k, d, t) { const e = E[k]; e.dets = d; e.at = now(); if (shape(k)) return; if (teach) teachStep(k); if (hop && hop.on) hopSee(k, d, t); if (e.ready && !probing) { /* the dots of a projector are no cars */ tr.clocks(kind.join('')); tr.cam = E.map(q => q.pos); tr.use = using; tr.add(k, d, t); stir(t); if (drive) driveStep(k, d); lineNow(); } }
  /* the spots only fit the picture they were tapped in: when a phone gets turned (upright or lying) its places would be nonsense */
  function shape(k) { const e = E[k], m = demo ? null : cfg(), a = e.far ? e.far.asp : e.asp; if (!m || !a || !camOk(k)) return bad[k] = false; if (!Array.isArray(m.a)) m.a = []; if (!(m.a[k] > 0)) { if (a < 1) return bad[k] = false; m.a[k] = Math.round(a * 1e4) / 1e4; } /* spots from before this was remembered: whole-track phones lie flat */ return bad[k] = Math.abs(a / m.a[k] - 1) > .04; }

  /* ----- phones that look themselves ----- */
  const vt = [0, 0], kind = ['v', 'v'], bad = [false, false], trail = [[], []], asked = [null, null]; let again = 0, farT = 0;
  const far = k => { const F = E[k].far; if (F && now() - F.at > 700) { E[k].far = null; trail[k] = []; } return !!E[k].far; };
  /* nothing drove for 20 s: the phones may take it easy. Never in a race, or while something is learned, matched or compared */
  let busyAt = now(); const REST = 20000, still0 = () => { if (on === 'race' || lamps || H.race() || keeps() || ghost || finding || stills.some(s => s.want)) busyAt = now(); return now() - busyAt > REST; };
  still0.moves = () => !!tr && tr.T.some(T => T && T.f && now() - T.t < 1500 && hyp(T.f.vx, T.f.vy) > 12);
  const stir = t => { if (!tr.T.some(T => T && T.f && t - T.t < 500 && hyp(T.f.vx, T.f.vy) > 12)) return; const was = now() - busyAt > REST; busyAt = now(); if (was) askPhones(); };
  function askPhones() {
    tellBeam(); if (!H.phoneAsk || demo) return; if (!on || !G) return quiet(); const d = D(); if (!d) return;
    for (const k of [0, 1]) {
      const link = H.phoneOn(k); if (!link || !camOk(k)) { asked[k] = null; continue; } const m = cfg(), a = { D: { pts: d.pts, sf: d.sf, sec: d.sec, sec2: d.sec2, width: d.width, closed: d.closed, w: d.w, h: d.h, mt: { open: !!m.open, wide: bare(), pit: m.pit } }, pts: m.e[k], dir: d.dir === -1 ? -1 : 1, refs: wanted(k), use: cars().map((c, i) => using(i) ? 1 : 0), keep: keeps(), again, ...(held[k] === JSON.stringify(m.e[k]) ? { hold: 1 } : {}), calm: !stills[k].want && (on === 'race' || tab === 'drive'), rest: still0() ? 1 : 0, few: !(H.show && H.show()) && on === 'race' && !root && !(tiles && !document.hidden) && !stills[k].want && E[k].far ? 1 : 0 }, s = JSON.stringify(a), A = asked[k];
      if (A && A.link === link && A.s === s && now() - A.at < 3000) continue; const q = A && A.s === s ? A.q : (askPhones.q = (askPhones.q || 0) + 1); asked[k] = { link, s, q, at: now() }; H.phoneAsk(k, { ...a, q });
    }
  }
  /* the pictures of a projector on the floor (projector.js). They go to the phones as a message of their own: a new question would throw away the places that are still under way */
  let lamps = null, lampS = '', probing = false; const lampTo = [null, null];
  function tellBeam() {
    if (demo) return; for (const k of [0, 1]) { const link = on && H.phoneOn && H.phoneOn(k) || null, A = lampTo[k]; if (!link) { lampTo[k] = null; continue; } if (!asked[k]) { lampTo[k] = null; continue; } if (!lamps && !A || A && A.link === link && A.s === lampS && now() - A.at < 3000) continue; lampTo[k] = { link, s: lampS, at: now(), since: A && A.link === link ? A.since : now() }; H.phoneAsk(k, { beam: lamps || { L: [], on: {} } }); }
  }
  function beam(o) { const s = JSON.stringify(o || null); if (s === lampS) return; lampS = s; lamps = o; E.forEach(e => e.beam(o)); tellBeam(); }
  const held = [null, null]; // the spots that were lined up again: the phone keeps the floor it learned
  function quiet() { for (const k of [0, 1]) { if (asked[k] && H.phoneAsk) H.phoneAsk(k, 0); asked[k] = null; lampTo[k] = null; E[k].far = null; trail[k] = []; } }
  /* places from phone k; t is already on this device's clock */
  function heardFrom(k, m, toHere) {
    if (!on || demo || !tr || !asked[k] || m.q !== asked[k].q) return; const h = heard(m, cars().length); if (!h) return; const t = toHere(h.t), e = E[k]; if (!(Math.abs(now() - t) < 3000)) return;
    const F = e.far; if (F && t <= F.t) return; e.far = { at: now(), t, n: h.n, asp: h.asp, ms: h.ms, grab: h.grab, part: h.part, look: h.look, tries: h.tries, way: h.way, known: h.known, late: (F ? F.late : 0) + (now() - t - (F ? F.late : 0)) * (F ? .05 : 1), fps: F ? F.fps + (1000 / Math.max(5, t - F.t) - F.fps) * .05 : 30 };
    e.blobs = h.b; kind[k] = h.sure ? 'x' : 'v'; const L = trail[k]; L.push([t, h.d]); if (L.length > 90) L.shift(); took(k, h.d, t);
  }
  /* ----- stills: the set-up is done on a sharp still of the empty track, taken from the laptop. It is the mean of 24 pictures of the video, so it has hardly any grain. Same shape as the video, so its spots fit ----- */
  const stills = [{}, {}], STILL = 24; let finder = null, finding = false, live = false, more = false, ghost = null; // ghost: { k, g }, the old still over the live picture of camera k
  function grab(k, src) {
    const s = stills[k], w = src.videoWidth || src.width, h = src.videoHeight || src.height; if (w < 16) return; if (!s.sum || s.w !== w || s.h !== h) { s.w = w; s.h = h; s.sum = new Float32Array(w * h * 3); s.n = 0; s.tmp = document.createElement('canvas'); s.tmp.width = w; s.tmp.height = h; }
    const x = s.tmp.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h), a = d.data, m = s.sum; for (let i = 0, j = 0; i < a.length; i += 4) { m[j++] += a[i]; m[j++] += a[i + 1]; m[j++] += a[i + 2]; } s.n++;
    if (s.n < STILL) return; for (let i = 0, j = 0; i < a.length; i += 4) { a[i] = m[j++] / s.n; a[i + 1] = m[j++] / s.n; a[i + 2] = m[j++] / s.n; } x.putImageData(d, 0, 0); s.c = s.tmp; s.at = Date.now(); s.zoom = +sett(k).zoom || 1; s.seen = null; s.sum = s.tmp = null; const go = s.want; s.want = null; go(true); shelf(k, s.c);
  }
  /* the phone hangs as it did in the old still: then the spots of that still count again */
  function settle(k, g) {
    if (demo || temp || g.of !== where() || !g.is.ok || now() - g.at > 1500) return ''; const m = cfg(), b = ref[k] && ref[k].e || [], yes = `Phone ${k + 1} is back in place. ✓`; if (b.length < 4 || JSON.stringify(b) === JSON.stringify(m.e[k])) return yes;
    keepSet(true, false, `before phone ${k + 1} was put back`); m.e[k] = copy(b); if (Array.isArray(m.sh)) m.sh[k] = null; held[k] = null; H.save(); build(); askPhones(); return yes;
  }
  function haunt(k) { const s = k == null || !ref[k] ? null : ref[k].c; if (ghost) { const o = ghost.k, g = ghost.g; ghost = null; if (H.phoneGhost) H.phoneGhost(o, 0); relearn(o); const back = settle(o, g); if (o === k || k == null) { msg = ''; if (root) { ui(); if (back) say(back); } return; } } if (k == null || !s) return; ghost = { k, g: new Ghost(s) }; ghost.g.of = where(); live = false; sel = null; if (H.phoneGhost) { const m = Math.min(1, 960 / Math.max(s.width, s.height)), c = document.createElement('canvas'); c.width = Math.round(s.width * m); c.height = Math.round(s.height * m); c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); H.phoneGhost(k, c.toDataURL('image/jpeg', .7)); } ui(); }
  /* the old still of phone k over its live picture, from wherever that still is kept. Without one: say why */
  async function back(k) {
    if (!root || demo) return; if (ghost) haunt(); if (tab !== 'c' + k) { if (drive) driveEnd(false); saves = false; follow.b = null; tab = 'c' + k; sel = null; ui(); }
    if (!ref[k]) { say('Looking for the old picture…'); await unshelf(); } if (!root || demo || ghost || tab !== 'c' + k) return; if (ref[k]) return haunt(k);
    say(cfg().e[k].length < 4 ? `Phone ${k + 1} was never matched with this track, so there is no old picture. Lay the track and press Find the track.` : `There is no old picture of phone ${k + 1} for this track. Lay the track and press Find the track: that makes a new one.`);
  }
  const still = k => stills[k].want ? Promise.resolve(false) : new Promise(done => { stills[k].want = done; setTimeout(() => { if (stills[k].want === done) { stills[k].want = null; stills[k].sum = null; done(false); } }, 6000); });
  /* the last still of each camera stays in this browser (never sent anywhere), per track */
  const shelfDb = f => new Promise(done => { try { const q = indexedDB.open('stills', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onerror = () => done(null); q.onsuccess = () => { try { const r = f(q.result.transaction('s', 'readwrite').objectStore('s')); r.onsuccess = () => done(r.result); r.onerror = () => done(null); } catch (e) { done(null); } }; } catch (e) { done(null); } });
  const shelf = (k, c, key = '', e = null, at = Date.now()) => { const T = where(); c.toBlob(b => b && shelfDb(s => s.put({ b, at, zoom: stills[k].zoom || 1, ...(e ? { e } : {}) }, key + T + ' ' + k)), 'image/jpeg', .93); };
  /* the picture the spots of phone k were found or tapped in, kept apart from later stills and together with those spots: only that pair says how the phone hung.
     ref[k] = { c, at, e } hangs as it does now. base[k] = the pair the floor is measured from: the last time the track was found or tapped, so that one fit on the next never drifts */
  const REF = '\u0001', BASE = '\u0002', ref = [null, null], base = [null, null], keepRef = (k, own = true) => {
    const s = stills[k], e = copy(cfg().e[k]); if (demo || temp || !s.c || e.length < 4) return; ref[k] = { c: s.c, at: s.at, e }; shelf(k, s.c, REF, e, s.at); if (own) { base[k] = ref[k]; shelf(k, s.c, BASE, e, s.at); } };
  /* are the spots in use the ones that belong to the kept picture? Not after an older set-up was restored */
  const mine = k => { const r = ref[k], e = r && matched(D(), k); return !!r && JSON.stringify(r.e) === JSON.stringify(e); };
  /* the same hang: the app moves the spots a few cm itself when it lines the two phones up while driving. That is no reason to stop looking after the phone */
  const nearby = k => mine(k) || !!ref[k] && ref[k].e.length > 3 && cfg().e[k].length > 3 && apartBy(ref[k].e, cfg().e[k]) < 15;
  let shelfOf = ''; async function unshelf() { if (shelfOf !== where()) ref[0] = ref[1] = base[0] = base[1] = null; shelfOf = where(); await Promise.all([0, 1].map(own)); await Promise.all([0, 1].map(borrow)); }
  async function own(k) { { const T = where(), q = await shelfDb(s => s.get(T + ' ' + k)); stills[k] = { ...stills[k], taps: null, c: null, at: 0, seen: null }; if (!q || !q.b || T !== where() || stills[k].c) return; try { const m = await createImageBitmap(q.b), c = document.createElement('canvas'); c.width = m.width; c.height = m.height; c.getContext('2d').drawImage(m, 0, 0); stills[k].c = c; stills[k].at = q.at; stills[k].zoom = q.zoom || 1; } catch (e) {} } }
  /* the spots that belong to the old still of phone k: what was matched, without what the app shifted by itself later (lineNow) */
  const matched = (d, k) => {
    const m = d && d.mt, e = m && m.e && m.e[k] || [], h = m && m.sh && m.sh[k]; if (!h || h.is !== JSON.stringify(e)) return e; if (h.e0) return h.e0;
    const a = m.a && m.a[k], p = a && camPos(homog(e), a); if (!p) return []; const K = knock(h.q, p.f, a); return e.map(q => [...K.from(q[0], q[1]).map(v => Math.round(v * 1e5) / 1e5), q[2], q[3]]);
  };
  const same = (a, b) => !!a && !!b && a.w === b.w && a.h === b.h && Array.isArray(a.pts) && Array.isArray(b.pts) && a.pts.length === b.pts.length && a.pts.every((p, i) => hyp(p[0] - b.pts[i][0], p[1] - b.pts[i][1]) < 1);
  /* the same floor: a copy of the track, also when some of it was changed since */
  const floorOf = (a, b) => !!a && !!b && a.w === b.w && a.h === b.h && Array.isArray(a.pts) && Array.isArray(b.pts) && a.pts.filter(p => b.pts.some(q => hyp(p[0] - q[0], p[1] - q[1]) < 1)).length >= Math.max(3, a.pts.length / 2);
  /* no old picture under this track's own name: one of another track on the same floor in this browser, or one the page round the app keeps ('rclt-stills-want', answered through detail.give). It always comes with
     its own spots: those count once the phone hangs that way again (see haunt), and the floor is measured from them */
  async function borrow(k) {
    const T = where(), d0 = D(), good = e => Array.isArray(e) && e.length > 3 && e.every(p => p.length === 4 && p.every(Number.isFinite)), pic = async (b, at, e, zoom, old) => { const m = await createImageBitmap(b), c = document.createElement('canvas'); c.width = m.width; c.height = m.height; c.getContext('2d').drawImage(m, 0, 0); return { c, at, e: copy(e), zoom: zoom || 1, ...(old ? { old: 1 } : {}) }; };
    if (demo || temp || !d0) return; const take = async q => { try { const r = await pic(...q); if (T !== where()) return true; ref[k] = ref[k] || r; base[k] = base[k] || r; return true; } catch (x) { return false; } };
    if (!ref[k]) { const q = await shelfDb(s => s.get(REF + T + ' ' + k)); if (q && q.b) try { const r = await pic(q.b, q.at, good(q.e) ? q.e : matched(d0, k), q.zoom); if (T === where()) ref[k] = ref[k] || r; } catch (x) {} }
    if (!base[k]) { const q = await shelfDb(s => s.get(BASE + T + ' ' + k)); if (q && q.b && good(q.e)) try { const r = await pic(q.b, q.at, q.e, q.zoom); if (T === where()) base[k] = base[k] || r; } catch (x) {} else if (ref[k]) base[k] = ref[k]; }
    if (T !== where() || ref[k] && base[k]) return; let best = null;
    for (const key of await shelfDb(s => s.getAllKeys()) || []) { if (!String(key).startsWith(REF) || !String(key).endsWith(' ' + k)) continue; const n = String(key).slice(1, -2), d = H.drawing && H.drawing(n); if (n === T || !floorOf(d, d0)) continue; const q = await shelfDb(s => s.get(key)), e = q && (good(q.e) ? q.e : matched(d, k)); if (q && q.b && good(e) && (!best || q.at > best.at)) best = { ...q, e }; }
    if (T !== where() || best && await take([best.b, best.at, best.e, best.zoom])) return;
    const L = await new Promise(done => { setTimeout(() => done(null), 4000); if (window.dispatchEvent(new CustomEvent('rclt-stills-want', { cancelable: true, detail: { give: done } }))) done(null); });
    /* a still that was only saved says nothing about the spots of that moment: 'fit' says that they belong together. The spots in use now are fine too */
    for (const q of Array.isArray(L) ? L : []) try { const e = matched(q.design, k), f = q.design.mt.fit; if (q.camera === k + 1 && q.blob && T === where() && good(e) && (f && f[k] || JSON.stringify(e) === JSON.stringify(matched(d0, k))) && floorOf(q.design, d0) && await take([q.blob, +q.at || 0, e, q.zoom])) return; } catch (x) {}
    /* only a still from before this was kept apart: good enough to look at, not to measure from */ if (T === where() && !ref[k] && stills[k].c && cfg().e[k].length > 3) ref[k] = { c: stills[k].c, at: stills[k].at, e: copy(matched(d0, k)), old: 1 };
  }
  /* the page round the app (the laptop version) may keep them itself: it takes the event 'rclt-stills' with preventDefault() and says through detail.done(ok) how that went. If not, they are downloaded */
  const fitted = () => { const d = copy(D()); if (d.mt) d.mt.fit = [0, 1].map(k => !!ref[k] && !ref[k].old && ref[k].at === stills[k].at && mine(k) ? 1 : 0); return d; };
  function keepStills() {
    const L = [0, 1].filter(k => stills[k].c).map(k => ({ camera: k + 1, at: stills[k].at, zoom: stills[k].zoom || 1, w: stills[k].c.width, h: stills[k].c.height, jpg: stills[k].c.toDataURL('image/jpeg', .95) })); if (!L.length) return;
    let told = false; const done = ok => { if (told) return; told = true; if (!ok) { loadStills(); status(); } else if (root) say('The stills and your drawing are saved in the Lap Timer folder on this device.'); };
    say('Saving the stills…'); if (!window.dispatchEvent(new CustomEvent('rclt-stills', { cancelable: true, detail: { track: where(), at: Date.now(), design: fitted(), stills: L, done } }))) setTimeout(() => done(false), 15000); else done(false);
  }
  /* a drawing made elsewhere from the stills is offered under Saved, nothing changes until it is restored there */
  function offer(track, q) { if (demo || track !== where() || !q || typeof q !== 'object') return false; { /* how the drawing lies on the real floor only counts for that same drawing, and changes nothing else */ const d = D(), a = q.x && q.x.cm; if (d && cmOk(a) && q.g === JSON.stringify(d.pts) && JSON.stringify(cfg().cm) !== JSON.stringify(a)) { cfg().cm = copy(a); H.save(); } } const L = H.saves(); if (L.some(o => o.t === q.t)) return true; H.saves([q, ...L].slice(0, 12)); if (!H.saves().some(o => o.t === q.t)) { H.saves(L); return false; } if (saves) ui(); return true; }
  function loadStills() { [0, 1].forEach(k => { const s = stills[k]; if (!s.c) return; const a = document.createElement('a'), z = new Date(s.at), n = v => String(v).padStart(2, '0'); a.download = `still-camera-${k + 1}-${z.getFullYear()}-${n(z.getMonth() + 1)}-${n(z.getDate())}-${n(z.getHours())}${n(z.getMinutes())}.jpg`; a.href = s.c.toDataURL('image/jpeg', .95); document.body.append(a); setTimeout(() => { a.click(); a.remove(); }, k * 600); }); }
  const work = (m, give) => new Promise(done => { try { if (!finder) finder = new Worker('match.js'); } catch (e) { return done(null); } const id = work.n = (work.n || 0) + 1, t = setTimeout(() => { finder.terminate(); finder = null; done(null); }, 60000); finder.onerror = () => { clearTimeout(t); finder = null; done(null); }; finder.onmessage = e => { if (e.data.id !== id) return; clearTimeout(t); done(e.data); }; finder.postMessage({ ...m, id }, give); });
  /* find the barriers in the still and lay the drawn track over them (match.js) */
  const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  const barsOf = d => (d.bars || []).map(b => { const a = (b.a || 0) * Math.PI / 180, l = +b.l || 0; return [b.x, b.y, b.x + Math.cos(a) * l, b.y + Math.sin(a) * l]; }).filter(b => b.every(Number.isFinite));
  function match1(k, near) {
    const c = stills[k].c, d = pixels(c), bars = barsOf(D());
    return work({ d: d.buffer, W: c.width, H: c.height, S: G.S, o: { bars, closed: G.closed, near: near || cfg().e[k], f: lens(k) } }, [d.buffer]);
  }
  /* The floor stays, the phones hang differently every time and the track may change: so a phone is fitted on the floor itself, on the grain of the wood (floorfit.js, in a worker). Compared with the picture in which
     the track was last found or tapped. A phone that now hangs where the other one hung is fine too: both measure the same floor */
  let fitter = null; const fitWork = (m, give) => new Promise(done => {
    try { if (!fitter) fitter = new Worker('floorfit.js'); } catch (e) { return done(null); } const id = fitWork.n = (fitWork.n || 0) + 1, end = v => { clearTimeout(t); done(v); }, t = setTimeout(() => { fitter.terminate(); fitter = null; end(null); }, 90000);
    fitter.onerror = () => { fitter = null; end(null); }; fitter.onmessage = e => { if (e.data.id === id) end(e.data.r); }; fitter.postMessage({ id, m }, give); });
  async function onFloor(k) {
    const c = stills[k].c, d = D(), S = G.S.filter((_, i) => i % 3 === 0).map(q => [q[0], q[1]]); let best = null; if (!c) return null;
    for (const b of [base[k], base[1 - k]]) {
      if (!b || b.old) continue; const A = pixels(b.c), B = pixels(c), r = await fitWork({ a: { d: A, W: b.c.width, H: b.c.height }, b: { d: B, W: c.width, H: c.height }, e: b.e, S, w: d.w, h: d.h }, [A.buffer, B.buffer]); if (!r) continue;
      /* the lens is the same as before, only its zoom may differ: a fit that needs another lens is wrong */
      if (r.ok) { const p = camPos(homog(b.e), b.c.width / b.c.height), q = camPos(homog(r.spots), c.width / c.height); if (!q || p && Math.abs(Math.log(q.f / p.f / ((stills[k].zoom || 1) / (b.zoom || 1)) * Math.max(1, b.c.height / b.c.width) / Math.max(1, c.height / c.width))) > .3) { r.ok = false; r.why = 'odd'; } }
      if (r.ok) return { ...r, asp: Math.round(c.width / c.height * 1e4) / 1e4 }; if (!best || (r.n || 0) > (best.n || 0)) best = r;
    } return best;
  }
  const within = r => Math.max(1, Math.ceil(r.max)), lack = (k, r) => `Phone ${k + 1} hangs differently and I can't fit it on the floor by itself: ${r && r.why === 'out' ? 'the track is not in its picture. Turn it so that it sees the track' : 'I see too little of the same floor. Is it dark, or is a lot of the floor covered? Turn the phone so that more of the floor under the track is in its picture'}. Then press Find the track.`;
  /* how far the spots in use and other ones put the same places apart, in cm */
  const apartBy = (a, b) => { const h = homog(b); if (!h || a.length < 4) return 1e3; return median(a.map(q => { const o = apply(h, q[0], q[1]); return hyp(o[0] - q[2], o[1] - q[3]); })); };
  /* use the spots measured from the floor. keep = the phone may keep the floor it learned */
  function laid(k, r, why, keep) {
    const m = cfg(); if (m.e[k].length) keepSet(true, false, why); m.e[k] = copy(r.spots); if (!Array.isArray(m.a)) m.a = []; m.a[k] = r.asp; if (Array.isArray(m.sh)) m.sh[k] = null; held[k] = keep ? JSON.stringify(m.e[k]) : null; stills[k].taps = stills[k].fits = null; keepRef(k, !base[k]);
    if (tr && G && keep) { const d = D(); E[k].hold = true; E[k].set(m.e[k], G); lay = layKey(d, d.dir === -1 ? -1 : 1); tr.cam = E.map(q => q.pos); tr.lined(); apartIs = null; linedN = 0; } else build(); H.save(); askPhones();
  }
  /* now and then the live picture is laid next to the kept one. A phone that hangs differently for a while is fitted again by itself: never while something drives, is learned or matched, or once laps are being timed */
  const mind = { at: 0, off: [0, 0], d: [null, null], ok: [false, false], next: [0, 0], say: '', sayAt: 0 };
  const idle = () => !demo && !temp && !ghost && !finding && !live && !teach && !hop && !drive && !saves && !liner.on && !document.hidden && !!tr && !!G && !driven() && !still0.moves() && !(H.race() && (H.race().cars || []).some(c => c.laps && c.laps.length));
  async function minding() {
    if (now() - mind.at < 5000 || !idle()) return; mind.at = now(); const T = where(); if (shelfOf !== T || (ref.some(r => !r) && mind.of !== T)) { mind.of = T; if (shelfOf !== T) await unshelf(); else await Promise.all([0, 1].map(borrow)); if (!idle() || where() !== T) return; }
    const K = [0, 1].filter(k => seenBy(k) && camOk(k) && !bad[k] && ref[k] && !ref[k].old && base[k] && nearby(k)); if (!K.length) return; const P = await Promise.all([0, 1].map(k => K.includes(k) ? both2(k) : null)); if (!P.some(Boolean)) return; if (liner.on) return; const st = await liner({ look: P }, P.flat().filter(Boolean)); if (!st || where() !== T) return;
    for (const k of K) { const g = st[k]; if (!g) continue; if (g.ok) { mind.off[k] = 0; mind.ok[k] = true; continue; } const o = mind.d[k], same = o && mind.off[k] && (g.n > 2 ? o.n > 2 && hyp(g.dx - o.dx, g.dy - o.dy) < .01 : o.n < 3); mind.off[k] = same ? mind.off[k] + 1 : 1; mind.d[k] = g; if (mind.off[k] < 2 || now() < mind.next[k] || !idle()) continue; await refloor(k, g); return; }
  }
  async function refloor(k, g) {
    const T = where(), told = t => { mind.say = t; mind.sayAt = now(); if (root) { ui(); say(t); } }; mind.next[k] = now() + 60000; finding = true; let r = null; try { if (await still(k) && where() === T) r = await onFloor(k); } finally { finding = false; }
    if (where() !== T || !tr || !idle()) { mind.next[k] = 0; return; } if (!r) return; const e = cfg().e[k];
    if (!r.ok) { mind.next[k] = now() + 120000; if (g.n > 2) told(lack(k, r)); return; } mind.off[k] = 0; mind.next[k] = now() + 8000;
    if (apartBy(r.spots, e) < 1.5) { /* it hangs the same, only the light or the things on the floor are different */ keepRef(k, false); mind.ok[k] = true; return; }
    laid(k, r, `before phone ${k + 1} was fitted on the floor`, !mind.ok[k]); mind.ok[k] = true; lined = { at: now(), phones: [k + 1], cm: within(r), say: `Phone ${k + 1} hangs differently now. The track is fitted on the floor again by itself, right to about ${within(r)} cm. The old spots are under Saved.` }; told(lined.say);
  }
  /* the lens as a share of the picture's width: upright pictures and zoom make it longer */
  const lens = k => { const c = stills[k].c; return .68 * Math.max(1, c.height / c.width) * Math.max(1, stills[k].zoom || 1); };
  const seenBy = k => !!E[k].at && now() - E[k].at < 3000;
  const NEARLY = 8; // cm: a drawing nearer than this can't be made better from the stills (measured in simulation: it gets a cm worse), and matching follows it anyway
  /* one click: a still of every phone, then both are matched. What was there is saved first */
  async function findAll() {
    if (finding || demo) return; const K = [0, 1].filter(seenBy); if (!K.length) return say('No picture from the phones yet.'); finding = true; live = false; const T = where(), res = []; let n1 = 0; sel = null; ui(); say('Taking a still from every phone. Keep hands and cars off the track.'); await Promise.all(K.map(k => base[k] ? 0 : borrow(k)));
    const got = await Promise.all(K.map(still)), F = [], Q = [], gone1 = () => { if (root && T === where()) return false; finding = false; return true; };
    for (const [i, k] of K.entries()) { if (gone1()) return; if (!got[i]) continue; const nm = `Phone ${k + 1}`; tab = 'c' + k; ui(); say(`${nm}: fitting the track on the floor. This takes up to ten seconds.`); F[i] = await onFloor(k); if (gone1()) return; say(`${nm}: looking for the barriers. This takes a few seconds.`); Q[i] = await match1(k, F[i] && F[i].ok ? F[i].spots : null); }
    /* the floor says where a phone hangs. Barriers that lie there then say it more exactly, but only when every phone sees them: one phone on the barriers and one on the floor would put a car in two places */
    const foam = K.every((k, i) => { const f = F[i], r = Q[i]; return !got[i] || !(f && f.ok) || r && r.ok && r.spots.length > 7 && r.share > .7 && apartBy(r.spots, f.spots) < 4; }); if (gone1()) return;
    /* one phone on the floor, the other one only finds the barriers: those may lie beside the drawing, and seen from one side they slide along each other (tried on real pictures: 22 cm wrong). Two phones that put one car in two places are worse than one phone that waits */
    const mixed = !foam && K.some((k, i) => got[i] && F[i] && F[i].ok);
    for (const [i, k] of K.entries()) {
      const nm = `Phone ${k + 1}`, f = F[i], r = Q[i]; if (!got[i]) { res.push(`${nm}: no still, its picture stopped.`); continue; } tab = 'c' + k;
      if (f && f.ok && !foam) { stills[k].seen = null; laid(k, f, 'before Find the track'); n1++; res.push(`${nm}: fitted on the floor, right to about ${within(f)} cm.`); continue; }
      if (mixed) { stills[k].seen = null; res.push(`${nm}: not found on the floor, so nothing was changed. The barriers alone could put it in another place than the other phone. Turn it so that more of the floor is in its picture and press Find the track again.`); continue; }
      stills[k].seen = r && r.seen; if (!r || !r.ok || r.spots.length < 8) {
        /* what was there belongs to another picture (zoomed or hung differently since): better no match than lines and places that are wrong. It stays under Saved. Spots tapped by hand stay, and so does a match on a track without these barriers: there the search says nothing about it */
        const was = cfg().e[k], gone = !!r && r.old !== null && r.old < .5 && r.share > Math.max(.55, r.old + .25) && was.length > 7; if (gone) { keepSet(true, false, 'before its old match was switched off'); cfg().e[k] = []; stills[k].taps = stills[k].fits = null; H.save(); build(); }
        res.push(`${nm}: not found, ${!r ? 'the search stopped' : r.why === 'none' ? 'no barriers seen in the picture' : r.why === 'drawing' ? 'your drawing has no track yet' : 'the barriers in the picture do not lie like the ones in your drawing'}.${gone ? ' Its earlier match belonged to another picture, so that is off now and this camera waits until it is found.' : ' Nothing was changed.'} ${r && r.why === 'none' ? 'Is there enough light?' : 'Was something moved or added on the track? Then the drawing has to change with it. You can also help it with 5 spots: tap the map, then the same place in the picture, and press Find the track again.'}`); continue; }
      stills[k].fits = { most: r.most, is: JSON.stringify([D().pts, r.spots]) }; const m = cfg(), mine = m.e[k]; if (mine.length) keepSet(true, false, 'before Find the track'); m.e[k] = r.spots; stills[k].taps = mine.length > 3 && mine.length < 20 ? { e: copy(mine), auto: JSON.stringify([D().pts, r.spots]) } : stills[k].taps && mine.length ? { ...stills[k].taps, auto: JSON.stringify([D().pts, r.spots]) } : null; if (!Array.isArray(m.a)) m.a = []; m.a[k] = Math.round(stills[k].c.width / stills[k].c.height * 1e4) / 1e4; H.save(); build(); keepRef(k, true); res.push(`${nm}: found, ${Math.round(r.share * 100)}% of the drawn barriers in view, about ${Math.max(.5, r.left).toFixed(1)} cm off${r.most > NEARLY ? `. The real track lies up to ${Math.round(r.most)} cm beside your drawing. That is followed, or press Fix the drawing to correct it` : ''}.`);
    }
    finding = false; if (!root) return; const bad1 = res.findIndex(q => /not found|no still/.test(q)); tab = 'c' + K[Math.max(0, bad1)]; ui(); say(res.join(' ') + (n1 || res.some(q => /: found/.test(q)) ? ` Check that the blue outline lies ${n1 ? 'where the track is' : 'on the barriers'}.` : ''));
  }
  /* the drawing differs from the real track: the stills and some matching spots give the real line, width and lengths, and the drawing itself is corrected. The old drawing goes to Saved. Only kept when a camera then really matches it */
  const fixable = () => !demo && G && G.closed && [0, 1].some(k => stills[k].c && cfg().e[k].length > 3);
  /* spots he tapped himself are surer than the ones a doubtful match made of them, as long as nothing was changed since */
  const tapped = k => { const t = stills[k].taps, e = cfg().e[k]; return t && t.auto === JSON.stringify([D().pts, e]) ? t.e : e; };
  async function fixDraw() {
    if (finding || !fixable()) return; finding = true; live = false; sel = null; follow.b = null; const T = where(), d = D(), m = cfg(), K = [0, 1].filter(k => stills[k].c && m.e[k].length > 3), S = H.samples(d), fits = K.map(k => stills[k].fits).filter((f, i) => f && f.is === JSON.stringify([d.pts, m.e[K[i]]])), left = () => !root || T !== where(); if (fits.length === K.length && fits.every(f => f.most <= NEARLY)) { finding = false; ui(); return say(`Your drawing is already right, nowhere more than ${Math.ceil(Math.max(...fits.map(f => f.most)))} cm beside the barriers. Nothing was changed, the app follows the real barriers.`); }
    ui(); say('Working out the real track from the stills. This takes up to half a minute.');
    if (!window.TrackMatch) await new Promise(go => { const x = document.createElement('script'); x.src = 'match.js'; x.onload = x.onerror = go; document.head.append(x); });
    const redo = K.map(k => { const c = stills[k].c; return { d: pixels(c).buffer, W: c.width, H: c.height, near: tapped(k), f: lens(k) }; }), r = window.TrackMatch ? await work({ redo, S }, redo.map(q => q.d)) : null; if (left()) { finding = false; return; }
    const end = t => { finding = false; if (left()) return; ui(); say(t); }; if (!r || !r.S) return end('Not enough of the track was recognised, so nothing was changed. Tap 5 or more corners in each camera, spread out, and try again.');
    const was = copy({ pts: d.pts, bars: d.bars || [], items: d.items || [], w: d.w, h: d.h, l: [d.sf || 0, d.sec ?? null, d.sec2 ?? null], e: m.e, pit: m.pit || null, a: m.a || null }); keepSet(true, true, 'before Fix the drawing'); redrawn(d, m, S, r.S); for (const s of stills) s.taps = s.fits = null; H.save(); build(); let n = 0; const say2 = [];
    for (const k of K) { const c = stills[k].c; say(`Phone ${k + 1}: checking the new drawing on the still.`); const q = await match1(k); if (left()) break; stills[k].seen = q && q.seen; if (q && q.ok && q.spots.length > 7) { n++; m.e[k] = q.spots; if (!Array.isArray(m.a)) m.a = []; m.a[k] = Math.round(c.width / c.height * 1e4) / 1e4; } else say2.push(`Phone ${k + 1} is not sure yet: check its spots and press Find the track.`); }
    if (!n) { d.pts = was.pts; d.bars = was.bars; d.items = was.items; d.w = was.w; d.h = was.h; [d.sf, d.sec, d.sec2] = was.l; m.e = was.e; if (was.pit) m.pit = was.pit; m.a = was.a; H.saves(H.saves().slice(1)); } H.save(); if (left()) { finding = false; build(); return; } build(); /* the drawing lies a bit differently on the floor now */ if (n) for (const k of K) keepRef(k, true);
    end(n ? `Your drawing now follows the real track: ${(r.S.reduce((s, p, i) => s + hyp(p[0] - r.S[(i + 1) % r.S.length][0], p[1] - r.S[(i + 1) % r.S.length][1]), 0) / 100).toFixed(1)} m round, ${r.share > .97 ? 'all of it' : Math.round(r.share * 100) + '%'} measured by the cameras${r.share > .97 ? '' : ', the rest filled in'}.${say2.map(t => ' ' + t).join('')} Check the blue outline. Beside a barrier somewhere? Drag the spots there onto it and press Fix the drawing again. The old drawing is under Saved.` : 'The new drawing did not fit the stills well enough, so your own drawing is back. Check the spots, or tap more corners, and try again.');
  }
  /* put the real line L (sample for sample next to the old S) in the drawing. Lines, loose barriers, pit lane and matching spots go along */
  function redrawn(d, m, S, L) {
    const n = S.length, side = (A, i) => { const a = A[(i - 1 + n) % n], b = A[(i + 1) % n], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, low = [0, 1].map(j => Math.max(0, Math.ceil(5 - Math.min(...L.map(p => p[j] - p[2] / 2))))); L = L.map(p => [p[0] + low[0], p[1] + low[1], p[2]]); for (const o of d.items || []) { o.x += low[0]; o.y += low[1]; }
    const go = (x, y) => { let i = 0, b = 1e9; S.forEach((p, j) => { const q = hyp(p[0] - x, p[1] - y); if (q < b) { b = q; i = j; } }); const [tx, ty] = side(S, i), [ux, uy] = side(L, i), dx = x - S[i][0], dy = y - S[i][1], a = dx * tx + dy * ty, o = dy * tx - dx * ty, hw = S[i][2] / 2, k = L[i][2] / 2 / hw, v = Math.abs(o) <= hw ? o * k : o + Math.sign(o) * hw * (k - 1), r = z => Math.round(z * 10) / 10; return [r(L[i][0] + ux * a - uy * v), r(L[i][1] + uy * a + ux * v)]; };
    const along = A => { const l = [0]; A.forEach((p, i) => l.push(l[i] + hyp(p[0] - A[(i + 1) % A.length][0], p[1] - A[(i + 1) % A.length][1]))); return l; }, l0 = along(S), pts = window.TrackMatch.points(L, H.samples), N = H.samples({ ...d, pts }), l1 = along(N);
    const part = f => { const at = ((f % 1 + 1) % 1) * l0[n]; let i = 0; while (i < n - 1 && l0[i + 1] < at) i++; const t = (at - l0[i]) / (l0[i + 1] - l0[i] || 1), q = L[(i + 1) % n], x = L[i][0] + (q[0] - L[i][0]) * t, y = L[i][1] + (q[1] - L[i][1]) * t; let b = 1e9, g = 0; N.forEach((p, j) => { const e = hyp(p[0] - x, p[1] - y); if (e < b) { b = e; g = j; } }); return Math.round(l1[g] / l1[N.length] * 1e4) / 1e4; };
    d.sf = part(d.sf || 0); for (const s of ['sec', 'sec2']) if (d[s] != null) d[s] = part(d[s]);
    for (const b of d.bars || []) { const a = (b.a || 0) * Math.PI / 180, p = go(b.x, b.y), q = go(b.x + Math.cos(a) * b.l, b.y + Math.sin(a) * b.l); b.x = p[0]; b.y = p[1]; b.l = Math.max(1, Math.round(hyp(q[0] - p[0], q[1] - p[1]) * 10) / 10); b.a = Math.round(Math.atan2(q[1] - p[1], q[0] - p[0]) * 1800 / Math.PI) / 10; }
    for (const E0 of m.e) for (const p of E0) [p[2], p[3]] = go(p[2], p[3]); if (m.pit && m.pit.P) m.pit.P = m.pit.P.map(p => go(p[0], p[1]));
    d.pts = pts; d.w = Math.max(d.w, Math.ceil(Math.max(...L.map(p => p[0] + p[2] / 2)) + 5)); d.h = Math.max(d.h, Math.ceil(Math.max(...L.map(p => p[1] + p[2] / 2)) + 5));
  }
  /* back to the normal picture; the match belongs to the zoomed picture, so the track is found again */
  async function zoom1(k) { H.picSet(k).z1 = true; H.save(); fresh[k] = false; await picture(k); const anew = fresh[k], said = told[k]; if (anew) { say(`Phone ${k + 1} starts again at 1×. This takes about 15 seconds.`); for (const t0 = now(); root && seenBy(k) && now() - t0 < 12000;) await new Promise(go => setTimeout(go, 200)); }
    for (const t0 = now(), most = anew ? 40000 : 4000; root && (zoomed(k) || !seenBy(k)) && now() - t0 < most;) await new Promise(go => setTimeout(go, 300)); await new Promise(go => setTimeout(go, 1200)); if (!root) return;
    if (zoomed(k) || !seenBy(k)) { ui(); return say(`Phone ${k + 1} did not zoom out: ${!anew && said ? said : 'the phone kept its zoom'}. The track can be found with this zoom too: press Find the track.`); } return findAll(); }
  const relearn = k => { E[k].reset(); again++; askPhones(); };
  /* a car's colour for camera k: in general, and per part of the track when it has driven its laps on this track */
  function look(c, k) { const b = valid(refOf(c)), m = demo ? c.mz : (c.src || c).mz; if (!b) return null; const r = [...b]; if (m && m.t === where() && Array.isArray(m.z) && Array.isArray(m.z[k])) r.z = m.z[k].map(valid); return r; }
  const where = () => demo ? 'demo' : temp ? '~' + temp.name : H.track();

  /* ----- learning a car: put it on the track, tap its name, drive it 2 laps alone ----- */
  function teachStep(k) {
    if (!teach || now() < teach.t0) return; drive = null; const known = list().map((c, i) => i === teach.i ? null : valid(c.mk)), near = f => known.some(r => r && (r[0] - f[0]) ** 2 + (r[1] - f[1]) ** 2 + (r[2] - f[2]) ** 2 < .02);
    const B = (E[k].blobs || []).filter(b => b.f && b.q > .3 && b.q < 3 && !near(b.f) && stands(b.f) > .25); if (B.length) { const w = q => Math.min(q.q, 1.2) * stands(q.f), b = B.reduce((a, q) => w(q) > w(a) ? q : a); teach.f.push(b.f); teach.many = Math.max(teach.many, B.filter(q => q.q > .5).length); }
    if (now() - teach.t0 < 1300) return; const c = list()[teach.i], T = teach; teach = null;
    if (T.f.length < 8) say(`No new car seen. Put ${c.name} on the track, take your hands away and tap its name again.`); else if (T.many > 1) say(`I see ${T.many} new things on the track. Leave only ${c.name} there and tap its name again.`);
    else { c.mk = [0, 1, 2].map(i => Math.round(median(T.f.map(f => f[i])) * 1000) / 1000); const tw = list().find((o, i) => i !== T.i && valid(o.mk) && hyp(...o.mk.map((v, j) => v - c.mk[j])) < .28); c.mz = null; if (!demo) H.save(); drive = { i: T.i, z: [0, 1].map(() => Array.from({ length: ZONES }, () => [])), last: -1, adv: 0, warn: tw ? ` Careful: it looks a lot like ${tw.name} from up here.` : '' }; tr = new Tracker(G, { line, pit, need, wrong }); tr.known = { ...lagKeep }; driveSay(); } ui();
  }
  /* light and distance change how a car looks: while it drives alone, remember its look in every part of the track, for each camera */
  function driveStep(k, dets) {
    const d = drive, c = list()[d.i], b = c && valid(c.mk); if (!b) { drive = null; return; }
    for (const q of dets) { const f = q.B.f; if (q.c !== d.i || q.minor || q.q < .3 || !f || (f[0] - b[0]) ** 2 + (f[1] - b[1]) ** 2 + (f[2] - b[2]) ** 2 > .8) continue; const L = d.z[k][G.zone(q.x, q.y)]; if (L.length < 80) L.push(f); }
    const T = tr.T[d.i]; if (!T || T.n < 5) return; const z = G.zone(T.x, T.y), n = d.last < 0 ? 0 : (z - d.last + ZONES) % ZONES; if (d.last < 0) d.last = z; else if (n > 0 && n < 5) { d.adv += n; d.last = z; driveSay(); }
    if (d.adv >= 2 * ZONES) driveEnd(true);
  }
  const driveSay = () => { const c = list()[drive.i]; say(`${c.name} seen. Now drive it 2 laps alone, so the app knows it everywhere on the track. ${(Math.floor(drive.adv / ZONES * 10) / 10).toFixed(1)} of 2 laps.${drive.warn}`); };
  function driveEnd(done) {
    const d = drive; drive = null; if (!d) return; const c = list()[d.i]; if (!c) return; if (d.adv >= 3 && !temp) { c.mz = { t: where(), done: !!done, z: d.z.map(Z => Z.map(L => L.length < 4 ? null : [0, 1, 2].map(j => Math.round(median(L.map(f => f[j])) * 1000) / 1000))) }; if (!demo) H.save(); }
    if (done) say(`${c.name} learned all around the track.${d.warn} Take it off and put the next car down.`); ui();
  }

  /* ----- who is who: after a press one car drives a few cm by itself (the page on top of the app does that, H.hop). What moved is that car, whatever its colour looks like today -----
     Only what stands still on the floor before and after counts. Nothing or more than one thing moved = nothing is changed */
  const HOPS = 5; let hopMore = 0; const hopDone = new Set();
  const hopList = () => { const A = H.cars(), hue = A.map(c => tint(valid(c.mk))), L = A.map((c, i) => i).filter(i => valid(A[i].mk) && !A[i].out && using(i)), twin = i => hue[i] != null && L.some(j => j !== i && hue[j] != null && turn(hue[i], hue[j]) < ALIKE); return [...L.filter(twin), ...L.filter(i => !twin(i))]; };
  const hopNext = () => { const L = hopList(), A = H.cars(); if (L.every(i => hopDone.has(A[i]))) hopDone.clear(); return L.find(i => !hopDone.has(A[i])) ?? -1; };
  function hopSee(k, dets, t) { if (t < hop.from) return; const B = (E[k].blobs || []).filter(b => b.f && b.q > .3 && b.q < 3); hop.on[k].push(B.map(b => { const D = dets.filter(d => hyp(d.x - b.x, d.y - b.y) < 6), d = D.length ? D.reduce((a, o) => o.q > a.q ? o : a) : null; return { x: b.x, y: b.y, q: b.q, f: b.f, c: d ? d.c : -1 }; })); }
  /* the things that stand in the looks of one camera */
  function standing(L) {
    const S = []; for (const l of L) for (const b of l) { const s = S.find(o => hyp(o[0].x - b.x, o[0].y - b.y) < 4); if (s) s.push(b); else S.push([b]); }
    return S.filter(o => o.length >= L.length * .5).map(o => { const n = {}; o.forEach(b => n[b.c] = (n[b.c] || 0) + 1); return { x: median(o.map(b => b.x)), y: median(o.map(b => b.y)), q: median(o.map(b => b.q)), f: [0, 1, 2].map(i => median(o.map(b => b.f[i]))), c: +Object.keys(n).reduce((a, c) => n[c] > n[a] ? c : a) }; });
  }
  async function hopGo(i) {
    const U = H.hop && H.hop(), c = H.cars()[i]; if (!U || !c || hop) return; const sure = () => hop === me && root && tab === 'cars' && !H.race(), end = t => { if (hop !== me) return; hop = null; askPhones(); if (root) { if (tab === 'cars') say(t); ui(); } };
    const me = hop = { on: null, from: 0 }, wait = ms => new Promise(q => setTimeout(q, ms)), looks = async ms => { me.on = [[], []]; me.from = now(); const t0 = now(); while (sure() && now() - t0 < 3000 && (now() - t0 < ms || Math.max(...me.on.map(l => l.length)) < HOPS)) await wait(50); const o = me.on; me.on = null; return o.map(l => l.length < HOPS ? [] : standing(l)); };
    const no = U.no(i); if (no) return end(no); if (!E.some(e => e.ready)) return end('Wait until the empty track is learned.'); teach = drive = null; say(`Hands off. ${c.name} drives a few cm forward by itself.`); ui(); askPhones();
    const A = await looks(700); if (!sure()) return end(''); if (!A.some(l => l.length)) return end('I see no car standing on the track. Put the cars down with some space between them and press again.');
    let g; try { g = await U.go(i, Math.min(2, hopMore)); } catch (e) { g = { no: 'The car could not be moved.' }; } if (!sure()) return end(''); if (!g || g.no) return end(g && g.no || 'The car could not be moved.');
    await wait(Math.max(0, g.t1 + 300 - now())); const Z = await looks(700); if (!sure()) return end('');
    /* per camera: what stands somewhere new, while something is gone from an old place. The parts of one car count once */
    const M = Z.map((l, k) => { const off = (a, L) => Math.min(...L.map(b => hyp(a.x - b.x, a.y - b.y)), 1e9), gone = A[k].filter(a => off(a, l) > 1.5); return l.filter(a => off(a, A[k]) > 1.5 && gone.some(b => hyp(a.x - b.x, a.y - b.y) < 60)).sort((a, b) => b.q - a.q).filter((a, j, L) => !L.slice(0, j).some(b => hyp(a.x - b.x, a.y - b.y) < 8)); });
    const all = M.flat(); if (!all.length) { hopMore++; return end(`I saw nothing move. Is ${c.name} on, and in the picture? Press again${hopMore < 3 ? ', then it drives a bit further' : ''}.`); }
    if (M.some(l => l.length > 1) || M[0].length && M[1].length && hyp(M[0][0].x - M[1][0].x, M[0][0].y - M[1][0].y) > 15) return end('More than one thing moved, so nothing was changed. Keep hands and feet away and press again.');
    const m = all.reduce((a, b) => b.q > a.q ? b : a), cars = H.cars(), o = cars[m.c]; hopDone.add(c); hopMore = 0; const then = () => { const nx = hopNext(); return nx !== i ? ` Press again for ${cars[nx].name}.` : ''; };
    if (m.c === i) return end(`${c.name} moved and the cameras knew it. ✓` + then());
    /* the colours changed places: then the two only have to swap. Otherwise this car gets the colour it has now */
    if (o && Z.some(l => l.some(b => b.c === i && hyp(b.x - m.x, b.y - m.y) > 9))) { [c.mk, o.mk] = [o.mk, c.mk]; [c.mz, o.mz] = [o.mz, c.mz]; msg = `${c.name} moved, but it was called ${o.name}. The two are swapped now.` + then(); }
    else { c.mk = m.f.map(v => Math.round(v * 1000) / 1000); c.mz = null; msg = `${c.name} moved, but ${o ? `it was called ${o.name}` : 'the cameras did not know it'}. Its colour is learned again. Later, drive it 2 laps alone.` + then(); }
    H.save(); tr = new Tracker(G, { line, pit, need, wrong }); tr.known = { ...lagKeep }; end(msg);
  }

  /* ----- pictures ----- */
  const fitC = c => { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.clearRect(0, 0, w, h); return [x, w, h, d]; };
  const picBox = (e, w, h) => { const a = e.asp || 16 / 9; let W = w, Hh = w / a; if (Hh > h) { Hh = h; W = h * a; } return [(w - W) / 2, (h - Hh) / 2, W, Hh]; };
  const GATE = { li: '#22d36b', lo: '#ff7a59' }; // in is green, out is orange
  /* a shape that lies on the floor, l by w cm, drawn the way this camera sees it: further away is smaller, and turned with the track */
  function floorBox(x, e, q, d, cx, cy, a, l, w, col, txt, fill) {
    const co = Math.cos(a), si = Math.sin(a), at = (u, v) => e.toPic(cx + co * u - si * v, cy + si * u + co * v), M = at(0, 0), R = [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]].map(p => at(...p)); if (!M || R.some(z => !z) || M[0] < 0 || M[0] > 1 || M[1] < 0 || M[1] > 1) return;
    x.beginPath(); R.forEach((z, i) => i ? x.lineTo(...q(z)) : x.moveTo(...q(z))); x.closePath(); if (fill) { x.globalAlpha = .5; x.fillStyle = fill; x.fill(); x.globalAlpha = 1; } x.strokeStyle = '#000a'; x.lineWidth = 4 * d; x.stroke(); x.strokeStyle = col; x.lineWidth = 2 * d; x.stroke();
    const m = q(M); x.textAlign = 'center'; x.font = `700 ${(String(txt).length > 1 ? 16 : 12) * d}px Saira, sans-serif`; x.lineWidth = 3 * d; x.strokeStyle = '#000'; x.strokeText(txt, m[0], m[1] + 4 * d); x.fillStyle = col; x.fillText(txt, m[0], m[1] + 4 * d);
  }
  /* the pit lane as wide as it really is on the floor, with its boxes */
  function floorPit(x, e, q, d) {
    const L = G.pit, Z = on === 'race' && !demo && H.pits ? H.pits() : [];
    for (const [a, b] of L.segs) { const n = hyp(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / n * L.hw, ny = (b[0] - a[0]) / n * L.hw, R = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]].map(p => e.toPic(...p)); if (R.some(z => !z)) continue; x.beginPath(); R.forEach((z, j) => j ? x.lineTo(...q(z)) : x.moveTo(...q(z))); x.closePath(); x.fillStyle = '#38bdf83d'; x.fill(); }
    for (const [i, b] of L.boxes.entries()) { const z = Z.find(z => z.box === i); floorBox(x, e, q, d, b.x, b.y, Math.atan2(b.uy, b.ux), L.bl, L.bw, z && z.ph === 'go' ? '#22d36b' : '#7dd3fc', z && z.txt || i + 1, z && z.col); }
    for (const g of L.gates) { const a = e.toPic(...g.A), b = e.toPic(...g.B); if (!a || !b) continue; x.beginPath(); x.moveTo(...q(a)); x.lineTo(...q(b)); x.strokeStyle = GATE[g.k]; x.lineWidth = 3 * d; x.stroke(); }
  }
  /* the video of a phone lies under the canvas and the browser shows it by itself. On the canvas only comes what is drawn over it. false = there is no such video, or something else has to be shown */
  function under(c, v) {
    const src = v && v.srcObject || null; let u = c.previousElementSibling; if (!u || u.tagName !== 'VIDEO') { if (!src) return false; u = document.createElement('video'); u.muted = u.playsInline = u.autoplay = true; u.disablePictureInPicture = true; c.before(u); }
    if (u.srcObject !== src) { u.srcObject = src; if (src) u.play().catch(() => {}); } if (u.hidden === !!src) u.hidden = !src; if (src && u.paused) u.play().catch(() => {}); return !!src && u.readyState > 1;
  }
  function drawCam(c, k, edit) {
    const [x, w, h, d] = fitC(c), e = E[k]; if (!w) return; const gh = edit && ghost && ghost.k === k ? ghost.g : null, st = edit && !live && !gh && stills[k].c, plain = st || gh || demo || !e.at || now() - e.at > 3000, shown = under(c, plain ? null : e.live), [ox, oy, W, Hh] = picBox(st ? { asp: st.width / st.height } : e, w, h), q = p => [ox + p[0] * W, oy + p[1] * Hh]; x.font = `600 ${13 * d}px Saira, sans-serif`;
    if (!st && (!e.at || now() - e.at > 3000)) { x.fillStyle = '#9a9ca5'; x.textAlign = 'center'; x.fillText(k ? 'Phone 2 is not connected' : 'Waiting for phone 1', w / 2, h / 2); return; } x.imageSmoothingEnabled = true; if (gh) { gh.paint(x, e.shot(), ox, oy, W, Hh, d); say(`Phone ${k + 1}: ${gh.says}`); return; } if (!shown) x.drawImage(st || e.pic, ox, oy, W, Hh); if (st && finding && stills[k].seen) { x.fillStyle = '#22c55e'; for (const p of stills[k].seen) x.fillRect(...q(p), 2 * d, 2 * d); }
    if (e.h && G && (e.sg || edit) && (demo || camOk(k))) { /* a barrier is seen at its middle, 2.8 cm above the floor: on the floor that is a bit further from the phone */ const lift = p => { const c = e.pos; if (!c || !(c[2] > 20)) return p; const g = c[2] / (c[2] - 2.8); return [c[0] + (p[0] - c[0]) * g, c[1] + (p[1] - c[1]) * g]; };
      const path = (P, wd) => { x.beginPath(); let up = true; for (const p of P) { const z = e.toPic(p[0], p[1]); if (!z) { up = true; continue; } const m = q(z); if (up) x.moveTo(...m); else x.lineTo(...m); up = false; } x.lineWidth = wd * d; x.stroke(); }, S = G.S, n = S.length;
      if (edit) { x.strokeStyle = '#22d3ee'; const B = demo ? [] : barsOf(G.D), all = B.reduce((m, b) => m + hyp(b[2] - b[0], b[3] - b[1]), 0) > 1.2 * G.L; for (const b of B) path(Array.from({ length: 21 }, (_, i) => lift([b[0] + (b[2] - b[0]) * i / 20, b[1] + (b[3] - b[1]) * i / 20])), 2); if (!all) for (const s of [1, -1]) path([...S.keys(), 0].map(i => { const a = S[i], b = S[(i + 1) % n], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] - (b[1] - a[1]) / l * a[2] / 2 * s, a[1] + (b[0] - a[0]) / l * a[2] / 2 * s]; }), 1.5); }
      for (const l of G.lines) { x.strokeStyle = l.k === 'fin' ? '#fff' : '#f5b800'; path([l.A, l.B], l.k[0] === 'm' ? 1 : 2); } if (G.pit && (edit || tab === 'pit' || on === 'race')) { x.save(); x.beginPath(); x.rect(ox, oy, W, Hh); x.clip(); floorPit(x, e, q, d); x.restore(); } const st = on === 'race' && H.race(); if (st && st.stage || root && !demo && tab === 'grid') for (const [i, g] of G.grid.entries()) floorBox(x, e, q, d, g.x, g.y, g.a, 14, 8, '#fff', i + 1); }
    if (cmOn && e.h && G && (demo || camOk(k))) cmPic(x, e, q, d, [ox, oy, W, Hh]);
    if (edit) { cfg().e[k].forEach((p, i, A) => A.length > 12 && !(sel && sel.i === i) ? speck(x, q(p), d) : dot(x, q(p), i + 1, d, sel && sel.i === i)); if (sel && sel.map && !sel.pic) { x.fillStyle = '#f5b800'; } loupe(x, k, w, h, d, q); return; }
    if (root && !demo && e.h && G && camOk(k) && ['pit', 'lines', 'grid'].includes(tab)) { const at = (a, b) => { const z = e.toPic(a, b); return z && z[0] > -.02 && z[0] < 1.02 && z[1] > -.02 && z[1] < 1.02 ? q(z) : null; };
      if (tab === 'pit') drawGrips(x, at, d);
      else if (tab === 'lines') {
        for (const l of G.lines) for (const [i, p] of [[l.x, l.y], l.A, l.B].entries()) { const z = at(...p); if (!z) continue; const w = 5 * d; x.fillStyle = l.k === 'fin' ? '#fff' : l.k[0] === 'm' ? '#7dd3fc' : '#f5b800'; x.strokeStyle = '#000'; x.lineWidth = 2 * d; x.beginPath(); if (i) x.rect(z[0] - w, z[1] - w, 2 * w, 2 * w); else x.arc(z[0], z[1], 7 * d, 0, 7); x.fill(); x.stroke(); } } return; }
    if (tr) for (const [i, c2] of cars().entries()) { const T = tr.T[i], m = T && ringAt(k, i, T); if (!m || T.n < 2) continue; const p = q(m.d.px), r = Math.max(12 * d, m.d.px[2] * W * 1.1); x.strokeStyle = '#000a'; x.lineWidth = 5 * d; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.stroke(); x.strokeStyle = c2.color; x.lineWidth = 3 * d; x.stroke(); tag(x, c2.name, p[0], p[1] - r - 5 * d, d, c2.color); }
    if (e.h && !e.ready && !['c0', 'c1', 'pit'].includes(tab)) { x.textAlign = 'center'; x.fillStyle = '#000a'; x.fillRect(0, h / 2 - 16 * d, w, 28 * d); x.fillStyle = '#fff'; x.fillText('Learning the empty track…', w / 2, h / 2 + 3 * d); }
  }
  /* the ring round a car. The video of a phone comes later than its places, so the place that belongs to the picture on the screen is looked up */
  function ringAt(k, i, T) { if (!E[k].far) return T.m[k] && E[k].t - (k ? tr.lag : 0) - T.m[k].t <= 250 ? T.m[k] : null; const L = trail[k]; for (let j = L.length - 1; j >= 0; j--) if (L[j][0] <= vt[k] - 40) { for (let z = j; z >= 0 && vt[k] - L[z][0] < 300; z--) { const d = L[z][1].filter(d => d.c === i && !d.minor); if (d.length) return { d: d.reduce((a, b) => b.q > a.q ? b : a) }; } return null; } return null; }
  const tag = (x, s, px, py, d, col) => { x.font = `600 ${12 * d}px Saira, sans-serif`; x.textAlign = 'center'; const w = x.measureText(s).width + 10 * d; x.fillStyle = '#000b'; x.fillRect(px - w / 2, py - 12 * d, w, 16 * d); x.fillStyle = '#fff'; x.fillText(s, px, py); x.fillStyle = col; x.fillRect(px - w / 2, py + 4 * d, w, 2 * d); };
  const dot = (x, p, s, d, hot) => { x.beginPath(); x.arc(p[0], p[1], 11 * d, 0, 7); x.strokeStyle = '#000'; x.lineWidth = 4 * d; x.stroke(); x.strokeStyle = hot ? '#fff' : '#f5b800'; x.lineWidth = 2 * d; x.stroke(); x.beginPath(); x.arc(p[0], p[1], 2 * d, 0, 7); x.fillStyle = hot ? '#fff' : '#f5b800'; x.fill(); x.font = `700 ${12 * d}px Saira, sans-serif`; x.textAlign = 'center'; x.strokeStyle = '#000'; x.lineWidth = 3 * d; x.strokeText(s, p[0] + 17 * d, p[1] - 9 * d); x.fillText(s, p[0] + 17 * d, p[1] - 9 * d); };
  const speck = (x, p, d) => { x.beginPath(); x.arc(p[0], p[1], 3 * d, 0, 7); x.fillStyle = '#000'; x.fill(); x.beginPath(); x.arc(p[0], p[1], 2 * d, 0, 7); x.fillStyle = '#f5b800'; x.fill(); }; // many spots found by the app itself: small, so the picture stays clear
  function loupe(x, k, w, h, d, q) { if (!sel || !sel.down || sel.on !== 'pic') return; const p = cfg().e[k][sel.i]; if (!p) return; const r = 60 * d, m = q(p), cx = m[0] < w / 2 ? w - r - 8 * d : r + 8 * d, cy = r + 8 * d, e = { c: !live && stills[k].c || E[k].shot() }, z = 22; x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.fillStyle = '#000'; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.drawImage(e.c, p[0] * e.c.width - e.c.width / z, p[1] * e.c.height - e.c.width / z, e.c.width * 2 / z, e.c.width * 2 / z, cx - r, cy - r, 2 * r, 2 * r); x.strokeStyle = '#f5b800'; x.lineWidth = d; x.beginPath(); x.moveTo(cx - r, cy); x.lineTo(cx + r, cy); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); x.stroke(); x.restore(); x.strokeStyle = '#fff'; x.lineWidth = 2 * d; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); }
  /* pit and grid with the big map: only that part of the track, so the spots are big enough to see and to drag. It stands still while something is dragged */
  let zoomBox = null; function zoomed2() {
    if (!root || demo || on === 'race' || !isBig() || !['pit', 'grid'].includes(tab)) return zoomBox = null; if (zoomBox && zoomBox.tab === tab && sel && sel.down) return zoomBox; let Q;
    if (tab === 'pit') { if (!G.pit || sel && sel.half) return zoomBox = null; Q = [...G.pit.P, ...G.pit.gates.flatMap(g => [g.A, g.B])]; } else { const f = G.D.sf || 0; Q = G.grid.map(g => [g.x, g.y]); for (let c = -110; c <= 20; c += 10) { const p = G.at(f + G.dir * c / G.L); Q.push([p.x, p.y]); } }
    const m = tab === 'pit' ? 25 : 35, X = Q.map(q => q[0]), Y = Q.map(q => q[1]); return zoomBox = { tab, b: [Math.min(...X) - m, Math.min(...Y) - m, Math.max(...X) + m, Math.max(...Y) + m] };
  }
  function mapFit(w, h, d) { const z = zoomed2(), D = G.D, xs = G.S.map(s => s[0]), ys = G.S.map(s => s[1]), X0 = Math.min(0, ...xs.map(v => v - 20)), Y0 = Math.min(0, ...ys.map(v => v - 20)), X1 = Math.max(D.w, ...xs.map(v => v + 20)), Y1 = Math.max(D.h, ...ys.map(v => v + 20)), [x0, y0, x1, y1] = z ? z.b : [X0, Y0, X1, Y1], s = Math.min((w - 16 * d) / (x1 - x0), (h - 16 * d) / (y1 - y0)); return [(w - s * (x1 - x0)) / 2 - x0 * s, (h - s * (y1 - y0)) / 2 - y0 * s, s]; }
  /* the pit boxes: number, and in a race the colour of the car that stands there with the time that is left */
  function pitBoxes(x, P, s, d) {
    const Z = on === 'race' && !demo && H.pits ? H.pits() : [];
    for (const [i, b] of G.pit.boxes.entries()) {
      const z = Z.find(z => z.box === i), q = P(b.x, b.y), w = Math.max(G.pit.bl * s, 16 * d), h = w * G.pit.bw / G.pit.bl; x.save(); x.translate(...q); x.rotate(Math.atan2(b.uy, b.ux)); if (z) { x.globalAlpha = .55; x.fillStyle = z.col; x.fillRect(-w / 2, -h / 2, w, h); x.globalAlpha = 1; } x.strokeStyle = '#7dd3fc'; x.lineWidth = (z ? 2.5 : 1.5) * d; x.strokeRect(-w / 2, -h / 2, w, h); x.restore();
      x.textAlign = 'center'; x.font = `700 ${(z && z.txt ? 20 : 11) * d}px Saira, sans-serif`; x.fillStyle = z && z.ph === 'go' ? '#22d36b' : z ? '#fff' : '#7dd3fc'; if (z && z.txt) { x.strokeStyle = '#000'; x.lineWidth = 4 * d; x.strokeText(z.txt, q[0], q[1] + h + 14 * d); x.fillText(z.txt, q[0], q[1] + h + 14 * d); } else x.fillText(i + 1, q[0], q[1] + 4 * d);
    }
    for (const g of G.pit.gates) { const a = P(...g.A), b = P(...g.B); x.strokeStyle = GATE[g.k]; x.lineWidth = 3 * d; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.font = `600 ${11 * d}px Saira, sans-serif`; x.textAlign = 'center'; x.fillStyle = GATE[g.k]; const z = P(g.x - g.uy * (g.a + 8), g.y + g.ux * (g.a + 8)); x.fillText(g.k === 'li' ? 'Pit in' : 'Pit out', z[0], z[1] + 4 * d); }
  }
  /* the end of a line is dragged to x, y: its length to that side and its angle to the track (ux, uy) */
  const pull = (l, ux, uy, end, x, y, max) => { const g = end ? -1 : 1, vx = (x - l.x) * g, vy = (y - l.y) * g, o = [l.a, l.b, 0]; let r = Math.atan2(vy, vx) - Math.atan2(ux, -uy); r = Math.atan2(Math.sin(r), Math.cos(r)); o[2] = Math.abs(r) < .06 ? 0 : clamp(Math.round(r * 100) / 100, -1.1, 1.1); o[end] = clamp(Math.round(hyp(vx, vy)), 6, max); return o; };
  /* what can be dragged of the pit lane, on the map or in a picture (at = cm to a place on the canvas, null = not in view) */
  const pitGrips = () => { const p = cfg().pit; if (!p || !p.on) return []; const L = G && G.pit; if (!L) return (p.P || []).map((q, i) => ({ i, q })); const n = L.P.length, f = [Math.min(L.bl, 60) / 2, Math.min(L.bw, 40) / 2];
    return [...L.gates.flatMap(g => [{ i: g.k === 'li' ? 0 : n - 1, q: [g.x, g.y], g: g.k }, { end: 0, g: g.k, q: g.A }, { end: 1, g: g.k, q: g.B }]), ...L.boxes.map((b, i) => ({ i: i + 1, q: [b.x, b.y] })), ...L.boxes.map(b => ({ size: b, q: [b.x + b.ux * f[0] - b.uy * f[1], b.y + b.uy * f[0] + b.ux * f[1]] }))]; };
  function drawGrips(x, at, d) { for (const h of pitGrips()) { const z = at(...h.q); if (!z) continue; const w = 5 * d; x.fillStyle = h.g ? GATE[h.g] : '#7dd3fc'; x.strokeStyle = '#000'; x.lineWidth = 2 * d; x.beginPath(); if (h.i != null) x.arc(z[0], z[1], 7 * d, 0, 7); else x.rect(z[0] - w, z[1] - w, 2 * w, 2 * w); x.fill(); x.stroke(); } }
  /* ----- the real floor in cm, as a grid over the map and the camera pictures -----
     mt.cm: 8 numbers that turn a place on the drawing into real cm on the floor, measured once for that drawing. Without them the drawing's own cm are used, and the map says so.
     The lines are kept as places on the drawing, so on a map that is a little off they lie where they really are on the floor */
  let cmOn = false; try { cmOn = localStorage.getItem('mt_cm') === '1'; } catch (e) { /* only for this visit then */ }
  const cmSet = v => { cmOn = v; try { localStorage.setItem('mt_cm', v ? '1' : '0'); } catch (e) { /* idem */ } }, cmOk = a => Array.isArray(a) && a.length === 8 && a.every(Number.isFinite) && Math.abs(a[0] * a[4] - a[1] * a[3]) > .2, CM0 = [1, 0, 0, 0, 1, 0, 0, 0];
  let cmKeep = null; function cmGrid() {
    const D = G.D, a = !demo && cmOk((D.mt || {}).cm) ? D.mt.cm : null, key = JSON.stringify([D.w, D.h, a]); if (cmKeep && cmKeep.key === key) return cmKeep;
    const h = [...(a || CM0), 1], C = [[0, 0], [D.w, 0], [D.w, D.h], [0, D.h]].map(p => apply(h, ...p)); if (a && C.some(c => !(c[2] > .2))) { D.mt.cm = null; return cmGrid(); }
    const back = inv3(h), X = C.map(c => c[0]), Y = C.map(c => c[1]), x0 = Math.min(...X), y0 = Math.min(...Y), x1 = Math.max(...X), y1 = Math.max(...Y), at = (u, v) => apply(back, u + x0, v + y0).slice(0, 2), L = [];
    for (let v = 0; v <= x1 - x0; v += 10) L.push({ v, x: true, a: at(v, 0), b: at(v, y1 - y0) }); for (let v = 0; v <= y1 - y0; v += 10) L.push({ v, x: false, a: at(0, v), b: at(x1 - x0, v) });
    return cmKeep = { key, real: !!a, L, to: (x, y) => { const q = apply(h, x, y); return [q[0] - x0, q[1] - y0]; } };
  }
  function cmMap(x, P, s, d, w, h) {
    const K = cmGrid(), [ax, ay] = P(0, 0), [bx, by] = P(G.D.w, G.D.h), l = Math.max(0, ax), t = Math.max(0, ay), r = Math.min(w, bx), b = Math.min(h, by), fine = 10 * s > 13 * d, each = 10 * s > 44 * d ? 10 : 50 * s > 38 * d ? 50 : 100;
    x.save(); x.beginPath(); x.rect(l, t, r - l, b - t); x.clip(); x.lineCap = 'butt'; x.font = `600 ${11 * d}px Saira, sans-serif`; x.textAlign = 'left'; const T = [];
    for (const q of K.L) { const big = q.v % 50 === 0; if (!big && !fine) continue; const A = P(...q.a), B = P(...q.b); x.strokeStyle = q.v % 100 === 0 ? '#5eead480' : big ? '#5eead450' : '#5eead426'; x.lineWidth = (q.v % 100 === 0 ? 1.5 : 1) * d; x.beginPath(); x.moveTo(...A); x.lineTo(...B); x.stroke();
      if (q.v && q.v % each === 0) { if (q.x) { const f = (b - 5 * d - A[1]) / (B[1] - A[1]); T.push([q.v, A[0] + (B[0] - A[0]) * f + 3 * d, b - 5 * d]); } else { const f = (l + 4 * d - A[0]) / (B[0] - A[0]); T.push([q.v, l + 4 * d, A[1] + (B[1] - A[1]) * f - 3 * d]); } } }
    x.lineWidth = 3 * d; x.strokeStyle = '#000'; x.fillStyle = '#5eead4'; for (const [v, a, c] of T) { if (a < l || a > r - 26 * d || c < t + 11 * d || c > b) continue; x.strokeText(v, a, c); x.fillText(v, a, c); }
    x.textAlign = 'right'; const say = K.real ? 'cm on the real floor' : 'cm of the drawing, floor not measured'; x.strokeText(say, r - 6 * d, b - 20 * d); x.fillText(say, r - 6 * d, b - 20 * d); x.restore();
  }
  /* the same lines lying on the floor in a camera picture, every 50 cm. Worked out again only when the phone's place changes */
  function cmPic(x, e, q, d, box) {
    const K = cmGrid(); if (!e.cm || e.cm.K !== K || e.cm.h !== e.h || e.cm.bend !== e.bend) e.cm = { K, h: e.h, bend: e.bend, L: K.L.filter(l => l.v % 50 === 0).map(l => ({ v: l.v, P: Array.from({ length: 25 }, (_, i) => { const z = e.toPic(l.a[0] + (l.b[0] - l.a[0]) * i / 24, l.a[1] + (l.b[1] - l.a[1]) * i / 24); return z && Math.abs(z[0]) < 4 && Math.abs(z[1]) < 4 ? z : null; }) })) };
    x.save(); x.beginPath(); x.rect(...box); x.clip(); for (const l of e.cm.L) { x.beginPath(); let up = true; for (const z of l.P) { if (!z) { up = true; continue; } if (up) x.moveTo(...q(z)); else x.lineTo(...q(z)); up = false; } x.strokeStyle = l.v % 100 === 0 ? '#5eead4b0' : '#5eead460'; x.lineWidth = (l.v % 100 === 0 ? 1.5 : 1) * d; x.stroke(); } x.restore();
  }
  function drawMap(c, k) {
    const [x, w, h, d] = fitC(c); if (!w || !G) return; const [ox, oy, s] = mapFit(w, h, d), S = G.S, P = (a, b) => [ox + a * s, oy + b * s], poly = (Q, wd, col) => { x.strokeStyle = col; x.lineWidth = wd; x.lineCap = x.lineJoin = 'round'; x.beginPath(); Q.forEach((p, i) => i ? x.lineTo(...P(p[0], p[1])) : x.moveTo(...P(p[0], p[1]))); x.stroke(); };
    x.fillStyle = '#ffffff0a'; x.fillRect(...P(0, 0), G.D.w * s, G.D.h * s); const part = demo ? demo.drawn : 1; if (part < 1) { if (part <= 0) { x.fillStyle = '#9a9ca5'; x.font = `600 ${14 * d}px Saira, sans-serif`; x.textAlign = 'center'; x.fillText('Your drawing comes here', w / 2, h / 2); } else drawing(x, P, poly, S, s, d, part); return; } if (G.pit) for (const W of G.pit.ways) poly(W, G.pit.hw * 2 * s, '#1d3a52');
    for (let i = 0; i < S.length - (G.closed ? 0 : 1); i++) poly([S[i], S[(i + 1) % S.length]], (S[i][2]) * s, '#343843'); if (G.pit) pitBoxes(x, P, s, d);
    if (!demo) for (const b of barsOf(G.D)) poly([[b[0], b[1]], [b[2], b[3]]], Math.max(2 * d, 5 * s), '#8b93a3'); // the loose barriers: without them two lanes side by side look like one
    if (cmOn) cmMap(x, P, s, d, w, h);
    for (const [i, g] of G.grid.entries()) { x.save(); x.translate(...P(g.x, g.y)); x.rotate(g.a); x.strokeStyle = '#fff'; x.lineWidth = 1.5 * d; x.strokeRect(-7 * s, -4 * s, 14 * s, 8 * s); x.restore(); x.font = `700 ${11 * d}px Saira, sans-serif`; x.textAlign = 'center'; x.fillStyle = '#fff'; const q = P(g.x, g.y); x.fillText(i + 1, q[0], q[1] + 4 * d); }
    for (const l of G.lines) { const on = now() - (hit[l.k] || -1e9) < 900, mini = l.k[0] === 'm'; poly([l.A, l.B], (on ? 7 : mini ? 2 : 3) * d, on ? '#22c55e' : l.other && root && tab === 'lines' ? '#ff5a5f' : l.k === 'fin' ? '#fff' : mini ? '#7dd3fc' : '#f5b800'); if (mini) continue; const q = P(l.x - l.uy * (l.a + 7), l.y + l.ux * (l.a + 7)); x.font = `600 ${11 * d}px Saira, sans-serif`; x.textAlign = 'center'; x.fillStyle = '#c9ccd3'; x.fillText({ fin: 'Finish', s1: 'S1', s2: 'S2' }[l.k], q[0], q[1] + 4 * d); }
    { const p = G.at((G.D.sf || 0) + .035 * G.dir), a = Math.atan2(p.uy, p.ux), q = P(p.x, p.y); x.save(); x.translate(...q); x.rotate(a); x.fillStyle = '#f5b800'; x.beginPath(); x.moveTo(8 * d, 0); x.lineTo(-5 * d, -5 * d); x.lineTo(-5 * d, 5 * d); x.fill(); x.restore(); }
    if (root && tab === 'pit' && !demo) return drawGrips(x, P, d);
    if (root && tab === 'pit') { (cfg().pit?.P || []).forEach((p, i, A) => dot(x, P(p[0], p[1]), i ? i === A.length - 1 && A.length > 2 ? 'out' : 'box ' + i : 'in', d, sel && sel.i === i)); return; }
    if (k != null) { cfg().e[k].forEach((p, i, A) => A.length > 12 && !(sel && sel.i === i) ? speck(x, P(p[2], p[3]), d) : dot(x, P(p[2], p[3]), i + 1, d, sel && sel.i === i)); if (sel && sel.map) dot(x, P(...sel.map), cfg().e[k].length + 1, d, true); return; }
    if (root && tab === 'lines') { for (const l of G.lines) { const q = P(l.x, l.y); x.beginPath(); x.arc(q[0], q[1], 9 * d, 0, 7); x.fillStyle = l.k === 'fin' ? '#fff' : l.k[0] === 'm' ? '#7dd3fc' : '#f5b800'; x.fill(); x.strokeStyle = '#000'; x.lineWidth = 2 * d; x.stroke(); for (const e of [l.A, l.B]) { const z = P(...e), w = 6 * d; x.fillRect(z[0] - w, z[1] - w, 2 * w, 2 * w); x.strokeRect(z[0] - w, z[1] - w, 2 * w, 2 * w); } } return; }
    if (drive) for (let i = 0; i < S.length - 1; i++) { const z = G.zone(S[i][0], S[i][1]); if (drive.z[0][z].length > 3 || drive.z[1][z].length > 3) poly([S[i], S[i + 1]], 4 * d, '#22c55e'); }
    if (on === 'race' && H.over) { x.save(); H.over(x, P, s, d, G); x.restore(); }
    const t = clock(); if (tr) for (const [i, c2] of cars().entries()) {
      const T = tr.pos(i, t); if (!T) continue; const Q = T.trail; for (let j = 1; j < Q.length; j++) { if (Q[j][2] - Q[j - 1][2] > 400 || t - Q[j][2] > 1600) continue; x.globalAlpha = clamp(1 - (t - Q[j][2]) / 1600, 0, 1) * .6; poly([Q[j - 1], Q[j]], 2.5 * d, c2.color); } x.globalAlpha = T.age > 400 ? .45 : 1;
      const p = P(T.x, T.y), l = Math.max(CAR_L * s, 16 * d), b = l * .45; x.save(); x.translate(...p); x.rotate(T.h); x.fillStyle = '#000'; x.fillRect(-l / 2 - d, -b / 2 - d, l + 2 * d, b + 2 * d); x.fillStyle = c2.color; x.fillRect(-l / 2, -b / 2, l, b); x.fillStyle = '#0009'; x.fillRect(l * .05, -b * .36, l * .16, b * .72); x.restore(); tag(x, c2.name, p[0], p[1] - l * .6 - 4 * d, d, c2.color); x.globalAlpha = 1;
    }
  }
  /* the demo's track maker: the track grows point by point, with its real size along the edges */
  function drawing(x, P, poly, S, s, d, part) {
    const D = G.D, n = Math.floor(part * S.length), m = D.pts.length; for (let i = 0; i < n; i++) poly([S[i], S[(i + 1) % S.length]], S[i][2] * s, '#343843'); D.pts.forEach((p, i) => { if (i / m > part) return; x.fillStyle = '#f5b800'; x.beginPath(); x.arc(...P(p[0], p[1]), 4 * d, 0, 7); x.fill(); });
    x.fillStyle = '#c9ccd3'; x.font = `600 ${12 * d}px Saira, sans-serif`; x.textAlign = 'center'; const a = P(D.w / 2, D.h), b = P(0, D.h / 2); x.fillText(`${D.w} cm`, a[0], a[1] - 8 * d); x.save(); x.translate(b[0] + 14 * d, b[1]); x.rotate(-Math.PI / 2); x.fillText(`${D.h} cm`, 0, 0); x.restore();
  }
  const clock = () => demo ? demo.t : now();

  /* ----- the test, set-up and demo screen ----- */
  const say = s => { msg = s; const m = root && root.querySelector('.msg'); if (m) m.textContent = s; };
  const fmt = ms => ms == null ? '–' : (ms / 1000).toFixed(2);
  function tableUI() {
    if (!root) return; const T = root.querySelector('.mt2'); if (!T || T.hidden) return; const n = G ? G.lines.filter(l => l.k[0] !== 'm').length : 1, h = H.esc;
    T.innerHTML = `<table><tr><th>Car</th><th>Laps</th>${n > 1 ? Array.from({ length: n }, (_, i) => `<th>S${i + 1}</th>`).join('') : ''}<th>Last lap</th><th>Best</th>${G && G.pit ? '<th>Pit</th>' : ''}${demo ? '' : '<th>Last line</th>'}</tr>` + cars().map((c, i) => { const r = table[i] || { laps: [], sp: [] }, b = Math.min(...r.laps); return `<tr><td><i style="background:${h(c.color)}"></i>${h(c.name)}</td><td>${r.laps.length}</td>${n > 1 ? Array.from({ length: n }, (_, j) => { const q = j === n - 1 ? 2 : j; return `<td class="${r.sp[q] != null && r.sc && r.sc[q] || ''}">${fmt(r.sp[q])}</td>`; }).join('') : ''}<td class="${r.laps.length ? H.colOf(r.laps, r.laps.length - 1) : ''}">${fmt(r.laps.at(-1))}</td><td>${fmt(isFinite(b) ? b : null)}</td>${G && G.pit ? `<td>${h(r.pit || '')}</td>` : ''}${demo ? '' : `<td>${valid(c.mk) ? h(r.ev || 'none yet') : 'not taught'}</td>`}</tr>`; }).join('') + '</table>';
  }
  const HELP = { c0: k => `Press Find the track. Or tap a clear spot on the map, then the same spot in the picture, at least 4 times.` };
  function status() {
    if (!root || demo) return; const m = cfg(); if (tab === 'c0' || tab === 'c1') { const k = +tab[1], e = E[k], n = m.e[k].length; say(sel && sel.map ? `Now tap that same spot in the picture of phone ${k + 1}. Drag to place it exactly.` : n < 4 ? `${HELP.c0(k)} ${n} of 4 done.` : e.err == null ? 'These spots are almost on one line. Add one further away.' : !camOk(k) ? `Phone ${k + 1} is not matched: these spots don't fit your drawing, so they are not used. Press Find the track.` : `The blue outline must lie on your track in the picture. ${n} spots, ${e.err < 1.5 ? 'they fit well' : (w => `spot ${w + 1} fits worst (${e.off[w].toFixed(0)} cm off). Check it. ${n < BEND ? 'If it is right, add more spots' : 'If it is right, leave it: the app follows your spots'}`)(e.off.indexOf(Math.max(...e.off)))}${e.pos ? `, the phone hangs about ${Math.round(e.pos[2] / 5) * 5} cm high` : ''}.`); }
    else if (tab === 'grid') say(count(m.grid) ? 'Drag every spot to where a car waits for the start, on the map or in a camera picture. Cars point the way the track goes.' : 'Where do the cars wait for the start? Click + once for every car.');
    else if (tab === 'lines') { const o = G ? G.lines.filter(l => l.other) : []; say(o.length ? `${o.map(l => NAMES[l.k] || 'an extra line').join(' and ').replace(/^./, c => c.toUpperCase())} (red) reaches into another part of the track, so cars driving there count too. Make it shorter with the square at its end.` : 'Drag a round dot to move a line along the track. Drag a square at its end to make it longer, shorter or turn it. On the map or in a camera picture. The yellow arrow is the driving direction.'); }
    else if (tab === 'pit') { const n = m.pit?.P?.length || 0; say(!m.pit?.on ? 'No pit lane. Turn it on if your track has one.' : n < 1 ? 'Click where the cars drive INTO the pit lane, in a camera picture or on the map.' : n < 2 ? 'Now click where they drive OUT.' : 'Green line: in. Orange line: out. Drag a dot to move something, a square to make it longer, bigger or turn it.'); }
  }
  const count = a => Array.isArray(a) ? a.length : 0;
  function ui() {
    if (!root) return; root.toggleAttribute('data-big', isBig() && !demo && !['c0', 'c1'].includes(tab)); const set = tab === 'c0' || tab === 'c1'; root.className = (set ? 'set' : '') + (host ? ' in' : ''); const m = demo ? null : cfg(), b = (t, l, x = '') => `<button data-tab="${t}" aria-pressed="${tab === t}" ${x}>${l}</button>`, tick = v => v ? ' ✓' : '', mark = c => !valid(c.mk) ? '' : c.mz && c.mz.t === where() && c.mz.done ? ' ✓' : ' · 2 laps to do';
    root.querySelector('.mh').innerHTML = demo && demo.step1 < LAST ? `<b>Set-up demo · step ${demo.step1 + 1} of ${LAST + 1}</b><span class="sp"></span><button data-step="back" ${demo.step1 ? '' : 'disabled'}>Back</button><button data-step="next" class="go">Next</button><button data-step="race">Skip to the race</button><button data-x>Close</button>` : demo ? `<b>Whole-track demo</b><span class="sp"></span><button data-step="setup">Show the set-up</button>${demo.cars.map((c, i) => `<button data-pitcar="${i}">Pit: ${H.esc(c.name)}</button>`).join('')}<button data-x>Close</button>` :
      `<b>Whole track</b>${b('c0', 'Phone 1' + tick(camOk(0)))}${b('c1', 'Phone 2' + tick(camOk(1)))}${b('lines', 'Lines')}${b('pit', 'Pit lane' + tick(m.pit && m.pit.on && G && G.pit))}${b('grid', 'Grid' + tick(count(m.grid)))}${b('cars', 'Cars' + tick(H.cars().length && H.cars().every(c => valid(c.mk))))}${b('drive', 'Drive')}<span class="sp"></span><button data-cm aria-pressed="${cmOn}" title="Lines on the floor with their distance in cm">Floor in cm</button>${['lines', 'pit', 'grid', 'cars', 'drive'].includes(tab) ? `<button data-big aria-pressed="${isBig()}">Big map</button>` : ''}<button data-saves aria-pressed="${saves}">Saved</button>${H.phones() ? '<button data-again>Refresh phones</button>' : ''}<button data-x class="${tab === 'drive' ? 'go' : ''}">Done</button>`;
    if (host) { /* inside the Set up page: the page has the steps, so only the tabs of this step are left */
      const near = [['c0', 'c1'], ['pit', 'grid']].find(g => g.includes(tab)) || [], M = root.querySelector('.mh'); for (const q of [...M.children]) if (q.dataset.tab ? !near.includes(q.dataset.tab) : q.tagName === 'B' || 'x' in q.dataset || 'again' in q.dataset) q.remove();
    }
    const X = root.querySelector('.mx'); X.innerHTML = !demo && saves ? savedUI() : demo ? tab === 'cars' && demo.step1 > 5 ? demo.cars.map((c, i) => `<button disabled style="opacity:1;border-left:8px solid ${H.esc(c.color)}${demo.cur === i ? ';outline:2px solid #f5b800' : ''}">${H.esc(c.name)}${mark(c)}</button>`).join('') : '' : tab === 'c0' || tab === 'c1' ? `<button data-find class="go" ${finding ? 'disabled' : ''}>${finding ? 'Looking…' : 'Find the track'}</button><button data-ghost aria-pressed="${!!ghost}">Phone back in place</button>${stills[+tab[1]].c ? `<button data-live aria-pressed="${live}">Live picture</button>${!more ? '' : `<button data-stills>Save the stills</button>${fixable() ? `<button data-fix ${finding ? 'disabled' : ''}>Fix the drawing</button>` : ''}`}` : ''}${!more && !sel ? '' : `<button data-undo ${m.e[+tab[1]].length || sel ? '' : 'disabled'}>Remove ${sel && sel.i != null ? 'this' : 'last'} spot</button>${m.e[+tab[1]].length > 2 ? `<button data-all aria-pressed="${!!adj}">Move all together</button>` : ''}`}<span class="sp"></span>${picUI(+tab[1])}<button data-more aria-pressed="${more}">More</button>` : tab === 'pit' ? `<button data-piton aria-pressed="${!!(m.pit && m.pit.on)}">Pit lane</button>${m.pit && m.pit.on ? `<span>Boxes ${Math.max(0, count(m.pit.P) - 2)}<button data-bn="-1" aria-label="One pit box less" ${count(m.pit.P) > 3 ? '' : 'disabled'}>−</button><button data-bn="1" aria-label="One pit box more" ${count(m.pit.P) > 2 && count(m.pit.P) < 5 ? '' : 'disabled'}>+</button>${count(m.pit.P) > 3 ? `<button data-sd aria-pressed="${!!m.pit.sd}">Side by side</button>` : ''}</span><span>Box size ${boxSize(m.pit).join(' × ')} cm<button data-bs="-1" aria-label="Smaller pit boxes">−</button><button data-bs="1" aria-label="Bigger pit boxes">+</button></span><button data-pagain ${count(m.pit.P) ? '' : 'disabled'}>Start again</button>` : ''}` : tab === 'lines' ? `<button data-sec="1" aria-pressed="${D().sec != null}">Sector line 1</button><button data-sec="2" aria-pressed="${D().sec2 != null}" ${D().sec == null ? 'disabled' : ''}>Sector line 2</button><button data-turn>Turn the direction</button><span>Extra lines ${count(m.ms)}<button data-ms="-1" aria-label="One extra line less" ${count(m.ms) ? '' : 'disabled'}>−</button><button data-ms="1" aria-label="One extra line more" ${count(m.ms) < MINI ? '' : 'disabled'}>+</button></span>` : tab === 'grid' ? `<span>Grid spots ${count(m.grid)}<button data-gr="-1" aria-label="One grid spot less" ${count(m.grid) ? '' : 'disabled'}>−</button><button data-gr="1" aria-label="One grid spot more" ${count(m.grid) < 6 ? '' : 'disabled'}>+</button></span>` : tab === 'cars' ? `<button data-learn>Learn the empty track again</button>${H.cars().map((c, i) => `<button data-car="${i}" ${teach || hop ? 'disabled' : ''} style="border-left:8px solid ${H.esc(c.color)}">${H.esc(c.name)}${mark(c)}</button>`).join('')}${H.hop && H.hop() && hopNext() >= 0 ? `<button data-hop="${hopNext()}" ${hop || teach ? 'disabled' : ''}>Who is who: ${H.esc(H.cars()[hopNext()].name)}</button>` : ''}` : `<button data-learn>Learn the empty track again</button><button data-open aria-pressed="${!demo && !!m.open}">Open floor (no track yet)</button>`;
    const C = root.querySelectorAll('.mc'); C[0].hidden = tab === 'c1'; C[1].hidden = tab === 'c0'; for (const c of C) c.style.display = c.hidden ? 'none' : ''; if (set) { C[0].style.gridColumn = C[1].style.gridColumn = '1'; C[0].style.gridRow = C[1].style.gridRow = '1'; } else for (const i of [0, 1]) C[i].style.gridColumn = C[i].style.gridRow = '';
    root.querySelector('.mt2').hidden = tab !== 'drive'; tableUI(); if (demo && demo.step1 < LAST) { if (!teach && !(demo.step1 === 6 && msg)) say(STEPS[demo.step1].say); } else if (demo) say('The rings show what each one sees, the map shows where every car is. Laps, sectors and pit stops come only from that map.'); else if (tab === 'cars') { if (!msg || /spot|outline|Pit|pit lane/.test(msg)) say('First an empty track. Then put one car on it, tap its name and drive it 2 laps alone.'); } else if (tab === 'drive') say(!camOk(0) && !camOk(1) ? 'Set up phone 1 and 2 first.' : followed()); else status();
  }
  function open(what, inside) {
    if (root) close(true); demo = null; host = inside || null; if (what === 'demo') { demo = new Demo(H.samples, H.demo || {}); demo.m = { e: [[], []], pit: { on: true, P: [], hw: 9 } }; demo.step1 = 0; tab = 'look'; } else { if (!D()) return H.noTrack(); tab = !camOk(0) ? 'c0' : !camOk(1) ? 'c1' : H.cars().some(c => !valid(c.mk)) ? 'cars' : 'drive'; if (['c0', 'c1', 'lines', 'pit', 'grid', 'cars', 'drive'].includes(what)) tab = what; cfg(); }
    msg = ''; sel = null; lay = ''; E.forEach(e => { if (demo) { e.keep = e.maxW; e.maxW = demo.W; } e.reset(); e.at = 0; }); root = document.createElement('div'); root.id = 'mapMode'; root.setAttribute('role', host ? 'region' : 'dialog'); root.setAttribute('aria-label', 'Whole-track tracking'); root.innerHTML = '<div class="mh"></div><p class="msg"></p><div class="mg"><div class="mc"><span>Phone 1</span><canvas></canvas></div><div class="mc"><span>Phone 2</span><canvas></canvas></div><div class="mc mm"><span>Track map</span><canvas></canvas></div></div><div class="mt2"></div><div class="mh mx"></div><div class="hid"></div>'; (host || document.body).append(root);
    root.addEventListener('click', click); root.addEventListener('input', e => { if ('expo' in e.target.dataset) { const k = +tab[1]; H.picSet(k).expo = +e.target.value; clearTimeout(picUI.t); picUI.t = setTimeout(() => { H.save(); picture(k); }, 250); } }); const cv = root.querySelectorAll('canvas'); cv.forEach((c, i) => ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(n => c.addEventListener(n, e => point(e, c, i)))); finding = live = false; if (!demo) { build(); ui(); unshelf().then(() => { if (root && !demo) ui(); }); }
    if (demo) { enter(0); runDemo(); } else { H.start('#mapMode .hid').then(ok => { if (!ok) close(); }); on = 'view'; attach(); } loop();
  }
  function close(again) { if (!root) return; haunt(); const was = demo; if (on === 'view') { on = null; H.stop(); release(); } if (drive) driveEnd(false); saves = adj = false; follow.b = null; root.remove(); root = null; teach = hop = null; cancelAnimationFrame(raf); clearTimeout(watch); if (tr && !was) lagKeep = tr.lagsOf(); demo = null; tr = null; lay = ''; if (was) E.forEach(e => { e.maxW = e.keep || 1920; e.reset(); }); if (again !== true) H.closed(); }
  function click(e) {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset; if (ghost && !('ghost' in s)) haunt(); if ('x' in s) return close(); if (s.step) return enter({ back: demo.step1 - 1, next: demo.step1 + 1, setup: 0, race: LAST }[s.step]); if (drive && !demo && (s.tab || s.car || 'learn' in s)) driveEnd(false); if (s.tab) { saves = false; follow.b = null; tab = s.tab; sel = null; msg = ''; return ui(); } if (s.pitcar) { demo.pitStop(+s.pitcar); b.disabled = true; setTimeout(() => b.disabled = false, 4000); return; }
    if ('find' in s) return findAll(); if ('fix' in s) return fixDraw(); if ('more' in s) { more = !more; return ui(); } if ('live' in s) { live = !live; return ui(); } if ('ghost' in s) return ghost ? haunt(+tab[1]) : back(+tab[1]); if ('stills' in s) return keepStills();
    if ('cm' in s) { cmSet(!cmOn); return ui(); } if ('again' in s) return H.phonesAgain(); if ('big' in s) { if (ownBig()) bigPG = !bigPG; else big = !big; return ui(); }
    if (s.ms) { const m = cfg(), A = m.ms = Array.isArray(m.ms) ? m.ms : []; if (+s.ms < 0) { A.pop(); if (m.ln) delete m.ln['m' + A.length]; } else { /* in the middle of the longest piece without a line */ const F = G.lines.map(l => l.f).sort((a, b) => a - b); let w = 0, at = .5; F.forEach((f, i) => { const g = i + 1 < F.length ? F[i + 1] - f : F[0] + 1 - f; if (g > w) { w = g; at = (f + g / 2) % 1; } }); A.push(at); } return changed(); }
    if ('sd' in s) { /* the boxes beside each other, or behind each other on the way through */
      const p = cfg().pit, A = p.P, n = A.length, a = A[0], z = A[n - 1], [bl, bw] = boxSize(p), l = hyp(z[0] - a[0], z[1] - a[1]) || 1, ux = (z[0] - a[0]) / l, uy = (z[1] - a[1]) / l, B = A.slice(1, -1), c = [0, 1].map(j => B.reduce((q, b) => q + b[j], 0) / B.length); p.sd = p.sd ? 0 : 1;
      B.forEach((b, i) => { const o = (i - (B.length - 1) / 2) * ((p.sd ? bw : bl) + 2), v = p.sd ? [-uy, ux] : [ux, uy]; A[i + 1] = [0, 1].map(j => Math.round((c[j] + v[j] * o) * 10) / 10); }); sel = null; return changed();
    }
    if (s.bn || s.bs || 'pagain' in s) {
      const p = cfg().pit, A = p.P, n = A.length; if (s.bn) { if (+s.bn < 0) A.splice(n - 2, 1); else { const a = A[n - 2], b = A[n - 1]; A.splice(n - 1, 0, [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]); } }
      else if (s.bs) { const [l, w] = boxSize(p); p.bx = [clamp(l + 2 * s.bs, 14, 60), clamp(w + 1 * s.bs, 8, 40)]; } else { p.P = []; delete p.li; delete p.lo; } sel = null; return changed();
    }
    if (s.gr) { const m = cfg(), A = m.grid = Array.isArray(m.grid) ? m.grid : [], n = A.length; if (+s.gr < 0) A.pop(); else { /* behind the finish line, left and right in turn */ const f = (D().sf || 0) - G.dir * (16 + 16 * n) / G.L, p = G.at(f), o = Math.min(14, p.w / 4) * (n % 2 ? -1 : 1); A.push([Math.round(p.x - p.uy * o), Math.round(p.y + p.ux * o)]); } return changed(); }
    if ('saves' in s) { saves = !saves; sel = null; return ui(); }
    if ('keep' in s) { keepSet(); say('Saved on this device.'); return ui(); }
    if (s.back) return backTo(+s.back);
    if (s.drop) { const L = H.saves(), q = L[+s.drop]; return H.ask(`Delete the saved set-up of ${when(q)}?`, 'Delete').then(ok => { if (ok) { L.splice(L.indexOf(q), 1); H.saves(L); ui(); } }); }
    if ('all' in s) { adj = !adj; follow.b = null; ui(); return adj ? say(MOVED) : status(); }
    if ('open' in s) { const m = cfg(); m.open = !m.open; changed(); return say(m.open ? 'Open floor: cars are followed everywhere on the drawing and the lines are longer. Keep the floor empty for 2 seconds. Turn this off when the track lies there.' : 'Only the drawn track is watched again. Keep it empty for 2 seconds.'); }
    if (s.sec || 'turn' in s) {
      const d = D(), add = p => { d[p] = ((d.sf || 0) + (p === 'sec' ? .35 : .7) * (d.dir === -1 ? -1 : 1) + 2) % 1; };
      if ('turn' in s) { d.dir = d.dir === -1 ? 1 : -1; for (const c of H.cars()) if (c.mz && c.mz.t === where() && Array.isArray(c.mz.z)) c.mz.z.forEach(Z => Array.isArray(Z) && Z.reverse()); }
      else if (s.sec === '1') { if (d.sec == null) add('sec'); else { d.sec = d.sec2 ?? null; d.sec2 = null; } } else if (d.sec2 == null) add('sec2'); else d.sec2 = null;
      order(); return changed();
    }
    if ('z1' in s) { const k = +tab[1]; b.disabled = true; say(`Phone ${k + 1} zooms out to 1×.`); return zoom1(k); }
    if ('lit' in s || s.shutter) { const k = +tab[1], q = H.picSet(k); if (s.shutter) q.shut = +s.shutter; else q.torch = !lit(k); H.save(); picture(k).then(() => { if (root && told[k]) say(`Phone ${k + 1} did not take that setting: ${told[k]}.`); }); return ui(); }
    if ('hop' in s) return hopGo(+s.hop);
    if ('learn' in s) { E.forEach((q, k) => relearn(k)); return say('Learning the empty track. Keep cars, hands and feet away for 2 seconds.'); } if (s.car) { if (!E.some(q => q.ready)) return say('Wait until the empty track is learned.'); drive = null; teach = { i: +s.car, f: [], many: 0, t0: now() + 150 }; say(`Looking at ${H.cars()[+s.car].name}…`); return ui(); }
    const m = cfg(); if ('piton' in s) { m.pit = { P: [], hw: 9, ...m.pit, on: !(m.pit && m.pit.on) }; } if ('undo' in s) { const A = tab === 'pit' ? m.pit.P : m.e[+tab[1]]; if (sel && sel.map) sel = null; else if (sel && sel.i != null) A.splice(sel.i, 1); else A.pop(); } sel = null; changed();
  }
  /* sector line 1 is always the first one after the finish */
  function order() { const d = D(), r = v => (((v - (d.sf || 0)) * (d.dir === -1 ? -1 : 1)) % 1 + 1) % 1; if (d.sec != null && d.sec2 != null && r(d.sec2) < r(d.sec)) { [d.sec, d.sec2] = [d.sec2, d.sec]; const o = d.mt && d.mt.ln; if (o) { [o.s1, o.s2] = [o.s2, o.s1]; for (const k of ['s1', 's2']) if (!o[k]) delete o[k]; } } }
  /* which cars the cameras know, by name */
  function followed() {
    const C = H.cars().filter((c, i) => !c.out && using(i)), n = a => a.map(c => c.name).join(', '), yes = C.filter(c => valid(c.mk)), no = C.filter(c => !valid(c.mk));
    return !yes.length ? 'No car is taught yet. Go to Set up, step 5 Cars, and let the phones learn a car.' : no.length ? `Drive with ${n(yes)}. Not taught yet, so not followed: ${n(no)}.` : 'Drive around. Every car should keep its ring and its place on the map.';
  }
  /* ----- saved set-ups: the matching spots of both cameras, the lines and the pit lane of this track, kept on this device only ----- */
  let saves = false, adj = false, big = false, bigPG = true; /* the grid and a pit that is there start with the big map. A new pit is clicked in a camera picture or on the map, so then both are there */ const ownBig = () => tab === 'grid' || tab === 'pit' && !!(G && G.pit), isBig = () => ownBig() ? bigPG : big;
  const MOVED = 'Phone hangs a little differently? Drag one spot in the picture to its place, all the others move along. Correct 2 to 4 spots, far apart, and the rest fits.';
  const copy = v => JSON.parse(JSON.stringify(v)), when = q => new Date(q.t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  /* what a saved set-up really holds, in words */
  const holds = q => { const c = [0, 1].filter(k => q.e[k].length > 3).map(k => k + 1), n = q.d ? q.d.bars.length : 0; return [q.d ? `drawing${n ? ` with ${n} barrier${n > 1 ? 's' : ''}` : ''}` : 'no drawing', c.length > 1 ? 'both cameras matched' : c.length ? `only phone ${c[0]} matched` : 'cameras not matched'].join(', '); };
  const inUse = q => { const d = D(), m = cfg(); return JSON.stringify(q.e) === JSON.stringify(m.e) && (q.d ? JSON.stringify(q.d.pts) === JSON.stringify(d.pts) && JSON.stringify(q.d.bars) === JSON.stringify(d.bars || []) : q.g === JSON.stringify(d.pts)); };
  function keepSet(auto, draw, why) { if (temp) return; const d = D(), m = cfg(), L = H.saves(); L.unshift({ t: Date.now(), auto: !!auto, e: copy(m.e), pit: copy(m.pit || null), l: [d.sf || 0, d.sec ?? null, d.sec2 ?? null, d.dir === -1 ? -1 : 1], g: JSON.stringify(d.pts), y: why || '', x: copy({ ln: m.ln || {}, ms: m.ms || [], grid: m.grid || [], open: !!m.open, cm: m.cm || null }), ...(draw || !auto ? { d: copy({ pts: d.pts, bars: d.bars || [], items: d.items || [], w: d.w, h: d.h }) } : {}) }); const old = L.filter(q => q.auto).slice(2); H.saves(L.filter(q => !old.includes(q)).slice(0, 12)); }
  function savedUI() {
    const L = H.saves(); return `<button data-keep class="go">Save this set-up</button>${L.map((q, i) => `<span class="sv"><b>${H.esc(when(q))}</b> <span class="wh">${q.n ? H.esc(q.n) : q.auto ? 'Saved by the app ' + H.esc(q.y || 'before a change') : 'Saved by you'}<small>${holds(q)}</small></span>${inUse(q) ? '<em>in use now</em>' : ''}<button data-back="${i}">Restore</button><button data-drop="${i}" aria-label="Delete">✕</button></span>`).join('') || '<span>Nothing saved for this track yet.</span>'}`;
  }
  /* bring a saved set-up back; what was there is saved first, so this can be undone too */
  function backTo(i) {
    const q = H.saves()[i], d = D(), m = cfg(); if (!q) return; if (q.d && JSON.stringify(q.d.pts) !== JSON.stringify(d.pts) || JSON.stringify(m.e) !== JSON.stringify(q.e) && m.e.some(e => e.length)) keepSet(true, !!q.d, 'before Restore');
    if (q.d) { if (JSON.stringify(q.d.pts) !== JSON.stringify(d.pts)) m.cm = q.x && cmOk(q.x.cm) ? copy(q.x.cm) : null; Object.assign(d, copy(q.d)); m.open = false; } if (q.x) { m.ln = copy(q.x.ln); m.ms = copy(q.x.ms); m.grid = copy(q.x.grid); if (q.d) m.open = !!q.x.open; } m.e = copy(q.e); if (q.pit) m.pit = copy(q.pit); else delete m.pit; const same = q.g === JSON.stringify(d.pts); if (same) { [d.sf, d.sec, d.sec2, d.dir] = q.l; }
    saves = false; adj = true; follow.b = null; sel = null; tab = 'c0'; m.a = null; changed(false); say((same ? 'Restored. ' : 'Restored, but the track drawing has changed since, so check every spot. ') + MOVED);
  }
  /* some spots were corrected: the others go along the way the picture moved. 1 spot shifts, 2 or 3 also turn and zoom, 4 or more also tilt */
  function follow(k, i) {
    const A = cfg().e[k], F = follow; if (!F.b || F.k !== k || F.b.length !== A.length) { F.b = F.last && F.last.length === A.length ? F.last : copy(A); F.k = k; F.on = new Set(); } F.on.add(i);
    const a = E[k].asp || 16 / 9, P = [...F.on].map(j => [F.b[j][0] * a, F.b[j][1], A[j][0] * a, A[j][1]]), n = P.length, avg = c => P.reduce((s, p) => s + p[c], 0) / n, c = [0, 1, 2, 3].map(avg), h = n > 3 ? homog(P) : null; let f;
    if (h) f = (x, y) => apply(h, x, y); else { let re = 0, im = 0, w = 0; for (const p of P) { const x = p[0] - c[0], y = p[1] - c[1], u = p[2] - c[2], v = p[3] - c[3]; re += x * u + y * v; im += x * v - y * u; w += x * x + y * y; } if (w < .002) { re = 1; im = 0; } else { re /= w; im /= w; } f = (x, y) => [c[2] + (x - c[0]) * re - (y - c[1]) * im, c[3] + (x - c[0]) * im + (y - c[1]) * re]; }
    A.forEach((p, j) => { if (F.on.has(j)) return; const q = f(F.b[j][0] * a, F.b[j][1]); p[0] = q[0] / a; p[1] = q[1]; });
  }
  const NAMES = { fin: 'the finish line', s1: 'sector line 1', s2: 'sector line 2' };
  /* a car that goes over a line against the driving direction doesn't count: say so while testing */
  function wrong(c, k, beside) {
    if (!root || demo || tab !== 'drive' || !list()[c]) return; const r = table[c] || (table[c] = { laps: [], sp: [] }), L = NAMES[k]; if (!L) return; const n = L.replace(/^the f/, 'F').replace(/^s/, 'S'); r.ev = `${n}: ${beside ? 'passed beside it' : 'wrong way'}`; tableUI(); wrong.t = now();
    say(beside ? `${list()[c].name} passed beside ${L}, so it doesn't count. Drive through the line itself.` : `${list()[c].name} crossed ${L} against the yellow arrow, so it doesn't count. Wrong arrow? Lines, Turn the direction.`);
  }
  /* the Drive screen: say it when no car is in sight, and take the message away when one is */
  function driving() {
    if (!root || demo || tab !== 'drive' || !tr || !E.some(e => e.ready) || now() - (wrong.t || 0) < 6000) return; const L = H.cars().map((c, i) => valid(c.mk) && using(i) ? tr.T[i] : null), t = now(), last = Math.max(0, ...L.map(T => T ? T.t : 0)), tw = turned(); if (tw) return say(tw);
    if (!H.cars().some(c => valid(c.mk))) return; if (t - last > 4000) say(G.free ? 'No taught car seen on the floor.' : 'No taught car seen on the drawn track. Is there no track on the floor yet? Then turn on Open floor.'); else if (/^No taught|against the/.test(msg)) say('Drive over the finish line in the direction of the yellow arrow. The clock starts there.');
  }
  function changed(pair = true) { H.save(); build(); if (pair && !demo && /^c[01]$/.test(tab) && !live && !ghost) keepRef(+tab[1]); ui(); }
  /* taps and drags in the set-up: first the map, then the picture */
  function point(e, c, i) {
    if (demo || !['c0', 'c1', 'pit', 'lines', 'grid'].includes(tab)) return; const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), X = (e.clientX - r.left) * d, Y = (e.clientY - r.top) * d, m = cfg(), k = +tab[1], near = (A, f) => { let b = -1, bd = 24 * d; A.forEach((p, j) => { const q = f(p), z = hyp(q[0] - X, q[1] - Y); if (z < bd) { bd = z; b = j; } }); return b; }; e.preventDefault();
    /* the pit lane, the lines and the grid spots can be set on the map and in the picture of each matched camera */
    const cam = i < 2 && ['pit', 'lines', 'grid'].includes(tab) && camOk(i) && E[i].h && E[i].at ? E[i] : null;
    if (i === 2 || cam) { const [ox, oy, s, sh] = cam ? picBox(cam, c.width, c.height) : mapFit(c.width, c.height, d), P = cam ? p => { const q = cam.toPic(p[0], p[1]); return q ? [ox + q[0] * s, oy + q[1] * sh] : [-1e4, -1e4]; } : p => [ox + p[0] * s, oy + p[1] * s];
      const W = cam ? cam.to(clamp((X - ox) / s, 0, 1), clamp((Y - oy) / sh, 0, 1)) : [(X - ox) / s, (Y - oy) / s]; if (cam && W[2] * cam.sg <= 0) return; const x = Math.round(W[0] * 10) / 10, y = Math.round(W[1] * 10) / 10; if (cam && (x < -100 || y < -100 || x > G.D.w + 100 || y > G.D.h + 100)) return;
      if (tab === 'lines' || tab === 'grid') {
        const d = D(), F = { fin: 'sf', s1: 'sec', s2: 'sec2' };
        if (e.type === 'pointerdown') { const all = tab === 'grid' ? G.grid.map((g, i) => ({ grid: i, q: [g.x, g.y] })) : G.lines.flatMap(l => [{ l, q: [l.x, l.y] }, { l, q: l.A, end: 0 }, { l, q: l.B, end: 1 }]), j = near(all, h => P(h.q)); if (j < 0) return; const h = all[j]; c.setPointerCapture(e.pointerId); sel = h.grid != null ? { gr: h.grid, down: 1 } : h.end != null ? { end: h.end, k: h.l.k, down: 1 } : { ln: F[h.l.k] || h.l.k, down: 1 }; }
        else if (sel && (sel.gr != null || sel.end != null)) {
          if (e.type !== 'pointermove') { sel = null; return changed(); } const px = W[0], py = W[1]; if (sel.gr != null) m.grid[sel.gr] = [Math.round(px), Math.round(py)];
          else { const l = G.lines.find(q => q.k === sel.k), t = G.at(l.f); (m.ln || (m.ln = {}))[sel.k] = pull(l, t.ux, t.uy, sel.end, px, py, 250); }
          const N = layout(d, H.samples, G.dir); G.lines = N.lines; G.grid = N.grid;
        }
        else if (sel && sel.ln) { if (e.type === 'pointermove') { const f = G.frac(W[0], W[1]); if (/^m\d/.test(sel.ln)) m.ms[+sel.ln.slice(1)] = f; else d[sel.ln] = f; G.lines = layout(d, H.samples, G.dir).lines; } else { sel = null; order(); changed(); } } return;
      }
      if (tab === 'pit') {
        if (!m.pit || !m.pit.on) return; const p = m.pit, A = p.P;
        if (e.type === 'pointerdown') {
          c.setPointerCapture(e.pointerId); const H2 = pitGrips(), j = near(H2, h => P(h.q));
          if (j < 0) { if (A.length === 0) { A.push([x, y]); sel = { i: 0, down: 1 }; } else if (A.length === 1) { A.push([Math.round((A[0][0] + x) / 2), Math.round((A[0][1] + y) / 2)], [x, y]); sel = { i: 2, down: 1, half: 1 }; build(); } return; }
          sel = { ...H2[j], down: 1 };
        } else if (sel && sel.down) {
          if (e.type !== 'pointermove') { sel = null; return changed(); }
          if (sel.i != null) { A[sel.i] = [x, y]; if (sel.half) A[1] = [Math.round((A[0][0] + x) / 2), Math.round((A[0][1] + y) / 2)]; }
          else if (sel.size) { const q = side(sel.size, x, y); p.bx = [clamp(Math.round(2 * Math.abs(q.s)), 14, 60), clamp(Math.round(2 * Math.abs(q.d)), 8, 40)]; }
          else { const g = G.pit.gates.find(g => g.k === sel.g); p[sel.g] = pull(g, g.tx, g.ty, sel.end, x, y, 150); }
          if (G) G.pit = pitLane(p);
        }
        return;
      }
      const A = m.e[k]; if (e.type === 'pointerdown') { c.setPointerCapture(e.pointerId); const j = near(A, p => P([p[2], p[3]])); if (j < 0 && A.length >= MAXP) return say(`${MAXP} spots is the most.`); sel = j >= 0 ? { i: j, down: 1, on: 'map' } : { map: [x, y], down: 1, on: 'map' }; } else if (sel && sel.down) { if (e.type === 'pointermove') { if (sel.map) sel.map = [x, y]; else { A[sel.i][2] = x; A[sel.i][3] = y; } } else { sel.down = 0; if (!sel.map) changed(); else ui(); } } return; }
    if (['pit', 'lines', 'grid'].includes(tab) || finding || i !== k || !E[k].at && !stills[k].c) return; const st = !live && stills[k].c, pa = st ? st.width / st.height : E[k].asp || 16 / 9, [ox, oy, W, Hh] = picBox({ asp: pa }, c.width, c.height), u = clamp((X - ox) / W, 0, 1), v = clamp((Y - oy) / Hh, 0, 1), A = m.e[k];
    if (e.type === 'pointerdown') { c.setPointerCapture(e.pointerId); if (sel && sel.map) { if (!Array.isArray(m.a)) m.a = []; if (!A.length || !(m.a[k] > 0)) m.a[k] = Math.round(pa * 1e4) / 1e4; A.push([u, v, ...sel.map]); sel = { i: A.length - 1, down: 1, on: 'pic' }; } else { const j = near(A, p => [ox + p[0] * W, oy + p[1] * Hh]); if (j < 0) return say('Tap the spot on the track map first.'); sel = { i: j, down: 1, on: 'pic', all: adj }; if (adj) follow.last = copy(A); } } else if (sel && sel.down && sel.on === 'pic') { if (e.type === 'pointermove') { A[sel.i][0] = u; A[sel.i][1] = v; if (sel.all) follow(k, sel.i); } else { sel = null; changed(); if (adj) say(`${E[k].err != null && E[k].err < 1.5 ? 'The spots fit well. ' : ''}Check the blue outline. Still off? Drag another spot, far from the last one.`); } }
  }
  /* a screen of 60 or 144 Hz needn't be painted every time */
  let drawn = 0, tiles = false; /* the pictures of the cameras are open in the race */ const rest = () => { const t = now(); if (t - drawn < (demo ? 0 : driven() ? 62 : 30)) return true; drawn = t; return false; };
  function loop() { raf = requestAnimationFrame(loop); if (!root || rest()) return; if (!demo && shelfOf !== where()) { /* another track was chosen meanwhile */ haunt(); ref[0] = ref[1] = base[0] = base[1] = null; for (const s of stills) { s.c = null; s.taps = s.fits = null; } unshelf().then(() => { if (root && !demo) ui(); }); } const c = root.querySelectorAll('canvas'), k = tab === 'c0' ? 0 : tab === 'c1' ? 1 : null; if (c[0].clientWidth) drawCam(c[0], 0, k === 0); if (c[1].clientWidth) drawCam(c[1], 1, k === 1); drawMap(c[2], k); if (!demo && now() - (loop.t || 0) > 1000) { if (k != null && !saves) { const p = root.querySelector('[data-pic]'), v = seesHow(k); if (!p ? v : !root.querySelector('[data-z1]') === zoomed(k) && !finding) ui(); else if (p && p.textContent !== v) p.textContent = v; } loop.t = now(); attach(); driving(); minding(); } if (!demo && now() - farT > 120) { farT = now(); askPhones(); } }

  /* ----- the demo: first the set-up, step by step with the real set-up code, then the cars race ----- */
  const spots = k => demo.cams[k].pts.slice(0, 6), TAP = 1500;
  /* spots appear one by one: first on the map, half a tap later in the picture */
  const match = k => t => { const A = spots(k), j = Math.floor(t / TAP), n = cfg().e[k].length; if (n >= A.length) { if (sel && t > A.length * TAP + 900) sel = null; return; } if (j === n && t - j * TAP < TAP * .5) sel = { map: A[n].slice(2) }; else if (j >= n) { cfg().e[k].push([...A[n]]); sel = { i: n, down: 1, on: 'pic' }; build(); } };
  const STEPS = [
    { tab: 'look', say: 'Hang two phones up high, about 2 m. Each one sees a part of the track. Together they must see all of it, with some overlap.' },
    { tab: 'look', say: 'Draw your track in the app (Track), at its real size in cm. Put the finish line and the sector lines on it too.', run: t => { demo.drawn = clamp(t / 5000, .01, 1); } },
    { tab: 'c0', say: 'Now match phone 1. Tap a spot on the map, then the same spot in the picture (seen from the phone the track can look upside down). After 4 spots the blue outline shows how your drawing lies on the real track. If it is off, drag a spot.', run: match(0) },
    { tab: 'c1', say: 'The same for phone 2. Spots that both cameras see are fine to use twice.', run: match(1) },
    { tab: 'pit', say: 'A pit lane? Tap where it starts, the middle of each pit box, and where it ends.', run: t => { const P = demo.D.mt.pit.P, n = cfg().pit.P.length; if (n < P.length && t > 700 + n * 1100) { cfg().pit.P.push([...P[n]]); sel = { i: n }; build(); } else if (sel && t > 700 + P.length * 1100) sel = null; } },
    { tab: 'cars', say: 'Take all cars off and let the app look at the empty track for 2 seconds. After that, everything new on the track is a car.' },
    { tab: 'cars', say: 'Now teach the cars. Put one car on the track, tap its name and drive it 2 laps alone.', run: teachDemo },
    { tab: 'drive' }], LAST = STEPS.length - 1;
  /* go to a step: everything before it is done, everything after it is not */
  function enter(i) {
    i = clamp(i, 0, LAST); const d = demo; d.step1 = i; d.at = d.t; d.drawn = i > 1 ? 1 : 0; d.m.e = [0, 1].map(k => i > 2 + k ? spots(k) : []); d.m.pit.P = i > 4 ? d.D.mt.pit.P.map(p => [...p]) : []; d.cur = null; d.next = 0; teach = drive = null; sel = null; msg = ''; tab = STEPS[i].tab;
    if (i < LAST) { d.taught = true; for (const c of d.cars) { c.mk = c.mz = null; } } else d.taught = d.cars.every(c => valid(c.mk)); d.cars.forEach((c, j) => Object.assign(c, { hide: true, ph: 'race', want: 0, v: 0, s: d.G.L * (.95 - j * .06), cross: [] })); d.wait = i === LAST; d.F = null; if (i === 5) E.forEach(e => e.reset()); build(); if (i === LAST) { tr = new Tracker(G, { line, pit, need, wrong }); table = []; } ui();
  }
  /* one car at a time is put down and its name tapped; the learning itself is the real one */
  function teachDemo(t) {
    const d = demo; if (!E.every(e => e.ready) || teach) return; if (drive) { const c = d.cars[d.cur]; if (d.cur === 0) { c.still = false; return; } drive = null; say(`${c.name} seen. Its 2 laps work the same way, the demo skips them.`); } if (d.cur != null && valid(d.cars[d.cur].mk)) { if (!d.next) { d.next = t + 2200; return; } if (t < d.next) return; d.cars[d.cur].hide = true; d.next = 0; if (d.cur === d.cars.length - 1) { d.cur = null; return ui(); } d.cur++; } else if (d.cur == null) { if (d.cars.every(c => valid(c.mk))) return; d.cur = 0; } else { if (t > d.tap) teach = { i: d.cur, f: [], many: 0, t0: now() + 150 }; return; }
    Object.assign(d.cars[d.cur], { hide: false, still: true, v: 0, s: d.G.L * .2 }); d.tap = t + 900; say(`${d.cars[d.cur].name} is on the track. Now tap its name.`); ui();
  }
  /* it runs in its own time, 30 pictures a second; it goes slower rather than skipping when the device can't keep up */
  function runDemo() {
    const d = demo; let last = now(), seen = 0;
    const tick = () => {
      if (demo !== d) return; const S = STEPS[d.step1]; if (S.run) S.run(d.t - d.at);
      if (d.wait && E.every(e => e.ready)) { d.wait = false; seen = 0; for (const c of d.cars) { c.hide = false; c.still = false; } }
      d.step(1000 / 30); for (const k of [0, 1]) frame(k, d.draw(k), d.t);
      if (!d.taught && !d.wait) learnAll(d, ++seen); // skipped the teaching: learn the four from where they really are
      last = Math.max(last + 1000 / 30, now() - 100); watch = setTimeout(tick, Math.max(0, last - now()));
    }; tick();
  }
  function learnAll(d, n) {
    d.F = d.F || d.cars.map(() => []); if (n > 4) for (const k of [0, 1]) { const h = d.hist, F = k ? [...h].reverse().find(f => f.t <= d.t - d.lag) : h[h.length - 1]; if (F) for (const b of E[k].blobs || []) F.p.forEach((p, i) => { if (b.f && hyp(p.x - b.x, p.y - b.y) < 5 && b.q > .4) d.F[i].push(b.f); }); }
    if (n > 36 && d.F.every(f => f.length > 5)) { d.cars.forEach((c, i) => c.mk = [0, 1, 2].map(j => median(d.F[i].map(f => f[j])))); d.taught = true; }
  }

  /* ----- camera 2: its picture comes straight from the paired phone ----- */
  let off = null, lastRtp = 0;
  function attach() {
    cams(); const s = H.cam2(); if (s === st2) return; st2 = s; H.hold(!!s); v2.srcObject = s || null; if (!s) { E[1].at = 0; E[1].far = null; return; } (root ? root.querySelector('.hid') : hold()).append(v2); v2.play().catch(() => {}); off = null; pump(s);
  }
  function hold() { let h = document.querySelector('.mtHold'); if (!h) { h = document.createElement('div'); h.className = 'mtHold'; document.body.append(h); } return h; }
  function pump(s) { if (st2 !== s || !on) return; const go = (n, m) => { if (st2 !== s || !on) return; let t = m && (m.captureTime || m.expectedDisplayTime) || n; if (m && m.rtpTimestamp != null && m.receiveTime) { const ms = m.rtpTimestamp / 90, o = m.receiveTime - ms; if (ms < lastRtp - 1e6) off = null; lastRtp = ms; off = off == null ? o : Math.min(o, off + .02); t = ms + off; } if (t > (E[1].t || 0)) frame(1, v2, t); pump(s); }; if (v2.requestVideoFrameCallback) v2.requestVideoFrameCallback(go); else requestAnimationFrame(() => go(now())); }
  function release() { quiet(); PT[0] = PT[1] = null; if (st2) { st2 = null; v2.srcObject = null; v2.remove(); } H.hold(false); }

  /* ----- light, brightness and shutter of each camera: kept apart from those of the finish line camera, which hangs close to the track ----- */
  const PT = [null, null], caps = k => { const T = H.pic(k); return T && T.getCapabilities ? T.getCapabilities() || {} : {}; }, sett = k => { const T = H.pic(k); return T && T.getSettings ? T.getSettings() || {} : {}; };
  const told = ['', ''], fresh = [false, false]; // what a phone answered when it did not take a setting, and whether it starts again to take it
  const lit = k => { const s = H.picSet(k); return s.torch == null ? !!sett(k).torch : s.torch; };
  function cams() { if (demo) return; for (const k of [0, 1]) { const T = H.pic(k); if (!T) { PT[k] = null; continue; } if (PT[k] === T || !Object.keys(caps(k)).length) continue; PT[k] = T; picture(k).then(() => { if (root) ui(); }); } }
  async function picture(k) {
    const T = H.pic(k), s = H.picSet(k), c = caps(k), st = sett(k); if (!T) return; const run = picture.n = (picture.n || 0) + 1, old = () => PT[k] !== T || !on, set = a => T.applyConstraints({ advanced: [a] }).then(v => { if (v && v.again) fresh[k] = true; return true; }, e => { told[k] = String(e && e.message || e && e.name || 'refused'); return false; }), modes = c.exposureMode || []; told[k] = ''; let did = false; (picture.run || (picture.run = []))[k] = run;
    if (s.z1 && zoomed(k)) did = await set({ zoom: Math.max(1, +c.zoom.min || 1) }); // the phone itself may remember another zoom
    if (modes.includes('continuous') && st.exposureMode === 'manual') did = await set({ exposureMode: 'continuous' });
    if (c.exposureCompensation && (st.exposureCompensation || 0) !== (s.expo || 0)) did = await set({ exposureMode: 'continuous', exposureCompensation: s.expo || 0 }) || await set({ exposureCompensation: s.expo || 0 }) || did;
    if (c.torch && s.torch != null && !!st.torch !== s.torch) did = await set({ torch: s.torch }) || did;
    if (s.shut && c.exposureTime && modes.includes('manual')) { await new Promise(r => setTimeout(r, 3300)); if (old() || picture.run[k] !== run) return; const m = sett(k), t = clamp(s.shut * 10, c.exposureTime.min, c.exposureTime.max); if (m.exposureTime && m.exposureTime > t) did = await set({ exposureMode: 'manual', exposureTime: t, ...(c.iso && m.iso ? { iso: Math.round(clamp(m.iso * m.exposureTime / t, c.iso.min, c.iso.max)) } : {}) }) || did; if (s.torch != null && c.torch) await set({ torch: s.torch }); }
    if (did && !old()) relearn(k);
  }
  /* what the camera really does now, so nobody has to climb up to a phone: zoom, picture size and which of its back cameras (0 = the main one on Android) */
  const zoomed = k => { const c = caps(k).zoom; return !!c && c.max > 1 && sett(k).zoom > 1.04; };
  function seesHow(k) { const t = sett(k), n = /camera2? ?(\d+)/i.exec(t.lens || (H.pic(k) || {}).label || ''); return [t.zoom > 0 ? `Zoom ${t.zoom.toFixed(1)}×` : '', t.width && t.height ? `${t.width} × ${t.height}` : '', n ? `lens ${n[1]}` : ''].filter(Boolean).join(' · '); }
  function picUI(k) {
    const c = caps(k), s = H.picSet(k), e = c.exposureCompensation, sh = c.exposureTime && (c.exposureMode || []).includes('manual'); if (!H.pic(k)) return '';
    return `<span data-pic>${H.esc(seesHow(k))}</span>` + (zoomed(k) ? '<button data-z1 class="go">Zoom out to 1× and find the track</button>' : '') + (!more ? '' : (c.torch ? `<button data-lit aria-pressed="${lit(k)}">Light</button>` : '') + (e && e.max > e.min ? `<label>Brightness <input type="range" data-expo min="${+e.min}" max="${+e.max}" step="${+e.step || .1}" value="${+s.expo || 0}"></label>` : '') + (sh ? `<span>Shutter</span>${[0, 8, 4].map(v => `<button data-shutter="${v}" aria-pressed="${(s.shut || 0) === v}">${v ? v + ' ms' : 'Auto'}</button>`).join('')}` : ''));
  }

  /* ----- in a race ----- */
  const ready = () => camOk(0) || camOk(1);
  function race(el) { // the race starts: follow the cars from now on, with both pictures and the map in the camera panel
    if (root) close(); if (temp) place(null); on = 'race'; tr = null; lay = ''; build(); st2 = null; attach(); box = document.createElement('div'); box.className = 'mtRace'; box.innerHTML = '<div><span>Phone 1</span><canvas></canvas></div><div><span>Phone 2</span><canvas></canvas></div><div class="rm"><canvas></canvas><button class="bg" title="Only the map, large">Big map</button><button class="cg" title="Lines on the floor with their distance in cm">Floor in cm</button></div>'; { const b = box.querySelector('.cg'), show = () => b.setAttribute('aria-pressed', cmOn); show(); b.onclick = e => { e.stopPropagation(); cmSet(!cmOn); show(); }; } box.querySelector('.bg').onclick = e => { e.stopPropagation(); e.target.textContent = box.classList.toggle('big') ? 'Show cameras' : 'Big map'; }; box.insertAdjacentHTML('beforeend', '<p class="why" hidden></p>'); el.append(box); const R = H.race(), t0 = now(); let lost = 0;
    const tick = () => { if (on !== 'race') return; if (H.race() !== R) return end(); raf = requestAnimationFrame(tick); if (rest()) return; if (now() - farT > 300) { farT = now(); askPhones(); } const c = box.querySelectorAll('canvas'); tiles = c[0].clientWidth > 0; if ((c[0].clientWidth || c[2].clientWidth) && !document.hidden) { if (c[0].clientWidth) { drawCam(c[0], 0); drawCam(c[1], 1); } if (c[2].clientWidth) drawMap(c[2]); } if (now() - lost > 1000) { lost = now(); attach(); const p = box.querySelector('.why'), s = why(t0); minding(); p.hidden = !s; if (p.textContent !== s) p.textContent = s; } }; tick();
  }
  const turned = () => { const k = bad.indexOf(true); return k < 0 ? (apart() || { say: '' }).say : `The picture of phone ${k + 1} was turned (upright or lying) after its spots were tapped. Turn the phone back, or tap its spots again.`; };
  /* the two phones put one car in two places (see Tracker.apart). The old stills tell which phone hangs differently, when they are there: { cm, phone: 1, 2 or 0 = not known, say } */
  let apartIs = null, linedAt = 0, lined = null, linedN = 0;
  /* the same thing, solved: from the old stills and from the moments both phones saw the car, find how a phone moved and shift its spots along. The way back is under Saved */
  const liner = (m, pics) => new Promise(done => {
    let w = liner.w; try { if (!w) w = liner.w = new Worker('mapmode.js'); } catch (e) { liner.on = false; return done(null); } const id = liner.n = (liner.n || 0) + 1, end = v => { clearTimeout(t); liner.on = false; done(v); }, t = setTimeout(() => { w.terminate(); liner.w = null; end(null); }, 20000); liner.on = true;
    w.onerror = () => { liner.w = null; end(null); }; w.onmessage = e => { if (e.data.id === id) end(e.data.r); }; w.postMessage({ id, m }, pics);
  });
  /* the picture camera k shows now, as something to draw or to make a bitmap of: the video itself while its phone does the looking. Null without a picture */
  const liveOf = k => { const v = E[k].pic; return E[k].at && now() - E[k].at < 3000 && (v.videoWidth || v.width) > 16 ? v : null; };
  const both2 = async k => { const s = nearby(k) && ref[k].c, l = s && liveOf(k); if (!l || !(s.naturalWidth || s.width)) return null; try { return await Promise.all([createImageBitmap(s), createImageBitmap(l)]); } catch (e) { return null; } };
  /* the computer drives a car now (the page round the app says so): the map must not shift under it. It is lined up once the car stands still */
  const driven = () => { try { return !!(H.driven && H.driven()); } catch (e) { return false; } };
  async function lineNow() {
    const t = now(); if (t - linedAt < 3000 || liner.on || driven() || !tr || !tr.exact /* without exact times a driving car seems to be in two places too */ || demo || drive || teach || hop || finding || !camOk(0) || !camOk(1) || G.free) return; const g = tr.gaps; if (tr.both.length < 30 || g.length < 10 || median(g.map(q => q[1])) < 6 || tr.both.length < 400 && tr.both.length < linedN + 10) return; linedAt = t; linedN = tr.both.length;
    const m = cfg(), T = where(), T0 = tr, G0 = G, was0 = JSON.stringify(m.e); if (ref.some(r => !r) && apart.of !== T) { apart.of = T; unshelf(); } if (!Array.isArray(m.sh)) m.sh = []; liner.on = true;
    const C = [0, 1].map(k => { const e = E[k], asp = e.far ? e.far.asp : e.asp, p = camPos(homog(m.e[k]) || [1, 0, 0, 0, 1, 0, 0, 0, 1], asp), f = p ? p.f : .66 * Math.max(1, 1 / asp); return { pts: copy(m.e[k]), asp, f, was: m.sh[k] && m.sh[k].is === JSON.stringify(m.e[k]) ? m.sh[k].q : null }; }), job = { D: copy(G.D), S: copy(G.S), dir: G.dir, both: tr.both.map(b => b.slice(0, 4)), own: tr.own.map(l => l.map(p => p.slice(0, 2))) };
    const P = await Promise.all([both2(0), both2(1)]), R = await liner({ ...job, cams: C.map((c, k) => P[k] ? { ...c, still: P[k][0], live: P[k][1] } : c) }, P.flat().filter(Boolean));
    if (!R || tr !== T0 || G !== G0 || where() !== T || demo || drive || teach || hop || finding || JSON.stringify(cfg().e) !== was0) return; if (driven()) { linedN = 0; return; }
    keepSet(true, false, 'before the phones were lined up'); const L = [], d0 = D(); R.Q.forEach((q, k) => { if (!q) return; const c = C[k], K = knock(q, c.f, c.asp), e0 = copy(matched(d0, k)); m.e[k] = m.e[k].map(p => [...K.to(p[0], p[1]).map(v => Math.round(v * 1e5) / 1e5), p[2], p[3]]); held[k] = JSON.stringify(m.e[k]); const a = c.was ? chain(c.f, c.asp, knock(c.was, c.f, c.asp).to, K.to) : q; m.sh[k] = { q: a, is: held[k], ...(e0.length > 3 ? { e0 } : {}) }; E[k].hold = true; E[k].set(m.e[k], G); L.push(k + 1); });
    const d = D(); lay = layKey(d, d.dir === -1 ? -1 : 1); tr.cam = E.map(q => q.pos); tr.lined(); apartIs = null; linedN = 0; H.save(); askPhones();
    lined = { at: now(), phones: L, was: Math.round(R.was), cm: Math.max(1, Math.round(R.cm)), say: `Phone ${L.join(' and ')} hung a bit differently than when it was matched: ${Math.round(R.was)} cm apart. Lined up again by itself, now ${Math.max(1, Math.round(R.cm))} cm. The old spots are under Saved.` }; if (root && tab === 'drive') { wrong.t = now(); say(lined.say); }
  }
  function apart() {
    const S = tr && !demo && tr.split; if (!S) return apartIs = null; const T = where(), T0 = tr;
    if (ref.some(r => !r) && apart.of !== T) { apart.of = T; unshelf(); }
    if (!liner.on && !driven() && now() - (apart.at || -1e9) > 4000) { apart.at = now(); liner.on = true; Promise.all([both2(0), both2(1)]).then(P => liner({ look: P }, P.flat().filter(Boolean))).then(st => { if (!st || tr !== T0) return; const off = st.map(g => !!g && !g.ok); apart.k = off[0] !== off[1] && st[0] && st[1] ? off[0] ? 1 : 2 : 0; apart.t = T; }); }
    const k = apart.t === T ? apart.k : 0; return apartIs = { cm: S.cm, phone: k, say: `The two phones put the same car ${S.cm} cm apart. ${k ? `Phone ${k}` : 'One of them'} hangs differently than when it was matched. Set up, step 1 Phones: press ${k ? `Phone ${k} back in place` : 'Phone 1 back in place, then Phone 2 back in place'}.` };
  }
  /* the page round the app may set a track for this session: o = { name, design: { pts, width, closed, w, h, sf ... }, e: [spots of phone 1, spots of phone 2] }, spots = [[u, v, x cm, y cm], ...] from 4, or [] for a
     phone that isn't used. Saved tracks and matchings are not touched. place(null) goes back to them */
  function place(o) {
    if (demo || on === 'race' || H.race()) return { ok: false, why: 'race on' }; if (finding) return { ok: false, why: 'busy' }; const num = v => typeof v === 'number' && Number.isFinite(v);
    if (o) {
      const d = o.design, e = [0, 1].map(k => o.e && o.e[k] || []); if (!d || !Array.isArray(d.pts) || d.pts.length < 3 || d.pts.length > 400 || !d.pts.every(p => Array.isArray(p) && num(p[0]) && num(p[1])) || !num(d.width) || !num(d.w) || !num(d.h)) return { ok: false, why: 'the drawing' };
      if (!e.every(P => Array.isArray(P) && P.length <= MAXP && P.every(p => Array.isArray(p) && p.length === 4 && p.every(num)))) return { ok: false, why: 'the spots' }; if (!e.some(P => P.length > 3 && offOf(P) < WRONG)) return { ok: false, why: 'the spots do not fit' };
      const c = copy(d); temp = { name: String(o.name || 'track').slice(0, 40), d: { ...c, mt: { pit: null, ...(o.design.mt ? { ln: c.mt.ln, open: !!c.mt.open } : {}), e: copy(e) } } };
    } else { if (!temp) return { ok: true }; temp = null; }
    teach = drive = hop = null; ghost = null; table = []; lined = apartIs = null; held[0] = held[1] = null; ref[0] = ref[1] = base[0] = base[1] = null; for (const s of stills) { s.c = null; s.taps = s.fits = null; } unshelf(); lagKeep = tr ? tr.lagsOf() : lagKeep; tr = null; lay = ''; msg = ''; if (on || root) build(); askPhones(); if (root) ui(); return { ok: true };
  }
  /* nothing gets counted: say what is missing */
  function why(t0) {
    const C = cars(), L = C.filter((c, i) => valid(refOf(c)) && using(i)), t = now(), live = k => E[k].at && t - E[k].at < 3000; if (!live(0) && !live(1)) return 'No picture from the cameras.'; const w = turned(); if (w) return w; if (lined && t - lined.at < 8000) return lined.say; if (mind.say && t - mind.sayAt < 15000) return mind.say;
    if (!L.length) return 'No car is taught yet: Set up, step 5 Cars.'; if (![0, 1].some(k => live(k) && E[k].ready)) return 'Learning the empty track. Keep still.';
    const T = L.map(c => tr && tr.T[C.indexOf(c)]), last = Math.max(0, ...T.map(q => q ? q.t : 0)); if (t - Math.max(last, t0) > 5000) return `${L.map(c => c.name).join(', ')} not seen on the track. ${G.free ? '' : 'Cars count only where the drawn track lies.'}`;
    const i = C.findIndex((c, j) => c.start == null && tr && tr.T[j] && tr.T[j].n > 60 && t - tr.T[j].t < 1000); return i >= 0 && t - t0 > 8000 ? `${C[i].name} is seen. Its clock starts at the finish line.` : '';
  }
  function end() { if (on !== 'race') return; on = null; cancelAnimationFrame(raf); if (box) box.remove(); box = null; if (tr) lagKeep = tr.lagsOf(); tr = null; lay = ''; release(); }
  return {
    /* for the race page: the lines and the grid spots of a drawing, where they really are on the map */
    marks: d => { const g = layout(d, H.samples, d.dir === -1 ? -1 : 1); return { lines: g.lines, grid: g.grid, pit: g.pit }; }, show(el) { if (box && el && box.parentNode !== el) el.append(box); }, grid: () => G ? G.grid : [],
    /* for the track-only picture (trackview.js): what both phones show now and where the floor is in it, the known cars, and the floor plan. Nothing in here changes anything */
    views: () => E.map((e, k) => ({ ok: !!on && !demo && !!e.h && camOk(k) && !bad[k], pic: e.pic, at: e.at || -1e9, key: [e.gsig, e.asp > 1 ? 1 : 0], toPic: (x, y) => e.toPic(x, y) })),
    spots: () => !tr || demo ? [] : cars().map((c, i) => tr.pos(i, now())).filter(p => p && p.age < 700).map(p => ({ x: p.x, y: p.y })),
    plan: () => { const d = demo ? null : D(); if (!d || !G) return null; const bars = barsOf(d); return { key: JSON.stringify([where(), bars, d.pts, d.sf || 0, G.pit && G.pit.P]), bars, S: G.S, closed: G.closed, pit: G.pit, hide: cfg().hide || [], /* what a projector lights changes all the time: nobody could tell a hand from a picture there, so those places stay out of it */ lit: (lamps && lamps.L || []).map(([, x, y, a, l, w]) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), W = l * c + w * s + 4, H = l * s + w * c + 4; return [x - W / 2, y - H / 2, W, H].map(Math.round); }) }; },
    hide(L) { const m = cfg(); m.hide = (L || []).filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite)).slice(0, 20); H.save(); },
    get on() { return !!on; }, get view() { return root ? demo ? 'demo' : tab : null; }, ready, camOk, learned: c => !!valid(c.mk), race, end, open, close, get inside() { return !!(root && host); }, back, awake() { busyAt = now(); if (on && tr) askPhones(); }, tab(t) { if (!root || demo || t === tab) return; haunt(); if (drive) driveEnd(false); saves = false; follow.b = null; tab = t; sel = null; msg = ''; ui(); },
    /* set-up asked for by the page round the app (the laptop version), so nobody has to click it. Only these words, nothing here drives a car */
    async ask(o) {
      const what = o && o.do, k = o && o.camera === 2 ? 1 : 0; if (!['zoom1', 'find', 'stills', 'restore', 'state'].includes(what) || demo) return { ok: false, why: 'unknown' }; if (!D()) return { ok: false, why: 'no drawing' };
      if (what !== 'state') { if (H.race() || on === 'race') return { ok: false, why: 'race on' }; if (finding) return { ok: false, why: 'busy' }; if (!root) { await open('c' + k); for (let i = 0; i < 40 && root && !seenBy(0) && !seenBy(1); i++) await new Promise(go => setTimeout(go, 250)); } if (!root) return { ok: false, why: 'the camera screen did not open' }; }
      if (what === 'zoom1') await zoom1(k); else if (what === 'find') await findAll(); else if (what === 'stills') { await Promise.all([0, 1].filter(seenBy).map(still)); if (root) ui(); keepStills(); } else if (what === 'restore') { const i = H.saves().findIndex(q => q.d && !q.auto && (o.t ? q.t === o.t : q.n)); if (i < 0) return { ok: false, why: 'nothing saved' }; await backTo(i); }
      return { ok: true, say: msg, track: where(), cameras: [0, 1].map(j => ({ picture: seenBy(j), shows: seesHow(j), matched: camOk(j), spots: cfg().e[j].length, off: E[j].err == null ? null : Math.round(E[j].err * 10) / 10, place: E[j].pos && E[j].pos.map(Math.round), learned: !!E[j].ready })), cars: cars().map((c, i) => { const T = tr && tr.pos(i, now()); return { name: c.name, taught: !!valid(refOf(c)), at: T ? [Math.round(T.x), Math.round(T.y)] : null }; }) };
    },
    ghost: img => new Ghost(img), still: k => stills[k] && stills[k].c ? stills[k].c.toDataURL('image/jpeg', .95) : null, offer, frame(src, t, sure) { if (!on) return false; frame(0, src, t, sure); return true; }, heardFrom, seer: () => new Seer(H.samples), direct: (v, t, use) => new Direct(v, t, use),
    /* which way the drawn track goes where a car drives in direction a (radians); null without a track, or more than 60 cm from it */
    heading(x, y, a) { const G = E[0] && E[0].G, S = G && G.S, n = S ? S.length : 0; if (n < 9) return null; let b = null, m = 60; for (let i = 0; i < n; i++) { const d = hyp(S[i][0] - x, S[i][1] - y); if (d >= m) continue; const p = S[(i + n - 2) % n], q = S[(i + 2) % n], h = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(h - a); if (Math.abs(c) < .4) continue; m = d; b = c > 0 ? h : h + Math.PI; } return b; },
    /* per camera: does the phone look itself, how old its places are when they arrive (ms), how many a second, ms of work per picture */
    /* for the projector: known(k) = the pictures camera k has learned ('id:picture'), null when nobody looks there or its app is too old; sees(k, x, y) = does camera k look at that spot of the floor; blobs(k) = everything that stands out from the floor right now, as spots ON the floor */
    beam, relearn() { E.forEach((e, k) => relearn(k)); }, probe(v) { probing = !!v; askPhones(); }, learnedFloor: k => E[k].ready, watching: k => camOk(k) && !!E[k].at && now() - E[k].at < 1500, known: k => far(k) ? E[k].far.known : H.phoneOn && H.phoneOn(k) && !(lampTo[k] && now() - lampTo[k].since > 4000) ? null /* its phone is about to say it; if that takes too long this device looks itself */ : E[k].lampKnown(),
    blobs: k => { const e = E[k], q = e.pos && e.pos[2] > 30 ? CAR_Z / e.pos[2] : 0; return (e.blobs || []).map(b => ({ x: (b.x - (q ? e.pos[0] * q : 0)) / (1 - q), y: (b.y - (q ? e.pos[1] * q : 0)) / (1 - q), q: b.q })); }, sees: (k, x, y) => { if (!camOk(k)) return false; const p = E[k].toPic(x, y); if (!p || p[0] < .01 || p[0] > .99 || p[1] < .01 || p[1] > .99) return false; const e = E[k]; if (!e.I || !e.W) return true; const i = (p[1] * e.H | 0) * e.W + (p[0] * e.W | 0); return e.I[lower(e.I, i)] === i; }, get layout() { return G; },
    /* pairs: the last places in both pictures of one car at one moment. They go into the drive log of the laptop version, to see later why two phones disagree */
    speed: () => E.map((e, k) => e.far ? { phone: true, ...(!k && tr && tr.both.length ? { pairs: tr.both.slice(-12).map(b => b.slice(0, 4).map(v => Math.round(v * 1e4) / 1e4)) } : {}), late: Math.round(e.far.late), fps: Math.round(e.far.fps), ms: Math.round(e.far.ms), ...(e.far.grab ? { grab: Math.round(e.far.grab[0]), chip: !!e.far.grab[1], wide: e.far.grab[2] } : {}), ...(e.far.part ? { read: Math.round(e.far.part[0]), dots: e.far.part[1], app: e.far.part[2] } : {}), ...(e.far.look ? { whole: Math.round(e.far.look[0]), near: Math.round(e.far.look[1]), cut: Math.round(e.far.look[2]), way: e.far.look[3] } : {}), ...(e.far.tries ? { tries: e.far.tries } : {}), ...(e.far.way ? { direct: e.far.way } : {}), ...(caps(k).frameRate ? { most: caps(k).frameRate.max } : {}) } : { phone: false, ms: Math.round(e.ms) }), pos: i => on === 'race' && tr ? tr.pos(i, now()) : null, seen: () => E.map(e => !!e.at && now() - e.at < 3000), apart: () => { const a = apart(); return a && { cm: a.cm, phone: a.phone, say: a.say }; }, /* how many cm the two phones differ about the cars they both saw last; null when that isn't known (yet) */ agree: () => tr && tr.gaps.length > 9 ? { cm: Math.round(median(tr.gaps.map(g => g[1]))), age: Math.round(now() - tr.gaps[tr.gaps.length - 1][0]) } : null, place, get placed() { return temp && temp.name; }, get lined() { return lined && { ...lined }; },
    _: { floor: cmGrid, homog, bend, apply, camPos, layout, Eye, Tracker, Demo, Seer, Raw, Direct, Ghost, knock, fitKnock, lineUp, lineWork, heard, samples: H.samples, get E() { return E; }, get tr() { return tr; }, get demo() { return demo; }, get table() { return table; } }
  };
};
if (typeof importScripts === 'function') self.onmessage = e => { let r = null; try { r = lineWork(e.data.m); } catch (x) {} self.postMessage({ id: e.data.id, r }); };
})();
