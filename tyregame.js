/* Tyre change mini game: the driver is the pit crew and changes the wheels with the car's own controller.
   Each wheel: loosen the nut (turn left, keep the power in the green), pull the wheel off (push the trigger forward),
   steer the new wheel onto the hub, tighten it (turn right, let go in the green).
   Used by the pit lane (T.run) and by the practice screen (T.open). The controls come from T.feed (a car controller,
   passed on by a program around this app), or from the keyboard or the screen in practice.
   T.holds(id) says that this car has to stand still. It always ends by itself: see alive() and MAX_MS. */
(() => {
'use strict';
const FRESH_MS = 1500, MAX_MS = 45000, HELD_MS = 1500;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = v => Number.isFinite(+v) ? +v : 0, now = () => performance.now();
/* easy, normal, hard: half the green power band, slipping after (s), half the room on the hub, time on the hub (s), swing, green torque zone */
const LEVELS = [{ band: .2, slip: .7, tol: .27, set: .3, sway: .5, zone: .22 }, { band: .14, slip: .4, tol: .19, set: .35, sway: .65, zone: .15 }, { band: .1, slip: .25, tol: .13, set: .4, sway: .8, zone: .09 }];

/* ---------- the rules, without any drawing. step(dt in s, gas -1..1, steer -1..1, right = +) ---------- */
class Sim {
  constructor(o) {
    this.L = LEVELS[o.level] || LEVELS[1]; this.wheels = clamp(Math.round(num(o.wheels)) || 2, 1, 4); this.rnd = o.rnd || Math.random;
    this.w = 0; this.t = 0; this.wait = Math.max(0, num(o.wait)); this.ev = []; this.slips = 0; this.jams = 0; this.perfect = 0; this.g = 0; this.s = 0; this.spin = 0; this.nut = 0; this.go(this.wait > 0 ? 'wait' : 'up');
  }
  go(ph) { this.ph = ph; this.pt = 0; if (ph === 'loosen') this.fresh(); }
  fresh() { const r = this.rnd; this.out = 0; this.heat = 0; this.stun = 0; this.f1 = r() * 6.28; this.f2 = r() * 6.28; this.on = 0; this.x = 0; this.tq = 0; this.jam = false; this.pulled = false; this.low = 0; this.z0 = .62 + r() * (.32 - this.L.zone); this.mid = .55; }
  hit(e) { this.ev.push(e); }
  step(dt, g, s) {
    this.t += dt; this.pt += dt; this.g = g; this.s = s; this.spin = 0; const L = this.L;
    if (this.ph === 'wait') { if (this.pt >= this.wait) this.go('up'); return; }
    if (this.ph === 'up') { if (this.pt >= .35) this.go('loosen'); return; }
    if (this.stun > 0) { this.stun -= dt; return; }
    if (this.ph === 'loosen') {
      this.mid = .55 + .13 * Math.sin(this.f1 + this.pt * 1.9) + .05 * Math.sin(this.f2 + this.pt * 4.1);
      if (g > .08 && s > .35) { this.wrong = true; this.spin = g; this.out = Math.max(0, this.out - dt * .5); return; }
      this.wrong = false;
      if (g <= .08 || s > -.35) { this.heat = Math.max(0, this.heat - dt * 2); return; }
      const d = g - this.mid; this.spin = -g;
      if (d > L.band) { this.heat += dt; this.out += dt * .3; if (this.heat >= L.slip) { this.slips++; this.heat = 0; this.stun = .7; this.out = Math.max(0, this.out - .2); this.hit('slip'); } }
      else { this.heat = Math.max(0, this.heat - dt * 2); this.out += dt * (d < -L.band ? .3 : 1.05); }
      if (this.out >= 1) { this.out = 1; this.hit('loose'); this.go('pull'); }
    } else if (this.ph === 'pull') { if (g < -.3) { this.hit('off'); this.go('swap'); } }
    else if (this.ph === 'swap') { if (this.pt >= .45) this.go('place'); }
    else if (this.ph === 'place') {
      const want = L.sway * Math.sin(this.f1 + this.pt * 1.8) + .12 * Math.sin(this.f2 + this.pt * 3.1) + s * 1.15;
      this.x += (want - this.x) * Math.min(1, dt * 11);
      this.on = Math.abs(this.x) < L.tol ? this.on + dt : Math.max(0, this.on - dt * 1.5);
      if (this.on >= L.set) { this.x = 0; this.hit('clunk'); this.go('tight'); }
    } else if (this.ph === 'tight') {
      if (this.jam) { if (g > .25 && s < -.35) { this.spin = -g; this.tq -= dt * 1.1; if (this.tq <= .45) { this.tq = .45; this.jam = false; this.pulled = false; this.hit('loose'); } } return; }
      const run = g > .2 && s > .35;
      if (run) { this.wrong = false; this.pulled = true; this.low = 0; this.spin = g; this.tq += dt * (.3 + .5 * Math.min(1, g * 1.2)); if (this.tq >= 1) { this.tq = 1; this.over(); } return; }
      this.wrong = g > .2 && s < -.35;
      if (!this.pulled) return;
      this.pulled = false;
      if (this.tq > this.z0 + L.zone) this.over();
      else if (this.tq >= this.z0) { const p = Math.abs(this.tq - this.z0 - L.zone / 2) < L.zone * .2; if (p) this.perfect++; this.good = p; this.hit(p ? 'perfect' : 'good'); this.w++; this.go(this.w >= this.wheels ? 'done' : 'next'); }
      else { this.low = 1; this.hit('low'); }
    } else if (this.ph === 'next') { if (this.pt >= .55) this.go('loosen'); }
  }
  over() { this.jam = true; this.pulled = false; this.jams++; this.hit('jam'); }
  /* what to do now: [words, steering -1 | 0 | 1, trigger 1 = pull, 0 = let go, -1 = push, null = nothing] */
  say() {
    if (this.stun > 0) return ['The gun slipped! Less gas.', 0, 0];
    switch (this.ph) {
      case 'wait': return ['Not straight in the box: the crew is on its way', 0, null];
      case 'up': return ['Car up!', 0, null];
      case 'loosen': return this.wrong ? ['Other way! Turn left.', -1, 1] : this.heat > 0 ? ['Too much gas!', -1, 1] : ['Turn left and pull. Stay in the green.', -1, 1];
      case 'pull': return ['Push the trigger forward: wheel off', 0, -1];
      case 'swap': return ['New wheel!', 0, null];
      case 'place': return ['Steer the wheel onto the middle', this.x > .1 ? -1 : this.x < -.1 ? 1 : 0, 0];
      case 'tight': return this.jam ? ['Too tight! Turn left and pull.', -1, 1] : this.wrong ? ['Other way! Turn right.', 1, 1] : this.pulled && this.tq >= this.z0 ? ['Let go!', 1, 0] : [this.low ? 'Not tight yet. Pull again.' : 'Turn right and pull. Let go in the green.', 1, 1];
      case 'next': return [this.good ? 'Perfect! Next wheel.' : 'Good! Next wheel.', 0, null];
    }
    return ['GO!', 0, null];
  }
}

/* ---------- drawing ---------- */
const TY = { S: '#e8202a', M: '#f5b800', H: '#f4f4f1', W: '#2f7fe0' }, GREEN = '#25c265', RED = '#e8202a', TAU = Math.PI * 2;
function shade(hex, k) { const m = /^#(..)(..)(..)$/.exec(hex) || [0, '88', '88', '88'], f = v => clamp(Math.round(k < 0 ? parseInt(v, 16) * (1 + k) : parseInt(v, 16) + (255 - parseInt(v, 16)) * k), 0, 255); return `rgb(${f(m[1])},${f(m[2])},${f(m[3])})`; }
const disc = (c, x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const ring = (c, r, w, s, a = 0, b = TAU) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, a, b); c.stroke(); };
function hex(c, r, f, a) { c.save(); c.rotate(a); c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(Math.cos(i * TAU / 6) * r, Math.sin(i * TAU / 6) * r); c.closePath(); c.fillStyle = f; c.fill(); c.restore(); }
function drawWheel(c, ty, used, rot) {
  disc(c, 0, 0, 118, '#17181b'); ring(c, 113, 8, '#26282d'); ring(c, 96, used ? 5 : 9, used ? shade(ty, -.45) : ty);
  if (!used) { ring(c, 96, 11, '#17181b', -.32, .32); ring(c, 96, 11, '#17181b', Math.PI - .32, Math.PI + .32); }
  c.save(); c.rotate(rot); disc(c, 0, 0, 80, '#0c0d0f');
  for (let i = 0; i < 5; i++) { c.save(); c.rotate(i * TAU / 5); c.fillStyle = '#aeb4bd'; c.beginPath(); c.moveTo(-9, -14); c.lineTo(-19, -78); c.lineTo(-7, -79); c.lineTo(0, -34); c.lineTo(7, -79); c.lineTo(19, -78); c.lineTo(9, -14); c.closePath(); c.fill(); c.fillStyle = '#7b828d'; c.beginPath(); c.moveTo(9, -14); c.lineTo(19, -78); c.lineTo(13, -79); c.lineTo(3, -20); c.closePath(); c.fill(); c.restore(); }
  ring(c, 79, 6, '#c9ced6'); c.restore(); disc(c, 0, 0, 27, '#8d949f'); disc(c, 0, 0, 22, '#5d636d');
}
function drawHub(c) {
  disc(c, 0, 0, 84, '#0a0b0c'); disc(c, 0, 0, 74, '#7f858e'); disc(c, 0, 0, 66, '#969ca6');
  for (let i = 0; i < 18; i++) { const a = i * TAU / 18; disc(c, Math.cos(a) * (i % 2 ? 57 : 47), Math.sin(a) * (i % 2 ? 57 : 47), 3.2, '#3b3f46'); }
  c.fillStyle = RED; c.beginPath(); c.arc(0, 0, 80, -.95, -.05); c.arc(0, 0, 50, -.05, -.95, true); c.closePath(); c.fill();
  disc(c, 0, 0, 30, '#5b616b'); for (let i = 0; i < 5; i++) disc(c, Math.cos(i * TAU / 5 - 1.57) * 20, Math.sin(i * TAU / 5 - 1.57) * 20, 4, '#c9ced6'); disc(c, 0, 0, 10, '#d9dde3'); disc(c, 0, 0, 5, '#7f858e');
}
function drawGun(c, spin, turn) {      // the gun points at the nut at 0,0 and comes from the lower right
  c.save(); c.rotate(.6 + (spin ? (Math.random() - .5) * .03 : 0));
  c.fillStyle = '#c9ced6'; c.fillRect(8, -11, 44, 22); c.fillStyle = '#8d949f'; c.fillRect(8, 3, 44, 8);
  c.fillStyle = '#2a2d33'; c.beginPath(); c.roundRect(48, -28, 34, 56, 8); c.fill();
  c.fillStyle = '#f5b800'; c.beginPath(); c.roundRect(78, -34, 118, 68, 16); c.fill(); c.fillStyle = '#c99300'; c.beginPath(); c.roundRect(78, 12, 118, 22, [0, 0, 16, 16]); c.fill();
  c.fillStyle = '#17181b'; for (let i = 0; i < 4; i++) c.fillRect(150 + i * 10, -22, 5, 30);
  c.fillStyle = '#2a2d33'; c.beginPath(); c.roundRect(116, 28, 40, 96, 12); c.fill(); c.fillStyle = RED; c.beginPath(); c.roundRect(100, 40, 16, 32, 6); c.fill();
  c.strokeStyle = '#17181b'; c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.moveTo(136, 124); c.bezierCurveTo(136, 190, 230, 150, 330, 240); c.stroke();
  for (let i = 0; i < 4; i++) { c.fillStyle = '#e9e6df'; c.beginPath(); c.roundRect(110, 74 + i * 13, 50, 12, 6); c.fill(); }
  c.restore(); hex(c, 17, '#e9ecf0', turn);
}
const A0 = Math.PI * .8, A1 = Math.PI * 2.2, ang = v => A0 + (A1 - A0) * clamp(v, 0, 1);
function gauge(c, val, z0, z1, over) {
  const R = 146; c.lineCap = 'butt'; ring(c, R, 20, '#000a', A0 - .03, A1 + .03); ring(c, R, 14, '#4a4e57', A0, A1); ring(c, R, 14, '#a3252b', ang(z1), A1); ring(c, R, 18, GREEN, ang(z0), ang(z1));
  const a = ang(val); c.save(); c.rotate(a); c.fillStyle = over ? RED : '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(R - 15, 0); c.lineTo(R + 16, -10); c.lineTo(R + 16, 10); c.closePath(); c.fill(); c.stroke(); c.restore();
}
function curl(c, dir, t) {      // which way the nut has to turn
  c.save(); c.globalAlpha = .75 + .25 * Math.sin(t * 7); c.scale(dir, 1); c.rotate(-2.5); ring(c, 48, 9, '#fff', 0, 1.7); c.rotate(1.7); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(48 - 15, -2); c.lineTo(48 + 15, -2); c.lineTo(48, 20); c.closePath(); c.fill(); c.restore();
}
function drawSide(c, col, front, ph) {     // the side of the car around the wheel at 0,0
  c.fillStyle = '#0a0b0d'; c.beginPath(); c.arc(0, 0, 136, 0, TAU); c.fill();
  c.save(); if (!front) c.scale(-1, 1); c.fillStyle = col; c.beginPath(); c.moveTo(-1600, 70); c.lineTo(-1600, -150); c.bezierCurveTo(-300, -176, -120, -186, 0, -182); c.bezierCurveTo(140, -180, 250, -150, 330, -92); c.bezierCurveTo(350, -60, 352, 20, 340, 70); c.lineTo(118, 70); c.arc(0, 0, 137, .54, Math.PI - .54, true); c.closePath(); c.fill(); c.clip();
  c.fillStyle = shade(col, .28); c.beginPath(); c.moveTo(-1600, -150); c.bezierCurveTo(-300, -176, -120, -186, 0, -182); c.bezierCurveTo(140, -180, 250, -150, 330, -92); c.bezierCurveTo(240, -130, 130, -160, 0, -163); c.bezierCurveTo(-120, -166, -300, -156, -1600, -130); c.fill();
  c.fillStyle = shade(col, -.32); c.fillRect(-1600, 34, 1960, 40); ring(c, 141, 9, shade(col, -.22));
  c.strokeStyle = shade(col, -.4); c.lineWidth = 3; c.beginPath(); c.moveTo(-205, -170); c.lineTo(-196, 34); c.stroke();
  c.fillStyle = front ? '#fff6d8' : '#ff5a50'; c.beginPath(); c.moveTo(250, -112); c.quadraticCurveTo(312, -96, 328, -62); c.lineTo(276, -72); c.closePath(); c.fill(); c.restore();
}
function render(cv, sim, P) {
  const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), W = Math.max(1, Math.round(r.width * d)), H = Math.max(1, Math.round(r.height * d)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const c = cv.getContext('2d'), k = Math.min(W / 420, H / 372), col = /^#[0-9a-f]{6}$/i.test(P.color) ? P.color : '#e53935', ty = TY[P.ty] || TY.M, t = sim.t;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#5a5f69'; c.fillRect(0, 0, W, H);
  c.setTransform(k, 0, 0, k, W / 2, H / 2 + 8 * k); const hw = W / 2 / k, hh = H / k;
  c.fillStyle = '#484c55'; c.fillRect(-hw, -hh, 2 * hw, hh - 40); for (let x = -Math.ceil(hw / 90) * 90; x < hw; x += 90) { c.fillStyle = '#3f434b'; c.fillRect(x, -hh, 4, hh - 40); }
  c.fillStyle = '#2b2d32'; c.fillRect(-hw, 104, 2 * hw, hh); c.fillStyle = '#f5b800'; c.fillRect(-hw, 150, 2 * hw, 9);
  const sl = sim.ph === 'next' ? clamp(sim.pt / .5, 0, 1) : 1, e = sl * sl * (3 - 2 * sl), lift = sim.ph === 'wait' ? 0 : sim.ph === 'up' ? Math.min(1, sim.pt / .3) : sim.ph === 'done' ? 1 - Math.min(1, sim.pt / .2) : 1;
  const one = (w, dx, live) => { c.save(); c.translate(dx, 10 - 10 * lift); const front = w % 2 === 0;
    c.fillStyle = '#0005'; c.beginPath(); c.ellipse(0, 122 + 10 * lift, 250, 13, 0, 0, TAU); c.fill(); drawSide(c, col, front, sim.ph);
    const ph = live ? sim.ph : 'fit', before = ph === 'wait' || ph === 'up' || ph === 'loosen';
    if (ph === 'pull') { const j = 3 * Math.sin(t * 30); c.save(); c.translate(j, 0); drawWheel(c, ty, true, .2); c.restore(); }
    else if (ph === 'swap') { drawHub(c); const u = sim.pt / .45; c.save(); if (u < .5) { c.translate(-u * 900, u * u * 260); c.rotate(-u * 5); drawWheel(c, ty, true, .2); } else { const v = (1 - u) * 2; c.translate(v * 420, v * 40); c.rotate(v * 3); drawWheel(c, ty, false, 0); } c.restore(); }
    else if (ph === 'place') { drawHub(c); c.save(); c.translate(sim.x * 105, -Math.abs(sim.x) * 10); c.rotate(sim.x * .5); c.globalAlpha = .9; drawWheel(c, ty, false, 0); c.restore(); }
    else drawWheel(c, ty, before, before ? .2 : 0);
    if (!live) { hex(c, 17, '#e9ecf0', 0); c.restore(); return; }
    if (sim.spin) sim.nut += sim.spin * .55;
    if (ph === 'loosen') { gauge(c, Math.max(0, sim.g), sim.mid - sim.L.band, sim.mid + sim.L.band, sim.heat > 0); c.save(); if (sim.stun > 0) c.translate(34, 30); c.scale(1 + sim.out * .35, 1 + sim.out * .35); drawGun(c, sim.spin, sim.nut); c.restore(); ring(c, 34, 7, '#0008'); ring(c, 34, 7, GREEN, -1.57, -1.57 + TAU * sim.out); if (!sim.spin && !sim.stun) curl(c, -1, t); }
    else if (ph === 'tight') { gauge(c, sim.tq, sim.z0, sim.z0 + sim.L.zone, sim.jam); drawGun(c, sim.spin, sim.nut); if (!sim.spin) curl(c, sim.jam ? -1 : 1, t); }
    else if (ph === 'place') { c.strokeStyle = '#fff'; c.setLineDash([12, 9]); c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 124, 0, TAU); c.stroke(); c.setLineDash([]); ring(c, 132, 10, GREEN, -1.57, -1.57 + TAU * Math.min(1, sim.on / sim.L.set)); }
    else if (ph === 'pull') { c.fillStyle = '#fff'; for (const q of [-1, 1]) { c.save(); c.scale(q, 1); c.translate(152 + 8 * Math.sin(t * 8), 0); c.beginPath(); c.moveTo(-8, -20); c.lineTo(20, 0); c.lineTo(-8, 20); c.closePath(); c.fill(); c.restore(); } }
    if (ph === 'done' || ph === 'up' || ph === 'wait') hex(c, 17, '#e9ecf0', 0);
    if ((sim.stun > 0 || sim.heat > 0) && P.sparks) { c.fillStyle = '#ffd76a'; for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, q = 24 + Math.random() * 56; c.fillRect(Math.cos(a) * q, Math.sin(a) * q, 5, 5); } }
    c.restore(); };
  const far = hw + 380; if (sim.ph === 'next') { one(sim.w - 1, -far * e, false); one(sim.w, far * (1 - e), true); } else one(Math.min(sim.w, sim.wheels - 1), 0, true);
}

/* ---------- screen ---------- */
const css = `
.tg{position:fixed;z-index:58;color:#f2f1ee;background:#121317;font-family:Saira,system-ui,sans-serif;display:flex;flex-direction:column;overflow:hidden}
.tg[hidden]{display:none}.tg.full{inset:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.tg.pit{left:50%;transform:translateX(-50%);bottom:12px;width:min(520px,calc(100vw - 24px));height:min(500px,62vh);border:3px solid #f5b800;border-radius:16px;box-shadow:0 14px 50px #000a}
.tg.pit[data-n="2"],.tg.pit[data-n="3"],.tg.pit[data-n="4"]{width:min(1100px,calc(100vw - 24px))}
.tg .tgbar{display:flex;align-items:center;gap:10px;padding:8px 12px;flex:none}.tg .tgbar b{flex:1;font:700 22px 'Saira Condensed',Saira,sans-serif}
.tg button{min-height:44px;border-radius:10px;border:1px solid #3a3e47;background:#262930;color:inherit;font:600 16px Saira,system-ui,sans-serif;padding:0 14px}
.tg button.go{background:#e8202a;border-color:#e8202a;color:#fff}.tg button[aria-pressed=true]{background:#f2f1ee;color:#121317}
.tg .tgs{flex:1;min-height:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px}
.tgp{display:flex;flex-direction:column;min-width:0;min-height:0;background:#1d1f25}
.tgh{display:flex;align-items:center;gap:8px;padding:6px 12px;flex:none;font:700 20px 'Saira Condensed',Saira,sans-serif;border-top:5px solid var(--c)}
.tgh span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tgh i{width:13px;height:13px;border-radius:50%;border:2px solid #f2f1ee}.tgh i.on{background:#25c265;border-color:#25c265}.tgh em{font-style:normal;font-size:26px;min-width:62px;text-align:right;font-variant-numeric:tabular-nums}
.tgc{flex:1;min-height:0;position:relative}.tgc canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tgt{flex:none;margin:0;padding:8px 12px;text-align:center;font:700 23px/1.15 'Saira Condensed',Saira,sans-serif;min-height:42px;display:grid;place-items:center}.tgt.tgbad{background:#e8202a}.tgt.tgok{background:#1a9c50}
.tgk{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 10px 10px}
.tgk>div{position:relative;height:46px;border-radius:12px;background:#30333b;overflow:hidden}.tg.touch .tgk>div{height:clamp(96px,20vh,160px);touch-action:none;user-select:none;-webkit-user-select:none}
.tgk>div::before{content:'';position:absolute;background:#5d6069}.tgk .st::before{left:50%;top:0;bottom:0;width:2px}.tgk .ga::before{left:34%;top:0;bottom:0;width:2px}.tg.touch .tgk .ga::before{left:0;right:0;top:66%;bottom:auto;width:auto;height:2px}
.tgk u{position:absolute;background:#f5b800;border-radius:8px;text-decoration:none}.tgk .st u{top:6px;bottom:6px;width:26px;margin-left:-13px}.tgk .ga u{top:6px;bottom:6px;width:26px;margin-left:-13px;left:calc(34% + var(--v,0)*60%)}.tg.touch .tgk .ga u{left:6px;right:6px;bottom:auto;width:auto;margin:-9px 0 0;height:18px;top:calc(66% - var(--v,0)*58%)}
.tgk small{position:absolute;inset:0;display:grid;place-items:center;font:600 15px Saira,system-ui,sans-serif;pointer-events:none;text-shadow:0 1px 3px #000}.tg.touch .tgk small{place-items:start center;padding-top:8px}.tgk .want{outline:3px solid #25c265;outline-offset:-3px}
.tgl{position:absolute;inset:0;overflow:auto;background:#121317d9;display:grid;place-content:safe center;gap:12px;padding:18px;text-align:center;justify-items:center;z-index:2}.tgl[hidden]{display:none}
.tgl h2{margin:0;font:700 34px/1.05 'Saira Condensed',Saira,sans-serif}.tgl p{margin:0;max-width:44ch}.tgl ol{margin:0;padding:0;list-style:none;display:grid;gap:8px;text-align:left}.tgl li{display:grid;grid-template-columns:104px 1fr;gap:10px;align-items:baseline}.tgl li b{font:700 20px 'Saira Condensed',Saira,sans-serif;color:#f5b800}
.tgl .rowb{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.tgl .big{font:700 64px/1 'Saira Condensed',Saira,sans-serif;font-variant-numeric:tabular-nums}
@media(max-height:480px){.tgl{gap:7px;padding:8px}.tgl h2{font-size:24px}.tgl ol{grid-template-columns:1fr 1fr;gap:4px 18px;font-size:14px}.tgl li{grid-template-columns:62px 1fr}.tgl li b{font-size:17px}.tgl .big{font-size:44px}.tg.touch .tgk>div{height:86px}.tgt{font-size:19px;min-height:32px;padding:4px 10px}.tgh{padding:2px 12px}}
@media(max-height:480px) and (min-width:600px){.tg.touch:not(.two) .tgk{position:absolute;left:0;right:0;bottom:0;pointer-events:none;grid-template-columns:minmax(0,190px) minmax(0,190px);justify-content:space-between;z-index:1}.tg.touch:not(.two) .tgk>div{height:150px;pointer-events:auto;opacity:.86}}`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
class Pane {
  constructor(P, o) {
    this.P = P; this.sim = new Sim(o); this.root = el('div', 'tgp', `<div class="tgh"><span></span>${'<i></i>'.repeat(this.sim.wheels)}<em></em></div><div class="tgc"><canvas></canvas></div><p class="tgt" role="status"></p><div class="tgk"><div class="st"><u></u><small></small></div><div class="ga"><u></u><small></small></div></div>`);
    this.root.style.setProperty('--c', /^#[0-9a-f]{6}$/i.test(P.color) ? P.color : '#e53935'); const q = s => this.root.querySelector(s);
    q('.tgh span').textContent = P.name; this.dots = this.root.querySelectorAll('.tgh i'); this.clock = q('em'); this.cv = q('canvas'); this.txt = q('.tgt'); this.st = q('.st'); this.ga = q('.ga'); P.sparks = !matchMedia('(prefers-reduced-motion:reduce)').matches;
  }
  draw(live) {
    const S = this.sim, [t, s, g] = S.say(); render(this.cv, S, this.P); this.dots.forEach((d, i) => d.classList.toggle('on', i < S.w)); this.clock.textContent = S.t.toFixed(1);
    const txt = live === false ? 'Get ready' : t; if (this.txt.textContent !== txt) this.txt.textContent = txt; this.txt.className = 'tgt' + (S.stun > 0 || S.jam || S.heat > 0 || S.wrong ? ' tgbad' : S.ph === 'done' || S.ph === 'next' || txt === 'Let go!' ? ' tgok' : '');
    this.st.firstChild.style.left = 50 + clamp(S.s, -1, 1) * 44 + '%'; this.ga.style.setProperty('--v', clamp(S.g, -.5, 1));
    this.st.lastChild.textContent = s < 0 ? '◀ Turn left' : s > 0 ? 'Turn right ▶' : 'Steering'; this.ga.lastChild.textContent = g === 1 ? 'Pull' : g === 0 ? 'Let go' : g === -1 ? 'Push forward' : 'Trigger';
    this.st.classList.toggle('want', !!s); this.ga.classList.toggle('want', g != null);
  }
}

/* ---------- controls and both ways to play ---------- */
window.TyreGame = H => {   // H: audio() → AudioContext or null, tone(name), noise(ac) → buffer, get(), save(best), level(), wheels()
  const feeds = {}, runs = new Map(); let box = null, prac = null, raf = 0, last = 0, letGo = new Set();
  const live = id => { const f = feeds[id]; return !!f && now() - f.at < FRESH_MS; };
  const inp = id => { const f = feeds[id]; return f ? [f.g / 100, f.s / 100] : [0, 0]; };
  const alive = r => { try { return live(r.id) && now() - r.t0 < MAX_MS && r.o.alive() && (r.held || now() - r.t0 < HELD_MS); } catch (e) { return false; } };
  const style = el('style'); style.textContent = css; document.head.append(style);
  /* the gun: one sound per player, made here (no files) */
  function gun(p, v) {
    try {
      if (!v || H.quiet()) { if (p.snd) { p.snd.g.gain.setTargetAtTime(0, p.snd.a.currentTime, .03); } return; }
      if (!p.snd) { const a = H.audio(); if (!a) return; const o = a.createOscillator(), n = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), ng = a.createGain(); o.type = 'sawtooth'; n.buffer = H.noise(a); n.loop = true; f.type = 'bandpass'; f.Q.value = 1.2; ng.gain.value = .5; g.gain.value = 0; o.connect(f); n.connect(ng).connect(f); f.connect(g).connect(a.destination); o.start(); n.start(); p.snd = { a, o, n, f, g }; }
      const { a, o, f, g } = p.snd, x = Math.abs(v); o.frequency.setTargetAtTime(90 + 170 * x, a.currentTime, .04); f.frequency.setTargetAtTime(500 + 1500 * x, a.currentTime, .04); g.gain.setTargetAtTime(.1 + .08 * x, a.currentTime, .02);
    } catch (e) {}
  }
  const mute = p => { if (p.snd) { try { p.snd.o.stop(); p.snd.n.stop(); } catch (e) {} p.snd = null; } };
  const events = p => { for (const e of p.sim.ev.splice(0)) H.tone(e); };
  const steps = (p, dt, g, s) => { for (let n = Math.max(1, Math.round(dt / .01)), i = 0; i < n; i++) p.sim.step(dt / n, g, s); gun(p, p.sim.ph === 'done' ? 0 : p.sim.spin); events(p); };
  function loop() {
    raf = 0; const t = now(), dt = Math.min(.1, (t - last) / 1000); last = t;
    for (const [id, r] of [...runs]) {
      if (!alive(r)) { finish(id, false); continue; }
      if (!r.held && !(r.held = feeds[id].held)) continue;
      if (r.p.sim.ph !== 'done') { steps(r.p, dt, ...inp(id)); if (r.p.sim.ph === 'done') { r.ok = true; r.endAt = t; const S = r.p.sim; try { r.o.done({ ok: true, ms: Math.round(S.t * 1000), slips: S.slips, jams: S.jams, perfect: S.perfect }); } catch (e) {} } }
      else { r.p.sim.pt += dt; if (t - r.endAt > 900) { finish(id, true); continue; } }
      r.p.draw();
    }
    if (prac) practice(t, dt);
    if (runs.size || prac) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) { last = now(); raf = requestAnimationFrame(loop); } };
  function finish(id, ok) { const r = runs.get(id); if (!r) return; runs.delete(id); mute(r.p); r.p.root.remove(); if (runs.size) box.dataset.n = runs.size; else { box.remove(); box = null; } if (!ok && !r.ok) try { r.o.done({ ok: false }); } catch (e) {} }

  /* ---- practice ---- */
  const keys = new Set(), ka = [[0, 0], [0, 0]], KEY = [['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], ['KeyA', 'KeyD', 'KeyW', 'KeyS']];
  const onKey = e => {
    if (!prac) return; const dn = e.type === 'keydown'; if (KEY.some(k => k.includes(e.code))) { e.preventDefault(); if (dn) keys.add(e.code); else keys.delete(e.code); e.stopPropagation(); return; }
    if (!dn) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); T.close(); } else if ((e.key === ' ' || e.key === 'Enter') && prac.st !== 'play' && e.target.tagName !== 'BUTTON') { e.preventDefault(); begin(); }
  };
  const ramp = (v, to, dt) => { const q = Math.abs(to) > Math.abs(v) ? 1.7 : 9; return v + clamp(to - v, -q * dt, q * dt); };
  function local(i, dt) {
    const k = KEY[i], a = ka[i], on = c => keys.has(c) ? 1 : 0; a[1] = ramp(a[1], on(k[1]) - on(k[0]), dt * 3); a[0] = ramp(a[0], on(k[2]) ? 1 : on(k[3]) ? -1 : 0, dt); const p = prac.pad[i] || [0, 0]; return [p[0] || a[0], p[1] || a[1]];
  }
  const ctls = () => Object.keys(feeds).filter(live).slice(0, 4);
  function pads(p, i) {      // the two bars under the picture work as thumb controls
    const bar = (e, f) => { let id = null; const mv = ev => { if (ev.pointerId !== id) return; const r = e.getBoundingClientRect(); f((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); }, up = ev => { if (ev.pointerId === id) { id = null; f(null); } };
      e.addEventListener('pointerdown', ev => { if (id != null) return; id = ev.pointerId; try { e.setPointerCapture(id); } catch (x) {} mv(ev); }); e.addEventListener('pointermove', mv); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); };
    const v = prac.pad[i] = [0, 0]; bar(p.st, x => { v[1] = x == null ? 0 : clamp((x - .5) / .38, -1, 1); }); bar(p.ga, (x, y) => { v[0] = x == null ? 0 : y < .66 ? clamp((.66 - y) / .58, 0, 1) : clamp((.66 - y) / .2, -1, 0); });
  }
  function lobby(res) {
    const P = prac, C = ctls(), lv = H.level(), wh = H.wheels(), touch = matchMedia('(pointer:coarse)').matches, held = C.every(id => feeds[id].held); P.st = res ? 'end' : 'lobby'; P.src = C.join(); P.heldKey = held; P.armed = false; P.res = res; const L = P.over; L.hidden = false;
    const bk = lv + '-' + wh, best = H.best()[bk], seg = (n, list, cur) => `<div class="rowb">${list.map(([v, t]) => `<button type="button" data-${n}="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
    L.innerHTML = (res ? `<h2></h2><div class="big">${res.t.toFixed(1)} s</div><p></p>` : `<h2>Tyre change</h2><ol><li><b>Loosen</b><span>Turn left and pull the trigger. Keep the needle in the green.</span></li><li><b>Pull off</b><span>Push the trigger forward.</span></li><li><b>Put on</b><span>Steer the new wheel onto the middle.</span></li><li><b>Tighten</b><span>Turn right and pull. Let go in the green.</span></li></ol>`)
      + seg('wh', [[1, '1 wheel'], [2, '2 wheels'], [4, '4 wheels']], wh) + seg('lv', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']], lv) + (!C.length && !touch ? seg('np', [[1, '1 player'], [2, '2 players']], P.np) : '')
      + `<button type="button" class="go" data-start style="min-width:200px;min-height:54px;font-size:20px"${C.length && !held ? ' disabled' : ''}>${res ? 'Again' : 'Start'}</button><p class="how"></p>`;
    L.querySelector('.how').textContent = C.length ? held ? `${C.map(id => feeds[id].name).join(' and ')}: pull the trigger to start. The car stands still.` : 'Waiting until the Race Box holds the car still. If this stays, the box needs its new program.' : touch ? 'Left thumb steers, right thumb is the trigger.' : P.np === 2 ? 'Player 1: arrow keys. Player 2: W A S D. Up is the trigger, down pushes it forward.' : 'Arrow keys: left and right steer, up is the trigger, down pushes it forward.';
    if (res) { L.querySelector('h2').textContent = res.head; const m = [res.perfect && `${res.perfect} perfect`, res.slips && `gun slipped ${res.slips}×`, res.jams && `too tight ${res.jams}×`].filter(Boolean); L.querySelector('.big + p').textContent = (m.length ? m.join(', ') + '. ' : '') + (res.rec ? 'New best time!' : best ? `Best: ${best.toFixed(1)} s.` : ''); }
  }
  function begin() {
    const P = prac, C = ctls(); if (!P || P.st === 'play' || P.st === 'count' || C.some(id => !feeds[id].held)) return; H.audio();
    const o = { level: H.level(), wheels: H.wheels() }, who = C.length ? C.map(id => ({ id, name: feeds[id].name, color: feeds[id].color })) : P.np === 2 ? [{ name: 'Player 1', color: '#e53935' }, { name: 'Player 2', color: '#1e88e5' }] : [{ name: 'Your car', color: '#e53935' }];
    for (const p of P.ps) mute(p); P.ps = who.map(w => new Pane({ ...w, ty: 'SMH'[Math.floor(Math.random() * 3)] }, o)); P.pad = []; P.grid.replaceChildren(...P.ps.map(p => p.root)); if (!C.length) P.ps.forEach(pads);
    P.root.classList.toggle('touch', !C.length && matchMedia('(pointer:coarse)').matches); P.root.classList.toggle('two', who.length > 1); P.over.hidden = true; P.st = 'count'; P.at = now(); P.beeps = 0; P.level = o.level; P.wheels = o.wheels; if (document.activeElement) document.activeElement.blur();
  }
  function practice(t, dt) {
    const P = prac, C = ctls();
    if (P.st === 'lobby' || P.st === 'end') {
      if (C.join() !== P.src || C.every(id => feeds[id].held) !== P.heldKey) lobby(P.res);
      const g = C.map(id => inp(id)[0]); if (g.every(v => Math.abs(v) < .15)) P.armed = true; if (P.armed && g.some(v => v > .5)) begin(); for (const p of P.ps) p.draw(); return;
    }
    if (P.ps.some(p => p.P.id && (!live(p.P.id) || !feeds[p.P.id].held))) { P.ps.forEach(mute); P.ps = []; P.grid.replaceChildren(); lobby(); return; }
    if (P.st === 'count') { const n = Math.floor((t - P.at) / 600); if (n >= P.beeps && P.beeps < 2) { P.beeps++; H.tone('tick'); } for (const p of P.ps) p.draw(false); if (t - P.at < 1200) return; P.st = 'play'; H.tone('go'); }
    P.ps.forEach((p, i) => { const v = p.P.id ? inp(p.P.id) : local(i, dt); if (p.sim.ph !== 'done') steps(p, dt, ...v); else p.sim.pt += dt; p.draw(); });
    if (P.ps.every(p => p.sim.ph === 'done' && p.sim.pt > .8)) {
      const p = [...P.ps].sort((a, b) => a.sim.t - b.sim.t)[0], S = p.sim, k = P.level + '-' + P.wheels, b = H.best(), rec = !b[k] || S.t < b[k]; if (rec) { b[k] = Math.round(S.t * 100) / 100; H.saveBest(b); }
      lobby({ t: S.t, slips: S.slips, jams: S.jams, perfect: S.perfect, rec, head: P.ps.length > 1 ? `${p.P.name} wins` : 'Go go go!' });
    }
  }

  const T = {
    /* id = the car's number, gas and steer -100..100 (right = +), m = {name, color, app: the car's name in the race, held: the car can't move now} */
    feed(id, gas, steer, m) { m = m || {}; id = String(id).slice(0, 8); feeds[id] = { at: now(), g: clamp(num(gas), -100, 100), s: clamp(num(steer), -100, 100), name: String(m.name || 'Car ' + id).slice(0, 24), color: String(m.color || ''), app: String(m.app || ''), held: m.held === true }; if (letGo.has(id) && Math.abs(feeds[id].g) < 8) letGo.delete(id); },
    /* does this car have to stand still? */
    holds(id) { id = String(id); if (!live(id)) { letGo.delete(id); return false; } if (prac || letGo.has(id)) return true; const r = runs.get(id); return !!r && !r.ok && alive(r); },
    /* the controller that drives this car of the race, if any */
    who(name) { return Object.keys(feeds).find(id => live(id) && feeds[id].app === name) || null; },
    run(id, o) {
      if (!live(id) || prac) return false; finish(id, false); const p = new Pane({ name: o.name, color: o.color, ty: o.ty }, { level: H.level(), wheels: H.wheels(), wait: o.wait });
      if (!box) { box = el('div', 'tg pit', '<div class="tgs"></div>'); box.setAttribute('aria-label', 'Tyre change'); document.body.append(box); }
      box.firstChild.append(p.root); runs.set(id, { id, o, p, t0: now(), held: feeds[id].held }); box.dataset.n = runs.size; kick(); return true;
    },
    stop(id) { finish(id, false); },
    get isOpen() { return !!prac; },
    open() {
      if (prac || runs.size) return; H.audio(); const root = el('div', 'tg full', '<div class="tgbar"><b>Tyre change</b><button type="button" data-x>Close</button></div><div class="tgs" style="position:relative"></div><div class="tgl"></div>'); root.id = 'tyreGame';
      document.body.append(root); prac = { root, grid: root.children[1], over: root.children[2], ps: [], pad: [], np: 1, st: 'lobby' }; keys.clear();
      root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if ('x' in d) return T.close(); if ('start' in d) return begin(); if (d.wh) H.set('wheels', +d.wh); if (d.lv) H.set('level', +d.lv); if (d.np) prac.np = +d.np; lobby(); });
      addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
      const p = new Pane({ name: 'Your car', color: '#e53935', ty: 'S' }, { level: 1, wheels: H.wheels() }); prac.ps = [p]; prac.grid.append(p.root); lobby(); kick();
    },
    /* closing: a car that still gets gas stays put until its trigger is let go */
    close() { if (!prac) return; for (const id of ctls()) if (Math.abs(feeds[id].g) >= 8) letGo.add(id); prac.ps.forEach(mute); prac.root.remove(); prac = null; removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); },
    Sim
  };
  return T;
};
})();
