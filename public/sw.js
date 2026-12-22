/*
 * ULAB GO! service worker — static assets only.
 *
 * Deliberate limits (do not "improve" these without reading the security notes):
 *   - Only GET requests to this origin, and only under /_expo/static/, /assets/
 *     and /icons/ are handled. Everything else is left to the browser.
 *   - Navigations are never intercepted, so routing always hits the network and
 *     a page can never be served stale after a redirect.
 *   - Cross-origin requests (Supabase Auth, Storage, map tiles, Edge Functions)
 *     are never touched, so sessions, tokens and private ID-card images are
 *     never written to the Cache Storage.
 */
const CACHE = "ulab-go-static-v1";
const ASSET_PREFIXES = ["/_expo/static/", "/assets/", "/icons/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add("/manifest.webmanifest"))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      // Hashed bundles and public images only: response.type "basic" also
      // excludes opaque cross-origin responses.
      if (response.ok && response.type === "basic") {
        cache.put(request, response.clone());
      }
      return response;
    })(),
  );
});
