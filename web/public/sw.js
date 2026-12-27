/*
 * MyCareOS service worker. It keeps only the Urgent help and Emergency card pages (and the static
 * files they need) so they open without a connection. It never stores API responses or health data:
 * the emergency card's details stay in the page's own local storage, typed by the user.
 */
const CACHE = "mycareos-offline-v2";
const PAGES = ["/urgent/", "/emergency-card/"];

async function precache() {
  const cache = await caches.open(CACHE);
  for (const page of PAGES) {
    try {
      const res = await fetch(page, { cache: "no-store" });
      if (!res.ok) continue;
      await cache.put(page, res.clone());
      const html = await res.text();
      const assets = [...html.matchAll(/(?:src|href)="(\/(?:_next\/static|fonts)\/[^"]+)"/g)].map((m) => m[1]);
      await Promise.all([...new Set(assets)].map((a) => cache.add(a).catch(() => {})));
    } catch {
      /* offline during install: try again next time */
    }
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const page = PAGES.find((p) => url.pathname === p || url.pathname === p.slice(0, -1));
  if (page && e.request.mode === "navigate") {
    // Network first so the page stays current; the saved copy is used only when offline.
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(page, res.clone()));
          return res;
        })
        .catch(() => caches.match(page)),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    // Build files are immutable and hold no personal data.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
  }
});
