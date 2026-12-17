/* FilmSwipe Service Worker: App startet auch bei schlechtem Netz sofort.
   Eigene Dateien: erst Netz (damit Updates sofort da sind), sonst aus dem Speicher.
   Fremde Server (Wikipedia, Supabase …) werden nicht angefasst. */
const CACHE = 'filmswipe-v10';
const SHELL = ['./', './index.html', './style.css', './app.js', './catalog.js', './config.js', './data/pool.js', './manifest.webmanifest', './icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch:true}).then(r => r || caches.match('./index.html')))
  );
});
