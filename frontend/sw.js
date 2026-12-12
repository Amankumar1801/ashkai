// AshKai service worker. Caches the app shell (HTML/CSS/JS/fonts/icons)
// so the site loads instantly and works with no connection at all — not
// just the game, the whole interface. /api/* is deliberately never
// cached: search results need to be live, and caching them would mean
// silently serving stale answers, which is worse than an honest "can't
// reach the backend" message.
const CACHE_VERSION = "ashkai-shell-v3";

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/config.js",
  "/game.js",
  "/manifest.json",
  "/fonts/jetbrains-mono-latin-400-normal.woff2",
  "/fonts/jetbrains-mono-latin-500-normal.woff2",
  "/fonts/jetbrains-mono-latin-700-normal.woff2",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {
      // A single missing/renamed asset shouldn't block install entirely.
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_VERSION).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never intercept cross-origin (engine) calls
  if (url.pathname.startsWith("/api/")) return; // live data only, never cached

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached); // offline and not cached — nothing more we can do for this asset

      // Cache-first for instant loads; refresh the cache in the background
      // for next time.
      return cached || network;
    })
  );
});
