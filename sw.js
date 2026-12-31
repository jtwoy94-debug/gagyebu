const CACHE = 'gagyebu-v1';
const FILES = ['./', 'index.html', 'style.css', 'core.js', 'store.js', 'app.js', 'manifest.json', 'icon.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

// 연결되면 새 파일, 끊기면 캐시. 앱 파일만 저장한다(가계부 데이터 파일은 제외).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const isApp = FILES.some((f) => new URL(f, self.registration.scope).pathname === url.pathname);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !isApp) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(url.pathname, copy)));
    }
    return res;
  }).catch(() => caches.match(url.pathname)));
});
