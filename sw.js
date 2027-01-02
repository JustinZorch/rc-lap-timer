// Offline support. The page is fetched fresh from the network first (falls back to the cache offline),
// just like the app's own scripts; other files come from the cache and are refreshed in the background.
const CACHE = 'rclt-v3-96-21';
const CORE = ['./', './index.html', './tyregame.js', './mapmode.js', './trackview.js', './guests.js', './match.js', './floor.js', './floorfit.js', './mayhem.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './vendor/peerjs.min.js', './vendor/fonts/saira-latin-7068a3.woff2', './vendor/fonts/saira-latin-ext-b46f78.woff2', './vendor/fonts/saira-cond-latin-7e4b16.woff2', './vendor/fonts/saira-cond-latin-baab28.woff2', './vendor/fonts/saira-cond-latin-ext-4f27ba.woff2', './vendor/fonts/saira-cond-latin-ext-67318a.woff2'];
CORE.push('./projector.js'); // on a line of its own: the lines above change with every version
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // version check: always the network
  if (url.pathname.endsWith('/version.json')) return;
  // the live map and the page for guests are pages of their own: never kept, and never in the place of the app
  if (/\/(watch|guest)\.html$/.test(url.pathname)) return;
  // the page itself: network first, skipping the browser's HTTP cache, so updates show straight away
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    e.respondWith(fetch(e.request.url, { cache: 'no-store' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put('./', c)); } return r; })
      .catch(() => caches.match('./', { ignoreSearch: true })));
    return;
  }
  // the app's own scripts belong to the page: also the newest ones first, or a new page would run with old scripts until the next visit
  if (url.origin === self.location.origin && /\/(mapmode|trackview|guests|match|floorfit|floor|tyregame|mayhem|projector)\.js$/.test(url.pathname)) {
    e.respondWith(fetch(e.request.url, { cache: 'no-store' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(url.pathname, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
