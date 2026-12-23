// Cache app shell and last scorecard JSON.
const SHELL = 'krik-shell-v1';
const DATA = 'krik-data-v1';
const DATA_API = /^\/api\/matches(\/[^/]+(\/(balls|scorecard|over-summaries))?)?$/;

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

// Network-first, last good response as fallback (keyed without the query so ?since= still finds it).
async function networkFirst(req, key) {
  const cache = await caches.open(DATA);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch {
    return (await cache.match(key)) ?? Response.error();
  }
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
  if (DATA_API.test(url.pathname)) {
    e.respondWith(networkFirst(request, url.origin + url.pathname));
  } else if (url.pathname.startsWith('/match/') && !url.pathname.startsWith('/match/sw.js')) {
    e.respondWith(shell(request));
  }
});
