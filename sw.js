/* Offline support: cache the app shell; questions.json is fetched fresh when online, cached for offline. */
const CACHE = 'phy-cbt-v5';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'questions.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'figs/phy101-ca-beam-ropes.svg', 'figs/phy101-ca-bernoulli-tube.svg', 'figs/phy101-ca-forces.svg', 'figs/phy101-ca-motorbike.svg', 'figs/phy101-ca-plane-trip.svg', 'figs/phy101-ca-spheres.svg', 'figs/phy101-ca-streamlines.svg', 'figs/phy101-ca-vt-constant.svg', 'figs/phy101-ca-vt-trapezium.svg', 'figs/phy101-ca-xt-4to20.svg', 'figs/phy101-ca-xt-bend.svg', 'figs/phy101-ca-xt-line.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('questions.json')) {          // network first, so new questions appear
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  })));
});
