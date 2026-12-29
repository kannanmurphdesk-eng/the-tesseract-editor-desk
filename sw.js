importScripts('./js/version.js');
// Bump CACHE on every release so phones pick up the new build.
const CACHE = 'ted-desk-v' + self.TED_VERSION;
const SHELL = ['./', 'index.html', 'css/book.css', 'css/sync.css', 'css/manuscript.css', 'js/app.js', 'js/util.js', 'js/model.js', 'js/store.js', 'js/render.js', 'js/flip.js', 'js/io.js', 'js/images.js', 'js/pin.js', 'js/config.js', 'js/dropbox.js', 'js/sync.js', 'js/merge.js', 'js/inbox.js', 'js/backnotes-inbox.js', 'js/fmt.js', 'js/manuscript.js', 'js/backnotes.js', 'js/version.js', 'manifest.webmanifest', 'assets/logo.svg', 'assets/app-icon.svg', 'assets/app-icon-header.svg', 'assets/cover.jpg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('ted-desk-') && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })));
});
