/* Root and project Pages installs each own an offline shell. Never cache an
 * API response, return HTML for a JSON request, or intercept the old /app/. */
const base = new URL(self.registration.scope);
const shell = base.href;
const cacheName = "steam-sketch-v3:" + base.pathname;
const initial = ["", "manifest.webmanifest", "favicon.svg", "sketch-icon-192.png", "sketch-icon-512.png"]
  .map((name) => new URL(name, base).href);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(initial)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  // A Pages origin can contain other projects. Leave their caches and the
  // previous phone shell alone, including during a rollback.
  event.waitUntil(self.clients.claim());
});

async function serve(request, navigation) {
  const key = navigation ? shell : request;
  const cache = await caches.open(cacheName).catch(() => null);
  if (!navigation && cache) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    if (navigation && cache) {
      const fallback = await cache.match(shell);
      if (fallback) return fallback;
    }
    throw error;
  }
  const html = (response.headers.get("content-type") || "").includes("text/html");
  if (cache && response.status === 200 && navigation === html && !response.redirected) {
    await cache.put(key, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const path = url.pathname.slice(base.pathname.length);
  const navigation = request.mode === "navigate" && (path === "" || path === "index.html");
  if (!navigation && !path.startsWith("assets/") && !path.startsWith("fonts/")) return;
  event.respondWith(serve(request, navigation));
});
