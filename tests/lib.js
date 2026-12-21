/* 자동 시험 도우미: 저장소 폴더를 작은 정적 서버로 올리고, Playwright로 페이지를 연다.
   외부 패키지는 playwright만 쓴다(미리 설치되어 있어야 함). */
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

// 빈 포트에 저장소를 올린다. { url, close() }
function serve() {
  return new Promise(function (res, rej) {
    var srv = http.createServer(function (req, resp) {
      var p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      var f = path.join(ROOT, p);
      if (f.indexOf(ROOT) !== 0 || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { resp.writeHead(404); resp.end('not found'); return; }
      resp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(resp);
    });
    srv.on('error', rej);
    srv.listen(0, '127.0.0.1', function () {
      res({ url: 'http://127.0.0.1:' + srv.address().port + '/', close: function () { return new Promise(function (r) { srv.close(r); }); } });
    });
  });
}

// 시험 한 묶음을 위한 환경: 서버, 브라우저, 새 쪽(page), 모아 둔 콘솔 오류
// 시험 파일은 module.exports = function (t) { ... } 로 쓰고, t.test(이름, async function (env) {...})로 등록한다.
async function launch(opts) {
  opts = opts || {};
  var chromium = require('playwright').chromium;
  var server = await serve();
  var browser = await chromium.launch();
  var context = await browser.newContext({ viewport: opts.viewport || { width: 1400, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  var page = await context.newPage();
  var errors = [];
  page.on('console', function (m) { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', function (e) { errors.push('pageerror: ' + e.message); });
  return {
    server: server, browser: browser, context: context, page: page, errors: errors,
    goto: function (hash) { return page.goto(server.url + (hash || '')); },
    close: async function () { await browser.close(); await server.close(); }
  };
}

// 목록에서 「새 발표」 → 제목 → 편집 화면까지
async function newDeck(page, title) {
  await page.waitForSelector('#new');
  await page.click('#new');
  await page.fill('dialog input[name=v]', title || '시험 발표');
  await page.click('dialog button[value=ok]');
  await page.waitForSelector('#canvas .slide');
  await page.waitForFunction(function () { return !!document.querySelector('#panel'); });
}

// 편집 화면의 현재 발표를 저장소(IndexedDB)에서 읽는다
function storedDeck(page, id) {
  return page.evaluate(function (id) {
    return Store.get(id || location.hash.split('/')[2].split('?')[0]);
  }, id);
}

function assert(cond, msg) { if (!cond) throw new Error('확인 실패: ' + (msg || '')); }
function eq(a, b, msg) {
  var x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error('값이 다릅니다' + (msg ? '(' + msg + ')' : '') + ': 받은 값 ' + x + ', 기대한 값 ' + y);
}

module.exports = { serve: serve, launch: launch, newDeck: newDeck, storedDeck: storedDeck, assert: assert, eq: eq, ROOT: ROOT };
