/* The party race on the whole track: pick-ups on the real floor (in cm), what is in them, hits and oil.
   Rules only. The page draws and speaks (H.ev), and a Race Box, when there is one, makes the cars feel it (fx).
   A car the box really slows gets no seconds; any other car gets the same thing in seconds, so both can race together.

   Mayhem(H): H = { now(), rnd(), G() track (layout of mapmode.js) or null, pos(i) {x, y, age} or null, cars() [{i, done, on}],
                    slows(i) does the Race Box have this car now, live() race running and not paused, beam() projector or null,
                    button(i) this driver has a button for what is in the ?,
                    ev(k, i, o) something happened, pen(i, ms, k) seconds for a car the box does not have }
   fx(i) is all the page round the app needs: { gas, ice, hit, hold, boost, why }, or null = nothing.
     gas  most gas in % (100 = no limit from here)     ice  0-100, slippery     hit  ms left of gas off and wheels shaking
     hold true = stand still                           boost true = full speed for a moment
   It can only take away. The limits, handicap, pit stop and computer drivers of the page round the app always stay on top. */
(() => {
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* how strong: base = most gas in normal driving (a boost is only felt when there is something left), slow = most gas after a hit
   (never under 3: some cars don't pull away then), times in ms */
const FORCE = [
  { base: 40, hit: 500, slow: 8, slowMs: 1500, ice: 60, iceMs: 2500, boostMs: 2500, frz: 1500 },
  { base: 15, hit: 700, slow: 5, slowMs: 2200, ice: 100, iceMs: 3500, boostMs: 3000, frz: 2000 },
  { base: 12, hit: 900, slow: 3, slowMs: 3000, ice: 100, iceMs: 4500, boostMs: 3500, frz: 2500 }];
const REACH = 9, SAFE_MS = 4000, SHIELD_MS = 20000, LIFE = 25000, OIL_LIFE = 15000, AUTO_FIRE = 3000, HOLD_MOST = 4000, JUMP = 150, ZONE_CM = 90, ZONE_MS = 20000, WAIT_MOST = 20000;
/* what a ? can hold. s = seconds for a car the Race Box does not have, w = chance [in front, at the back] */
const ITEM = {
  turbo:  { ico: '🚀', name: 'Turbo', w: [1, 4] },
  shield: { ico: '🛡', name: 'Shield', w: [4, 1] },
  zap:    { ico: '🎯', name: 'Zapper', w: [1, 4] },
  oilcan: { ico: '🛢', name: 'Oil can', w: [4, 1] },
  storm:  { ico: '🌧', name: 'Storm', w: [0, 2] } };
const KIND = { box: { ico: '❓', col: '#d9c400', lab: 'Mystery box' }, boost: { ico: '⚡', col: '#22c55e', lab: 'Boost' }, oil: { ico: '💧', col: '#2b2333', lab: 'Oil' } };

/* how close the way from a to b comes to p: between two sightings a car drives on */
function near(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, k = l ? clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l, 0, 1) : 0; return hyp(a[0] + dx * k - p.x, a[1] + dy * k - p.y); }

function Mayhem(H) {
  const C = {}; let force = 1, many = 1, calls = 1, aim = true, reach = 150, spots = [], oils = [], slow = null, seq = 0, nextAt = 0, callAt = 0, lit = '', placesAt = -1e9, places = [], begun = 0;
  const car = i => C[i] || (C[i] = { hit: 0, slow: 0, ice: 0, boost: 0, hold: 0, shield: 0, safe: 0, why: '', item: null, at: null, v: [], zone: null });
  const F = () => FORCE[force], rnd = () => H.rnd ? H.rnd() : Math.random(), racing = () => H.cars().filter(c => c.on && !c.done);
  const where = (i, t) => { const q = H.pos(i, t); return q && q.age < 500 ? [q.x, q.y] : null; };
  /* the cars from first to last. The page knows the standings */
  const rank = i => { const L = racing(), k = L.findIndex(c => c.i === i); return L.length < 2 || k < 0 ? .5 : k / (L.length - 1); };

  /* ----- pick-ups ----- */
  /* a place on the track with room for the whole picture, away from the finish line, the pit lane, the cars and the other pick-ups */
  function free(x, y, t, gap = 45) {
    if (spots.some(s => hyp(s.x - x, s.y - y) < gap) || oils.some(s => hyp(s.x - x, s.y - y) < gap)) return false;
    return !racing().some(c => { const p = where(c.i, t); return p && hyp(p[0] - x, p[1] - y) < 35; });
  }
  function somewhere(t) {
    const G = H.G(); if (!G) return null;
    for (let n = 0; n < 40; n++) {
      const f = rnd(), p = G.at(f), room = p.w / 2 - 10; if (room < 0) continue; const o = (rnd() * 2 - 1) * room, x = p.x - p.uy * o, y = p.y + p.ux * o, d = Math.abs(f - (G.D.sf || 0)) % 1;
      if (Math.min(d, 1 - d) * G.L < 50) continue;
      if (G.closed === false && (f * G.L < 30 || (1 - f) * G.L < 30)) continue;
      if (G.pit && G.pit.P.some((q, i, P) => i && near({ x, y }, P[i - 1], q) < G.pit.hw + 10)) continue;
      if (G.grid && G.grid.some(g => hyp(g.x - x, g.y - y) < 20)) continue;
      const g = G.frac(x, y), e = Math.abs(g - f) % 1; if (Math.min(e, 1 - e) * G.L > 40) continue; // on another lane
      if (free(x, y, t)) return { x, y };
    }
    return null;
  }
  const kind = () => { const r = rnd(); return r < .5 ? 'box' : r < .8 ? 'boost' : 'oil'; };
  function beam() { const B = H.beam && H.beam(); return B && typeof B.show === 'function' ? B : null; }
  function light() { const B = beam(); if (!B) { lit = ''; return; } const L = spots.filter(s => s.id != null).map(s => ({ id: s.id, k: s.k })), k = JSON.stringify(L); if (k === lit) return; lit = k; try { B.show(L); } catch (e) {} }
  function fill(t) {
    if (t - placesAt > 1000) { placesAt = t; const B = beam(); let L = []; try { L = B && B.places() || []; } catch (e) {} places = L.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).slice(0, 24); spots = spots.filter(s => places.length ? places.some(p => p.id === s.id) : s.id == null); }
    spots = spots.filter(s => t < s.until); oils = oils.filter(s => t < s.until);
    const G = H.G(), most = !many ? 0 : Math.min(many > 1 ? 7 : 4, places.length || Math.max(2, Math.round((G ? G.L : 600) / (many > 1 ? 110 : 200))));
    if (spots.length >= most || t < nextAt) return; nextAt = t + (many > 1 ? 700 : 1800) + rnd() * 1500; let p;
    if (places.length) { const L = places.filter(p => free(p.x, p.y, t, 1)); p = L[Math.floor(rnd() * L.length)]; } else p = somewhere(t);
    if (p) spots.push({ n: ++seq, ...(places.length ? { id: p.id } : {}), k: kind(), x: p.x, y: p.y, r: REACH, from: t, until: t + LIFE * (.7 + .6 * rnd()) });
  }

  /* ----- what happens to a car ----- */
  const say = (k, i, o) => H.ev(k, i, o || {});
  /* something bad. A shield takes it, and just after a hit a car is left alone, so nobody stands still for a minute */
  function bad(i, k, by, t = H.now()) {
    const c = car(i), Q = H.cars().find(c => c.i === i); if (!H.live() || !Q || !Q.on || Q.done) return false;
    if (t < c.shield) { c.shield = 0; c.safe = t + 1500; say('blocked', i, { what: k, by }); return false; }
    if (t < c.safe) return false;
    const f = F(), body = H.slows(i); c.boost = 0;
    if (body) { if (k === 'hit') { c.hit = t + f.hit; c.slow = c.hit + f.slowMs; } else if (k === 'freeze') { c.hold = t + Math.min(HOLD_MOST, f.frz); } else c.ice = t + f.iceMs; c.why = k; }
    c.safe = Math.max(c.hit, c.slow, c.ice, c.hold, t) + SAFE_MS; say(k, i, { by, body }); if (!body) H.pen(i, k === 'freeze' ? 2000 : 1000, k); return true;
  }
  function boost(i, k, t = H.now()) {
    const c = car(i), body = H.slows(i), ms = F().boostMs * (k === 'turbo' ? 1.7 : 1);
    if (body) { c.boost = t + ms; c.slow = c.ice = 0; } say(k, i, { body }); if (!body) H.pen(i, k === 'turbo' ? -2000 : -1000, k);
  }
  function open(i, t = H.now()) {
    const c = car(i), r = rank(i), L = Object.entries(ITEM).filter(([k]) => racing().length > 1 || k === 'turbo' || k === 'shield').map(([k, v]) => [k, v.w[0] + (v.w[1] - v.w[0]) * r]); let z = rnd() * L.reduce((a, q) => a + q[1], 0), k = L[0][0];
    for (const [q, w] of L) { if (w <= 0) continue; k = q; if ((z -= w) < 0) break; } c.item = { k, at: t }; say('item', i, { k });
  }
  /* the first car in front (or, side -1, behind) of car i along the track, at most `reach` cm away. undefined = car i itself is not seen now */
  function close(i, t, side = 1) {
    const G = H.G(), me = where(i, t); if (!G || !me) return undefined; const f = G.frac(...me); let best = null;
    for (const c of racing()) { if (c.i === i) continue; const p = where(c.i, t); if (!p) continue; let d = (G.frac(...p) - f) * G.dir * side; if (G.closed !== false) d = (d % 1 + 1) % 1; d *= G.L; if (d > 0 && d <= reach && (!best || d < best.cm)) best = { i: c.i, cm: d }; }
    return best;
  }
  /* a car without a button, a computer car for one, picks its own moment. It needs a moment to react too, so it can miss */
  function moment(i, c, t) {
    const age = t - c.item.at, k = c.item.k; if (age > WAIT_MOST) return true;
    if (k === 'shield') return age > 1000; if (k === 'storm') return age > 1500;
    if (k === 'turbo') return age > 1000 && t > Math.max(c.hit, c.slow, c.ice, c.hold) && !c.zone;
    const q = close(i, t, k === 'zap' ? 1 : -1); if (!q || k === 'zap' && t < car(q.i).safe) { c.lock = 0; return false; }
    if (!c.lock) { c.lock = t + 300 + 500 * rnd(); return false; } return t >= c.lock;
  }
  /* the driver uses what is in the box */
  function fire(i, t = H.now()) {
    const c = car(i), Q = H.cars().find(q => q.i === i); if (!c.item || !H.live() || !Q || Q.done) return false; const k = c.item.k;
    if (aim && k === 'zap' && close(i, t) === undefined) { say('unseen', i); return false; } // not lost when the phones don't see the car just now
    c.item = null; c.lock = 0;
    if (k === 'turbo') boost(i, 'turbo', t);
    else if (k === 'shield') { c.shield = t + SHIELD_MS; say('shield', i); }
    else if (k === 'storm') { say('storm', i); for (const q of racing()) if (q.i !== i) bad(q.i, 'oil', i, t); }
    else if (k === 'zap' && aim) { const q = close(i, t), safe = !!q && t < car(q.i).safe; say('zap', i, { at: q && !safe ? q.i : null, miss: !q || safe, cm: q && Math.round(q.cm) }); if (q && !safe) bad(q.i, 'hit', i, t); }
    else if (k === 'zap') { const v = ahead(i, t); say('zap', i, { at: v }); if (v != null) bad(v, 'hit', i, t); }
    else if (k === 'oilcan') { const p = where(i, t); say('oilcan', i); if (p) oils.push({ n: ++seq, k: 'oil', x: p[0], y: p[1], r: REACH, by: i, from: t, until: t + OIL_LIFE, mine: t + 2500 }); else { const v = racing().filter(q => q.i !== i); if (v.length) bad(v[Math.floor(rnd() * v.length)].i, 'oil', i, t); } }
    return true;
  }
  /* the next car in front on the track, or without places the one in front in the standings */
  function ahead(i, t) {
    const G = H.G(), me = where(i, t), L = racing().filter(c => c.i !== i && t >= car(c.i).safe); if (!L.length) return null;
    if (G && me) { const f = G.frac(...me), D = L.map(c => { const p = where(c.i, t); return p && [c.i, ((G.frac(...p) - f) * G.dir % 1 + 1) % 1]; }).filter(Boolean).sort((a, b) => a[1] - b[1]); if (D.length) return D[0][0]; }
    const A = racing(), k = A.findIndex(c => c.i === i), up = A.slice(0, Math.max(0, k)).reverse().find(c => L.includes(c)); return (up || L[0]).i;
  }

  /* ----- slow zone: a piece of the track ----- */
  function zone(t = H.now()) { const G = H.G(); if (slow || !G || !H.live()) return false; const half = Math.min(.12, ZONE_CM / 2 / G.L); let f; for (let n = 0; n < 20; n++) { f = rnd(); const d = Math.abs(f - (G.D.sf || 0)) % 1; if (Math.min(d, 1 - d) > half + 40 / G.L) break; } slow = { f, half, until: t + ZONE_MS }; say('zone', null); return true; }
  const inZone = p => { const G = H.G(); if (!slow || !G || !p) return false; const d = Math.abs(G.frac(p[0], p[1]) - slow.f) % 1; return Math.min(d, 1 - d) <= slow.half; };

  function tick(t = H.now()) {
    if (!H.live()) return; begun = begun || t; fill(t); if (slow && t > slow.until) { slow = null; say('zoneover', null); }
    if (calls && t - begun > 12000 && t > callAt) { const go = callAt; callAt = t + (calls > 1 ? 14000 : 28000) * (.7 + .6 * rnd()); if (go) { const L = racing().filter(c => t >= car(c.i).safe); if (H.G() && rnd() < .55 || !L.length) zone(t); else bad(L[Math.floor(rnd() * L.length)].i, 'freeze', null, t); } }
    for (const q of racing()) {
      const c = car(q.i), p = where(q.i, t); if (c.item && (!aim ? t - c.item.at > AUTO_FIRE : !(H.button && H.button(q.i)) && moment(q.i, c, t))) fire(q.i, t);
      if (aim && c.item && c.item.k === 'zap') { const z = close(q.i, t), on = !!z && t >= car(z.i).safe; if (on && !c.seen && t - (c.told || -1e9) > 1500) { c.told = t; say('lock', q.i, { at: z.i }); } c.seen = on; } else c.seen = false;
      if (!p) { c.at = null; continue; } const a = c.at && t - c.at[2] < 1200 && hyp(p[0] - c.at[0], p[1] - c.at[1]) < JUMP ? c.at : p, in0 = c.zone; // a car put somewhere else by hand drives over nothing
      if (c.at && t > c.at[2] && a === c.at) { const v = hyp(p[0] - a[0], p[1] - a[1]) / (t - a[2]) * 1000; if (v > 15 && !in0) { c.v.push(v); if (c.v.length > 150) c.v.shift(); } if (in0) { in0.d += v * (t - a[2]); in0.t += t - a[2]; } }
      for (const s of spots) if (!s.gone && near(s, a, p) <= s.r) { s.gone = true; say('take', q.i, { k: s.k, x: s.x, y: s.y }); if (s.k === 'box') { if (!c.item) open(q.i, t); } else if (s.k === 'boost') boost(q.i, 'boost', t); else bad(q.i, 'oil', null, t); }
      for (const s of oils) if (!s.gone && (s.by !== q.i || t > s.mine) && near(s, a, p) <= s.r) { s.gone = true; bad(q.i, 'oil', s.by, t); }
      const z = inZone(p); if (z && !in0) c.zone = { d: 0, t: 0 }; else if (!z && in0) { c.zone = null; const V = [...c.v].sort((x, y) => x - y), m = V[V.length >> 1]; if (!H.slows(q.i) && V.length > 20 && in0.t > 100 && in0.d / in0.t > m * .6) { say('fast', q.i); H.pen(q.i, 2000, 'zone'); } }
      c.at = [...p, t];
    }
    spots = spots.filter(s => !s.gone); oils = oils.filter(s => !s.gone); light();
  }
  function fx(i, t = H.now()) {
    const Q = H.cars().find(c => c.i === i); if (!H.live() || !Q || Q.done) return null; const c = car(i), f = F(), o = { gas: f.base, ice: 0, hit: 0, hold: false, boost: false, why: 'normal speed in this race' };
    if (t < c.boost) { o.gas = 100; o.boost = true; o.why = 'boost'; }
    if (inZone(where(i, t)) || slow && c.zone) { o.gas = Math.min(o.gas, 6); o.why = 'slow zone'; }
    if (t < c.ice) { o.ice = f.ice; o.why = 'on oil'; }
    if (t < c.slow) { o.gas = Math.min(o.gas, f.slow); o.why = 'hit'; }
    if (t < c.hit) o.hit = Math.round(c.hit - t);
    if (t < c.hold) { o.hold = true; o.why = 'frozen'; }
    return o;
  }
  /* a pause takes everything off the cars at once; what was still running does not come back */
  function calm() { for (const i in C) Object.assign(C[i], { hit: 0, slow: 0, ice: 0, boost: 0, hold: 0, at: null, zone: null }); }
  function stop() { calm(); spots = []; oils = []; slow = null; light(); lit = ''; const B = beam(); if (B) try { B.show([]); } catch (e) {} }
  return { tick, fx, fire, bad, boost, open, zone, calm, stop, set(o) { if (o.force != null) force = clamp(Math.round(+o.force) || 0, 0, 2); if (o.many != null) many = clamp(Math.round(+o.many) || 0, 0, 2); if (o.calls != null) calls = clamp(Math.round(+o.calls) || 0, 0, 2); if (o.aim != null) aim = !!o.aim; if (o.reach != null) reach = clamp(+o.reach || 150, 50, 400); },
    item: i => { const c = C[i]; return c && c.item ? { k: c.item.k, ...ITEM[c.item.k], left: aim ? null : Math.max(0, AUTO_FIRE - (H.now() - c.item.at)), lock: !!c.seen } : null; }, shield: i => !!C[i] && H.now() < C[i].shield, safe: i => !!C[i] && H.now() < C[i].safe,
    scene: () => ({ spots: spots.map(s => ({ ...s })), oils: oils.map(s => ({ ...s })), slow: slow && { ...slow }, aims: aim ? racing().filter(c => car(c.i).item && car(c.i).item.k === 'zap').map(c => ({ i: c.i, reach, lock: !!car(c.i).seen })) : [] }), get slow() { return slow; } };
}
Mayhem.ITEM = ITEM; Mayhem.KIND = KIND; Mayhem.FORCE = FORCE; Mayhem.near = near;
if (typeof module === 'object') module.exports = Mayhem; else window.Mayhem = Mayhem;
})();
