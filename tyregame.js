/* Pit stop mini game: the car's own controller is the pit crew.
   A stop goes: the car drives in, wait for the timer, pump it up with the trigger, wait out a penalty if there is
   one, choose tyres (steer, pull), change the wheels, car down, wait for green, pull. The wheels have one big nut in the middle: steer the gun onto it and pull the
   trigger to undo it, the wheel comes off, steer the new wheel onto the middle, push the trigger (reverse) to put it on
   and tighten it, and let go in the green.
   Used by the pit lane (T.run) and by the practice screen (T.open). The controls come from T.feed (a car controller,
   passed on by a program around this app), or from the keyboard or the screen in practice.
   T.holds(id) says that this car has to stand still. It always ends by itself: see alive() and MAX_MS. */
(() => {
'use strict';
const FRESH_MS = 1500, MAX_MS = 58000, GO_MS = 3000, HELD_MS = 1500;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = v => Number.isFinite(+v) ? +v : 0, now = () => performance.now();
/* easy, normal, hard: room around the middle, how far the gun walks while it runs, how much the new wheel swings, green torque zone */
const LEVELS = [{ tol: .2, walk: .14, swing: .08, zone: .22 }, { tol: .15, walk: .24, swing: .14, zone: .15 }, { tol: .1, walk: .3, swing: .2, zone: .09 }];
const DRIVE = .9, EARLY = .8;       // seconds: the car driving in, and what pumping too early costs
const PRESS = .2, REST = .12;      // the trigger counts as pressed, and as let go

/* ---------- the rules, without any drawing. step(dt in s, gas -1..1, steer -1..1, right = +) ---------- */
class Sim {
  constructor(o) {
    this.L = LEVELS[o.level] || LEVELS[1]; this.wheels = clamp(Math.round(num(o.wheels)) || 2, 1, 4); this.rnd = o.rnd || Math.random;
    this.picks = Math.max(0, Math.round(num(o.picks))); this.pick = Math.max(0, this.picks - 1 >> 1); this.h = this.hs = this.pk = 0; this.early = 0; this.react = 0; this.w = 0; this.t = 0; this.wait = Math.max(0, num(o.wait)); this.pen = Math.max(0, num(o.pen)); this.why = String(o.why || ''); this.ev = []; this.slips = 0; this.jams = 0; this.perfect = 0; this.g = 0; this.s = 0; this.spin = 0; this.nut = 0; this.side = this.rnd() < .5 ? -1 : 1; this.fresh(); this.lead = 1 + this.wait; this.go('in');
  }
  go(ph) { this.ph = ph; this.pt = 0; if (ph === 'undo' || ph === 'place') this.aim(); if (ph === 'in' || ph === 'jack' || ph === 'pick' || ph === 'lights') { this.armed = this.miss = this.wrong = false; this.red = .7 + this.rnd() * 1.6; } }
  picking() { this.go(this.picks > 1 ? 'pick' : 'undo'); }
  fresh() { this.out = 0; this.tq = 0; this.jam = this.low = this.pulled = this.back = false; this.x = this.v = this.c = 0; this.z0 = .6 + this.rnd() * (.34 - this.L.zone); }
  /* the middle is always somewhere else than with the wheel straight, on the other side each time, so it never goes by itself */
  aim() { this.side = -this.side; this.c0 = this.side * (.38 + this.rnd() * .32); this.f = this.rnd() * 6.28; this.run = 0; this.miss = false; this.armed = false; this.wrong = false; this.inMid = 0; }
  hit(e) { this.ev.push(e); }
  get mid() { return Math.abs(this.x) < this.L.tol * (this.spin ? 1.7 : 1); }
  start() { if (this.pt < .1) { this.x = clamp(this.s * 1.15 - this.c, -1.3, 1.3); this.v = 0; this.armed = false; } }
  get free() { return this.ph === 'go' || this.ph === 'done'; }      // the light is green: the car may leave
  /* gun or wheel follows the steering like something with weight */
  move(dt, w) { const a = (this.s * 1.15 - this.c - this.x) * w * w - 1.7 * w * this.v; this.v += a * dt; this.x += this.v * dt; }
  step(dt, g, s) {
    this.t += dt; this.pt += dt; this.g = g; this.s = s; const L = this.L, was = this.spin; this.spin = 0;
    if (this.ph === 'place' ? g > -REST : g < REST) {      // let go, or already the other way
      this.armed = true; this.miss = false; this.pk = 0;
    }
    if (this.ph === 'in' || this.ph === 'set') {      // the car drives in, then the timer: 1 second, more after a crooked stop, and more for pumping too early
      if (this.armed && g > PRESS) { this.armed = false; this.miss = true; if (++this.early <= 3) this.lead += EARLY; this.hit('early'); }
      if (this.ph === 'in') { if (this.pt >= DRIVE) { this.hit('stop'); this.go('set'); } } else if (this.pt >= this.lead) { this.hit('ready'); this.go('jack'); } return;
    }
    if (this.ph === 'jack') {      // every pull lifts as far as the trigger goes: three full pulls, or more small ones
      this.wrong = g < -PRESS; if (this.armed && g > this.pk) { if (this.pk < .5 && g >= .5) this.hit('pump'); this.h = Math.min(1, this.h + (g - this.pk) * .36); this.pk = g; }
      this.hs += (this.h - this.hs) * Math.min(1, dt * 14); if (this.h >= 1 && this.hs > .97) { this.hs = 1; if (this.pen > 0) this.go('pen'); else this.picking(); } return;
    }
    if (this.ph === 'pen') {      // a time penalty: the car is up and nobody may touch it until the time is over
      const left = this.pen - this.pt; if (left <= 0) { this.hit('served'); this.picking(); } else if (Math.ceil(left) !== Math.ceil(left + dt)) this.hit('tick'); return;
    }
    if (this.ph === 'pick') {      // the steering points at a tyre; a little extra room around the chosen one, so it doesn't flicker
      const n = this.picks, q = (clamp(s * 1.25, -1, 1) + 1) / 2 * n; if (q < this.pick - .12 || q > this.pick + 1.12) { this.pick = clamp(Math.floor(q), 0, n - 1); this.hit('tick'); }
      if (this.armed && this.pt > .4 && g > PRESS) { this.hit('pick'); this.go('undo'); } return;
    }
    if (this.ph === 'drop') { const u = clamp((this.pt - .3) / .25, 0, 1), was2 = this.hs; this.hs = 1 - u * u; if (was2 > 0 && !this.hs) this.hit('down'); if (this.pt >= .8) this.go('lights'); return; }
    if (this.ph === 'lights') {
      if (this.armed && g > PRESS) { this.early++; this.go('lights'); this.miss = true; this.hit('early'); }
      else if (this.armed && this.pt >= this.red) { this.go('go'); this.hit('green'); } return;
    }
    if (this.ph === 'go') { if (g > PRESS) { this.react = this.pt; this.go('done'); } return; }
    g = -g;      // the nut: from here + is tighter, and that is pushing the trigger
    if (this.ph === 'undo') {
      this.c = this.c0 + L.walk * Math.min(1, this.run * 2) * Math.sin(this.f + this.run * 3.2); this.start(); this.move(dt, 22);
      this.wrong = g > PRESS; const press = g < -PRESS && this.armed; this.spin = was;
      if (press && this.mid) { this.run += dt; this.spin = g; this.out += dt * (.35 + .65 * Math.min(1, -g * 1.3)) / 1.15; if (this.out >= 1) { this.out = 1; this.hit('off'); this.go('swap'); } return; }
      this.spin = 0; if (press) { this.armed = false; this.miss = true; this.slips++; this.hit('slip'); }
    } else if (this.ph === 'swap') { this.x += (0 - this.x) * Math.min(1, dt * 8); this.v = 0; if (this.pt >= .9) this.go('place'); }
    else if (this.ph === 'place') {
      this.c = this.c0 + L.swing * Math.sin(this.f + this.pt * 2.6); this.start(); this.move(dt, 14);
      this.wrong = g < -PRESS; if (g < PRESS || !this.armed) return;
      if (this.mid) { this.x = this.v = 0; this.hit('clunk'); this.go('tight'); this.pulled = true; } else { this.armed = false; this.miss = true; this.slips++; this.v = this.x < 0 ? -3 : 3; this.hit('slip'); }
    } else if (this.ph === 'tight') {
      /* push = tighter, pull = back; letting go in the green is good from either side */
      if (g > PRESS) { this.low = false; this.pulled = true; this.spin = g; this.tq = Math.min(1, this.tq + dt * (.3 + .45 * Math.min(1, g * 1.2))); if (this.tq >= 1) this.over(); return; }
      if (g < -PRESS && this.tq > 0) { this.pulled = true; this.spin = g; this.tq = Math.max(0, this.tq - dt * .4); if (this.tq < this.z0) this.jam = false; return; }
      if (!this.pulled) return;
      this.pulled = false;
      if (this.tq > this.z0 + L.zone) this.over();
      else if (this.tq >= this.z0) { const p = !this.back && Math.abs(this.tq - this.z0 - L.zone / 2) < L.zone * .2; if (p) this.perfect++; this.good = p; this.hit(p ? 'perfect' : 'good'); this.w++; this.go(this.w >= this.wheels ? 'drop' : 'next'); }
      else { this.low = true; this.hit('low'); }
    } else if (this.ph === 'next') { if (this.pt >= .6) { this.fresh(); this.go('undo'); } }
  }
  over() { if (this.jam) return; this.jam = this.back = true; this.jams++; this.hit('jam'); }
  /* what to do now: [words, steering -1 | 0 | 1, trigger 1 = pull, 0 = let go, -1 = push, null = nothing] */
  say() {
    const st = this.mid ? 0 : this.x > 0 ? -1 : 1;
    switch (this.ph) {
      case 'in': case 'set': return this.miss ? ['Too early! Let go, you lose time', 0, 0] : this.ph === 'in' ? ['Here comes the car!', 0, 0] : this.wait > .2 && this.pt < this.wait ? ['Not straight in the box: wait longer', 0, 0] : ['Wait for the timer...', 0, 0];
      case 'jack': return this.wrong ? ['Pull it, don\'t push', 0, 1] : !this.armed ? ['Let go of the trigger', 0, 0] : this.h >= 1 ? ['Car up!', 0, null] : this.pk < .85 ? ['Lift the car: pull all the way', 0, 1] : ['Let go, then pull again', 0, 0];
      case 'pen': return [`Penalty${this.why ? ' (' + this.why + ')' : ''}: wait`, 0, 0];
      case 'pick': return this.armed ? ['Steer to choose, pull to take it', 0, 1] : ['Let go of the trigger', 0, 0];
      case 'drop': return [this.good ? 'Perfect! Car down.' : 'Good! Car down.', 0, null];
      case 'lights': return this.miss ? ['Too early! Let go and wait again.', 0, 0] : this.armed ? ['Wait for green...', 0, 0] : ['Let go of the trigger', 0, 0];
      case 'go': return ['GO! Pull!', 0, 1];
      case 'undo': return this.miss ? ['It slipped! Let go of the trigger.', st, 0] : !this.armed && this.g > PRESS ? ['Let go of the trigger first', st, 0] : this.wrong ? ['Pull it, don\'t push', st, 1] : this.spin ? ['Undoing: keep it in the middle', st, 1] : this.mid ? ['Now pull!', 0, 1] : ['Steer the gun to the middle', st, 0];
      case 'swap': return this.pt < .45 ? ['Wheel off!', 0, null] : ['New wheel!', 0, null];
      case 'place': return this.miss ? ['Missed! Let go of the trigger.', st, 0] : !this.armed && this.g < -PRESS ? ['Let go of the trigger first', st, 0] : this.wrong ? ['Push it, don\'t pull', st, -1] : this.mid ? ['Now push!', 0, -1] : ['Steer the wheel to the middle', st, 0];
      case 'tight': return this.pulled && this.tq >= this.z0 && this.tq <= this.z0 + this.L.zone ? ['Let go!', 0, 0] : this.tq > this.z0 + this.L.zone ? ['Too tight! Pull back to the green.', 0, 1] : this.pulled ? ['Hold... let go in the green', 0, -1] : ['Not tight yet: push', 0, -1];
      case 'next': return [this.good ? 'Perfect! Next wheel.' : 'Good! Next wheel.', 0, null];
    }
    return [this.react ? `GO! Reaction ${this.react.toFixed(2)} s` : 'GO!', 0, null];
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
function bigNut(c, a, k = 1) { c.save(); c.scale(k, k); disc(c, 0, 0, 31, '#17181b'); hex(c, 28, RED, a); hex(c, 21, '#ff6a60', a); disc(c, 0, 0, 11, '#17181b'); c.restore(); }
function drawGun(c) {      // the gun points at 0,0 and comes from the lower right
  c.save(); c.rotate(.6);
  c.fillStyle = '#c9ced6'; c.fillRect(14, -17, 42, 34); c.fillStyle = '#8d949f'; c.fillRect(14, 5, 42, 12);
  c.fillStyle = '#2a2d33'; c.beginPath(); c.roundRect(52, -30, 32, 60, 8); c.fill();
  c.fillStyle = '#f5b800'; c.beginPath(); c.roundRect(80, -36, 120, 72, 17); c.fill(); c.fillStyle = '#c99300'; c.beginPath(); c.roundRect(80, 13, 120, 23, [0, 0, 17, 17]); c.fill(); c.fillStyle = '#ffd965'; c.beginPath(); c.roundRect(90, -30, 96, 8, 4); c.fill();
  c.fillStyle = '#17181b'; for (let i = 0; i < 4; i++) c.fillRect(152 + i * 10, -14, 5, 24);
  c.fillStyle = '#2a2d33'; c.beginPath(); c.roundRect(118, 30, 40, 96, 12); c.fill(); c.fillStyle = RED; c.beginPath(); c.roundRect(102, 42, 16, 32, 6); c.fill();
  c.strokeStyle = '#17181b'; c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.moveTo(138, 126); c.bezierCurveTo(138, 190, 230, 150, 330, 240); c.stroke();
  for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#dedad1' : '#efece5'; c.beginPath(); c.roundRect(112, 76 + i * 13, 50, 13, 6); c.fill(); }
  c.restore();
}
const A0 = Math.PI * .8, A1 = Math.PI * 2.2, ang = v => A0 + (A1 - A0) * clamp(v, 0, 1);
function gauge(c, val, z0, z1, over) {
  const R = 146; c.lineCap = 'butt'; ring(c, R, 20, '#000a', A0 - .03, A1 + .03); ring(c, R, 14, '#4a4e57', A0, A1); ring(c, R, 14, '#a3252b', ang(z1), A1); ring(c, R, 7, '#fff', A0, ang(val)); ring(c, R, 18, GREEN, ang(z0), ang(z1));
  const a = ang(val); c.save(); c.rotate(a); c.fillStyle = over ? RED : '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(R - 15, 0); c.lineTo(R + 16, -10); c.lineTo(R + 16, 10); c.closePath(); c.fill(); c.stroke(); c.restore();
}
function drawSide(c, col, front) {     // the side of the car around the wheel at 0,0
  c.fillStyle = '#0a0b0d'; c.beginPath(); c.arc(0, 0, 136, 0, TAU); c.fill();
  c.save(); if (!front) c.scale(-1, 1); c.fillStyle = col; c.beginPath(); c.moveTo(-1600, 70); c.lineTo(-1600, -150); c.bezierCurveTo(-300, -176, -120, -186, 0, -182); c.bezierCurveTo(140, -180, 250, -150, 330, -92); c.bezierCurveTo(350, -60, 352, 20, 340, 70); c.lineTo(118, 70); c.arc(0, 0, 137, .54, Math.PI - .54, true); c.closePath(); c.fill(); c.clip();
  c.fillStyle = shade(col, .28); c.beginPath(); c.moveTo(-1600, -150); c.bezierCurveTo(-300, -176, -120, -186, 0, -182); c.bezierCurveTo(140, -180, 250, -150, 330, -92); c.bezierCurveTo(240, -130, 130, -160, 0, -163); c.bezierCurveTo(-120, -166, -300, -156, -1600, -130); c.fill();
  c.fillStyle = shade(col, -.32); c.fillRect(-1600, 34, 1960, 40); ring(c, 141, 9, shade(col, -.22));
  c.strokeStyle = shade(col, -.4); c.lineWidth = 3; c.beginPath(); c.moveTo(-205, -170); c.lineTo(-196, 34); c.stroke();
  c.fillStyle = front ? '#fff6d8' : '#ff5a50'; c.beginPath(); c.moveTo(250, -112); c.quadraticCurveTo(312, -96, 328, -62); c.lineTo(276, -72); c.closePath(); c.fill(); c.restore();
}
function drawJack(c, top, g) {      // the front jack and the person who works it: 0,0 is on the floor under the nose, the pad is at y = top
  const a = -1.05 + .8 * clamp(g, 0, 1), hx = 14 + Math.cos(a) * 118, hy = -20 + Math.sin(a) * 118, lean = clamp(g, 0, 1) * 12;      // hx, hy = the end of the handle, where the hands are
  const limb = (w, col, ...p) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); p.forEach(q => c.lineTo(...q)); c.stroke(); };
  limb(21, '#8f1218', [128, -98], [146, -52], [136, -8]); limb(21, '#c21a22', [128, -98], [112, -50], [118, -8]); limb(15, '#17181b', [112, -5], [102, -5]); limb(15, '#17181b', [134, -5], [124, -5]);
  limb(40, '#e8202a', [128, -104], [122 - lean, -156 + lean]); limb(7, '#f2f1ee', [109, -118], [146, -116]);
  disc(c, 114 - lean, -204 + lean, 26, '#f2f1ee'); c.fillStyle = '#17181b'; c.beginPath(); c.roundRect(86 - lean, -213 + lean, 30, 15, 6); c.fill(); c.fillStyle = RED; c.fillRect(110 - lean, -230 + lean, 9, 14);
  limb(10, '#c9ced6', [14, -20], [hx, hy]); limb(13, '#8d949f', [16, -18], [-6, top + 7]);
  limb(16, '#c21a22', [116 - lean, -166 + lean], [(116 - lean + hx) / 2 + 6, (-166 + lean + hy) / 2 + 16], [hx, hy]); disc(c, hx, hy, 10, '#17181b');
  c.fillStyle = '#5b616b'; c.beginPath(); c.roundRect(-30, -20, 60, 13, 5); c.fill(); disc(c, -20, -6, 7, '#17181b'); disc(c, 20, -6, 7, '#17181b'); c.fillStyle = '#c9ced6'; c.beginPath(); c.roundRect(-24, top, 36, 9, 3); c.fill();
}
function drawTimer(c, left, part, col) {      // counts down to the moment the crew may pump
  disc(c, 0, 0, 44, '#17181b'); ring(c, 36, 9, '#4a4e57'); ring(c, 36, 9, left > 0 ? col || '#f5b800' : GREEN, -1.57, -1.57 + TAU * (left > 0 ? part : 1));
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = "700 32px 'Saira Condensed',Saira,sans-serif"; c.fillText(left > 0 ? left.toFixed(1) : 'GO', 0, 2);
}
function drawLight(c, green) {
  c.fillStyle = '#17181b'; c.fillRect(-7, 60, 14, 130); c.beginPath(); c.roundRect(-46, -90, 92, 176, 18); c.fill(); c.strokeStyle = '#f2f1ee'; c.lineWidth = 3; c.stroke();
  disc(c, 0, -44, 34, green ? '#4a1518' : '#ff3b3f'); disc(c, 0, 40, 34, green ? '#2ee577' : '#123a22'); disc(c, -10, green ? 28 : -56, 8, '#fff9');
}
const ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function target(c, r, ok) { c.setLineDash(ok ? [] : [13, 10]); ring(c, r, ok ? 9 : 5, ok ? GREEN : '#fff'); c.setLineDash([]); }
function render(cv, sim, P) {
  const d = Math.min(1.5, devicePixelRatio || 1), W = Math.max(1, Math.round(cv.clientWidth * d)), H = Math.max(1, Math.round(cv.clientHeight * d)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const c = cv.getContext('2d', { alpha: false }), start = { in: 1, set: 1, jack: 1, pen: 1, pick: 1 }[sim.ph] || (sim.ph === 'undo' && !sim.w ? 1 - ease(sim.pt / .35) : 0),      // 1 = the wide picture with the whole front of the car
    k = Math.min(W / 420, H / 372) * (1 - .32 * start), col = /^#[0-9a-f]{6}$/i.test(P.color) ? P.color : '#e53935', ty = TY[P.ty] || TY.M, oty = TY[P.old] || ty, t = sim.t, hw = W / 2 / k, hh = H / k;
  const body = front => drawSide(c, col, front), old = () => drawWheel(c, oty, true, .2 + roll / 118), neu = () => drawWheel(c, ty, false, 0);
  c.setTransform(k, 0, 0, k, W / 2, H / 2 + 8 * k);
  c.fillStyle = '#5a5f69'; c.fillRect(-hw, -hh, 2 * hw, 2 * hh); c.fillStyle = '#484c55'; c.fillRect(-hw, -hh, 2 * hw, hh - 40); for (let x = -Math.ceil(hw / 90) * 90; x < hw; x += 90) { c.fillStyle = '#3f434b'; c.fillRect(x, -hh, 4, hh - 40); } c.fillStyle = '#2b2d32'; c.fillRect(-hw, 104, 2 * hw, hh); c.fillStyle = '#f5b800'; c.fillRect(-hw, 150, 2 * hw, 9);
  const ph0 = sim.ph, end = ph0 === 'lights' || ph0 === 'go' || ph0 === 'done', lift = ph0 === 'in' || ph0 === 'set' ? 0 : ph0 === 'jack' || ph0 === 'drop' ? sim.hs : end ? 0 : 1;
  /* the picture slides aside for the front jack at the start and for the light at the end */
  const cam = start ? -215 * start : ph0 === 'drop' ? -95 * ease(sim.pt / .5) : end ? -95 : 0, roll = ph0 === 'in' ? -1500 * (1 - Math.min(1, sim.pt / DRIVE)) ** 2 : 0, off = roll ? roll : ph0 === 'done' ? 1500 * sim.pt * sim.pt : 0;
  if (sim.spin) sim.nut += sim.spin * .5;
  const one = (w, dx, live) => { c.save(); c.translate(dx, 12 - 28 * lift);
    c.fillStyle = '#0005'; c.beginPath(); c.ellipse(0, 122 + 28 * lift, 250, 13, 0, 0, TAU); c.fill(); body(w % 2 === 0);
    const ph = live ? sim.ph : 'fit', X = sim.x * 118, sh = sim.spin && P.sparks ? Math.sin(t * 90) * 1.6 : 0;
    if (ph === 'in' || ph === 'set' || ph === 'jack' || ph === 'pen' || ph === 'pick') { old(); bigNut(c, 0); }
    else if (ph === 'undo') {
      old(); bigNut(c, sim.nut, 1 + sim.out * .25); target(c, 50, sim.mid && !sim.miss); if (sim.out > 0) ring(c, 50, 11, '#f5b800', -1.57, -1.57 + TAU * sim.out);
      const e = 1 - ease(sim.pt / .3); c.save(); c.translate(X + e * 260 + sh + (sim.miss ? 14 : 0), e * 200 + sh + (sim.miss ? 12 : 0)); drawGun(c); c.strokeStyle = '#17181b'; ring(c, 24, 9, '#c9ced6'); ring(c, 29, 2, '#17181b'); c.restore();
    } else if (ph === 'swap') {
      drawHub(c); const u = sim.pt / .9;
      if (u < .5) { const q = ease(u * 2); c.save(); c.translate(-q * 560, q * q * 60); c.rotate(-q * 5); old(); c.restore(); c.save(); c.translate(X + q * 330, q * 250); drawGun(c); bigNut(c, sim.nut, 1.25); c.restore(); }
      else { const q = 1 - ease(u * 2 - 1); c.save(); c.translate(q * 560, 0); c.rotate(q * 5); neu(); c.restore(); }
    } else if (ph === 'place') {
      drawHub(c); target(c, 126, sim.mid && !sim.miss); const e = ease(sim.pt / .25); c.save(); c.translate(X * e, 0); c.rotate(sim.x * .35 * e); c.globalAlpha = .93; neu(); c.restore(); c.globalAlpha = 1; c.save(); c.translate(X * e + (1 - e) * 260, (1 - e) * 200); drawGun(c); bigNut(c, 0, .9); c.restore();
    } else {
      neu(); if (ph === 'tight') gauge(c, sim.tq, sim.z0, sim.z0 + sim.L.zone, sim.tq > sim.z0 + sim.L.zone);
      bigNut(c, sim.nut); const out = ph === 'tight' ? 0 : end ? 1 : ease(sim.pt / .3); if (live && out < 1) { c.save(); c.translate(out * 330 + sh, out * 250 + sh); drawGun(c); ring(c, 24, 9, '#c9ced6'); c.restore(); }
    }
    if (live && P.sparks && (sim.miss && !end && sim.pt > .1 || sim.jam && sim.spin === 0)) { c.fillStyle = '#ffd76a'; for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, q = 30 + Math.random() * 60; c.fillRect(Math.cos(a) * q, Math.sin(a) * q, 5, 5); } }
    c.restore(); };
  const far = hw + 380; if (sim.ph === 'next') { const e = ease(sim.pt / .6); one(sim.w - 1, -far * e, false); one(sim.w, far * (1 - e), true); } else one(end ? 0 : Math.min(sim.w, sim.wheels - 1), cam + off, true);
  if (!end && (sim.w === 0 || ph0 === 'drop' && sim.wheels === 1)) {
    const hitIt = ph0 === 'set' && P.sparks ? Math.sin(sim.pt * 40) * 5 * Math.exp(-sim.pt * 7) : 0; c.save(); c.translate(cam + 304 + hitIt, 134); drawJack(c, -50 - 28 * lift, ph0 === 'jack' ? sim.g : 0); c.restore();
    if (ph0 === 'pen') { c.save(); c.translate(cam + 304, -150); c.scale(1.5, 1.5); drawTimer(c, Math.max(.01, sim.pen - sim.pt), clamp(1 - sim.pt / sim.pen, 0, 1), RED); c.restore(); }
    if (ph0 === 'set' || ph0 === 'jack' && !sim.h) { c.save(); c.translate(cam + 304, -168); drawTimer(c, ph0 === 'set' ? sim.lead - sim.pt : 0, clamp((sim.lead - sim.pt) / Math.max(1, sim.lead), 0, 1)); c.restore(); }
  }
  if (end) { c.save(); c.translate(130, -48); drawLight(c, ph0 !== 'lights'); c.restore(); }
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
.tgh span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tgh i{width:13px;height:13px;border-radius:50%;border:2px solid #f2f1ee}.tgh i.on{background:#25c265;border-color:#25c265}.tgh em{font-style:normal;font-size:26px;min-width:76px;text-align:right;font-variant-numeric:tabular-nums}
.tgc{flex:1;min-height:0;position:relative}.tgc canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tgc{container-type:size}.tgy{position:absolute;inset:0;background:#121317e0;display:flex;flex-direction:column;justify-content:center;gap:8px;padding:10px}.tgy[hidden]{display:none}
.tgy ol{list-style:none;margin:0;padding:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px}.tgy li{background:#262930;border:3px solid #3a3e47;border-radius:12px;padding:10px 6px;text-align:center;opacity:.88}.tgy li.sel{border-color:#25c265;opacity:1;background:#30343d}
.tgy li>i{display:block;width:44px;height:44px;margin:0 auto 6px;border-radius:50%;border:9px solid var(--t);background:#0c0d0f;box-shadow:0 0 0 5px #0c0d0f}.tgy b{display:block;font:700 23px/1.1 'Saira Condensed',Saira,sans-serif}
.tgy p{margin:7px 0 0;font:600 clamp(16px,2.1cqw,22px)/1.2 Saira,system-ui,sans-serif;text-align:left}.tgy p::before{font-weight:800;margin-right:5px}.tgy .pro{color:#6fe39d}.tgy .pro::before{content:'+'}.tgy .con{color:#ff9d98}.tgy .con::before{content:'\\2212'}
.tgy>div{display:none;min-height:92px}@container (max-width:479px){.tgy li p{display:none}.tgy>div{display:block}.tgy>div p{font-size:19px;text-align:center}}@container (max-height:250px){.tgy li>i{width:26px;height:26px;border-width:6px;margin-bottom:5px}.tgy li{padding:7px 6px}.tgy p{margin-top:3px;font-size:14px}.tgy>div{min-height:0}.tgy>div p{font-size:16px}}
.tgv{position:absolute;left:10px;right:10px;top:8px;display:flex;justify-content:space-between;gap:8px;pointer-events:none;font:700 clamp(26px,7cqw,46px)/1 'Saira Condensed',Saira,sans-serif;font-variant-numeric:tabular-nums}.tgv span{background:#121317d9;border-radius:10px;padding:6px 10px}.tgv small{display:block;font:600 13px/1.2 Saira,system-ui,sans-serif;color:#c9ccd3}.tgv .ok{background:#1a9c50}.tgv .ok small{color:#fff}.tgv .bad{background:#e8202a}.tgv .bad small{color:#fff}@container (max-height:180px){.tgv{font-size:22px;top:4px}.tgv span{padding:3px 8px}}
.tgt{flex:none;margin:0;padding:10px 12px;text-align:center;font:700 clamp(23px,3.4vmin,38px)/1.15 'Saira Condensed',Saira,sans-serif;min-height:42px;display:grid;place-items:center}.tgt.tgbad{background:#e8202a}.tgt.tgok{background:#1a9c50}
.tg:not(.touch) .tgk{display:none}.tgk{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 10px 10px}
.tgk>div{position:relative;height:46px;border-radius:12px;background:#30333b;overflow:hidden}.tg.touch .tgk>div{height:clamp(96px,20vh,160px);touch-action:none;user-select:none;-webkit-user-select:none}
.tgk>div::before{content:'';position:absolute;background:#5d6069}.tgk .st::before{left:50%;top:0;bottom:0;width:2px}.tgk .ga::before{left:34%;top:0;bottom:0;width:2px}.tg.touch .tgk .ga::before{left:0;right:0;top:66%;bottom:auto;width:auto;height:2px}
.tgk u{position:absolute;background:#f5b800;border-radius:8px;text-decoration:none}.tgk .st u{top:6px;bottom:6px;width:26px;margin-left:-13px}.tgk .ga u{top:6px;bottom:6px;width:26px;margin-left:-13px;left:calc(34% + var(--v,0)*60%)}.tg.touch .tgk .ga u{left:6px;right:6px;bottom:auto;width:auto;margin:-9px 0 0;height:18px;top:calc(66% - var(--v,0)*58%)}
.tgk small{position:absolute;inset:0;display:grid;place-items:center;font:600 15px Saira,system-ui,sans-serif;pointer-events:none;text-shadow:0 1px 3px #000}.tg.touch .tgk small{place-items:start center;padding-top:8px}.tgk .want{outline:3px solid #25c265;outline-offset:-3px}
.tgl{position:absolute;inset:0;overflow:auto;background:#121317d9;display:grid;place-content:safe center;gap:12px;padding:18px;text-align:center;justify-items:center;z-index:2}.tgl[hidden]{display:none}
.tgl h2{margin:0;font:700 34px/1.05 'Saira Condensed',Saira,sans-serif}.tgl p{margin:0;max-width:44ch}.tgl ol{margin:0;padding:0;list-style:none;display:grid;gap:8px;text-align:left}.tgl li{display:grid;grid-template-columns:104px 1fr;gap:10px;align-items:baseline}.tgl li b{font:700 20px 'Saira Condensed',Saira,sans-serif;color:#f5b800}
.tgl .rowb{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.tgl .big{font:700 64px/1 'Saira Condensed',Saira,sans-serif;font-variant-numeric:tabular-nums}
@media(max-height:480px){.tgl{gap:7px;padding:8px}.tgl h2{font-size:24px}.tgl ol{grid-template-columns:1fr 1fr;gap:4px 18px;font-size:14px}.tgl li{grid-template-columns:62px 1fr}.tgl li b{font-size:17px}.tgl .big{font-size:44px}.tg.touch .tgk>div{height:86px}.tgt{font-size:19px;min-height:32px;padding:4px 10px}.tgh{padding:2px 12px}}
@media(max-height:480px) and (min-width:600px){.tg.touch:not(.two) .tgk{position:absolute;left:0;right:0;bottom:0;pointer-events:none;grid-template-columns:minmax(0,190px) minmax(0,190px);justify-content:space-between;z-index:1}.tg.touch:not(.two) .tgk>div{height:150px;pointer-events:auto;opacity:.86}.tg.touch:not(.two) .tgy{justify-content:start;padding-top:4px}.tg.touch:not(.two) .tgy li p{display:none}.tg.touch:not(.two) .tgy>div{display:block}.tg.touch:not(.two) .tgy>div p{text-align:center;font-size:17px}}`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
/* the numbers of this moment: [what, value, 'ok' | 'bad' | ''], at most two */
function values(S) {
  const pc = v => Math.round(clamp(v, 0, 9.99) * 100), at = () => { const n = Math.round(Math.abs(S.x) * 100); return [n ? `${n} ${S.x < 0 ? 'left' : 'right'}` : 'middle', S.miss ? 'bad' : S.mid ? 'ok' : '']; };
  if (S.ph === 'jack') return [['Car lifted', pc(S.h) + '%', S.h >= 1 ? 'ok' : '']];
  if (S.ph === 'pen') return [['Penalty', Math.max(0, S.pen - S.pt).toFixed(1) + ' s', 'bad']];
  if (S.ph === 'undo') return [['Gun', ...at()], ['Nut loose', pc(S.out) + '%', '']];
  if (S.ph === 'place') return [['Wheel', ...at()]];
  if (S.ph === 'tight') return [['Tightness', pc(S.tq), S.tq > S.z0 + S.L.zone ? 'bad' : S.tq >= S.z0 ? 'ok' : ''], ['Green', `${pc(S.z0)} to ${pc(S.z0 + S.L.zone)}`, '']];
  return S.ph === 'done' ? [['Reaction', S.react.toFixed(2) + ' s', 'ok']] : [];
}
class Pane {
  constructor(P, o) {
    this.P = P; const Y = this.Y = o.tyres || []; this.sim = new Sim({ ...o, picks: Y.length }); this.root = el('div', 'tgp', `<div class="tgh"><span></span>${'<i></i>'.repeat(this.sim.wheels)}<em></em></div><div class="tgc"><canvas></canvas><div class="tgv"></div><div class="tgy" hidden><ol></ol><div></div></div></div><p class="tgt" role="status"></p><div class="tgk"><div class="st"><u></u><small></small></div><div class="ga"><u></u><small></small></div></div>`);
    this.root.style.setProperty('--c', /^#[0-9a-f]{6}$/i.test(P.color) ? P.color : '#e53935'); const q = s => this.root.querySelector(s);
    q('.tgh span').textContent = P.name; this.dots = this.root.querySelectorAll('.tgh i'); this.clock = q('em'); this.cv = q('canvas'); this.txt = q('.tgt'); this.val = q('.tgv'); this.ty = q('.tgy');
    const lines = (box, y) => { for (const k of ['pro', 'con']) for (const t of y[k]) { const e = el('p', k); e.textContent = t; box.append(e); } };
    this.cards = Y.map(y => { const e = el('li', '', '<i></i><b></b>'); e.style.setProperty('--t', TY[y.k]); e.children[1].textContent = y.name; lines(e, y); return e; }); this.ty.firstChild.append(...this.cards); this.about = i => { const d = this.ty.lastChild; d.replaceChildren(); lines(d, Y[i]); }; this.st = q('.st'); this.ga = q('.ga'); P.sparks = !matchMedia('(prefers-reduced-motion:reduce)').matches;
  }
  draw(live) {
    const S = this.sim, [t, s, g] = S.say(); render(this.cv, S, this.P); const pk = S.ph === 'pick' && live !== false; if (this.ty.hidden === pk) this.ty.hidden = !pk;
    if (pk && this.sel !== S.pick) { this.sel = S.pick; this.cards.forEach((e, i) => e.classList.toggle('sel', i === S.pick)); this.about(S.pick); } this.dots.forEach((d, i) => d.classList.toggle('on', i < S.w)); this.clock.textContent = S.t.toFixed(1) + ' s'; const V = live === false ? '' : values(S).map(([n, v, c]) => `<span class="${c}"><small>${n}</small>${v}</span>`).join(''); if (V !== this.vals) this.val.innerHTML = this.vals = V;
    const w = live === false ? 'Get ready' : t, txt = s < 0 ? '◀ ' + w : s > 0 ? w + ' ▶' : w; if (this.txt.textContent !== txt) this.txt.textContent = txt; const cl = 'tgt' + (S.miss || S.wrong || S.ph === 'pen' || S.ph === 'tight' && S.tq > S.z0 + S.L.zone ? ' tgbad' : S.free || S.ph === 'next' || S.ph === 'drop' || live !== false && /^(Now|Let go!)/.test(t) ? ' tgok' : ''); if (this.txt.className !== cl) this.txt.className = cl;
    this.st.firstChild.style.left = 50 + clamp(S.s, -1, 1) * 44 + '%'; this.ga.style.setProperty('--v', clamp(S.g, -.5, 1));
    this.st.lastChild.textContent = s < 0 ? '◀ Steer left' : s > 0 ? 'Steer right ▶' : 'Steering'; this.st.lastChild.textContent += ' ' + Math.round(Math.abs(clamp(S.s, -1, 1)) * 100); this.ga.lastChild.textContent = g === 1 ? 'Pull' : g === 0 ? 'Let go' : g === -1 ? 'Push' : 'Trigger'; this.ga.lastChild.textContent += ' ' + Math.round(clamp(S.g, -1, 1) * 100);
    this.st.classList.toggle('want', !!s); this.ga.classList.toggle('want', g != null);
  }
}

/* ---------- controls and both ways to play ---------- */
window.TyreGame = H => {   // H: audio() → AudioContext or null, tone(name), noise(ac) → buffer, get(), save(best), level(), wheels()
  const feeds = {}, runs = new Map(); let box = null, prac = null, raf = 0, last = 0, letGo = new Set();
  const live = id => { const f = feeds[id]; return !!f && now() - f.at < FRESH_MS; };
  const inp = id => { const f = feeds[id]; if (!f) return [0, 0]; const u = clamp((now() - f.at) / f.gap, 0, 1); return [f.g / 100, (f.s0 + (f.s - f.s0) * u) / 100]; };   // about 20 messages a second: the steering glides from one to the next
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
  const events = p => { for (const e of p.sim.ev.splice(0)) {
    if (e === 'pick') { const k = p.Y[p.sim.pick].k; p.P.ty = k; try { if (p.P.onPick) p.P.onPick(k); } catch (x) {} }
    if (e === 'served') try { if (p.P.onServed) p.P.onServed(); } catch (x) {}
    if (e !== 'green' || prac) H.tone(e); } };      // in a race the pit lane itself plays the GO sound
  const steps = (p, dt, g, s) => { for (let n = Math.max(1, Math.round(dt / .01)), i = 0; i < n; i++) p.sim.step(dt / n, g, s); gun(p, p.sim.ph === 'done' ? 0 : p.sim.spin); events(p); };
  function loop() {
    raf = 0; const t = now(), dt = Math.min(.1, (t - last) / 1000); last = t;
    for (const [id, r] of [...runs]) {
      const S = r.p.sim; if (r.ok ? !live(id) : !alive(r)) { finish(id, false); continue; }
      if (!r.held && !(r.held = feeds[id].held)) continue;
      if (S.ph !== 'done') steps(r.p, dt, ...inp(id)); else S.pt += dt;
      if (S.free && !r.ok) { r.ok = true; r.endAt = t; try { r.o.done({ ok: true, ms: Math.round(S.t * 1000), slips: S.slips, jams: S.jams, early: S.early, perfect: S.perfect }); } catch (e) {} }      // green: the car is free, the picture stays until it leaves
      if (r.ok && (S.ph === 'done' ? S.pt > 1 : t - r.endAt > GO_MS)) { finish(id, true); continue; }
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
  function local(i, dt) {      // the keys turn the wheel and it stays where you leave it
    const k = KEY[i], a = ka[i], on = c => keys.has(c) ? 1 : 0; a[1] = clamp(a[1] + (on(k[1]) - on(k[0])) * dt * 1.5, -1, 1); a[0] = ramp(a[0], on(k[2]) ? 1 : on(k[3]) ? -1 : 0, dt); const p = prac.pad[i] || [0, 0]; return [p[0] || a[0], p[1] || a[1]];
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
    L.innerHTML = (res ? `<h2></h2><div class="big">${res.t.toFixed(1)} s</div><p></p>` : `<h2>Pit stop</h2><ol><li><b>Lift</b><span>Wait for the timer, then pull and let go, three times.</span></li><li><b>Choose</b><span>Steer to a tyre, then pull the trigger.</span></li><li><b>Undo</b><span>Steer the gun to the middle, then pull the trigger.</span></li><li><b>Swap</b><span>Steer the new wheel to the middle, then push the trigger.</span></li><li><b>Tighten</b><span>Keep pushing. Let go in the green.</span></li><li><b>Go</b><span>Wait for the green light, then pull.</span></li></ol>`)
      + seg('wh', [[1, '1 wheel'], [2, '2 wheels'], [4, '4 wheels']], wh) + seg('lv', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']], lv) + (!C.length && !touch ? seg('np', [[1, '1 player'], [2, '2 players']], P.np) : '')
      + `<button type="button" class="go" data-start style="min-width:200px;min-height:54px;font-size:20px"${C.length && !held ? ' disabled' : ''}>${res ? 'Again' : 'Start'}</button><p class="how"></p>`;
    L.querySelector('.how').textContent = C.length ? held ? `${C.map(id => feeds[id].name).join(' and ')}: pull the trigger to start. The car stands still.` : 'Waiting until the Race Box holds the car still. If this stays, the box needs its new program.' : touch ? 'Left thumb steers, right thumb is the trigger.' : P.np === 2 ? 'Player 1: arrow keys. Player 2: W A S D. Up is the trigger, down pushes it forward.' : 'Arrow keys: left and right steer, up is the trigger, down pushes it forward.';
    if (res) { L.querySelector('h2').textContent = res.head; const m = [res.perfect && `${res.perfect} perfect`, res.slips && `missed the middle ${res.slips}×`, res.jams && `too tight ${res.jams}×`, res.early && `too early ${res.early}×`, `reaction ${res.react.toFixed(2)} s`].filter(Boolean); L.querySelector('.big + p').textContent = (m.length ? m.join(', ') + '. ' : '') + (res.rec ? 'New best time!' : best ? `Best: ${best.toFixed(1)} s.` : ''); }
  }
  function begin() {
    const P = prac, C = ctls(); if (!P || P.st === 'play' || P.st === 'count' || C.some(id => !feeds[id].held)) return; H.audio();
    const o = { level: H.level(), wheels: H.wheels(), tyres: H.tyres() }, who = C.length ? C.map(id => ({ id, name: feeds[id].name, color: feeds[id].color })) : P.np === 2 ? [{ name: 'Player 1', color: '#e53935' }, { name: 'Player 2', color: '#1e88e5' }] : [{ name: 'Your car', color: '#e53935' }];
    for (const p of P.ps) mute(p); P.ps = who.map(w => new Pane({ ...w, ty: 'M', old: 'M' }, o)); P.pad = []; for (const a of ka) a[0] = a[1] = 0; P.grid.replaceChildren(...P.ps.map(p => p.root)); if (!C.length) P.ps.forEach(pads);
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
    if (P.ps.every(p => p.sim.ph === 'done' && p.sim.pt > 1.1)) {
      const p = [...P.ps].sort((a, b) => a.sim.t - b.sim.t)[0], S = p.sim, k = P.level + '-' + P.wheels, b = H.best(), rec = !b[k] || S.t < b[k]; if (rec) { b[k] = Math.round(S.t * 100) / 100; H.saveBest(b); }
      lobby({ t: S.t, slips: S.slips, jams: S.jams, perfect: S.perfect, early: S.early, react: S.react, rec, head: P.ps.length > 1 ? `${p.P.name} wins` : 'Go go go!' });
    }
  }

  const T = {
    /* id = the car's number, gas and steer -100..100 (right = +), m = {name, color, app: the car's name in the race, held: the car can't move now} */
    feed(id, gas, steer, m) { m = m || {}; id = String(id).slice(0, 8); const o = feeds[id], t = now(); feeds[id] = { at: t, gap: o ? clamp(t - o.at, 16, 120) : 50, s0: o ? inp(id)[1] * 100 : clamp(num(steer), -100, 100), g: clamp(num(gas), -100, 100), s: clamp(num(steer), -100, 100), name: String(m.name || 'Car ' + id).slice(0, 24), color: String(m.color || ''), app: String(m.app || ''), held: m.held === true }; if (letGo.has(id) && Math.abs(feeds[id].g) < 8) letGo.delete(id); },
    /* does this car have to stand still? */
    holds(id) { id = String(id); if (!live(id)) { letGo.delete(id); return false; } if (prac || letGo.has(id)) return true; const r = runs.get(id); return !!r && !r.ok && alive(r); },
    /* the controller that drives this car of the race, if any */
    who(name) { return Object.keys(feeds).find(id => live(id) && feeds[id].app === name) || null; },
    run(id, o) {
      if (!live(id) || prac) return false; finish(id, false); const p = new Pane({ name: o.name, color: o.color, ty: o.ty, old: o.ty, onPick: o.pick, onServed: o.served }, { level: H.level(), wheels: H.wheels(), wait: o.wait, pen: o.pen, why: o.why, tyres: o.tyres });
      if (!box) { box = el('div', 'tg pit', '<div class="tgs"></div>'); box.setAttribute('aria-label', 'Tyre change'); document.body.append(box); }
      box.firstChild.append(p.root); runs.set(id, { id, o, p, t0: now(), held: feeds[id].held }); box.dataset.n = runs.size; kick(); return true;
    },
    stop(id) { finish(id, false); },
    get isOpen() { return !!prac; },
    open() {
      if (prac || runs.size) return; H.audio(); const root = el('div', 'tg full', '<div class="tgbar"><b>Pit stop</b><button type="button" data-x>Close</button></div><div class="tgs" style="position:relative"></div><div class="tgl"></div>'); root.id = 'tyreGame';
      document.body.append(root); prac = { root, grid: root.children[1], over: root.children[2], ps: [], pad: [], np: 1, st: 'lobby' }; keys.clear();
      root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if ('x' in d) return T.close(); if ('start' in d) return begin(); if (d.wh) H.set('wheels', +d.wh); if (d.lv) H.set('level', +d.lv); if (d.np) prac.np = +d.np; lobby(); });
      addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
      const p = new Pane({ name: 'Your car', color: '#e53935', ty: 'S' }, { level: 1, wheels: H.wheels() }); p.sim.go('undo'); prac.ps = [p]; prac.grid.append(p.root); lobby(); kick();
    },
    /* closing: a car that still gets gas stays put until its trigger is let go */
    close() { if (!prac) return; for (const id of ctls()) if (Math.abs(feeds[id].g) >= 8) letGo.add(id); prac.ps.forEach(mute); prac.root.remove(); prac = null; removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); },
    Sim
  };
  return T;
};
})();
