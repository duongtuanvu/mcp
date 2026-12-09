/* Monster Math service worker — makes the game installable and playable with a weak or no connection.
 *
 * What is cached:
 *   - the app shell (index.html) so the page opens offline,
 *   - hashed build assets, MediaPipe models/WASM, 3D models, question banks and icons (cache-first:
 *     these URLs are immutable — hashed, versioned with ?v=, or replaced only together with VERSION),
 *   - Google Fonts (stale-while-revalidate).
 * What is never cached: /api/* (accounts, progress) — those always go to the network.
 *
 * Bump VERSION to drop every old cache on the next visit.
 */
const VERSION = 'monster-math-v9';
const SHELL = VERSION + '-shell';
const STATIC = VERSION + '-static';
const IMMUTABLE = /^\/(assets|vision|banks|icons|models)\//;
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(['/', '/choi/', '/manifest.webmanifest']))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith('monster-math-') && !key.startsWith(VERSION)).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

/** Unknown paths fall back to index.html on this host; never store that HTML under a JS/JSON URL. */
function cacheable(request, response) {
  if (!response || !(response.ok || response.type === 'opaque')) return false;
  const type = response.headers.get('content-type') || '';
  return request.mode === 'navigate' || !type.includes('text/html');
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (cacheable(request, response)) cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (cacheable(request, response)) cache.put(request, response.clone()).catch(() => {});
      return response;
    })
    .catch(() => hit);
  return hit || refresh;
}

async function networkFirstShell(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch {
    return (await cache.match(request)) || new Response('Không có kết nối. Vui lòng thử lại khi có mạng.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return;

  // Versioned study files use the browser HTTP cache; manifest must revalidate.
  if (url.pathname.startsWith('/question-bank-assets/') || url.pathname.startsWith('/question-banks/')) return;
  if (request.mode === 'navigate') event.respondWith(networkFirstShell(request));
  else if (IMMUTABLE.test(url.pathname)) event.respondWith(cacheFirst(request));
  else event.respondWith(staleWhileRevalidate(request));
});
