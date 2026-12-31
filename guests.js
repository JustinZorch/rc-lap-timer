/* Guests: people with a personal link watch the track-only picture, send in a driver and get its data back (guest.html is their side).
   What goes out: the canvas TO.out and nothing else of the cameras, encoded once for everybody. What comes in: short text messages, all of them checked here.
   Straight to the guest, who can then find the internet address of this home: links are for people you trust. Where H.ice() gives relays, everything
   goes through those and the address stays hidden; a relay that should be there but doesn't answer = no sharing, never the direct way in silence.
   A link holds the name of the meeting point and a key of 130 bits. The key itself is never sent: both sides prove that they know it, over the
   fingerprints of this very connection, so somebody in between (also the meeting server) can't sit in the middle.
   H: ice() = the relays or null, peer() = options for PeerJS, canvas() = the picture or null, hub() = where drivers go or null, now() = who drives, saved = the kept list, save(), look() */
(root => {
'use strict';
const LIFE = 12 * 3600000, WATCH = 4, PEOPLE = 8, FPS = 15, WIDE = 960, PART = 16000, AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', FILE = 4e6;
const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => AB[b & 31]).join(''), enc = new TextEncoder(), text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n);
const print = sdp => { const m = /a=fingerprint:(\S+ \S+)/.exec(sdp || ''); return m ? m[1].toUpperCase() : ''; };
/* the proof that a side knows the key. who = 'guest' or 'host' */
async function proof(key, who, a, b, fpHost, fpGuest) { const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), s = await crypto.subtle.sign('HMAC', k, enc.encode([who, a, b, fpHost, fpGuest].join('|'))); return btoa(String.fromCharCode(...new Uint8Array(s))); }
const same = (a, b) => { if (typeof a !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };

class Host {
  constructor(H) { this.H = H; this.L = []; this.wait = new Set(); this.peer = null; this.say = ''; this.fps = 0; this.seq = 0; this.enc = null; this.keyAt = 0; }
  get S() { return this.H.saved(); }
  people() { const s = this.S; return s ? s.list : []; }
  alive() { const s = this.S; return !!s && Date.now() - s.at < LIFE; }
  link(p) { return this.H.base + '#' + this.S.host + '.' + p.id + '.' + p.key; }
  watching(id) { return this.L.some(c => c.g.id === id); }
  /* a new evening = a new meeting point and new keys: every old link is dead */
  add(name) { name = text(name, 30); if (!name) return null; let s = this.S; if (!s || !this.alive()) s = { host: rnd(26), at: Date.now(), list: (s ? s.list : []).map(p => ({ ...p, key: rnd(26) })) }; if (s.list.length >= PEOPLE) return null; const p = { id: rnd(8), name, key: rnd(26) }; s.list.push(p); this.H.save(s); this.start(); this.H.look(); return p; }
  renew(id) { const p = this.people().find(q => q.id === id); if (!p) return; p.key = rnd(26); this.drop(id); this.H.save(this.S); this.H.look(); }
  remove(id) { const s = this.S; if (!s) return; s.list = s.list.filter(p => p.id !== id); this.H.save(s); this.drop(id); if (!s.list.length) this.stop(); this.H.look(); }
  drop(id) { for (const c of [...this.L]) if (c.g.id === id) { this.tell(c, { bye: 1 }); this.end(c); } }
  async start() {
    if (this.peer || this.going || !this.S || !this.S.list.length) return; if (!this.alive()) { this.stop(); return; } this.going = true; this.say = 'Connecting…'; this.H.look(); let ice = null, bad = false; try { ice = await this.H.ice(); } catch (e) { bad = true; }
    this.going = false; if (!this.S || this.peer) return; if (bad || ice && !(Array.isArray(ice) && ice.length)) { this.say = 'No connection for guests right now. It tries again by itself.'; clearTimeout(this.t); this.t = setTimeout(() => this.start(), 15000); this.H.look(); return; } this.relay = !!ice;
    if (typeof VideoEncoder === 'undefined') { this.say = 'This browser cannot send the picture. Use Edge or Chrome.'; this.H.look(); return; }
    const me = this.peer = new Peer('rcltg-' + this.S.host, { ...this.H.peer(), ...(ice ? { config: { iceServers: ice, iceTransportPolicy: 'relay' } } : {}) }), again = ms => { clearTimeout(this.t); this.t = setTimeout(() => this.start(), ms); };
    me.on('open', () => { this.say = ''; this.H.look(); }); me.on('call', c => { try { c.close(); } catch (e) {} }); me.on('connection', c => this.came(c)); me.on('disconnected', () => { if (this.peer === me && !me.destroyed) setTimeout(() => { try { if (this.peer === me && me.disconnected) me.reconnect(); } catch (e) {} }, 3000); });
    me.on('error', e => { if (this.peer !== me || e.type === 'peer-unavailable' || e.type === 'webrtc') return; this.say = 'No connection for guests right now. It tries again by itself.'; this.H.look(); if (e.type === 'unavailable-id' || me.destroyed) { try { me.destroy(); } catch (x) {} this.peer = null; again(4000); } });
    clearInterval(this.i); this.i = setInterval(() => this.beat(), 1000); clearInterval(this.v); this.v = setInterval(() => this.frame(), 1000 / FPS);
    /* a relay key lives for some hours: a fresh one before it ends */ clearTimeout(this.r); if (ice) this.r = setTimeout(() => { this.halt(); this.start(); }, 5 * 3600000);
  }
  halt() { clearTimeout(this.t); clearTimeout(this.r); clearInterval(this.i); clearInterval(this.v); const p = this.peer; this.peer = null; for (const c of [...this.L]) this.end(c); for (const c of this.wait) try { c.close(); } catch (e) {} this.wait.clear(); if (this.enc) { try { this.enc.close(); } catch (e) {} this.enc = null; } if (p) try { p.destroy(); } catch (e) {} }
  /* everybody out, and no link works any more */
  stop() { for (const c of this.L) this.tell(c, { bye: 1 }); const s = this.S; if (s) this.H.save(s.list.length ? { ...s, at: 0, host: '', list: s.list.map(p => ({ ...p, key: '' })) } : null); this.say = ''; setTimeout(() => { this.halt(); this.H.look(); }, 200); this.cut = true; setTimeout(() => { this.cut = false; }, 250); }
  end(c) { this.L = this.L.filter(q => q !== c); clearInterval(c.pump); c.dead = true; setTimeout(() => { try { c.close(); } catch (e) {} }, 100); this.H.look(); }
  tell(c, m) { try { if (c.open) c.dataChannel.send(JSON.stringify(m)); } catch (e) {} }

  /* ---------- the door ---------- */
  came(c) {
    if (c.serialization !== 'raw' || this.wait.size >= 6) { setTimeout(() => { try { c.close(); } catch (e) {} }, 0); return; } this.wait.add(c); const n = rnd(26), out = () => { this.wait.delete(c); if (!c.g) try { c.close(); } catch (e) {} }, tm = setTimeout(out, 15000); let busy = false;
    c.on('open', () => this.tell(c, { hello: 1, n })); c.on('close', () => { clearTimeout(tm); this.wait.delete(c); if (c.g) this.end(c); }); c.on('error', () => {});
    c.on('data', async d => {
      if (c.dead) return; if (typeof d !== 'string' || d.length > PART + 200) return this.off(c); let m; try { m = JSON.parse(d); } catch (e) { return this.off(c); } if (!m || typeof m !== 'object') return this.off(c); if (c.g) return this.got(c, m); if (busy) return; busy = true;
      const pc = c.peerConnection, p = this.people().find(q => q.id === m.id), fh = print(pc.localDescription && pc.localDescription.sdp), fg = print(pc.remoteDescription && pc.remoteDescription.sdp), no = why => { this.tell(c, { no: why }); setTimeout(out, 300); };
      if (this.relay && / typ (host|srflx|prflx)/.test(pc.localDescription.sdp)) return no('relay'); if (!p || !p.key || !this.alive() || typeof m.n !== 'string' || m.n.length > 60 || !fh || !fg || !same(m.p, await proof(p.key, 'guest', n, m.n, fh, fg))) return no('link');
      if (c.dead || !c.open) return; this.drop(p.id); if (this.L.length >= WATCH) return no('full'); clearTimeout(tm); this.wait.delete(c); c.g = { id: p.id, name: p.name }; c.need = true; c.many = 0; this.tell(c, { ok: 1, p: await proof(p.key, 'host', n, m.n, fh, fg), name: p.name }); this.L.push(c); this.keyAt = 0; if (this.info) this.tell(c, { v: this.info }); this.beat(); this.H.look();
    });
  }
  off(c) { c.dead = true; this.wait.delete(c); if (c.g) this.end(c); else try { c.close(); } catch (e) {} }

  /* ---------- what a guest may ask ---------- */
  async got(c, m) {
    if (++c.many > 1200) return this.off(c); const hub = this.H.hub();
    if (m.f && typeof m.f === 'object') { c.up = null; const t = Date.now(); if (!hub) return this.tell(c, { r: { ok: false, why: 'Drivers cannot be sent in on this device.' } }); if (t - (c.upAt || 0) < 3000) return this.tell(c, { r: { ok: false, why: 'One moment, then try again.' } }); if (!(m.f.size > 0 && m.f.size <= FILE)) return this.tell(c, { r: { ok: false, why: 'That file is too big. 4 MB is the most.' } }); c.upAt = t; c.up = { name: text(m.f.name, 60), size: m.f.size, got: 0, A: [] }; return; }
    if (typeof m.d === 'string' && c.up) { let b; try { b = atob(m.d); } catch (e) { c.up = null; return; } c.up.got += b.length; if (c.up.got > c.up.size) { c.up = null; return this.tell(c, { r: { ok: false, why: 'The file did not arrive well. Try again.' } }); } c.up.A.push(b); return; }
    if (m.e && c.up) { const u = c.up; c.up = null; let code = ''; try { if (u.got !== u.size) throw 0; const s = u.A.join(''); code = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, x => x.charCodeAt(0))); } catch (e) { return this.tell(c, { r: { ok: false, why: 'The file did not arrive well, or it is not a text file.' } }); } let r; try { r = await hub.add(c.g, u.name, code); } catch (e) { r = { ok: false, why: 'Something went wrong on the other side.' }; } this.tell(c, { r: { ok: !!r.ok, why: text(r.why, 160), again: !!r.again } }); this.beat(); return; }
    if (m.kit && hub && hub.kit && !c.pump && !c.kit) { c.kit = true; let B = null; try { B = await hub.kit(); } catch (e) {} setTimeout(() => { c.kit = false; }, 3000); if (c.dead || c.pump) return; if (!(B instanceof Uint8Array) || !B.length) return this.tell(c, { x: { no: 1 } }); this.push(c, B, 1); return; }
    if (typeof m.get === 'string' && hub && !c.pump) { const t = hub.data(c.g, m.get.slice(0, 80)); if (t) this.push(c, enc.encode(t)); }
  }
  /* a file for one guest, in pieces between the pictures */
  push(c, B, kit) {
    let i = 0; this.tell(c, { x: { size: B.length, kit: kit ? 1 : 0 } }); c.pump = setInterval(() => { try { while (i < B.length && c.dataChannel.bufferedAmount < 64000) { const e = Math.min(B.length, i + PART), p = new Uint8Array(1 + e - i); p[0] = 4 | (e === B.length ? 2 : 0); p.set(B.subarray(i, e), 1); c.dataChannel.send(p); i = e; } } catch (e) { i = B.length; } if (i >= B.length) { clearInterval(c.pump); c.pump = null; } }, 30);
  }
  beat() { if (!this.alive()) { this.stop(); return; } const hub = this.H.hub(), now = this.H.now(), pic = this.H.canvas(); let track = null; try { track = hub && hub.track ? hub.track() : null; } catch (e) {} for (const c of this.L) { c.many = Math.max(0, c.many - 400); let mine = []; try { mine = hub ? hub.list(c.g) : []; } catch (e) {} this.tell(c, { s: { pic: !pic ? 'off' : this.H.dark() ? 'dark' : 'on', hub: !!hub, track, now: now ? { ...now, yours: !!now.who && now.who === c.g.id, who: undefined } : null, files: mine } }); } }

  /* ---------- the picture: one encoder for everybody ---------- */
  async ready(W, h) {
    if (this.setting) return; this.setting = true; try {
      if (this.enc) { try { this.enc.close(); } catch (e) {} this.enc = null; } let C = null; for (const codec of ['avc1.42E01F', 'vp8', 'vp09.00.31.08']) { const q = { codec, width: W, height: h, bitrate: 1200000, framerate: FPS, latencyMode: 'realtime', ...(codec[0] === 'a' ? { avc: { format: 'annexb' } } : {}) }; try { if ((await VideoEncoder.isConfigSupported(q)).supported) { C = q; break; } } catch (e) {} }
      if (!C) { this.say = 'This browser cannot send the picture. Use Edge or Chrome.'; return; } const E = new VideoEncoder({ output: k => { if (this.enc === E) this.send(k); }, error: () => { if (this.enc === E) this.enc = null; } }); E.configure(C); this.enc = E; this.info = { codec: C.codec, w: W, h }; this.keyAt = 0; for (const c of this.L) { c.need = true; this.tell(c, { v: this.info }); }
    } finally { this.setting = false; }
  }
  frame() {
    const o = this.H.canvas(); if (!o || !this.L.length || this.cut) return; const k = Math.min(1, WIDE / o.width), W = Math.max(2, Math.round(o.width * k / 2) * 2), h = Math.max(2, Math.round(o.height * k / 2) * 2); if (!this.enc || this.enc.state !== 'configured' || this.info.w !== W || this.info.h !== h) { this.ready(W, h); return; } if (this.enc.encodeQueueSize > 2) return;
    const s = this.small ||= document.createElement('canvas'); if (s.width !== W || s.height !== h) { s.width = W; s.height = h; } const x = this.x ||= s.getContext('2d', { alpha: false }); x.drawImage(o, 0, 0, W, h); const t = performance.now(), key = t - this.keyAt > (this.L.some(c => c.need) ? 1000 : 4000); if (key) this.keyAt = t; const f = new VideoFrame(s, { timestamp: Math.round(t * 1000) }); try { this.enc.encode(f, { keyFrame: key }); } finally { f.close(); }
  }
  /* a slow connection misses pictures, up to the next whole one, instead of getting them later and later */
  send(k) {
    const B = new Uint8Array(k.byteLength); k.copyTo(B); const key = k.type === 'key', seq = this.seq = this.seq + 1 >>> 0, P = []; for (let i = 0; i < B.length; i += PART) { const e = Math.min(B.length, i + PART), p = new Uint8Array(13 + e - i), d = new DataView(p.buffer); p[0] = 1 | (e === B.length ? 2 : 0) | (key ? 8 : 0); d.setUint32(1, seq); d.setFloat64(5, k.timestamp); p.set(B.subarray(i, e), 13); P.push(p); }
    for (const c of this.L) { try { if (!c.open || c.dataChannel.bufferedAmount > 200000) { c.need = true; continue; } if (c.need && !key) continue; c.need = false; for (const p of P) c.dataChannel.send(p); } catch (e) { c.need = true; } }
  }
}
root.Guests = { Host, rnd, proof, print, text, PART, LIFE };
})(self);
