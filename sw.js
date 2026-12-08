/* Voter Desk service worker: instant loads from cache, silent background updates, full offline use. */
const CACHE = "voterdesk-cache-v1";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function tellClients(msg) {
  const cs = await self.clients.matchAll({ type: "window" });
  cs.forEach((c) => c.postMessage(msg));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const isNav = req.mode === "navigate";
  const key = isNav ? "./index.html" : req;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key, { ignoreSearch: true });

    // Background refresh: never blocks the page, fails silently when offline.
    const refresh = fetch(isNav ? "./index.html" : req, { cache: "no-cache" })
      .then(async (res) => {
        if (res && res.ok) {
          if (cached && isNav) {
            const [a, b] = await Promise.all([cached.clone().text(), res.clone().text()]);
            if (a !== b) tellClients({ type: "updated" });
          }
          await cache.put(key, res.clone());
        }
        return res;
      })
      .catch(() => null);

    if (cached) { e.waitUntil(refresh); return cached; }   // instant, works offline
    const net = await refresh;
    return net || (await cache.match("./index.html")) || new Response("Offline", { status: 503 });
  })());
});
