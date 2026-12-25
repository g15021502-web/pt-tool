/* 오프라인 동작과 업데이트.
   앱 파일은 인터넷이 되면 항상 새로 받고(받은 것을 저장), 안 되면 저장해 둔 것을 쓴다.
   글꼴·아이콘처럼 큰 파일은 저장해 둔 것을 먼저 쓴다. 파일을 고치면 VERSION을 올린다. */
var VERSION = 'pt-tool-v21';
var FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'js/model.js', 'js/render.js', 'js/editor.js', 'js/f-table.js', 'js/f-chart.js', 'js/f-arrange.js', 'js/f-shapes.js', 'js/f-picture.js', 'js/f-text.js', 'js/f-design.js', 'js/f-slides.js', 'js/f-show.js', 'js/f-pptx.js', 'js/f-pptx-in.js', 'js/f-print.js', 'js/f-master.js', 'js/f-html.js', 'js/f-html-conv.js', 'js/store.js', 'js/github.js', 'js/player.js', 'js/recorder.js', 'js/app.js',
  'fonts/PretendardVariable.woff2',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('pt-tool-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /\/dash(\/|$)/.test(url.pathname)) return;   // dash/는 대시보드가 따로 다룬다
  var big = /\/(fonts|icons)\//.test(url.pathname);
  e.respondWith(caches.open(VERSION).then(function (c) {
    var net = function () {
      return fetch(e.request, { cache: 'no-cache' }).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; });
    };
    if (big) return c.match(e.request).then(function (hit) { return hit || net(); });
    return net().catch(function () {
      return c.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || c.match('index.html'); });
    });
  }));
});
