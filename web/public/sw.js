/* STEAM·SKETCH service worker — offline shell for the hand-drawn desk.
 * cache-first for hashed static assets + fonts; network-first navigations
 * with a cache fallback; /api/* always hits the network (fresh data only). */
const CACHE = "sketch-v2";
const STATIC = ["/", "/manifest.webmanifest", "/favicon.svg", "/sketch-icon-192.png", "/sketch-icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(STATIC)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // live data only

  // hashed build output + fonts: cache-first
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(
      caches.match(event.request).then((hit) => hit || fetch(event.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
        return res;
      })),
    );
    return;
  }
  // navigations + everything else: network-first, fall back to cache
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && (event.request.mode === "navigate" || url.pathname === "/")) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/index.html", copy));
        }
        return res;
      })
      .catch(() => caches.match("/index.html")),
  );
});
