/* 佳佳 · 2027 跨年小屋 · 轻量离线缓存 Service Worker
   - 仅缓存同源核心静态资源；不依赖任何外部 CDN
   - 页面/样式/脚本/图标/封面预缓存，断网或弱网也能秒开
*/
var CORE_CACHE = 'ny2027-preview-v65';
var CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/og-cover.jpg',
  './assets/bunny.jpg'
];

function absoluteList(list) {
  return list.map(function (item) {
    var url = new URL(item, self.registration.scope).toString();
    return new Request(url, { cache: 'reload' });
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CORE_CACHE).then(function (cache) {
      return cache.addAll(absoluteList(CORE_ASSETS));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CORE_CACHE;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  // 核心壳：缓存优先，弱网/离线可秒开；版本升级时更新 CORE_CACHE 名称
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CORE_CACHE).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return res;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match(new URL('./index.html', self.registration.scope).toString());
        }
      });
    })
  );
});
