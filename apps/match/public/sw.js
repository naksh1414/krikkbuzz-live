// Cache app shell and last scorecard JSON.
const SHELL = 'krik-shell-v1';
const DATA = 'krik-data-v1';
const BALLS = /^\/api\/matches\/[^/]+\/balls$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/match/demo', '/match/manifest.webmanifest', '/match/icon.svg']).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Stale-while-revalidate for balls (keyed without the since query so the last scorecard is always found).
async function staleWhileRevalidate(req, key) {
  const cache = await caches.open(DATA);
  const cached = await cache.match(key);
  const fresh = fetch(req).then((res) => { if (res.ok) cache.put(key, res.clone()); return res; });
  if (cached) { fresh.catch(() => {}); return cached; }
  return fresh;
}

async function shell(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req)) ?? (await cache.match('/match/demo')) ?? Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (BALLS.test(url.pathname)) {
    e.respondWith(staleWhileRevalidate(request, url.origin + url.pathname));
  } else if (url.pathname.startsWith('/match/') && !url.pathname.startsWith('/match/sw.js')) {
    e.respondWith(shell(request));
  }
});
