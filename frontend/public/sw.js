// Service worker Śledzika: aplikacja otwiera się i pokazuje ostatnie dane
// bez sieci. Zapisy nie idą tędy — kolejkuje je sama aplikacja
// (src/lib/outbox.js), bo tylko ona wie, które można bezpiecznie powtórzyć.
//
// Strategie:
//  • strona (nawigacja) — najpierw sieć, bez niej index.html z cache;
//    sieć ma limit czasu, żeby przy jednej kresce zasięgu nie wisieć;
//  • /assets/* — z cache (nazwy z hashem nigdy się nie zmieniają; trzymamy
//    ostatnie MAX_ASSETS, starsze wersje bundla wypadają same);
//  • GET /api/* — najpierw sieć, kopia każdej udanej odpowiedzi do cache,
//    bez sieci ostatnia kopia. Cache API czyści aplikacja przy wylogowaniu;
//  • ikony i zdjęcia ćwiczeń — z cache, dociągane przy pierwszym użyciu.
//
// Ten plik serwer oddaje z `no-cache`, więc przeglądarka sprawdza go przy
// każdym wejściu; zmiana VERSION wymienia cache powłoki po wdrożeniu.

const VERSION = "v1";
const SHELL = `sledzik-shell-${VERSION}`;
const API = "sledzik-api";            // nazwa znana też aplikacji (wylogowanie)
const ASSETS = "sledzik-assets";        // pliki z hashem — ważne między wersjami
const IMG = "sledzik-img";
const NAV_TIMEOUT = 4000, API_TIMEOUT = 6000;
const MAX_ASSETS = 40, MAX_IMG = 300;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(["/", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png"])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, API, ASSETS, IMG].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Sieć z limitem czasu. Gdy limit minie, a odpowiedź przyjdzie później,
// i tak trafi do cache — następne otwarcie będzie miało świeże dane.
function network(req, ms, store) {
  const fetched = fetch(req).then(res => {
    if (res.ok && store) store(res.clone());
    return res;
  });
  if (!ms) return fetched;
  return Promise.race([fetched, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))])
    .catch(err => ({ err, fetched }));
}

async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}

async function networkFirst(req, cacheName, ms, cacheKey = req) {
  const cache = await caches.open(cacheName);
  const r = await network(req, ms, res => cache.put(cacheKey, res));
  if (r instanceof Response) return r;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  return r.fetched;                        // nie ma kopii — czekamy na sieć do końca
}

async function cacheFirst(req, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { await cache.put(req, res.clone()); trim(cacheName, max); }
  return res;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(networkFirst(req, SHELL, NAV_TIMEOUT, "/"));
  } else if (url.pathname.startsWith("/api/")) {
    e.respondWith(networkFirst(req, API, API_TIMEOUT));
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith(cacheFirst(req, ASSETS, MAX_ASSETS));
  } else if (url.pathname.startsWith("/exercises/") || /\.(png|svg|webp|jpg)$/.test(url.pathname)) {
    e.respondWith(cacheFirst(req, IMG, MAX_IMG));
  }
});
