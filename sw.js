/* 오프라인 동작: 앱 파일을 기기에 저장해 두고, 인터넷이 없어도 연다. 파일을 고치면 VERSION을 올린다. */
var VERSION = 'pt-tool-v4';
var FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'js/render.js', 'js/store.js', 'js/github.js', 'js/app.js',
  'fonts/PretendardVariable.woff2',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// 먼저 저장해 둔 파일을 쓰고, 뒤에서 새 파일을 받아 둔다
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
