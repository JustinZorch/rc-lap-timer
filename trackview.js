/* Track-only picture: both phones' videos laid flat on the floor, joined, and cut to what lies inside the outer barriers. Everything else is cut away here, on the
   main device: it is not in the picture that comes out.
   out (a canvas) is the only thing meant for other people. It runs DELAY ms late, so every picture is looked at before it is shown, and it is black
   - until somebody on this device said that only the track is in it,
   - as long as something bigger than a car is on the track (a person, a hand with an arm, a cat), or a phone hangs differently or gives no picture,
   - and whenever a picture could not be looked at. */
(root => {
'use strict';
const hyp = Math.hypot, now = () => performance.now(), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), median = a => { const b = Float32Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; };
const SLOW = [15, 10, 6], DELAY = 1000, HOLD = 2000, STALE = 1500, RING = 22, WIDE = 1280, CELL = 2.5, MESH = 4;   // ms, ms, ms, pictures a second, pictures kept, px, cm, cm
const BIG = 110, LONG = 28, THIN = 80, NEAR = 13, DIFF = 26;   // cm2 of something new, or cm long with at least THIN cm2; cm round a known car that don't count; steps of 0 to 255

/* the outermost closed ring of the barriers [[x1, y1, x2, y2], ...] as corners; null when they don't make one. Loose ends don't count */
function ringOf(bars, gap = 9) {
  const N = [], id = (x, y) => { let i = N.findIndex(n => hyp(n.x - x, n.y - y) < gap); if (i < 0) i = N.push({ x, y, to: new Set() }) - 1; return i; };
  for (const [a, b, c, d] of bars) { const i = id(a, b), j = id(c, d); if (i !== j) { N[i].to.add(j); N[j].to.add(i); } }
  for (let again = true; again;) { again = false; N.forEach((n, i) => { if (n.to.size === 1) { for (const j of n.to) N[j].to.delete(i); n.to.clear(); again = true; } }); }
  let best = null, most = 0; const left = new Set(N.map((n, i) => i).filter(i => N[i].to.size));
  while (left.size) {
    let s = -1; for (const i of left) if (s < 0 || N[i].x < N[s].x) s = i; const seen = [s], group = new Set([s]); while (seen.length) for (const j of N[seen.pop()].to) if (!group.has(j)) { group.add(j); seen.push(j); } for (const i of group) left.delete(i);
    /* round the outside: from the leftmost corner, always the first way on, turning from where we came */
    const P = [s]; let at = s, from = Math.PI, n = 0; do { let go = -1, turn = 9; for (const j of N[at].to) { const a = Math.atan2(N[j].y - N[at].y, N[j].x - N[at].x); let t = (a - from) % (2 * Math.PI); if (t <= 1e-6) t += 2 * Math.PI; if (t < turn) { turn = t; go = j; } } from = Math.atan2(N[at].y - N[go].y, N[at].x - N[go].x); at = go; P.push(at); } while (at !== s && ++n < 400);
    if (at !== s) continue; const Q = P.slice(1).map(i => [N[i].x, N[i].y]), A = Math.abs(Q.reduce((m, p, i) => { const q = Q[(i + 1) % Q.length]; return m + p[0] * q[1] - q[0] * p[1]; }, 0) / 2); if (A > most) { most = A; best = Q; }
  }
  return most > 2500 ? best : null;
}

const VS = `#version 300 es
in vec2 p;in vec2 a;in vec2 b;in vec2 w;uniform vec2 S;out vec2 A;out vec2 B;out vec2 W;out vec2 F;void main(){A=a;B=b;W=w;F=p;gl_Position=vec4(p.x/S.x*2.-1.,p.y/S.y*2.-1.,0,1);}`;
const FS = `#version 300 es
precision highp float;in vec2 A;in vec2 B;in vec2 W;in vec2 F;uniform sampler2D a;uniform sampler2D b;uniform sampler2D m;uniform vec2 S;uniform vec4 car[8];uniform vec2 on;out vec4 o;
float in1(vec2 u){return step(.003,u.x)*step(u.x,.997)*step(.003,u.y)*step(u.y,.997);}
void main(){float k=texture(m,F/S).r;float x=in1(A)*on.x*step(0.,W.x),y=in1(B)*on.y*step(0.,W.y);if(k<.01||x+y<.5){o=vec4(0,0,0,0);return;}
float t=clamp((W.x/(W.x+W.y+1e-6)-.5)*6.+.5,0.,1.);for(int i=0;i<8;i++)if(car[i].z>0.)t=mix(car[i].w,t,smoothstep(car[i].z,car[i].z+4.,distance(F,car[i].xy)));if(x<.5)t=0.;if(y<.5)t=1.;
o=vec4(mix(texture(b,B).rgb,texture(a,A).rgb,t)*k,1);}`;
const VQ = `#version 300 es
in vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}`;
/* flip: the small picture is read from the top row on, the shown one stands upright */
const FQ = `#version 300 es
precision highp float;in vec2 u;uniform sampler2D a;uniform float up;uniform vec2 px;uniform float soft;out vec4 o;
void main(){vec2 q=vec2(u.x,up>.5?1.-u.y:u.y);if(soft<.5){vec4 c=texture(a,q);o=vec4(c.rgb,1);return;}vec4 s=vec4(0);for(int i=0;i<4;i++)for(int j=0;j<4;j++)s+=texture(a,q+(vec2(float(i),float(j))-1.5)*px*.25);o=s/16.;}`;

/* looks at the small pictures: what is new on the track, bigger than a car? No drawing in here, so it can be tested by itself */
class Guard {
  constructor(w, h) { this.w = w; this.h = h; this.n = w * h; this.fresh(); }
  fresh() { this.bg = new Float32Array(this.n * 3); this.k = new Uint16Array(this.n); this.seen = 0; this.was = null; this.ready = false; this.gain = [[1, 1, 1], [1, 1, 1]]; }
  /* d = RGBA, alpha 0 = nothing there; side = per cell which phone shows it (0 or 1); cars = [[x, y], ...] in cells. Gives { cm2, long, x, y } of the biggest new thing; x, y in cells */
  look(d, side, cars, near = NEAR / CELL) {
    const { w, h, n, bg, k } = this, free = new Uint8Array(n); for (let i = 0; i < n; i++) free[i] = d[i * 4 + 3] > 200 ? 1 : 0;
    for (const [cx, cy] of cars) for (let y = Math.max(0, Math.floor(cy - near)); y <= Math.min(h - 1, cy + near); y++) for (let x = Math.max(0, Math.floor(cx - near)); x <= Math.min(w - 1, cx + near); x++) if ((x - cx) ** 2 + (y - cy) ** 2 < near * near) free[y * w + x] = 0;
    if (!this.ready) {
      /* the empty track is learned while nothing moves on it but known cars */
      if (this.was) { const hit = new Uint8Array(n); for (let i = 0; i < n; i++) if (free[i]) { const j = i * 4; if (Math.abs(d[j] - this.was[j]) + Math.abs(d[j + 1] - this.was[j + 1]) + Math.abs(d[j + 2] - this.was[j + 2]) > 3 * DIFF) hit[i] = 1; } const b = this.blob(hit); if (b.cm2 > THIN) { this.fresh(); this.was = d.slice(); return { ...b, moving: true }; } }
      this.was = d.slice(); this.seen++; for (let i = 0; i < n; i++) if (free[i]) { const m = ++k[i]; for (let c = 0; c < 3; c++) bg[i * 3 + c] += (d[i * 4 + c] - bg[i * 3 + c]) / m; } if (this.seen >= 30) this.ready = true; return { cm2: 0, long: 0 };
    }
    /* a lamp, a cloud, the phone's own brightness: per phone and colour the whole picture may get lighter or darker */
    for (const s of [0, 1]) for (let c = 0; c < 3; c++) { const R = []; for (let i = s; i < n; i += 5) if (free[i] && k[i] > 5 && side[i] === s && bg[i * 3 + c] > 12) R.push((d[i * 4 + c] + 1) / (bg[i * 3 + c] + 1)); if (R.length > 40) this.gain[s][c] = clamp(median(R), .4, 2.5); }
    const hit = new Uint8Array(n); let sum = 0, all = 0;
    for (let i = 0; i < n; i++) {
      if (!free[i]) continue; const g = this.gain[side[i]], j = i * 3; if (k[i] <= 5) { k[i]++; for (let c = 0; c < 3; c++) bg[j + c] += (d[i * 4 + c] / g[c] - bg[j + c]) / k[i]; continue; }
      const r = d[i * 4] / g[0], G = d[i * 4 + 1] / g[1], b = d[i * 4 + 2] / g[2], x = Math.abs(r - bg[j]), y = Math.abs(G - bg[j + 1]), z = Math.abs(b - bg[j + 2]); all++;
      if (Math.max(x, y, z) > DIFF) { /* a light shadow is the same colour, a bit darker. A deep one counts: somebody stands close */ const s = (r + G + b) / (bg[j] + bg[j + 1] + bg[j + 2] + 1); if (!(s > .85 && s < 1 && Math.max(Math.abs(r - s * bg[j]), Math.abs(G - s * bg[j + 1]), Math.abs(b - s * bg[j + 2])) < 9)) { hit[i] = 1; sum++; } }
    }
    const B = this.blob(hit); if (B.cm2 < BIG / 2) for (let i = 0; i < n; i++) if (free[i] && !hit[i]) for (let c = 0; c < 3; c++) bg[i * 3 + c] += (d[i * 4 + c] / this.gain[side[i]][c] - bg[i * 3 + c]) * .01;   // slow changes of the light come along, something new never does
    B.share = all ? sum / all : 0; B.blind = all < 200; return B;
  }
  /* biggest group; cells one apart still belong together */
  blob(hit) {
    const { w, h, n } = this, lab = new Uint8Array(n), Q = new Int32Array(n); let best = { cm2: 0, long: 0, x: 0, y: 0 }, bad = 0;
    for (let s = 0; s < n; s++) { if (!hit[s] || lab[s]) continue; let a = 0, b = 0, m = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; Q[b++] = s; lab[s] = 1;
      while (a < b) { const i = Q[a++], x = i % w, y = i / w | 0; m++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const j = v * w + u; if (hit[j] && !lab[j]) { lab[j] = 1; Q[b++] = j; } } }
      const mx = sx / m, my = sy / m, p = xx / m - mx * mx, q = yy / m - my * my, r = xy / m - mx * my, long = Math.sqrt(12 * ((p + q) / 2 + hyp((p - q) / 2, r))) * CELL, cm2 = m * CELL * CELL, z = Math.max(cm2 / BIG, long > LONG ? cm2 / THIN : 0); if (z > bad) { bad = z; best = { cm2, long, x: mx, y: my }; } }
    best.bad = bad; return best;
  }
}

/* H: views() = [{ pic, asp, toPic(x, y), ok, at }, ...] of the two phones, cars() = [{ x, y }, ...] on the map now, plan() = { key, bars, S, pit, closed, hide, lit } */
class TrackView {
  constructor(H, canvas) { this.H = H; this.c = canvas || document.createElement('canvas'); this.out = document.createElement('canvas'); this.outX = this.out.getContext('2d', { alpha: false }); this.state = 'wait'; this.why = ''; this.on = false; this.ms = this.lag = this.paced = this.calm = this.due = 0; this.fps = SLOW[0]; }
  start() { if (this.on) return true; const g = this.g = this.g || this.c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!g) { this.why = 'This browser cannot make the picture.'; return false; } if (!this.p1) this.prog(); this.on = true; this.key = ''; this.again(); this.run(); return true; }
  stop() { this.on = false; clearTimeout(this.t); this.state = 'wait'; this.black(); this.ring = []; }
  /* learn the empty track again. Somebody has to look at the picture once more */
  again() { this.state = 'learn'; this.told = false; this.alarm = -1e9; this.checked = -1e9; this.guard && this.guard.fresh(); this.ring = []; this.pend = null; this.black(); }
  /* a person on this device looked at the picture: only the track is in it */
  agree() { if (this.state !== 'check') return false; this.state = 'on'; this.since = now(); return true; }
  black() { this.dark = true; this.outX.fillStyle = '#000'; this.outX.fillRect(0, 0, this.out.width, this.out.height); }
  prog() {
    const g = this.g, make = (v, f, names) => { const p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o)); g.attachShader(p, o); } names.forEach((n, i) => g.bindAttribLocation(p, i, n)); g.linkProgram(p); return p; };
    this.p1 = make(VS, FS, ['p', 'a', 'b', 'w']); this.p2 = make(VQ, FQ, ['p']); this.quad = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.quad); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); this.vq = g.createVertexArray(); g.bindVertexArray(this.vq); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.bindVertexArray(null);
    this.cam = [0, 1].map(() => this.tex(1, 1)); this.maskT = this.tex(1, 1);
  }
  tex(w, h) { const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR); return t; }
  /* the floor plan changed or a phone was matched again: other corners, other cut, and the empty track is learned again */
  shape(P, V) {
    const g = this.g, ring = ringOf(P.bars || []), pts = ring || P.S.flatMap(s => [[s[0] - s[2] / 2, s[1] - s[2] / 2], [s[0] + s[2] / 2, s[1] + s[2] / 2]]); for (const [a, b] of P.pit ? P.pit.segs : []) if (!ring) pts.push(a, b);
    const M = 6, x0 = Math.min(...pts.map(p => p[0])) - M, y0 = Math.min(...pts.map(p => p[1])) - M, w = Math.max(...pts.map(p => p[0])) + M - x0, h = Math.max(...pts.map(p => p[1])) + M - y0, s = Math.min(WIDE / w, 960 / h), W = Math.round(w * s / 2) * 2, Hh = Math.round(h * s / 2) * 2; Object.assign(this, { x0, y0, w, h, W, Hh, s, ring0: ring });
    this.c.width = this.out.width = W; this.c.height = this.out.height = Hh; this.black();
    /* the cut */
    const m = document.createElement('canvas'), x = m.getContext('2d'); m.width = W; m.height = Hh; x.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); x.fillStyle = x.strokeStyle = '#fff'; x.lineJoin = x.lineCap = 'round';
    if (ring) { x.beginPath(); ring.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.fill(); x.lineWidth = 7; x.stroke(); }
    else { for (let i = 0; i < P.S.length; i++) { const a = P.S[i], b = P.S[(i + 1) % P.S.length]; if (i === P.S.length - 1 && !P.closed) break; x.lineWidth = a[2] + 6; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } if (P.pit) for (const [a, b] of P.pit.segs) { x.lineWidth = 2 * P.pit.hw + 6; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); } }
    x.fillStyle = '#000'; for (const b of [...P.hide || [], ...P.lit || []]) x.fillRect(b[0], b[1], b[2], b[3]);
    g.bindTexture(g.TEXTURE_2D, this.maskT); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, m);
    /* where every bit of floor is in both pictures, and how sharp it is there */
    const nx = Math.ceil(w / MESH), ny = Math.ceil(h / MESH), D = [], at = (e, X, Y) => { const q = e.ok ? e.toPic(X, Y) : null; return q && q[0] > -.5 && q[0] < 1.5 && q[1] > -.5 && q[1] < 1.5 ? q : null; };
    const cell = (e, X, Y) => { const q = at(e, X, Y), a = q && at(e, X + 1, Y), b = q && at(e, X, Y + 1); return a && b ? [q[0], q[1], Math.abs(((a[0] - q[0]) * (b[1] - q[1]) - (b[0] - q[0]) * (a[1] - q[1]))) * 1e5 + 1e-4] : [-9, -9, -1]; };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const X = i * w / nx, Y = j * h / ny, a = cell(V[0], x0 + X, y0 + Y), b = cell(V[1], x0 + X, y0 + Y); D.push(X, Y, a[0], a[1], b[0], b[1], a[2], b[2]); }
    const I = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; I.push(a, b, c, b, d, c); }
    this.mesh = { nx, ny, D }; this.v1 = this.v1 || g.createVertexArray(); g.bindVertexArray(this.v1); this.vb = this.vb || g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.vb); g.bufferData(g.ARRAY_BUFFER, new Float32Array(D), g.STATIC_DRAW); [[0, 0], [1, 2], [2, 4], [3, 6]].forEach(([l, o]) => { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 32, o * 4); }); this.ib = this.ib || g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), g.STATIC_DRAW); this.many = I.length; g.bindVertexArray(null);
    /* pictures kept, and the small one that is looked at */
    for (const L of this.layers || []) { g.deleteTexture(L.t); g.deleteFramebuffer(L.f); } const layer = (w, h) => { const t = this.tex(w, h), f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f }; };
    this.layers = Array.from({ length: RING }, () => layer(W, Hh)); this.gw = Math.round(w / CELL); this.gh = Math.round(h / CELL); this.small = layer(this.gw, this.gh); this.layers.push(this.small); this.pbo = this.pbo || g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pbo); g.bufferData(g.PIXEL_PACK_BUFFER, this.gw * this.gh * 4, g.STREAM_READ); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindFramebuffer(g.FRAMEBUFFER, null);
    this.side = Uint8Array.from({ length: this.gw * this.gh }, (_, i) => this.better((i % this.gw + .5) * CELL, ((i / this.gw | 0) + .5) * CELL)); this.guard = new Guard(this.gw, this.gh); this.next = 0; this.carOn = []; this.again();
  }
  /* which phone shows this place (cm from the corner) sharpest */
  better(X, Y) { const { nx, ny, D } = this.mesh, o = (clamp(Math.round(Y / this.h * ny), 0, ny) * (nx + 1) + clamp(Math.round(X / this.w * nx), 0, nx)) * 8; const inn = i => D[o + i] > .003 && D[o + i] < .997 && D[o + i + 1] > .003 && D[o + i + 1] < .997; return !inn(2) ? 1 : !inn(4) ? 0 : D[o + 7] > D[o + 6] ? 1 : 0; }
  run() { if (!this.on) return; const t = now(); try { this.step(t); } catch (e) { this.why = 'The picture stopped: ' + e.message; this.alarm = t; this.black(); } this.ms = this.ms * .95 + (now() - t) * .05; this.pace(t); this.t = setTimeout(() => this.run(), Math.max(4, 1000 / this.fps - (now() - t))); }
  /* timing and driving go first: when this device gets behind, or a picture costs much, there are fewer pictures; back up slowly */
  pace(t) { const late = this.due ? t - this.due : 0; this.lag = this.lag * .9 + clamp(late, 0, 200) * .1; if (t - this.paced > 2000) { this.paced = t; const i = SLOW.indexOf(this.fps); if ((this.lag > 12 || this.ms > 10) && i < SLOW.length - 1) { this.fps = SLOW[i + 1]; this.calm = t; } else if (i && this.lag < 5 && this.ms * SLOW[i - 1] < 100 && t - this.calm > 20000) this.fps = SLOW[i - 1]; } this.due = now() + Math.max(4, 1000 / this.fps - (now() - t)); }
  step(t) {
    const g = this.g, P = this.H.plan(), V = this.H.views(), up = V.map(v => v.ok && t - v.at < STALE); if (!P || !V.some(v => v.ok)) { this.why = P ? 'The phones are not matched with the track yet.' : 'There is no drawing of the track yet.'; this.alarm = t; this.show(t); return; }
    const key = JSON.stringify([P.key, P.hide || 0, P.lit || 0, V.map(v => [v.ok, v.key])]); if (key !== this.key) { this.key = key; this.shape(P, V); }
    const gone = V.findIndex((v, k) => v.ok && !up[k]); if (gone >= 0) { this.why = `Phone ${gone + 1} gives no picture.`; this.alarm = t; this.show(t); return; }
    /* 1. join and cut */
    g.disable(g.BLEND); V.forEach((v, k) => { if (!up[k]) return; g.bindTexture(g.TEXTURE_2D, this.cam[k]); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, v.pic); });
    const cars = this.H.cars().map(c => [c.x - this.x0, c.y - this.y0]).filter(c => c[0] > 0 && c[1] > 0 && c[0] < this.w && c[1] < this.h).slice(0, 8), U = new Float32Array(32); cars.forEach((c, i) => { U.set([c[0], c[1], 11, 1 - this.better(...c)], i * 4); });
    const L = this.layers[this.next]; g.bindFramebuffer(g.FRAMEBUFFER, L.f); g.viewport(0, 0, this.W, this.Hh); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.useProgram(this.p1); const u = n => g.getUniformLocation(this.p1, n); [this.cam[0], this.cam[1], this.maskT].forEach((x, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); }); g.activeTexture(g.TEXTURE0); g.uniform1i(u('a'), 0); g.uniform1i(u('b'), 1); g.uniform1i(u('m'), 2); g.uniform2f(u('S'), this.w, this.h); g.uniform2f(u('on'), up[0] ? 1 : 0, up[1] ? 1 : 0); g.uniform4fv(u('car'), U); g.bindVertexArray(this.v1); g.drawElements(g.TRIANGLES, this.many, g.UNSIGNED_INT, 0);
    this.ring.push({ i: this.next, t }); this.next = (this.next + 1) % RING; if (this.ring.length > RING - 1) this.ring.shift();
    /* 2. look at it, small. The answer of the graphics chip comes a picture later, so nothing waits for it */
    if (this.pend && g.clientWaitSync(this.pend.f, 0, 0) !== g.TIMEOUT_EXPIRED) { const d = new Uint8Array(this.gw * this.gh * 4); g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pbo); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, d); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.deleteSync(this.pend.f); const p = this.pend; this.pend = null; this.judge(d, p); }
    if (!this.pend) { this.quadTo(this.small.f, this.gw, this.gh, L.t, false, true); g.bindBuffer(g.PIXEL_PACK_BUFFER, this.pbo); g.readPixels(0, 0, this.gw, this.gh, g.RGBA, g.UNSIGNED_BYTE, 0); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); this.pend = { f: g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0), t, cars }; g.flush(); }
    this.show(t);
  }
  judge(d, p) {
    const r = this.last = this.guard.look(d, this.side, p.cars.map(c => [c[0] / CELL, c[1] / CELL])); this.checked = p.t;
    if (this.state === 'learn') { this.why = r.moving ? 'Something moves on the track. Keep it empty for 2 seconds.' : 'Learning the empty track.'; if (this.guard.ready) this.state = 'check'; return; }
    if (r.blind) { this.alarm = p.t; this.why = 'There is almost no track in the picture.'; } else if (r.bad >= 1) { this.alarm = p.t; this.why = r.share > .3 ? 'The whole picture changed: a phone hangs differently, or the light did.' : 'Something bigger than a car is on the track.'; this.where = [this.x0 + r.x * CELL, this.y0 + r.y * CELL]; if (this.onAlarm && !this.told) { this.told = true; this.onAlarm(this.why); } } else if (p.t - this.alarm > HOLD) { this.why = ''; this.told = false; }
  }
  quadTo(f, w, h, t, up, soft) { const g = this.g; g.bindFramebuffer(g.FRAMEBUFFER, f); g.viewport(0, 0, w, h); g.useProgram(this.p2); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); const u = n => g.getUniformLocation(this.p2, n); g.uniform1i(u('a'), 0); g.uniform1f(u('up'), up ? 1 : 0); g.uniform1f(u('soft'), soft ? 1 : 0); g.uniform2f(u('px'), 1 / w, 1 / h); g.bindVertexArray(this.vq); g.drawArrays(g.TRIANGLES, 0, 3); }
  /* what this device sees: the newest picture until somebody agreed, after that exactly what other people get */
  show(t) {
    const g = this.g, old = this.ring.filter(r => r.t <= t - DELAY).pop(), late = this.state === 'on', fine = late && old && old.t >= this.since && t - old.t < DELAY + 500 && this.checked >= old.t + 300 && this.alarm < old.t - HOLD, r = late ? fine && old : this.state === 'wait' ? null : this.ring[this.ring.length - 1];
    if (r) this.quadTo(null, this.W, this.Hh, this.layers[r.i].t, true, false); else { g.bindFramebuffer(g.FRAMEBUFFER, null); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); }
    if (fine) { this.dark = false; this.outX.drawImage(this.c, 0, 0); } else if (!this.dark || !late) this.black();
  }
}
root.TrackView = TrackView; Object.assign(TrackView, { ringOf, Guard, CELL, DELAY });
})(typeof window === 'undefined' ? globalThis : window);
