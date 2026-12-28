// Offline cache for the app files. Data calls to Google are never cached.
const VERSION = 'paisa-v1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/logic.js', 'js/ui.js', 'js/store.js', 'js/txn.js', 'js/home.js', 'js/cards.js', 'js/ask.js', 'js/changes.js',
  'js/plan.js', 'js/settings.js', 'js/setup.js', 'js/lock.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first so updates show up, cache when offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
