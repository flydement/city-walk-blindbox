/**
 * 步履盲盒 · 离线缓存（Service Worker）
 * 策略：页面导航走「网络优先、失败回退缓存」；同源静态资源走「缓存优先、后台更新」。
 * 跨域请求（字体、天气接口）不拦截。
 */
const VERSION = 'v5.0.0';
const CACHE = `citywalk-${VERSION}`;

const PRECACHE = [
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './css/tokens.css',
  './css/layout.css',
  './css/generator.css',
  './css/views.css',
  './js/app.js',
  './js/utils.js',
  './js/store.js',
  './js/sound.js',
  './js/ambient.js',
  './js/photo.js',
  './js/share.js',
  './js/route.js',
  './js/focus-mode.js',
  './js/poster.js',
  './js/data.js',
  './js/matcher.js',
  './js/compass.js',
  './js/timer.js',
  './js/weather.js',
  './js/ticket.js',
  './js/ticket-modal.js',
  './js/achievements.js',
  './js/ui.js',
  './js/boxart.js',
  './js/views/generator.js',
  './js/views/custom.js',
  './js/views/archive.js',
  './js/views/profile.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function putInCache(request, response) {
  if (!response || response.status !== 200 || response.redirected) return;
  const clone = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, clone)).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          putInCache('./index.html', response);
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    })
  );
});
