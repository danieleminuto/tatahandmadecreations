// Service worker: l'app funziona anche senza rete (OFF-02). I dati NON passano di qui:
// le chiamate al server Google non vengono mai messe in cache.
const VERSIONE = 'tata-v1.0.1';
const FILE = ['./', 'index.html', 'css/app.css', 'js/core.js', 'js/locale.js', 'js/dati.js', 'js/app.js',
  'manifest.webmanifest', 'icons/logo.jpg', 'icons/favicon-64.png', 'icons/icona-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSIONE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // prima la rete (per avere sempre l'ultima versione), poi la copia salvata se offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSIONE).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
