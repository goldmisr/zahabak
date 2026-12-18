/* ذهبك — service worker. بيخزن ملفات التطبيق بس، مش أي بيانات عن المستخدم.
   الأسعار مش بتتخزن هنا؛ التطبيق بيحفظ آخر قراءة في المتصفح نفسه. */
var CACHE = 'zahabak-v4';
var SHELL = [
  './',
  'index.html',
  'privacy.html',
  'manifest.webmanifest',
  'assets/app.css',
  'assets/app.js',
  'assets/prices.js',
  'assets/ads.js',
  'ads.txt',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // الأسعار دايمًا من النت مباشرة
  if (url.hostname !== location.hostname) return;

  // صفحات: من الكاش، ولو مش موجودة هاتها من النت
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) {
        fetch(req).then(function (res) {
          if (res && res.ok) caches.open(CACHE).then(function (c) { c.put(req, res.clone()); });
        }).catch(function () {});
        return hit;
      }
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('index.html', { ignoreSearch: true });
      });
    })
  );
});
