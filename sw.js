const CACHE = 'asqa-v6';
const FILES = ['./', 'index.html', 'app.js', 'lang.js', 'web.js', 'sql-wasm.js', 'sql-wasm.wasm', 'manifest.json', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => e.respondWith(caches.open(CACHE)
  .then(c => c.match(e.request, {ignoreSearch: true})).then(r => r || fetch(e.request))));
