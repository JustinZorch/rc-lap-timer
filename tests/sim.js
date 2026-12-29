/* Pretend cameras for run.js: the true moments and places are known, so the app's own numbers can be checked against them. Every function runs inside a page. */

/* linecam: cars of 11 x 4.8 cm drive under a line camera. o: fps, vw (widths the video goes through, a change every 20 pictures), q (JPEG quality, as a video link blurs), lum (light, 1 = lit room), noise (grain), n */
exports.line = async o => {
  let seed = 4242; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, W = 1280, H = 720, K = W / 150, lum = o.lum || 1, ev = window.__ev;
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), COL = ['#f5d000', '#f2f2f0', '#ff5fa8', '#c8161c', '#1e55c8', '#1f9a4a'];
  const lit = h => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) * lum | 0)})`, grey = l => `rgb(${[1.12, .98, .8].map(k => l * k * lum | 0)})`;
  const floor = canvas(W, H), f = floor.getContext('2d'); for (let y = 0; y < H; y += K * 12) for (let x = -rnd() * 300; x < W; x += K * 70) { f.fillStyle = grey(112 + rnd() * 26); f.fillRect(x, y, K * 70, K * 12); } f.fillStyle = lit('#76767a'); f.fillRect(0, H * .15, W, H * .7);
  const grain = canvas(512, 512), g = grain.getContext('2d'), gi = g.createImageData(512, 512); for (let i = 0; i < gi.data.length; i += 4) { for (let k = 0; k < 3; k++) gi.data[i + k] = rnd() < .5 ? 0 : 255; gi.data[i + 3] = rnd() * (o.noise || 12) * 1.4; } g.putImageData(gi, 0, 0);
  const full = canvas(W, H), x = full.getContext('2d'), small = canvas(2, 2), out = canvas(2, 2), blur = lum < 1 ? 16 : 8; let pic = null, nf = 0;
  /* the app reads its picture from the video element: give it ours */
  const video = ev('video'), pctx = ev('pctx'), draw = pctx.drawImage; Object.defineProperty(video, 'videoWidth', { get: () => pic ? pic.width : 0 }); Object.defineProperty(video, 'videoHeight', { get: () => pic ? pic.height : 0 }); pctx.drawImage = function (s, ...a) { return draw.call(this, s === video ? pic : s, ...a); };
  const car = (c, px, py, al) => { x.save(); x.globalAlpha = al; x.translate(px, py); x.scale(K, K); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(-5.4, -2.2, 11.4, 5.2); x.fillStyle = lit(COL[c]); x.beginPath(); x.roundRect(-5.5, -2.4, 11, 4.8, 1); x.fill(); x.fillStyle = lit('#1c1e26'); x.fillRect(-2.9, -1.8, 1.7, 3.6); x.fillRect(1, -1.9, 2, 3.8); x.restore(); };
  const shoot = async (cars, t) => {
    x.drawImage(floor, 0, 0); for (const c of cars) { const n = c.v ? 6 : 1; for (let s = 0; s < n; s++) { const p = c.at(t + (s / (n - 1 || 1) - .5) * blur); car(c.c, p[0], p[1], n > 1 ? 1 - Math.pow(.03, 1 / n) : 1); } }
    x.save(); x.fillStyle = x.createPattern(grain, 'repeat'); const a = rnd() * 512 | 0, b = rnd() * 512 | 0; x.translate(-a, -b); x.fillRect(a, b, W, H); x.restore();
    const w = o.vw[Math.floor(nf++ / 20) % o.vw.length], h = Math.round(w * H / W / 2) * 2; for (const c of [small, out]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } small.getContext('2d').drawImage(full, 0, 0, w, h);
    const im = await createImageBitmap(await new Promise(r => small.toBlob(r, 'image/jpeg', o.q || .5))); out.getContext('2d').drawImage(im, 0, 0); im.close(); pic = out; };
  let T = performance.now() + 1000; const R = window.__rclt, cars = R.cfg().cars, step = async list => { Object.assign(R.line(), { ax: .5, ay: .12, bx: .5, by: .88, dir: -1, set: 1 }); await shoot(list, T); ev('frame')(T); T += 1000 / o.fps + (rnd() - .5) * 4; }, some = async (n, l) => { for (let i = 0; i < n; i++) await step(l); };
  await some(30, []); for (let c = 0; c < cars.length; c++) { const l = [{ c, at: () => [W * .4, H / 2] }]; await some(6, l); R.teachAt(c, .4, .5); await some(3, l); await some(14, []); } await some(40, []); R.emitLog.length = 0;
  const run = []; let st = T + 300; for (let i = 0; i < (o.n || 30); i++) { const v = (120 + rnd() * 230) * K / 1000, tc = st + W / 2 / v, lat = (i % 3 - 1) * H * .2 + (rnd() - .5) * 20; run.push({ c: i % cars.length, v, tc, at: t => [W / 2 + (t - tc) * v, H / 2 + lat] }); st += i % 4 === 3 ? 120 : Math.max(650, W / v * .9); }
  while (T < run.at(-1).tc + 1500) await step(run.filter(r => Math.abs(r.at(T)[0] - W / 2) < W));
  const got = R.emitLog.map(e => [...e]), err = []; let lost = 0; for (const r of run) { const j = got.findIndex(q => q[0] === r.c && Math.abs(q[1] - r.tc) < 200); if (j < 0) lost++; else err.push(got.splice(j, 1)[0][1] - r.tc); }
  err.sort((a, b) => a - b); const m = err[err.length >> 1], d = err.map(e => Math.abs(e - m)).sort((a, b) => a - b); return { of: run.length, lost, extra: got.length, p95: d.length ? Math.round(d[Math.floor(d.length * .95)] * 10) / 10 : 99 };
};

/* seer, on both phones: k = which phone, T0 = a moment on the computer's clock. Both film the same pretend track; the cars' places follow from the clock alone. localStorage 'world' = [{s0, v} or null per car] */
exports.phone = ([k, T0]) => {
  /* like a real phone camera, a picture knows when it was taken (after window.__sure = true) */
  const V = HTMLVideoElement.prototype, rv = V.requestVideoFrameCallback; V.requestVideoFrameCallback = function (f) { return rv.call(this, (n, m) => f(n, window.__sure && window.__drawn ? { width: m.width, height: m.height, mediaTime: m.mediaTime, expectedDisplayTime: m.expectedDisplayTime, captureTime: [...__drawn].reverse().find(t => t < m.presentationTime - 4) || __drawn[0] } : m)); };
  navigator.mediaDevices.enumerateDevices = async () => []; navigator.mediaDevices.getUserMedia = async () => {
    while (!window.__rclt || !__rclt.map) await new Promise(r => setTimeout(r, 50)); const M = __rclt.map._, S = window.__sim = new M.Demo(M.samples, { W: 640, lag: 0 }), L = S.G.L;
    const draw = () => { const now = performance.now(), t = performance.timeOrigin + now - T0, w = JSON.parse(localStorage.getItem('world') || '[]'); S.cars.forEach((c, i) => { const o = w[i]; c.hide = !o; c.ph = 'race'; c.v = o ? o.v : 0; c.s = o ? ((o.s0 + o.v * t / 1000) % L + L) % L : 0; }); S.t = now; S.hist = [{ t: now, p: S.cars.map(c => ({ ...S.place(c), v: c.v })) }]; S.draw(k); (window.__drawn = window.__drawn || []).push(now); if (__drawn.length > 9) __drawn.shift(); }; draw(); setInterval(draw, 33); return S.cams[k].c.captureStream(30);
  };
};
/* seer, on the main device: how far are the app's places from the true ones, for ms milliseconds */
exports.compare = async ([w, T0, ms]) => {
  const { map } = __rclt, S = __sim, L = S.G.L, d = [], end = performance.now() + ms; let n = 0, miss = 0; while (performance.now() < end) { await new Promise(r => setTimeout(r, 25)); const now = performance.now(), t = performance.timeOrigin + now - T0; w.forEach((o, i) => { n++; const p = map._.tr.pos(i, now); if (!p || p.age > 700) { miss++; return; } const q = S.place({ ph: 'race', off: S.cars[i].off, s: ((o.s0 + o.v * t / 1000) % L + L) % L }); d.push(Math.hypot(p.x - q.x, p.y - q.y)); }); }
  d.sort((a, b) => a - b); return { miss: Math.round(miss / n * 100), cm: Math.round((d[d.length >> 1] || 99) * 10) / 10, sp: map.speed(), msg: document.querySelector('#mapMode .msg')?.textContent };
};

/* stills: what two phones about 2 m up see of the demo's track, laid with round grey foam barriers of 5.5 cm. Needs match.js on the page */
exports.foam = () => {
  const M = __rclt.map._, D = new M.Demo(M.samples, { W: 320 }), S = D.G.S, W = 1280, H = 720; let q = 77; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, bars = TrackMatch.walls(S, [], true), A = __ev('designs').Attic; if (!A || !A.mt || !A.mt.e) { __ev('designs').Attic = { ...JSON.parse(JSON.stringify(D.D)), mt: {} }; __ev('save();saveDesigns()'); }
  window.__foam = [[70, -40, 200], [345, -40, 200]].map((C, k) => {
    const P = D.cams[k].pr, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), base = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = base.getContext('2d'), at = (a, b, z) => { const p = P(a, b, z); return [p[0] * W, p[1] * H]; };
    x.fillStyle = '#8c7355'; x.fillRect(0, 0, W, H); for (let j = -60; j < 420; j += 12) for (let i = -160 - (j / 12 % 3) * 20; i < 560; i += 60) { const l = .86 + rnd() * .22; x.fillStyle = `rgb(${172 * l | 0},${140 * l | 0},${104 * l | 0})`; const f = (a, b) => (a - C[0]) * ([125, 300][k] - C[0]) + (b - C[1]) * (150 - C[1]) + 200 * 200 > 6000; const R = [[i, j], [i + 59.5, j], [i + 59.5, j + 11.7], [i, j + 11.7]]; if (!R.every(r => f(...r))) continue; x.beginPath(); R.forEach((r, n) => { const p = at(...r, 0); n ? x.lineTo(...p) : x.moveTo(...p); }); x.fill(); }
    const B = bars.map((w, i) => ({ w, n: bars[i + 1] })).filter(b => b.n && Math.hypot(b.n[0] - b.w[0], b.n[1] - b.w[1]) < 9).sort((a, b) => Math.hypot(b.w[0] - C[0], b.w[1] - C[1]) - Math.hypot(a.w[0] - C[0], a.w[1] - C[1])); x.lineCap = 'round';
    for (const [z, wd, col] of [[0, 1.5, 'rgba(0,0,0,.05)'], [2.75, 1, '#5e5e61'], [3.6, .55, '#77777a']]) for (const { w, n } of B) { const a = at(w[0], w[1], z), b = at(n[0], n[1], z), d = Math.hypot(w[0] - C[0], w[1] - C[1], 200), F = [[125, 300][k] - C[0], 150 - C[1], -200], l = Math.hypot(...F), dep = ((w[0] - C[0]) * F[0] + (w[1] - C[1]) * F[1] + (z - 200) * F[2]) / l; x.strokeStyle = col; x.lineWidth = 5.5 * .714 * W / dep * wd; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); }
    const y = c.getContext('2d', { willReadFrequently: true }), draw = () => { y.drawImage(base, 0, 0); for (let i = 0; i < 900; i++) { y.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},.12)`; y.fillRect(rnd() * W, rnd() * H, 2, 2); } }; draw(); setInterval(draw, 100); return c;
  });
  window.__simP = [0, 1].map(k => D.cams[k].pr); window.__simS = S; __ev('SECS')[2].L = { stream: __foam[1].captureStream(10), conn: { open: true, send() {}, close() {} } };
};
/* how far places on the track, as camera k gives them, are from the true ones (cm) */
exports.foamOff = k => { const E = __rclt.map._.E[k], d = []; __simS.forEach((s, i) => { const n = __simS[(i + 1) % __simS.length], l = Math.hypot(n[0] - s[0], n[1] - s[1]) || 1; for (const o of [-.25, 0, .25]) { const x = s[0] - (n[1] - s[1]) / l * s[2] * o, y = s[1] + (n[0] - s[0]) / l * s[2] * o, p = __simP[k](x, y); if (p.some(v => v < .02 || v > .98)) continue; const m = E.to(...p); d.push(Math.hypot(m[0] - x, m[1] - y)); } }); d.sort((a, b) => a - b); const r = v => Math.round(v * 10) / 10; return { n: d.length, mid: r(d[d.length >> 1]), p95: r(d[Math.floor(d.length * .95)]) }; };
/* a drawing that is up to about 15 cm wrong, and 6 taps per camera on corners of the foam: the taps are right in the picture, but on the wrong drawing */
exports.foamWrong = (much = 1) => {
  const D = __ev('designs').Attic, M = __rclt.map._, S = __simS, n = S.length; D.pts = D.pts.map((p, i) => [p[0] * (1 + .04 * much) + 12 * much * Math.sin(i * 2.1), p[1] * (1 - .03 * much) + 11 * much * Math.cos(i * 1.7), ...p.slice(2)]); const W = M.samples(D), side = (A, i, o) => { const a = A[(i - 1 + n) % n], b = A[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [A[i][0] - (b[1] - a[1]) / l * A[i][2] * o, A[i][1] + (b[0] - a[0]) / l * A[i][2] * o]; };
  D.mt = { e: [0, 1].map(k => { const L = []; for (let i = 0; i < n; i += 7) { const o = i % 2 ? .5 : -.5, p = __simP[k](...side(S, i, o)); if (p.every(v => v > .05 && v < .95)) L.push([...p, ...side(W, i, o)]); } return [0, 1, 2, 3, 4, 5].map(j => L[Math.floor(j * L.length / 6)]); }) }; __ev('save();saveDesigns()'); return __drawnOff();
};
/* how far the drawn line is from the true one after laying them on each other (shape only) */
exports.drawnOff = () => { window.__drawnOff = () => { const W = __rclt.map._.samples(__ev('designs').Attic), S = __simS, near = p => { let m = 1e9, b; S.forEach((a, i) => { const c = S[(i + 1) % S.length], l = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (c[0] - a[0]) + (p[1] - a[1]) * (c[1] - a[1])) / l)), x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, d = Math.hypot(x - p[0], y - p[1]); if (d < m) { m = d; b = [x, y]; } }); return [m, b]; }; let L = W; for (let k = 0; k < 20; k++) L = L.map(TrackMatch.fitRigid(L, L.map(p => near(p)[1]), L.map(() => 1))); const d = L.map(p => near(p)[0]).sort((a, b) => a - b), r = v => Math.round(v * 10) / 10; return { mid: r(d[d.length >> 1]), p95: r(d[Math.floor(d.length * .95)]) }; }; };
