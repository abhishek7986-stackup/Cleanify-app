/**
 * Cleanify customer app service worker (scope /book/).
 * Network first; when offline, a page the customer already opened is shown
 * from cache, otherwise a short offline note. Bookings and payments always go
 * to the network.
 */
const CACHE = "cleanify-book-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/book"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cleanify-book-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        // Only public pages are kept; bookings and account stay off the disk.
        const path = new URL(req.url).pathname;
        if (res.ok && (path === "/book" || path.startsWith("/book/s/"))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = (await caches.match(req)) || (await caches.match("/book"));
        return (
          hit ||
          new Response("<h1>You are offline</h1><p>Connect to the internet to book.</p>", {
            headers: { "content-type": "text/html" },
            status: 503,
          })
        );
      }),
  );
});
