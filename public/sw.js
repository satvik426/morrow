const CACHE = 'morrow-v4';

async function cacheShell() {
  const cache = await caches.open(CACHE);
  const res = await fetch('./', { cache: 'no-cache' });
  const html = await res.clone().text();
  await cache.put('./', res);
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
  const fonts = [];
  for (const css of assets.filter(a => a.endsWith('.css'))) {
    const text = await (await fetch(css)).text();
    for (const m of text.matchAll(/url\(([^)]+?\.woff2)\)/g)) fonts.push(new URL(m[1].replace(/["']/g, ''), new URL(css, location.href)).href);
  }
  const keep = [...new Set(['./manifest.webmanifest', './icon-192.png', ...assets, ...fonts])];
  await cache.addAll(keep);
  const live = new Set(['./', ...keep].map(u => new URL(u, location.href).href));
  for (const req of await cache.keys()) if (!live.has(req.url)) await cache.delete(req);
}

self.addEventListener('install', e => {
  e.waitUntil(cacheShell());
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }
  // Hashed build files never change, so the cached copy is always right.
  // Everything else (boot.js, manifests, icons) is served from cache and refreshed in the background.
  const hashed = new URL(req.url).pathname.includes('/assets/');
  e.respondWith(
    caches.match(req).then(hit => {
      if (hit && hashed) return hit;
      const update = fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      });
      if (!hit) return update;
      update.catch(() => {});
      return hit;
    }),
  );
});
