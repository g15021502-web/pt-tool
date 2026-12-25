/* 대시보드의 오프라인 동작. 인터넷이 되면 항상 새로 받고, 안 되면 저장해 둔 것을 쓴다.
   같은 주소의 발표 도구와 저장 공간을 나눠 쓰므로 이름이 cm-dash- 로 시작하는 것만 다룬다. */
var NAME = 'cm-dash-v1', FILES = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(NAME).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (l) { return Promise.all(l.filter(function (k) { return k.indexOf('cm-dash-') === 0 && k !== NAME; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(function (c) {
    var saved = function () { return c.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || (e.request.mode === 'navigate' ? c.match('./') : undefined); }); };
    var net = fetch(e.request, { cache: 'no-cache' }).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; });
    e.waitUntil(net.catch(function () {}));
    // 신호가 약해 4초 안에 답이 없으면 저장해 둔 것으로 연다
    var slow = new Promise(function (ok) { setTimeout(ok, 4000); }).then(saved).then(function (hit) { return hit || net; });
    // 서버가 잠깐 고장 났을 때(5xx)도 저장해 둔 것으로 연다
    return Promise.race([net, slow]).then(function (r) { return r.status >= 500 ? saved().then(function (hit) { return hit || r; }) : r; }).catch(function () { return saved().then(function (hit) { return hit || Response.error(); }); });
  }));
});
