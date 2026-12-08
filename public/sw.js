// Offline support: app shell from cache; places.json network-first with a 2 s timeout, falling back to the last copy.
const V = 'bafl-v4';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'card-photos.js', 'card-editor.js', 'card-storage.js', 'map.js', 'geo.js', 'meta.js', 'real.js', 'manifest.json', 'icon.svg', 'icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (req, r) => { if (r && r.ok) { const c = r.clone(); caches.open(V).then((ch) => ch.put(req, c)); } return r; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const net = fetch(e.request).then((r) => put(e.request, r));
  e.respondWith(Promise.race([net, new Promise((res) => setTimeout(res, 2000))]).then((r) => r || caches.match(e.request, { ignoreSearch: true }).then((c) => c || net)).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
