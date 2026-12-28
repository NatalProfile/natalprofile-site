/* NatalProfile service worker — offline shell + PWA install. Cache name changes with every asset change.
   Only complete answers (200, same site) are kept: no error pages, no partial (206) answers; at most MAX_PAGES
   visited pages, the oldest go first (the site has ~6000 pages). */
const CACHE = 'np-521d0b39';
const PRECACHE = ["./", "./404.html", "./manifest.json", "./favicon.png", "./assets/np.css?v=521d0b39", "./assets/np.js?v=521d0b39", "./assets/np-fx.js?v=521d0b39", "./assets/fonts/inter-latin.woff2", "./img/stars.svg"];
const MAX_PAGES = 100;
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('np-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const SHELL = new Set(PRECACHE.map(p => new URL(p, self.registration.scope).href));
function keep(request, response) {
  return caches.open(CACHE).then(c => c.put(request, response).then(() => c.keys()).then(keys => {
    const pages = keys.filter(k => !SHELL.has(k.url) && !/\/assets\//.test(k.url));
    return Promise.all(pages.slice(0, Math.max(0, pages.length - MAX_PAGES)).map(k => c.delete(k)));
  })).catch(() => {});
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), page = e.request.mode === 'navigate';
  /* /paid/?c=<code> opens the buyer's report: the browser handles it, nothing is kept */
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/paid\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => {
    /* a page address with a query (?test=, ?utm_=) is not kept either */
    if (r.status === 200 && r.type === 'basic' && !(page && u.search)) keep(e.request, r.clone());
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: page }).then(r => r || (page ? caches.match('./404.html') : Response.error()))));
});
