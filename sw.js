// Service worker: app disponible sin señal y teselas satelitales en caché.
const APP = 'visor-app-v0.14.1';
const TILES = 'teselas-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'registro.js', 'partes.js', 'computo.js', 'tramos.js', 'calendario.js', 'equipo.js', 'inicio.js', 'manifest.webmanifest', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/proj4.js', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('visor-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'server.arcgisonline.com') {
    // teselas: primero caché, si no red y se guarda
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      try { const r = await fetch(e.request.url, { mode: 'cors' }); if (r.ok) c.put(e.request.url, r.clone()); return r; }
      catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (url.origin === location.origin) {
    // app: red primero (para recibir actualizaciones), caché si no hay señal
    e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(APP).then(c => c.put(e.request, cp)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
