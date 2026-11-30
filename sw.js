// Service worker: la web funciona sin conexión una vez abierta. Sirve desde caché y actualiza en segundo plano.
const CACHE = 'ruta-de-carga-v3';
const SHELL = ['./', 'index.html', 'app.js', 'solver.js', 'data.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request);
    const net = fetch(e.request)
      .then((res) => { if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone()); return res; })
      .catch(() => hit || Response.error());
    return hit || net;
  }));
});
