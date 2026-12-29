/* FilmSwipe Service Worker: App startet auch bei schlechtem Netz sofort.
   Eigene Dateien: erst Netz (damit Updates sofort da sind), sonst aus dem Speicher.
   Poster (Wikipedia, TMDB): einmal geladen, kommen sie danach sofort aus dem Speicher (auch am Handy mit schlechtem Netz).
   Alle anderen fremden Server (Wikipedia-Texte, Supabase …) werden nicht angefasst. */
const CACHE = 'filmswipe-v24', IMG = 'filmswipe-img-v1', IMG_MAX = 900;
const SHELL = ['./', './index.html', './style.css', './app.js', './splash.js', './catalog.js', './config.js', './data/pool.js', './manifest.webmanifest', './icons/icon-192.png', ...[1, 2, 3, 4, 5].map(n => `./icons/pop-${n}.webp`), './icons/gold.webp'];
// nur Server, die Bilder mit CORS ausliefern (JustWatch-Cover hält der Browser ohnehin 1 Jahr im Cache)
const IMG_HOSTS = /^(image\.tmdb\.org|upload\.wikimedia\.org)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
let trimT = 0;
const trim = () => { clearTimeout(trimT); trimT = setTimeout(() => caches.open(IMG).then(c => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - IMG_MAX)).map(k => c.delete(k))))), 5000) };
async function image(req){
  const c = await caches.open(IMG);
  const hit = await c.match(req.url);
  if (hit) return hit;
  try{
    // mit CORS holen, damit wir die echte Größe kennen und speichern dürfen; klappt das nicht, ganz normal laden
    const r = await fetch(req.url, {mode:'cors', credentials:'omit', referrerPolicy:'no-referrer'});
    if (r.ok){ c.put(req.url, r.clone()); trim() }
    return r;
  }catch{ return fetch(req) }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin){
    if (IMG_HOSTS.test(u.hostname) && (e.request.destination === 'image' || /\.(webp|jpe?g|png)$/i.test(u.pathname))) e.respondWith(image(e.request));
    return;
  }
  if (u.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch:true}).then(r => r || caches.match('./index.html')))
  );
});
