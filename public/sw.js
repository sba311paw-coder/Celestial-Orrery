// Celestial Orrery production service worker
// Cache name and precache list are stamped at build time by vite.config.ts.
const CACHE_NAME = '__ORRERY_CACHE_NAME__';
const SPACE_IMAGE_CACHE_NAME = 'orrery-space-images-v1';
const SPACE_IMAGE_CACHE_MAX_ENTRIES = 60;
const NASA_MEDIA_CACHE_NAME = 'orrery-nasa-media-v1';
const NASA_MEDIA_CACHE_MAX_ENTRIES = 40;
const CACHE_PREFIX = 'celestial-orrery-';
const NAVIGATION_TIMEOUT_MS = 5000;
const PRECACHE_URLS = /*__ORRERY_PRECACHE_URLS__*/ [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
];

const STATIC_ASSET_EXTENSIONS = /\.(?:js|css|png|ico|webmanifest)$/i;

// A precached page that the host redirected (x.html to /x) cannot answer a page load as it is.
function unredirected(response) {
  if (!response || !response.redirected) return response;
  const { status, statusText, headers } = response;
  return new Response(response.body, { status, statusText, headers });
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) &&
                key !== CACHE_NAME &&
                key !== SPACE_IMAGE_CACHE_NAME &&
                key !== NASA_MEDIA_CACHE_NAME
            )
            .map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first runtime caching (max 60 entries) specifically for proxied space images
  // and NASA Image Library search responses.
  const isSpaceImageRoute =
    url.pathname === '/api/space-image' || url.pathname === '/api/space-images/search';
  if (isSpaceImageRoute) {
    event.respondWith(
      caches.open(SPACE_IMAGE_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              const clone = response.clone();
              cache
                .put(request, clone)
                .then(() => trimCache(SPACE_IMAGE_CACHE_NAME, SPACE_IMAGE_CACHE_MAX_ENTRIES));
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // Never cache anything else under /api/
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  // Cache-first runtime caching (max 40 entries, never precached) for self-hosted
  // NASA 3D models, planet maps, Draco decoders, optional planetary textures, and
  // the local ESO Milky Way sky maps (/textures/eso-milky-way-2048.jpg & -4096.jpg).
  if (url.pathname.startsWith('/nasa/') || url.pathname.startsWith('/textures/')) {
    event.respondWith(
      caches.open(NASA_MEDIA_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              const clone = response.clone();
              cache
                .put(request, clone)
                .then(() => trimCache(NASA_MEDIA_CACHE_NAME, NASA_MEDIA_CACHE_MAX_ENTRIES));
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // Network-first for HTML navigations with a 5-second timeout so fresh deploys
  // are picked up immediately; fall back to the cached page only if it exists,
  // otherwise to /offline.html.
  if (request.mode === 'navigate') {
    event.respondWith(
      (() => {
        const controller =
          typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          if (controller) controller.abort();
        }, NAVIGATION_TIMEOUT_MS);

        const fetchPromise = controller
          ? fetch(request, { signal: controller.signal, cache: 'no-cache' })
          : fetch(request, { cache: 'no-cache' });

        return fetchPromise
          .then((response) => {
            clearTimeout(timer);
            if (timedOut) {
              throw new Error('Navigation request timed out');
            }
            if (response && response.status === 200 && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => {
            clearTimeout(timer);
            // The host serves guide.html at /guide, so both addresses share one cached copy.
            const isGuide = url.pathname === '/guide' || url.pathname === '/guide.html';
            return caches
              .match(isGuide ? '/guide.html' : request)
              .then((cached) => cached || caches.match('/offline.html'))
              .then(unredirected);
          });
      })()
    );
    return;
  }

  // Cache-first for hashed JS/CSS bundles, manifest, and app icons
  const isCacheableStatic =
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname.startsWith('/icons/') ||
    (url.pathname.startsWith('/assets/') &&
      !url.pathname.startsWith('/assets/aistudio/') &&
      STATIC_ASSET_EXTENSIONS.test(url.pathname));

  if (!isCacheableStatic) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
