// FUEL service worker: network-first for app files (updates arrive immediately),
// cache fallback for offline. Bump VERSION on every release.
const VERSION = 'fuel-2.4.0';
const V = '?v=240';
const CORE = ['./', './index.html', './css/app.css' + V, './js/app.js' + V, './js/store.js' + V, './js/ai.js' + V, './js/foods.js' + V, './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k.startsWith('fuel')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // AI + food DB go straight to network
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) cache.put(req.mode === 'navigate' ? './index.html' : req, res.clone());
      return res;
    } catch {
      return (await cache.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: true })) || Response.error();
    }
  })());
});
