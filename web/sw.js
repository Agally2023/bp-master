// BP Master service worker: keeps the app shell available offline. Data calls (Supabase, report service, Microsoft) are never cached.
const CACHE = 'bpm-shell-v2';
const STATIC = /\/(js|css)\//;   // only files whose URL carries a ?v= version are cache-first
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'assets/icons/icon-192.png']).catch(() => { })).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') {   // page: network first, last good copy when offline
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(CACHE).then(k => k.put('./', c)); return res; }).catch(() => caches.match('./').then(x => x || Response.error())));
    return;
  }
  if (STATIC.test(u.pathname)) {   // versioned files: cache first; drop older versions of the same file
    e.respondWith(caches.open(CACHE).then(async k => {
      const hit = await k.match(r); if (hit) return hit;
      const res = await fetch(r); if (res.ok) { const keys = await k.keys(); await Promise.all(keys.filter(q => new URL(q.url).pathname === u.pathname).map(q => k.delete(q))); k.put(r, res.clone()); } return res;
    }));
    return;
  }
  // everything else (logos, icons, fonts, config): network first so changes show at once; cached copy only when offline
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return res; }).catch(() => caches.match(r).then(x => x || Response.error())));
});
