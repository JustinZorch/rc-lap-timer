/* A projector that shines pick-ups and the pit box on the real floor, from any slant.
   The picture goes to a window of its own (on the projector as a second screen). To know where every point of it lands, the projector shows white dots one by one: the two phones
   of the whole-track system see them and know their place in cm. From then on everything is drawn in cm on the floor. mapmode.js tells the phones which pictures are lit, so
   they are not taken for cars. window.__rclt.beam is what other parts use: places, kinds, show, pit, hit.
   H: MT, cfg(), save(), design(), track(), samples(D), esc, host (element of the card), pit() -> { state, left } of a race or null, race() */
window.Projector = H => {
'use strict';
const { homog, apply } = H.MT._, now = () => performance.now(), hyp = Math.hypot, wait = ms => new Promise(r => setTimeout(r, ms)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KINDS = ['box', 'boost', 'oil'], SIZE = 17, FRAME = 3, HIT = 9, median = a => [...a].sort((p, q) => p - q)[a.length >> 1];
let win = null, ctx = null, drawn = '', want = {}, pitWant = null, hand = false, trying = false, busy = false, msg = '', G = null, gKey = '', dots = null, teach = null, gone = {}, last = {}, drag = null, seen = '', done = '';
const cv = document.createElement('canvas');

/* ---------- what is saved, per track: h = floor place of the 4 corners of the picture, places = where pick-ups can be ---------- */
const all = () => { const c = H.cfg(); return c.beam && typeof c.beam === 'object' ? c.beam : c.beam = {}; };
const fine = (v, lo = -3e3, hi = 6e3) => typeof v === 'number' && v >= lo && v <= hi;
const mine = () => { const b = Object.hasOwn(all(), H.track()) ? all()[H.track()] : null; return b && Array.isArray(b.q) && b.q.length === 4 && b.q.every(p => Array.isArray(p) && fine(p[0]) && fine(p[1])) ? b : null; };
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
let mk = '', M = null; // M: h = picture (0 to 1) to floor, i = floor to picture
function maps() { const b = mine(), s = JSON.stringify(b && b.q); if (s === mk) return M; mk = s; const h = b && homog(UV.map((p, i) => [...p, ...b.q[i]])), i = b && homog(UV.map((p, i) => [...b.q[i], ...p])); return M = h && i ? { h, i } : null; }
const inside = (x, y, r = 0) => { if (!maps()) return false; const w = apply(M.i, ...mid())[2]; for (let k = 0; k < (r ? 8 : 1); k++) { const p = apply(M.i, x + r * Math.cos(k * Math.PI / 4), y + r * Math.sin(k * Math.PI / 4)); if (p[2] * w <= 0 || p[0] < .005 || p[0] > .995 || p[1] < .005 || p[1] > .995) return false; } return true; };
const mid = () => { const q = mine().q; return [0, 1].map(k => q.reduce((a, p) => a + p[k], 0) / 4); };
function layout() { const D = H.design(); if (!D || !Array.isArray(D.pts) || D.pts.length < 3) return G = null; const s = JSON.stringify([D.pts, D.width, D.dir, D.mt && D.mt.pit, D.closed]); if (s !== gKey) { gKey = s; G = H.MT._.layout(D, H.samples, D.dir === -1 ? -1 : 1); } return G; }
/* the top of a "?" and of the countdown points away from the projector */
const up = (x, y) => { const p = apply(M.i, x, y), a = apply(M.h, p[0], p[1]), b = apply(M.h, p[0], p[1] - .02); return Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2; };
/* every pit box that lies in the light as a whole. n = its number in the drawing, which a stop is told with */
function pitsAt() { const g = layout(); if (!g || !g.pit || !maps()) return []; const l = g.pit.bl + 5, W = bars(); /* a bit bigger than the box, but not over the barrier beside it: light on top of a pipe lies somewhere else */ return g.pit.boxes.map((b, n) => ({ id: 'pit' + n, n, x: b.x, y: b.y, a: Math.atan2(b.uy, b.ux), l, w: clamp(2 * Math.min(99, ...W.flatMap(([p, q]) => [-.4, 0, .4].map(k => far(b.x + b.ux * l * k, b.y + b.uy * l * k, p, q) - 4))), g.pit.bw, g.pit.bw + 5) })).filter(b => [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([p, q]) => { const c = Math.cos(b.a), s = Math.sin(b.a), u = p * l / 2, v = q * b.w / 2; return inside(b.x + c * u - s * v, b.y + s * u + c * v); })).slice(0, 2); }
const far = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l, 0, 1) : 0; return hyp(a[0] + dx * t - x, a[1] + dy * t - y); };
const apart = (b, x, y) => { const c = Math.cos(b.a), s = Math.sin(b.a), u = Math.abs((x - b.x) * c + (y - b.y) * s) - b.l / 2, v = Math.abs((y - b.y) * c - (x - b.x) * s) - b.w / 2; return hyp(Math.max(0, u), Math.max(0, v)); }; // cm from the edge of a box
const bars = () => (H.design().bars || []).map(b => { const a = (b.a || 0) * Math.PI / 180, l = +b.l || 0; return [[b.x, b.y], [b.x + Math.cos(a) * l, b.y + Math.sin(a) * l]]; }).filter(b => b.flat().every(Number.isFinite));
const rug = (x, y) => (H.design().items || []).some(o => { if (!o || o.k !== 'carpet') return false; const t = Math.round((o.a || 0) / 90) % 2 !== 0, w = t ? o.h : o.w, h = t ? o.w : o.h; return Math.abs(x - o.x) < w / 2 + 6 && Math.abs(y - o.y) < h / 2 + 6; }) ? 20 : 0; // light is hard to read on a rug
/* where the countdowns lie: as close to their box as possible, but nobody looks for a car under a countdown, so never where cars drive: not on the track, the way through the pit lane or a box. Without such a
   spot there is none (the colour of the box says it too) */
let cKey = '', cAt = {};
function clocksAt(B) {
  if (!B.length) return {}; const g = layout(), k = JSON.stringify([mk, gKey, H.design().bars, B.map(b => b.n)]); if (k === cKey) return cAt; cKey = k; cAt = {}; const W = bars();
  for (const b of B) { let best = null; for (let r = 0; r < 60; r += 4) for (let i = 0; i < 24; i++) {
    const t = b.a + i * Math.PI / 12, x = b.x + Math.cos(t) * (b.w / 2 + r), y = b.y + Math.sin(t) * (b.w / 2 + r), d = apart(b, x, y); if (d < 8 || best && d + rug(x, y) >= best.d || !inside(x, y, 9)) continue;
    if (g.pit.boxes.some(o => o.x !== b.x || o.y !== b.y ? apart({ ...b, x: o.x, y: o.y, a: Math.atan2(o.uy, o.ux) }, x, y) < 10 : false) || g.S.some(p => hyp(p[0] - x, p[1] - y) < p[2] / 2 + 8) || g.pit.segs.some(([p, q]) => far(x, y, p, q) < Math.max(14, g.pit.sd ? g.pit.hw + 4 : 0)) || W.some(([p, q]) => far(x, y, p, q) < 11) || Object.values(cAt).some(o => hyp(o.x - x, o.y - y) < 20)) continue;
    best = { id: 'clock' + b.n, n: b.n, x, y, a: up(x, y), l: 15, w: 9, d: d + rug(x, y) }; } if (best) cAt[b.n] = best; }
  return cAt;
}
const places = () => { const b = mine(); if (!b || !maps() || !layout()) return []; return (Array.isArray(b.places) ? b.places : []).filter(p => p && /^\w{1,8}$/.test(p.id) && fine(p.x) && fine(p.y) && inside(p.x, p.y, SIZE / 2)).slice(0, 8).map(p => { const f = G.at(G.frac(p.x, p.y)); return { id: p.id, x: p.x, y: p.y, a: Math.atan2(f.uy, f.ux) }; }); };
/* pick-ups go left and right of the middle of the track, so a driver can choose; not close to each other or to the pit box */
function choose() {
  const g = layout(), out = []; if (!g || !maps()) return out; const box = pitsAt(), clock = Object.values(clocksAt(box)), W = bars(), n = Math.ceil(g.L), R = SIZE / 2 + FRAME; let side = 1, back = -1e9;
  for (let i = 0; i < n && out.length < 6; i++) {
    if (i - back < 45) continue; const p = g.at(i / n), o = Math.max(0, p.w / 2 - R - 1) * side, x = p.x - p.uy * o, y = p.y + p.ux * o;
    if (!inside(x, y, R) || out.some(q => hyp(q.x - x, q.y - y) < 40) || [...box, ...clock].some(b => apart(b, x, y) < R + 4) || W.some(([p, q]) => far(x, y, p, q) < SIZE / 2 + 3)) continue;
    if ((g.lines || []).some(l => hyp(l.x - x, l.y - y) < g.D.width / 2 + 10 && Math.abs((x - l.x) * l.ux + (y - l.y) * l.uy) < R + 4)) continue; // not on the finish or a sector line
    if (g.S.some(s => { const d = hyp(s[0] - x, s[1] - y), f = Math.abs(g.frac(s[0], s[1]) - i / n); return Math.min(f, 1 - f) * g.L > 60 && d < s[2] / 2 + 6; })) continue; // on a neighbouring part of the track
    out.push({ id: 'p' + (out.length + 1), x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }); side = -side; back = i;
  }
  return out;
}

/* ---------- the pictures, as shapes in cm: [colour, [[x, y], ...]]; the top is -y and the driving direction +x ---------- */
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], round = (l, w, r) => { const P = []; for (const [sx, sy, a] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) for (let k = 0; k <= 5; k++) { const t = (a + k * 18) * Math.PI / 180; P.push([sx * (l / 2 - r) + r * Math.cos(t), sy * (w / 2 - r) + r * Math.sin(t)]); } return P; };
const oval = (x, y, a, b) => Array.from({ length: 28 }, (_, k) => [x + a * Math.cos(k * Math.PI / 14), y + b * Math.sin(k * Math.PI / 14)]);
const ART = {
  box() { const A = [], n = 20, s = SIZE; for (const [r, d] of [[3.8, 1], [1.7, -1]]) for (let k = 0; k <= n; k++) { const t = (180 + 270 * (d > 0 ? k : n - k) / n) * Math.PI / 180; A.push([r * Math.cos(t), -2.3 + r * Math.sin(t)]); } return [['#00eb78', round(s, s, 3)], ['#00381d', round(s - 4, s - 4, 2)], ['#00eb78', A], ['#00eb78', rect(-1.05, -.6, 1.05, 2.6)], ['#00eb78', rect(-1.15, 3.9, 1.15, 6.1)]]; },
  boost: () => [-5.4, 0, 5.4].map(x => ['#ffc400', [[x - 3.1, -7.5], [x - .2, -7.5], [x + 3.1, 0], [x - .2, 7.5], [x - 3.1, 7.5], [x + .2, 0]]]),
  oil: () => [['#b43cff', oval(-1, -.8, 7.4, 5.6)], ['#b43cff', oval(5.2, 4.6, 3.2, 2.6)], ['#3a0d5c', oval(-1, -.8, 5.8, 4)], ['#3a0d5c', oval(5.2, 4.6, 1.8, 1.3)]],
  idle: (l, w) => [['#ffffff', rect(-l / 2, -w / 2, l / 2, w / 2)], ['#000000', rect(-l / 2 + 1.6, -w / 2 + 1.6, l / 2 - 1.6, w / 2 - 1.6)]],
  stop: (l, w) => [['#ffc400', rect(-l / 2, -w / 2, l / 2, w / 2)], ['#000000', rect(-l / 2 + 2.4, -w / 2 + 2.4, l / 2 - 2.4, w / 2 - 2.4)]],
  go: (l, w) => [['#00eb78', rect(-l / 2, -w / 2, l / 2, w / 2)], ['#000000', rect(-l / 2 + 2.4, -w / 2 + 2.4, l / 2 - 2.4, w / 2 - 2.4)]],
};
const SEG = { a: [.6, 0, 3.4, .9], b: [3.1, .3, 4, 3.7], c: [3.1, 4.3, 4, 7.7], d: [.6, 7.1, 3.4, 8], e: [0, 4.3, .9, 7.7], f: [0, .3, .9, 3.7], g: [.6, 3.55, 3.4, 4.45] }, NUM = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd'];
const digits = (txt, col = '#ffffff') => { const n = txt.replace('.', '').length, w = n * 5 + (txt.includes('.') ? 1.6 : 0) - 1, out = []; let x = -w / 2; for (const ch of txt) { if (ch === '.') { out.push([col, rect(x - .4, 3, x + .7, 4)]); x += 1.6; continue; } for (const s of NUM[+ch] || '') { const [a, b, c, d] = SEG[s]; out.push([col, rect(x + a, b - 4, x + c, d - 4)]); } x += 5; } return out; };

/* ---------- the window on the projector ---------- */
const isOpen = () => !!(win && !win.closed && ctx);
function openWin() {
  if (isOpen()) { win.focus(); return; } win = window.open('', 'rcltBeam', 'popup,width=960,height=540'); if (!win) { say('The browser stopped the window. Allow pop-ups for this page, then press again.'); return; }
  const d = win.document; d.open(); d.write('<!DOCTYPE html><title>Projector</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}canvas{display:block;width:100vw;height:100vh}p{position:fixed;inset:auto 0 12% 0;text-align:center;color:#fff;font:600 28px system-ui;margin:0;cursor:pointer}</style><canvas></canvas><p>Move this window to the projector, then click here</p><script>window.beat=Date.now();setInterval(()=>{if(Date.now()-beat>6000){const c=document.querySelector("canvas");c.getContext("2d").clearRect(0,0,c.width,c.height)}},1000)<\/script>'); d.close();
  const c = d.querySelector('canvas'), full = () => d.documentElement.requestFullscreen().catch(() => {}); ctx = c.getContext('2d'); drawn = ''; d.onclick = full; d.onkeydown = e => { if (e.key === 'f' || e.key === 'Enter') full(); };
  if (window.getScreenDetails) window.getScreenDetails().then(s => { const o = s.screens.find(q => q !== s.currentScreen); if (o && isOpen()) { win.moveTo(o.availLeft, o.availTop); win.resizeTo(o.availWidth, o.availHeight); } }).catch(() => {}); say('');
}
const filled = () => { try { return isOpen() && !!win.document.fullscreenElement; } catch (e) { return false; } };
/* items: { k, x, y, a, l, w } in cm; dots: [u, v] in the picture itself; lines: paths in cm */
function paint(list, o = {}) {
  if (!isOpen()) return; const c = ctx.canvas, W = c.clientWidth * (win.devicePixelRatio || 1) | 0, h = c.clientHeight * (win.devicePixelRatio || 1) | 0, s = JSON.stringify([list, o, mk, W, h]); win.beat = Date.now(); if (s === drawn) return; drawn = s; if (c.width !== W || c.height !== h) { c.width = W; c.height = h; }
  const note = win.document.querySelector('p'); note.hidden = !!(filled() || list.length || o.dot || o.dark || o.lines); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h);
  if (o.dot) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(o.dot[0] * W, o.dot[1] * h, W * .032, 0, 7); ctx.fill(); }
  if (o.hand) for (const [i, [u, v]] of UV.entries()) { /* a number in every corner, and a line to the very corner */ const r = W * .034, x = u * W, y = v * h, sx = u ? -1 : 1, sy = v ? -1 : 1; ctx.strokeStyle = ctx.fillStyle = '#ffc400'; ctx.lineWidth = W / 160; ctx.beginPath(); ctx.moveTo(x + sx * r * 2, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * r * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(x + sx * r * 1.6, y + sy * r * 1.6, r, 0, 7); ctx.fill(); ctx.fillStyle = '#000'; ctx.font = `700 ${r * 1.5}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i + 1, x + sx * r * 1.6, y + sy * r * 1.6 + r * .08); }
  if (!maps()) return; const w0 = apply(M.i, ...mid())[2], put = (x, y) => { const p = apply(M.i, x, y); return p[2] * w0 > 0 ? [p[0] * W, p[1] * h] : null; };
  const shape = (P, col, open) => { const Q = P.map(p => put(...p)); if (Q.some(q => !q)) return; ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(...q) : ctx.moveTo(...q)); if (open) { ctx.strokeStyle = col; ctx.lineWidth = W / 400; ctx.stroke(); } else { ctx.closePath(); ctx.fillStyle = col; ctx.fill(); } };
  for (const L of o.lines || []) for (let i = 1; i < L.length; i++) shape([L[i - 1], L[i]], '#fff', true);
  for (const it of list) { const ca = Math.cos(it.a), sa = Math.sin(it.a); for (const [col, P] of it.t != null ? digits(it.t, it.col) : ART[it.k](it.l, it.w)) shape(P.map(([x, y]) => [it.x + ca * x - sa * y, it.y + sa * x + ca * y]), col); }
}

/* ---------- which pictures are lit ---------- */
const watching = () => [0, 1].filter(k => H.MT.watching(k));
/* do all phones that look at the floor know this picture? Without phones there is nobody to confuse */
const known = (id, k) => watching().every(c => { const K = H.MT.known(c); return !!K && (K.includes(id + ':' + k) || K.includes(id + ':*')); });
const ready = () => isOpen() && !!maps() && !busy && !hand;
function show(list) { want = {}; const P = places(); for (const o of Array.isArray(list) ? list : []) if (o && KINDS.includes(o.k) && P.some(p => p.id === o.id)) want[o.id] = o.k; tick(); return ready() && !teach && floorOk() ? Object.keys(want).filter(id => known(id, want[id])) : []; }
/* { box, state: 'stop' or 'go', left: seconds, col: colour of the car }, a list of those, or null = nobody (then the race itself tells it). Without a number it is the first box in the light */
const stops = o => (Array.isArray(o) ? o : [o]).filter(p => p && ['stop', 'go'].includes(p.state)).map(p => ({ box: p.box, state: p.state, left: Math.max(0, +p.left || 0), col: /^#[0-9a-f]{6}$/i.test(p.col) ? p.col : '#ffffff' }));
const pit = o => { const L = stops(o); pitWant = L.length ? L : null; tick(); };
const floorOk = () => watching().every(k => H.MT.learnedFloor(k));
/* does a car that goes from a to b (cm) come over this place? */
function hit(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l, 0, 1) : 0; return hyp(a[0] + dx * t - p.x, a[1] + dy * t - p.y) <= HIT; }
/* pictures the phones don't know yet are shown once, one kind at a time on all places: about a second each */
function lesson(P, box) { const L = KINDS.map(k => P.filter(p => !known(p.id, k)).map(p => [p.id, k])).filter(l => l.length); for (const b of box) { let i = 0; for (const k of ['idle', 'stop', 'go']) if (!known(b.id, k)) { (L[i] = L[i] || []).push([b.id, k]); i++; } } return L[0] || null; }
function tick() {
  if (busy) return; if (!isOpen() || !maps() || !layout()) { H.MT.beam(null); if (isOpen()) paint([], hand ? { hand: 1, lines: guide() } : {}); teach = null; return; }
  if (hand) { H.MT.beam(null); teach = null; return paint([], { hand: 1, lines: guide() }); }
  if (trying && H.race && H.race()) { trying = false; want = {}; } // a race brings its own pick-ups
  const P = places(), box = pitsAt(), clock = clocksAt(box), L = P.map(p => [p.id, p.x, p.y, 0, SIZE + 2 * FRAME + 5, SIZE + 2 * FRAME + 5]); for (const b of box) L.push([b.id, b.x, b.y, b.a, b.l + 2 * FRAME, b.w + 2 * FRAME]); for (const c of Object.values(clock)) L.push([c.id, c.x, c.y, c.a, c.l + 4, c.w + 4]);
  const on = {}, eyes = watching(), old = eyes.some(k => !H.MT.known(k)), t = now();
  if (!floorOk()) teach = null; // the phones learn the empty floor: everything dark
  else if (!old) {
    const l = eyes.length ? lesson(P, box) : null; teach = l; if (l) for (const [id, k] of l) on[id] = k;
    else { if (trying) tryOut(P, t); for (const id in want) if (known(id, want[id]) && P.some(p => p.id === id)) on[id] = want[id]; const S = pitWant || stops(H.pit && H.pit()); for (const b of box) { const p = S.find(p => (p.box ?? box[0].n) === b.n), c = clock[b.n]; on[b.id] = p ? p.state : 'idle'; if (c && p && p.state === 'stop') { on[c.id] = 'live'; c.t = clamp(p.left, 0, 99).toFixed(1); c.col = p.col; } } }
  }
  H.MT.beam({ L, on }); const list = []; for (const p of P) if (on[p.id]) list.push({ k: on[p.id], x: p.x, y: p.y, a: on[p.id] === 'box' ? up(p.x, p.y) : p.a }); for (const b of box) if (on[b.id]) list.push({ ...b, k: on[b.id] }); for (const c of Object.values(clock)) if (on[c.id]) list.push({ ...c, k: 'clock' }); paint(list, { dark: 1 });
}
/* Try it: every place shows something; what a car drives over goes out and comes back as something else after 3 s */
let turnN = 0;
function tryOut(P, t) {
  const T = H.MT._.tr, cars = H.cfg().cars || []; if (T) cars.forEach((c, i) => { const q = T.pos(i, t), a = last[i]; if (!q || q.age > 500) { last[i] = null; return; } const b = [q.x, q.y]; if (a) for (const p of P) if (want[p.id] && hit(p, a, b)) { const k = want[p.id]; delete want[p.id]; gone[p.id] = t; H.got && H.got(c, k); say(`${c.name}: ${{ box: '“?”', boost: 'boost', oil: 'oil' }[k]}`); } last[i] = b; });
  P.forEach((p, i) => { if (!want[p.id] && !(t - gone[p.id] < 3000)) want[p.id] = KINDS[(i + turnN++) % 3]; });
}

/* ---------- lining up: dots one by one, seen by the phones ---------- */
/* the best fit of all dots that agree; a dot on top of a barrier or cut off at the edge of the track lies wrong and is left out. N = [[u, v, x, y], ...] */
function fit(N, off = 2.2) {
  let best = []; const miss = (h, p) => { const q = apply(h, p[0], p[1]); return hyp(q[0] - p[2], q[1] - p[3]); }; if (N.length < 5) return null;
  for (let i = 0; i < 400; i++) { const S = []; while (S.length < 4) { const p = N[Math.random() * N.length | 0]; if (!S.includes(p)) S.push(p); } const h = homog(S); if (!h) continue; const I = N.filter(p => miss(h, p) < off); if (I.length > best.length) best = I; }
  if (best.length < 5) return null; let h = homog(best); if (!h) return null; best = N.filter(p => miss(h, p) < off); if (best.length < 5 || !(h = homog(best))) return null;
  const U = best.map(p => p[0]), V = best.map(p => p[1]), wide = Math.max(...U) - Math.min(...U), high = Math.max(...V) - Math.min(...V), q = UV.map(p => apply(h, ...p)); if (q.some(p => p[2] * q[0][2] <= 0)) return null;
  return { h, q: q.map(p => [p[0], p[1]].map(v => Math.round(v * 100) / 100)), n: best.length, wide, high, err: median(best.map(p => miss(h, p))) };
}
async function lineUp() {
  if (busy) return; if (!isOpen()) return say('Open the projector window first.'); if (H.driven && H.driven()) return say('Stop the car that drives by itself first.'); if (!watching().length) return say('The phones have to look at the track. Connect them first.');
  busy = true; hand = trying = false; want = {}; ui(); const stop = m => { H.MT.probe(false); busy = false; dots = null; say(m); ui(); tick(); };
  try {
    const eyes = watching(); H.MT.beam(null); paint([], { dark: 1 }); say('Keep cars, hands and feet off the track. The phones look at the empty floor.'); await wait(700); H.MT.relearn(); await wait(300);
    for (let i = 0; !floorOk(); i++) { if (i > 150) return stop('The phones could not learn the empty floor. Is everything still?'); await wait(100); } H.MT.probe(true); await wait(500);
    const base = eyes.map(k => H.MT.blobs(k)), N = []; dots = []; const grid = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) grid.push([.05 + i * .15, .08 + j * .21]);
    for (const [i, d] of grid.entries()) {
      if (!isOpen()) return stop('The projector window was closed.'); if (i % 5 === 0) { say(`Dot ${i + 1} of ${grid.length}, ${dots.length} seen. Keep the floor free.`); ui(); }
      paint([], { dot: d }); const t0 = now(), got = eyes.map(() => null), prev = eyes.map(() => null);
      while (now() - t0 < 650 && got.some(g => !g)) { await wait(40); if (now() - t0 < 160) continue; eyes.forEach((k, e) => { if (got[e]) return; const b = H.MT.blobs(k).filter(b => !base[e].some(o => hyp(o.x - b.x, o.y - b.y) < 5)).sort((a, b) => b.q - a.q)[0], p = prev[e]; if (b && p && b !== p.b && hyp(b.x - p.b.x, b.y - p.b.y) < 1 && Math.abs(b.q / p.b.q - 1) < .15) got[e] = b; prev[e] = b ? { b } : null; }); }
      paint([], { dark: 1 }); const g = got.filter(Boolean); if (g.length) dots.push(d); if (g.length === 2 && hyp(g[0].x - g[1].x, g[0].y - g[1].y) < 4) N.push([...d, (g[0].x + g[1].x) / 2, (g[0].y + g[1].y) / 2]); else for (const b of g) N.push([...d, b.x, b.y]);
      for (const t1 = now(); now() - t1 < 500;) { await wait(40); if (now() - t1 > 80 && eyes.every((k, e) => !H.MT.blobs(k).some(b => !base[e].some(o => hyp(o.x - b.x, o.y - b.y) < 5)))) break; }
    }
    /* a dot that is cut off at the edge of what the phones look at seems to lie too far in: once the rough place of the picture is known those are left out */
    let f = fit(N); if (f && f.wide >= .28 && f.high >= .3) { const a = ctx.canvas.width / ctx.canvas.height, whole = p => { for (let i = 0; i < 12; i++) { const q = apply(f.h, p[0] + .034 * Math.cos(i * Math.PI / 6), p[1] + .034 * a * Math.sin(i * Math.PI / 6)); if (!eyes.some(k => H.MT.sees(k, q[0], q[1]))) return false; } return true; }, g = fit(N.filter(whole)); if (g && g.n >= 8 && g.wide >= .4 && g.high >= .4) f = g; } seen = JSON.stringify({ N: N.length, f: f && { n: f.n, err: f.err, q: f.q } });
    if (!f || f.wide < .28 || f.high < .3) return stop(`The phones saw ${dots.length} dots on the track, too few to work with. Point more of the picture at the track, make the room darker, or line it up by hand.`);
    const old = mine(); all()[H.track()] = { q: f.q, err: Math.round(f.err * 10) / 10, asp: ctx.canvas.width / ctx.canvas.height, places: [] }; const b = mine(); b.places = old && Array.isArray(old.places) ? old.places.filter(p => inside(p.x, p.y, SIZE / 2)) : []; if (b.places.length < 2) b.places = choose(); H.save();
    stop(done = `Lined up with ${f.n} dots, ${b.err < .5 ? 'less than half a cm' : b.err + ' cm'} off. ${b.places.length} places for pick-ups${['', ' and a pit box', ' and both pit boxes'][pitsAt().length]}.`);
  } catch (e) { stop('Lining up stopped: ' + e.message); }
}
/* by hand: the projector shows a number in each of its corners, and that number is dragged on the map to where it lies on the floor. Then it shows the edges of the track too, to get the last cm right */
/* do the corners go round without crossing? */
const round4 = q => { const s = q.map((a, i) => { const b = q[(i + 1) % 4], c = q[(i + 2) % 4]; return Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])); }); return s[0] !== 0 && s.every(v => v === s[0]); };
function guide() { const g = layout(); if (!g || !mine() || !round4(mine().q)) return []; const W = bars(); if (W.reduce((n, [p, q]) => n + hyp(q[0] - p[0], q[1] - p[1]), 0) > 1.2 * g.L) return W; /* the loose barriers are easier to recognise than the edges of a lane */ return [1, -1].map(s => { const P = g.S.map((p, i) => { const a = g.S[(i - 1 + g.S.length) % g.S.length], b = g.S[(i + 1) % g.S.length], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * p[2] / 2 * s, p[1] + (b[0] - a[0]) / l * p[2] / 2 * s].map(v => Math.round(v * 10) / 10); }); return g.closed ? [...P, P[0]] : P; }); }
function byHand() { if (hand && mine() && !round4(mine().q)) return say('Two corners are swapped. Drag every number on the map to where that number lies on the floor.'); hand = !hand; trying = false; if (hand && !mine() && layout()) { const p = G.at(.5); all()[H.track()] = { q: [[p.x - 48, p.y - 50], [p.x + 48, p.y - 50], [p.x + 48, p.y + 50], [p.x - 48, p.y + 50]], places: [] }; } if (!hand && mine()) { const b = mine(); b.asp = isOpen() ? ctx.canvas.width / ctx.canvas.height : b.asp; b.err = null; b.places = (b.places || []).filter(p => inside(p.x, p.y, SIZE / 2)); if (b.places.length < 2) b.places = choose(); } H.save(); say(hand ? 'The light has a number in each corner. Drag 1 to 4 on the map to where they lie on the floor. Then move them a little, until the white lines lie on the real track.' : ''); ui(); tick(); }

/* ---------- the card in Set up ---------- */
const host = H.host; if (host) { host.innerHTML = '<h2>Projector</h2><p>Shines pick-ups and the pit box on the real track. Connect it to this laptop with a cable, as a second screen (Windows key + P, Extend).</p><div class="btns" data-b></div><p data-m role="status" style="font-weight:600"></p>'; cv.style.cssText = 'width:100%;touch-action:none;border-radius:12px;display:block'; cv.setAttribute('aria-label', 'The track with the part the projector covers'); host.append(cv); }
const say = m => { msg = m; const e = host && host.querySelector('[data-m]'); if (e && e.textContent !== m) e.textContent = m; };
let oldAt = now(), teachAt = now(), teachN = '';
function hint() { if (!layout()) return 'Draw your track first.'; if (!isOpen()) return ''; if (hand) { oldAt = now(); return null; } const b = mine(); if (!(watching().some(k => !H.MT.known(k)) && !busy && b)) oldAt = now(); else if (now() - oldAt > 4000) return 'The phones still have an older app. Go to step 1, Phones, and press Refresh the phones.'; if (b && !busy && !hand) { if (Math.abs(ctx.canvas.width / ctx.canvas.height / (b.asp || 1.78) - 1) > .03) return 'The projector window has another shape than when it was lined up. Click in it to fill the screen.'; if (teach) { const n = JSON.stringify(teach); if (n !== teachN) { teachN = n; teachAt = now(); } return now() - teachAt < 12000 ? 'The phones learn the pictures. Keep the lit part free.' : 'The phones cannot learn the pictures. Is the lit part empty and still? If it is, the light flickers for the phones: make the room darker, then their shutter gets slower.'; } teachN = ''; } return null; }
let btn = '';
function ui() {
  if (!host) return; const o = isOpen(), b = mine(), s = [[o ? 'Projector window is open' : 'Open the projector window', 'open', !o], o && [b ? 'Line it up again' : 'Line it up', 'line', !b], o && [hand ? 'Done' : 'By hand', 'hand', hand], o && b && !hand && [trying ? 'Stop trying' : 'Try it', 'try', !trying]].filter(Boolean), k = JSON.stringify([s, busy]);
  if (k !== btn) { btn = k; host.querySelector('[data-b]').innerHTML = s.map(([t, n, p]) => `<button data-p="${n}" class="${p ? 'next' : ''}" ${busy || n === 'open' && o ? 'disabled' : ''}>${H.esc(t)}</button>`).join(''); } const h = hint(); if (h) say(h); else if (h === null && /older app|another shape|phones (learn|cannot learn) the pictures/.test(msg)) say(done); map();
}
if (host) host.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; ({ open: openWin, line: lineUp, hand: byHand, try() { trying = !trying; want = {}; gone = {}; last = {}; say(trying ? 'Drive over the pictures.' : ''); } })[b.dataset.p](); ui(); tick(); });
let F = null;
function map() {
  const g = layout(), w = cv.clientWidth; cv.hidden = !g; if (!g || !w) return; const d = devicePixelRatio || 1, q = mine(), V = [...g.S, ...(g.pit ? g.pit.P : []), ...(q && !drag && !hand ? q.q : [])], X = V.map(s => s[0]), Y = V.map(s => s[1]), e = hand ? 90 : 25 /* by hand: room around the track, the light can stick out */, xs = [...X.map(v => v - e), ...X.map(v => v + e)], ys = [...Y.map(v => v - e), ...Y.map(v => v + e)], x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = w * d / (x1 - x0), hh = Math.round((y1 - y0) * k); if (cv.width !== Math.round(w * d) || cv.height !== hh) { cv.width = Math.round(w * d); cv.height = hh; }
  F = { x0, y0, k, d }; const x = cv.getContext('2d'), at = p => [(p[0] - x0) * k, (p[1] - y0) * k]; x.fillStyle = '#101218'; x.fillRect(0, 0, cv.width, cv.height); x.lineCap = x.lineJoin = 'round'; if (g.pit) { x.strokeStyle = '#33363f'; x.lineWidth = g.pit.hw * 2 * k; x.beginPath(); for (const W of g.pit.ways) W.forEach((p, i) => i ? x.lineTo(...at(p)) : x.moveTo(...at(p))); x.stroke(); } for (let i = 0; i < g.S.length; i++) { const a = g.S[i], b = g.S[(i + 1) % g.S.length]; if (!g.closed && i === g.S.length - 1) break; x.strokeStyle = '#4a4e5a'; x.lineWidth = a[2] * k; x.beginPath(); x.moveTo(...at(a)); x.lineTo(...at(b)); x.stroke(); }
  if (!q) return; const fineQ = maps() && round4(q.q); x.beginPath(); q.q.forEach((p, i) => i ? x.lineTo(...at(p)) : x.moveTo(...at(p))); x.closePath(); x.fillStyle = 'rgba(245,184,0,.16)'; x.fill(); x.strokeStyle = '#f5b800'; x.lineWidth = 2 * d; x.stroke();
  if (fineQ && !hand) { const B = pitsAt(), art = (A, p, a) => { x.save(); x.translate(...at([p.x, p.y])); x.scale(k, k); x.rotate(a); for (const [c, P] of A) { x.fillStyle = c; x.beginPath(); P.forEach((e, i) => i ? x.lineTo(...e) : x.moveTo(...e)); x.fill(); } x.restore(); }; for (const b of B) art(ART.idle(b.l, b.w), b, b.a); for (const c of Object.values(clocksAt(B))) { x.globalAlpha = .45; art(digits('2.4'), c, c.a); x.globalAlpha = 1; } for (const p of places()) { const n = want[p.id] || 'box'; x.globalAlpha = isOpen() && !want[p.id] ? .45 : 1; art(ART[n](), p, n === 'box' ? 0 : p.a); x.globalAlpha = 1; } }
  if (hand) for (const [i, p] of q.q.entries()) { x.fillStyle = '#f5b800'; x.beginPath(); x.arc(...at(p), 13 * d, 0, 7); x.fill(); x.fillStyle = '#000'; x.font = `700 ${17 * d}px Saira, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(i + 1, at(p)[0], at(p)[1] + d); }
}
const spot = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * F.d / F.k + F.x0, (e.clientY - r.top) * F.d / F.k + F.y0]; };
cv.onpointerdown = e => { const b = mine(); if (!F || !b || busy) return; const p = spot(e), near = (L, r) => L.map((q, i) => [hyp(q[0] - p[0], q[1] - p[1]), i]).filter(q => q[0] < r).sort((a, c) => a[0] - c[0])[0], n = hand ? near(b.q, 22 * F.d / F.k + 6) : near(b.places.map(q => [q.x, q.y]), SIZE); if (!n) return; drag = { i: n[1] }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); };
cv.onpointermove = e => { if (!drag) return; const p = spot(e).map(v => Math.round(v * 10) / 10), b = mine(); if (hand) { const o = b.q[drag.i], k = F.k / F.d, r = 12 / k; b.q[drag.i] = [clamp(p[0], F.x0 + r, F.x0 + cv.clientWidth / k - r), clamp(p[1], F.y0 + r, F.y0 + cv.clientHeight / k - r)]; /* never out of sight */ if (!maps()) b.q[drag.i] = o; } else { const o = b.places[drag.i]; drag.to = inside(...p, SIZE / 2 + 1) && !b.places.some((q, i) => i !== drag.i && hyp(q.x - p[0], q.y - p[1]) < 40) && (B => [...B, ...Object.values(clocksAt(B))].every(z => apart(z, ...p) > SIZE / 2 + FRAME))(pitsAt()) ? p : drag.to; if (drag.to) { o.x = drag.to[0]; o.y = drag.to[1]; } } if (hand) tick(); map(); };
cv.onpointerup = cv.onpointercancel = () => { if (!drag) return; drag = null; H.save(); tick(); map(); };
setInterval(() => { if (!drag || hand) tick(); }, 50); setInterval(() => { if (host && host.offsetParent) ui(); }, 300); addEventListener('pagehide', () => { if (win && !win.closed) win.close(); });
return { kinds: KINDS, places: () => ready() ? places() : [], show, pit, hit, get on() { return ready(); }, get learning() { return !!teach || busy; }, open: openWin, lineUp, _: { fit, choose, pitsAt, clocksAt, ART, paint, get win() { return win; }, get seen() { return seen; }, get msg() { return msg; }, get G() { return G; }, get want() { return want; }, get view() { return F; }, maps } };
};
