// Caches only the static app shell (same-origin GET). Supabase / CDN / API requests are never touched.
const CACHE = "mesai-sirket-v1";
const FILES = ["./", "./index.html", "./styles.css", "./app.js", "./calc.js", "./manifest.webmanifest", "./icon-180.png", "./icon-512.png"];
// config.js is intentionally NOT pre-cached so a changed key is picked up (network first below anyway).

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // never handle cross-origin (Supabase, CDN)
  if (url.pathname.endsWith("/config.js")) return;           // always straight from the network
  e.respondWith(
    fetch(req)
      .then(r => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return r;
      })
      .catch(() => caches.match(req).then(r => r || caches.match("./index.html")))
  );
});
