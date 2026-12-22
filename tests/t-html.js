/* HTML 파일: 앱에서 내보낸 HTML 다시 열기, 바깥 HTML 발표를 모양 그대로 고치기 */
'use strict';
var fs = require('fs');

var RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
var BLUE_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/p+Qv0wAAAABJRU5ErkJggg==';

// 스크립트로 장을 넘기는 시험용 발표. 업무 내용은 넣지 않는다.
var FIXTURE = [
  '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>시험 자료</title><style>',
  'html,body{margin:0;height:100%;background:#000;overflow:hidden}',
  ':root{--main:#0369a1}',
  '.stage{position:fixed;left:50%;top:50%;width:1920px;height:1080px;transform:translate(-50%,-50%) scale(var(--s,1));background:#fff}',
  '.slide{position:absolute;inset:0;opacity:0;visibility:hidden;padding:80px;font-size:44px}',
  '.slide.on{opacity:1;visibility:visible}',
  '.slide [data-show]:not(.is-on),.slide [data-from]:not(.is-on){visibility:hidden}',
  '.note{display:none}h2{font-size:64px;color:var(--main);margin:0}',
  '</style></head><body><div class="stage">',
  '<svg width="0" height="0" style="position:absolute"><defs><symbol id="pic" viewBox="0 0 10 10"><image href="' + RED + '" width="10" height="10"/></symbol></defs></svg>',
  '<section class="slide" id="s1"><h2>첫 번째 장</h2><p id="p1">고칠 <b>글</b>입니다</p>',
  '<svg class="art" width="300" height="300"><use href="#pic" width="300" height="300"/></svg>',
  '<button type="button" id="b1">단추 글</button>',
  '<aside class="note"><ul><li>첫 메모</li></ul></aside></section>',
  '<section class="slide" id="s2" data-steps="2"><h2>두 번째 장</h2><p data-show="1">하나</p><p data-show="2">둘</p>',
  '<svg width="200" height="200"><use href="#pic" width="200" height="200"/></svg>',
  '<svg width="100" height="100"><defs><linearGradient id="g2"><stop offset="0" stop-color="#f00"/></linearGradient></defs><rect width="100" height="100" fill="url(#g2)"/></svg></section>',
  '<section class="slide" id="s3"><h2>세 번째 장</h2><svg width="100" height="100"><rect width="100" height="100" fill="url(#g2)"/></svg></section>',
  '</div><script>',
  'try{window.__probe=String(parent.localStorage.getItem("pt-secret"))}catch(e){window.__probe="blocked"}',
  'var S=document.querySelectorAll(".slide"),i=0;function show(n){i=Math.max(0,Math.min(S.length-1,n));S.forEach(function(s,k){s.classList.toggle("on",k===i)})}',
  'addEventListener("hashchange",function(){var m=/^#s(\\d+)$/.exec(location.hash);if(m)show(+m[1]-1)});',
  'document.addEventListener("keydown",function(e){if(e.key==="ArrowRight")show(i+1);if(e.key==="ArrowLeft")show(i-1)});show(0);',
  '</script></body></html>'
].join('');

module.exports = function (t, lib) {
  // 서비스 워커를 막는 시험 설정(serviceWorkers: 'block')이 격리된 틀에 넣는 코드가 내는 오류. 앱 오류가 아니다
  function dropHarnessErrors(env) {
    for (var i = env.errors.length - 1; i >= 0; i--) if (/'serviceWorker' property from 'Navigator'.*sandboxed/.test(env.errors[i])) env.errors.splice(i, 1);
  }
  function htmlFile(name, text) { return { name: name, mimeType: 'text/html', buffer: Buffer.from(text, 'utf8') }; }

  async function clearDecks(p) {
    await p.waitForSelector('#new');
    await p.evaluate(async function () {
      var all = await Store.all();
      for (var i = 0; i < all.length; i++) await Store.remove(all[i].id);
      localStorage.setItem('pt-seeded', '1');
    });
    await p.reload();
    await p.waitForSelector('#new');
  }
  async function importHTML(p, text, name) {
    await clearDecks(p);
    await p.setInputFiles('#imp', htmlFile(name || '시험자료.html', text || FIXTURE));
    await p.waitForSelector('.deck-row');
  }
  async function openFirst(p) {
    await p.click('.deck-row a.deck-title');
    await p.waitForSelector('#hx-frame');
    await p.frameLocator('#hx-frame').locator('[data-pt-cur] h2').waitFor();
  }
  async function download(p, click) {
    var got = p.waitForEvent('download');
    await click();
    var d = await got;
    return fs.readFileSync(await d.path(), 'utf8');
  }
  async function saved(p) { await p.waitForTimeout(900); return lib.storedDeck(p); }
  // 저장한 HTML을 앱 밖에서 열어 본다
  async function standalone(env, text) {
    var pg = await env.context.newPage();
    await pg.setContent(text);
    return pg;
  }
  async function exportedAppHTML(p, choice) {
    await p.click('.deck-row [data-act=menu]');
    return download(p, async function () {
      await p.click('.menu >> text=HTML 파일로 내보내기');
      if (choice) await p.click('dialog button[value=' + choice + ']');
    });
  }

  /* ---------- 앱에서 내보낸 HTML ---------- */
  t.test('내보낸 HTML을 다시 가져오면 장·글·메모가 그대로 발표가 된다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await p.evaluate(async function () {
      var d = { id: 'aaaaaaaa', version: 2, title: '되읽기 </script> 시험', theme: 'paper', createdAt: 1, updatedAt: 1,
        slides: [Model.newSlide(Model.layout('title', { title: '제목 <b>글</b>' })), Model.newSlide(Model.layout('content', { title: '둘째', body: '가\n나' }))] };
      d.slides[1].notes = '비밀 메모';
      await Store.put(d);
    });
    await p.reload(); await p.waitForSelector('.deck-row');
    var html = await exportedAppHTML(p, 'with');
    var before = await p.evaluate(function () { return Store.get('aaaaaaaa'); });
    await clearDecks(p);
    await p.setInputFiles('#imp', htmlFile('되읽기.html', html));
    await p.waitForSelector('.deck-row');
    var after = await p.evaluate(async function () { return (await Store.all())[0]; });
    lib.eq(after.title, before.title);
    lib.eq(after.theme, 'paper');
    lib.eq(after.slides.length, 2);
    lib.eq(after.slides[1].notes, '비밀 메모');
    lib.eq(after.slides[0].els.map(function (e) { return e.html || ''; }), before.slides[0].els.map(function (e) { return e.html || ''; }));
    lib.assert(!after.html, '앱 발표는 HTML 발표가 아니라 보통 발표로 열려야 함');
  });

  t.test('내보낼 때 발표 메모를 빼면 파일 안 어디에도 메모가 없다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await p.evaluate(async function () {
      var d = { id: 'bbbbbbbb', version: 2, title: '메모 빼기', theme: 'light', createdAt: 1, updatedAt: 1,
        slides: [Model.newSlide(Model.layout('title', { title: '가' }))] };
      d.slides[0].notes = '밖에나가면안되는메모';
      await Store.put(d);
    });
    await p.reload(); await p.waitForSelector('.deck-row');
    var html = await exportedAppHTML(p, 'without');
    lib.assert(html.indexOf('밖에나가면안되는메모') < 0, '메모가 남아 있음');
    lib.assert(html.indexOf('id="pt-deck"') > -1, '다시 열 수 있는 자료가 있어야 함');
    var kept = await p.evaluate(function () { return Store.get('bbbbbbbb'); });
    lib.eq(kept.slides[0].notes, '밖에나가면안되는메모', '저장된 발표의 메모는 그대로');
  });

  /* ---------- 바깥 HTML ---------- */
  t.test('바깥 HTML을 가져오면 HTML 발표로 목록에 보이고 첫 장이 열린다', async function (env) {
    var p = env.page;
    await importHTML(p);
    lib.assert((await p.textContent('.deck-sub')).indexOf('3장') > -1, '장 수');
    lib.assert((await p.textContent('.deck-sub')).indexOf('HTML') > -1, 'HTML 표시');
    lib.eq(await p.textContent('.deck-title'), '시험 자료');
    await openFirst(p);
    lib.eq(await p.locator('#hx-list button[data-i]').count(), 3);
    var f = p.frameLocator('#hx-frame');
    lib.assert(await f.locator('#s1').isVisible(), '첫 장이 보여야 함');
    lib.assert(!(await f.locator('#s2').isVisible()), '다른 장은 안 보여야 함');
    await p.click('#hx-list button[data-i="2"]');
    await f.locator('#s3 h2').waitFor();
    lib.assert(!(await f.locator('#s1').isVisible()), '고른 장만 보여야 함');
  });

  t.test('고치지 않고 저장하면 스크립트가 그대로이고 편집용 표시가 남지 않는다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var out = await download(p, function () { return p.click('#hx-save'); });
    lib.assert(out.indexOf('function show(n)') > -1, '스크립트가 남아야 함');
    lib.assert(out.indexOf('data-pt-') < 0 && out.indexOf('contenteditable') < 0, '편집용 표시가 없어야 함');
    var pg = await standalone(env, out);
    await pg.keyboard.press('ArrowRight');
    lib.assert(await pg.locator('#s2.on').count() === 1, '저장한 파일이 넘어가야 함');
    await pg.close();
  });

  t.test('글을 눌러 고치면 저장되고, 저장한 파일과 다시 연 화면에 반영된다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var f = p.frameLocator('#hx-frame');
    await f.locator('#p1').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' 새 글 <i>태그</i>');
    await f.locator('#b1').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' 하나 더');
    var d = await saved(p);
    lib.assert(d.html.src.indexOf('새 글 &lt;i&gt;태그&lt;/i&gt;') > -1, '친 글자는 글자 그대로 저장');
    lib.assert(d.html.src.indexOf('<b>글</b>') > -1, '원래 굵은 글은 남음');
    lib.assert(/<button type="button" id="b1">단추 글 하나 더<\/button>/.test(d.html.src), '단추 안 글(띄어쓰기 포함)');
    await p.reload(); await p.waitForSelector('#hx-frame');
    lib.assert((await p.frameLocator('#hx-frame').locator('#p1').textContent()).indexOf('새 글') > -1);
    var out = await download(p, function () { return p.click('#hx-save'); });
    var pg = await standalone(env, out);
    lib.assert((await pg.textContent('#p1')).indexOf('새 글') > -1);
    await pg.close();
  });

  t.test('실행 취소와 다시 실행', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var f = p.frameLocator('#hx-frame');
    await f.locator('#s1 h2').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' 추가');
    await p.click('#hx-undo');
    lib.eq(await f.locator('#s1 h2').textContent(), '첫 번째 장');
    await p.click('#hx-redo');
    lib.eq(await f.locator('#s1 h2').textContent(), '첫 번째 장 추가');
    lib.assert((await saved(p)).html.src.indexOf('첫 번째 장 추가') > -1);
  });

  t.test('함께 쓰는 그림을 바꾸면 쓰는 장 수를 알리고 모두 바뀐다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var f = p.frameLocator('#hx-frame');
    await f.locator('#s1 svg.art').click();
    lib.assert((await p.textContent('#hx-side')).indexOf('2장') > -1, '함께 쓰는 장 수');
    await p.setInputFiles('#hx-pic-file', { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(BLUE_B64, 'base64') });
    var d = await saved(p);
    lib.assert(d.html.src.indexOf(RED) < 0, '옛 그림이 없어야 함');
    lib.assert(/<symbol id="pic"[^>]*><image href="data:image\/png;base64,/.test(d.html.src), '새 그림');
  });

  t.test('장 순서 바꾸기와 지우기: 다른 장이 쓰는 그림 정의는 남긴다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await p.click('#hx-list button[data-i="1"]');
    await p.click('#hx-up');
    var d = await saved(p);
    lib.assert(d.html.src.indexOf('id="s2"') < d.html.src.indexOf('id="s1"'), '2장이 앞으로');
    await p.click('#hx-del');
    await p.click('dialog button[value=ok]');
    await p.waitForFunction(function () { return document.querySelectorAll('#hx-list button[data-i]').length === 2; });
    d = await saved(p);
    lib.eq(d.html.n, 2);
    lib.assert(d.html.src.indexOf('id="s2"') < 0, '장이 지워져야 함');
    lib.assert(d.html.src.indexOf('id="g2"') > -1, '3장이 쓰는 그라데이션 정의는 남아야 함');
  });

  t.test('단계가 있는 장은 단계 단추로 골라 고친다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    lib.eq(await p.locator('#hx-steps button').count(), 0, '단계 없는 장');
    await p.click('#hx-list button[data-i="1"]');
    var f = p.frameLocator('#hx-frame');
    lib.eq(await p.locator('#hx-steps button').count(), 2);
    lib.assert(await f.locator('#s2 [data-show="1"]').isVisible() && !(await f.locator('#s2 [data-show="2"]').isVisible()));
    await p.click('#hx-steps button[data-k="2"]');
    lib.assert(await f.locator('#s2 [data-show="2"]').isVisible() && !(await f.locator('#s2 [data-show="1"]').isVisible()));
    var out = await download(p, function () { return p.click('#hx-save'); });
    lib.assert(!/class="[^"]*is-on/.test(out), '단계 표시는 저장하지 않음');
  });

  t.test('발표 메모 칸을 열어 고친다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var f = p.frameLocator('#hx-frame');
    lib.assert(!(await f.locator('#s1 .note').isVisible()));
    await p.click('#hx-notes');
    await f.locator('#s1 .note li').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' 덧붙임');
    lib.assert((await saved(p)).html.src.indexOf('첫 메모 덧붙임') > -1);
  });

  t.test('보안: 가져온 파일의 스크립트는 편집 때 돌지 않고, 발표 때도 저장된 열쇠를 못 읽는다', async function (env) {
    var p = env.page;
    await importHTML(p);
    await p.evaluate(function () { localStorage.setItem('pt-secret', '열쇠'); });
    await openFirst(p);
    lib.eq(await p.getAttribute('#hx-frame', 'sandbox'), 'allow-same-origin');
    var probe = await p.evaluate(function () { return document.querySelector('#hx-frame').contentWindow.__probe || null; });
    lib.eq(probe, null, '편집 틀에서 스크립트가 돌면 안 됨');
    await p.click('#hx-present');
    await p.waitForSelector('#hx-show iframe');
    var sb = await p.getAttribute('#hx-show iframe', 'sandbox');
    lib.assert(sb.indexOf('allow-scripts') > -1 && sb.indexOf('allow-same-origin') < 0, '발표 틀 권한: ' + sb);
    var fr = await (await p.$('#hx-show iframe')).contentFrame();
    await fr.waitForSelector('#s1.on');
    lib.eq(await fr.evaluate(function () { return window.__probe; }), 'blocked');
    await fr.locator('body').press('ArrowRight');
    await fr.waitForSelector('#s2.on');
    await fr.locator('body').press('Escape');
    await p.waitForSelector('#hx-show', { state: 'detached' });
    await p.evaluate(function () { localStorage.removeItem('pt-secret'); });
    dropHarnessErrors(env);
  });

  t.test('보안: 파일 속 이벤트 속성과 바깥 틀은 편집 화면에 올리지 않는다', async function (env) {
    var p = env.page;
    var bad = FIXTURE.replace('<h2>첫 번째 장</h2>', '<h2 onclick="parent.__hit=1">첫 번째 장</h2><img src="x-없는그림" onerror="parent.__hit=2" alt=""><iframe src="about:blank"></iframe>')
      .replace('</head>', '<meta http-equiv="refresh" content="0;url=about:blank"></head>');
    await importHTML(p, bad);
    env.errors.length = 0;
    await openFirst(p);
    await p.frameLocator('#hx-frame').locator('#s1 h2').click();
    lib.eq(await p.evaluate(function () { return window.__hit || 0; }), 0);
    lib.eq(await p.frameLocator('#hx-frame').locator('iframe').count(), 0);
    env.errors.length = 0;   // 없는 그림을 읽는 오류는 이 시험에서 예상한 것
    var out = await download(p, function () { return p.click('#hx-save'); });
    lib.assert(out.indexOf('onclick="parent.__hit=1"') > -1, '저장 파일은 원본 그대로 둠');
  });

  t.test('백업 파일로 내보내고 다시 가져와도 HTML 발표가 남는다. 복제도 된다', async function (env) {
    var p = env.page;
    await importHTML(p);
    await p.click('#more');
    var json = await download(p, function () { return p.click('.menu >> text=전체 백업 내보내기'); });
    await clearDecks(p);
    await p.setInputFiles('#imp', { name: 'bk.json', mimeType: 'application/json', buffer: Buffer.from(json, 'utf8') });
    await p.waitForSelector('.deck-row');
    var all = await p.evaluate(function () { return Store.all(); });
    lib.eq(all.length, 1);
    lib.eq(all[0].slides.length, 0, '빈 장을 덧붙이지 않음');
    lib.assert(all[0].html.src.indexOf('function show(n)') > -1);
    await p.click('.deck-row [data-act=menu]');
    await p.click('.menu >> text=복제');
    await p.waitForFunction(function () { return document.querySelectorAll('.deck-row').length === 2; });
  });

  t.test('HTML 발표의 목록 메뉴와 목록 「발표」 단추', async function (env) {
    var p = env.page;
    await importHTML(p);
    var out = await exportedAppHTML(p);
    lib.assert(out.indexOf('function show(n)') > -1 && out.indexOf('id="pt-deck"') < 0, '원본 HTML을 그대로 내보냄');
    await p.click('.deck-row [data-act=present]');
    await p.waitForSelector('#hx-show iframe');
    await p.click('#hx-exit');
    await p.waitForSelector('.deck-row');
    dropHarnessErrors(env);
  });

  t.test('장 이름은 줄바꿈 자리를 띄어 보여 준다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>첫 번째 장</h2>', '<h2>첫 번째<br>장</h2>'));
    await openFirst(p);
    lib.eq(await p.textContent('#hx-list button[data-i="0"] span:last-child'), '첫 번째 장');
  });

  t.test('직접 그린 그림은 통째로 그림 파일로 바꿀 수 있다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    await p.frameLocator('#hx-frame').locator('#s3 svg').click();
    await p.setInputFiles('#hx-pic-file', { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(BLUE_B64, 'base64') });
    await p.frameLocator('#hx-frame').locator('#s3 img').waitFor();
    var d = await saved(p);
    lib.assert(/<section class="slide" id="s3"><h2>세 번째 장<\/h2><img [^>]*src="data:image\/png;base64,/.test(d.html.src), '그림이 들어가야 함');
  });

  t.test('예전 방식으로 내보낸 HTML은 고쳐도 반영되지 않으므로 알리고 넣지 않는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await p.setInputFiles('#imp', htmlFile('옛.html', '<!DOCTYPE html><html><body><div id="stage"></div><div id="print"><div class="pp"><div class="slide">가</div></div></div><script>1</script></body></html>'));
    await p.waitForSelector('.toast.show');
    lib.assert((await p.textContent('.toast')).indexOf('예전') > -1);
    lib.eq(await p.locator('.deck-row').count(), 0);
  });

  /* ---------- 검토에서 나온 것 ---------- */
  // 가짜 GitHub 저장소. files: { 경로: { text, sha } }
  async function mockGitHub(p, opts) {
    opts = opts || {};
    var files = {}, n = 0;
    await p.route('https://api.github.com/**', async function (route) {
      var req = route.request(), u = new URL(req.url()), path = decodeURIComponent(u.pathname.split('/contents/')[1] || '');
      var cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      var json = function (o) { return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(o) }); };
      if (req.method() === 'GET' && files[path]) return route.fulfill({ status: 200, headers: cors, body: files[path].text });
      if (req.method() === 'GET' && opts.beforeList) await opts.beforeList();
      if (req.method() === 'DELETE' && opts.beforeDelete) await opts.beforeDelete();
      if (req.method() === 'DELETE' && opts.failDelete) { opts.failDelete = false; return route.fulfill({ status: 500, headers: cors }); }
      if (req.method() === 'GET') return json(Object.keys(files).map(function (k) { return { type: 'file', name: k.split('/').pop(), path: k, sha: files[k].sha }; }));
      var body = JSON.parse(req.postData() || '{}');
      if (req.method() === 'PUT') {
        if (opts.beforePut) await opts.beforePut();
        files[path] = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: 'sha' + (++n) };
        return json({ content: { sha: files[path].sha } });
      }
      delete files[path];
      return json({});
    });
    await p.evaluate(function () { localStorage.removeItem('pt-gh-last'); localStorage.setItem('pt-gh', JSON.stringify({ repo: 'a/b', token: 't', folder: 'decks', branch: 'main' })); });
    return { files: files, off: async function () { await p.evaluate(function () { ['pt-gh', 'pt-gh-deleted', 'pt-gh-last'].forEach(function (k) { localStorage.removeItem(k); }); }); await p.unroute('https://api.github.com/**'); } };
  }
  async function waitFor(fn, msg) {
    for (var i = 0; i < 100; i++) { if (await fn()) return; await new Promise(function (r) { setTimeout(r, 100); }); }
    throw new Error('기다려도 되지 않음: ' + msg);
  }

  async function gitHubTest(env, opts, body) {
    var gh = await mockGitHub(env.page, opts);
    try { await body(gh); } finally { await gh.off(); }
  }

  t.test('GitHub: HTML 발표는 예전 앱이 모르는 이름으로 올리고, 다른 기기에서 그대로 받는다', async function (env) {
    var p = env.page;
    await importHTML(p);
    await gitHubTest(env, {}, async function (gh) {
      await p.reload(); await p.waitForSelector('#sync:not([hidden])');
      await waitFor(function () { return Object.keys(gh.files).length === 1; }, '올리기');
      var name = Object.keys(gh.files)[0];
      // 17판까지의 앱이 쓰던 규칙
      lib.assert(!/__([a-z0-9]{6,40})\.json$/i.test(name), '예전 앱이 읽으면 내용이 지워짐: ' + name);
      await p.waitForTimeout(500);
      await p.evaluate(async function () { var all = await Store.all(); await Store.remove(all[0].id); localStorage.removeItem('pt-gh-last'); });
      await p.reload(); await p.waitForSelector('.deck-row');
      var all = await p.evaluate(function () { return Store.all(); });
      lib.assert(all.length === 1 && all[0].html && all[0].html.src.indexOf('function show(n)') > -1);
    });
  });

  // 올리는 동안 고치면, 고친 것이 남고 다음 동기화에 올라가야 한다
  async function editWhileUploading(env) {
    var p = env.page, release, started = false;
    var gate = new Promise(function (r) { release = r; });
    await gitHubTest(env, { beforePut: function () { started = true; return gate; } }, async function (gh) {
      await p.reload(); await p.waitForSelector('#sync:not([hidden])');
      await waitFor(function () { return started; }, '올리기 시작');
      await p.evaluate(async function () { var d = (await Store.all())[0]; d.title = '올리는 중에 고침'; d.updatedAt = Date.now() + 1000; await Store.put(d); });
      release();
      await waitFor(async function () { return await p.evaluate(async function () { return !!(await Store.all())[0].gh; }); }, '올리기 끝');
      await p.waitForTimeout(500);
      lib.eq(await p.evaluate(async function () { return (await Store.all())[0].title; }), '올리는 중에 고침');
      await p.click('#sync');
      await waitFor(function () { return Object.keys(gh.files).some(function (k) { return gh.files[k].text.indexOf('올리는 중에 고침') > -1; }); }, '고친 것 올리기');
    });
  }

  t.test('GitHub: 올리는 동안 고친 내용이 덮어써지지 않는다(HTML 발표)', async function (env) {
    await importHTML(env.page);
    await editWhileUploading(env);
  });

  t.test('GitHub: 올리는 동안 고친 내용이 덮어써지지 않는다(보통 발표)', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await lib.newDeck(p, '보통 발표');
    await p.waitForTimeout(700);
    await p.evaluate(function () { location.hash = '#/'; });
    await p.waitForSelector('.deck-row');
    await editWhileUploading(env);
  });

  t.test('GitHub: HTML 편집 화면을 떠나면 올린다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await gitHubTest(env, {}, async function (gh) {
      // 목록 화면의 자동 맞춤(30초에 한 번)이 대신 올리지 않게
      await p.evaluate(function () { localStorage.setItem('pt-gh-last', String(Date.now())); });
      await p.reload(); await p.waitForSelector('#hx-frame');
      await p.frameLocator('#hx-frame').locator('[data-pt-cur] h2').waitFor();
      await p.frameLocator('#hx-frame').locator('#s1 h2').click();
      await p.keyboard.press('End'); await p.keyboard.type(' 올림');
      await p.evaluate(function () { location.hash = '#/'; });
      await waitFor(function () { return Object.keys(gh.files).some(function (k) { return gh.files[k].text.indexOf('첫 번째 장 올림') > -1; }); }, '올리기');
    });
  });

  t.test('큰 발표도 백업 되돌리기에서 사라지지 않고, 30MB를 넘기는 그림 바꾸기는 막는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    lib.assert(await p.evaluate(function () {
      var big = '<section class="slide">x</section>' + new Array(31 * 1024 * 1024 + 1).join(' ');
      return !!Model.cleanDeckFields({ html: { src: big, n: 1 } }, {}).html;
    }), '읽을 때 크기로 버리지 않음');
    var pad = '<!--' + new Array(30 * 1024 * 1024 - FIXTURE.length - 2000).join('x') + '-->';
    await importHTML(p, FIXTURE.replace('</body>', pad + '</body>'));
    await openFirst(p);
    var url = await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = c.height = 500;
      var x = c.getContext('2d'), d = x.createImageData(500, 500);
      for (var i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
      x.putImageData(d, 0, 0); return c.toDataURL('image/png');
    });
    await p.frameLocator('#hx-frame').locator('#s1 svg.art').click();
    await p.setInputFiles('#hx-pic-file', { name: 'n.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') });
    await p.waitForSelector('.toast.show:has-text("30MB")');
    lib.assert((await saved(p)).html.src.indexOf(RED) > -1, '원래 그림이 남아야 함');
  });

  t.test('앱에서 내보낸 파일은 30MB가 넘어도 다시 가져온다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    var html = '<!DOCTYPE html><html><body><script type="application/json" id="pt-deck">{"title":"큰 것","slides":[{"els":[]}]}</script><!--' +
      new Array(31 * 1024 * 1024).join('x') + '--></body></html>';
    await p.setInputFiles('#imp', htmlFile('큰것.html', html));
    await p.waitForSelector('.deck-row');
    lib.eq(await p.textContent('.deck-title'), '큰 것');
  });

  t.test('EUC-KR로 저장한 HTML도 글자가 깨지지 않는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    var head = '<!DOCTYPE html><html><head><meta charset="euc-kr"><title>', tail = '</title></head><body><section class="slide"><h2>x</h2></section></body></html>';
    var buf = Buffer.concat([Buffer.from(head), Buffer.from([0xC7, 0xD1, 0xB1, 0xDB]), Buffer.from(tail)]);
    await p.setInputFiles('#imp', { name: 'e.html', mimeType: 'text/html', buffer: buf });
    await p.waitForSelector('.deck-row');
    lib.eq(await p.textContent('.deck-title'), '한글');
    var d = await p.evaluate(async function () { return (await Store.all())[0]; });
    lib.assert(/charset="utf-8"/i.test(d.html.src), 'UTF-8로 저장하므로 선언도 바꿈');
  });

  t.test('Enter로 바꾼 줄이 저장한 파일에도 남고, 원본의 들여쓰기는 드러나지 않는다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>첫 번째 장</h2>', '<h2>\n      첫 번째 장\n    </h2>'));
    await openFirst(p);
    var f = p.frameLocator('#hx-frame');
    await f.locator('#s1 h2').click();
    lib.eq(await f.locator('#s1 h2').evaluate(function (e) { return e.innerText; }), '첫 번째 장');
    await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('둘째 줄');
    var out = await download(p, function () { return p.click('#hx-save'); });
    var pg = await standalone(env, out);
    lib.eq(await pg.evaluate(function () { return document.querySelector('h2').innerText; }), '첫 번째 장\n둘째 줄');
    await pg.close();
  });

  t.test('그림 전체를 바꿔도 단계·번호 속성과 다른 장이 쓰는 정의가 남는다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<svg width="100" height="100"><defs>', '<svg id="draw" data-from="2" width="100" height="100"><defs>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="1"]'); await p.click('#hx-steps button[data-k="2"]');
    await p.frameLocator('#hx-frame').locator('#draw').click();
    await p.setInputFiles('#hx-pic-file', { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(BLUE_B64, 'base64') });
    await p.frameLocator('#hx-frame').locator('img#draw').waitFor({ state: 'attached' });
    var d = await saved(p);
    lib.assert(/<img [^>]*data-from="2"/.test(d.html.src) && /<img [^>]*id="draw"/.test(d.html.src), '속성 유지');
    lib.assert(d.html.src.indexOf('id="g2"') > -1, '다른 장이 쓰는 그라데이션');
  });

  t.test('따옴표가 있는 url("#…")로 쓰는 정의도 장을 지울 때 남긴다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('</style>', '#s3 rect{fill:url("#g2")}</style>').replace('<rect width="100" height="100" fill="url(#g2)"/></svg></section></div>', '<rect width="100" height="100"/></svg></section></div>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="1"]'); await p.click('#hx-del'); await p.click('dialog button[value=ok]');
    await p.waitForFunction(function () { return document.querySelectorAll('#hx-list button[data-i]').length === 2; });
    lib.assert((await saved(p)).html.src.indexOf('id="g2"') > -1);
  });

  t.test('저장에 한 번 실패해도 나중에 다시 저장한다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await p.evaluate(function () {
      var P = IDBObjectStore.prototype, put = P.put;
      P.put = function () { P.put = put; throw new DOMException('가득 참', 'QuotaExceededError'); };
    });
    await p.frameLocator('#hx-frame').locator('#s1 h2').click();
    await p.keyboard.press('End'); await p.keyboard.type(' 다시');
    await p.waitForSelector('.toast.show:has-text("저장하지 못했습니다")');
    var id = await p.evaluate(function () { return location.hash.split('/')[2]; });
    await p.evaluate(function () { location.hash = '#/'; });
    await p.waitForSelector('.deck-row'); await p.waitForTimeout(500);
    lib.assert((await lib.storedDeck(p, id)).html.src.indexOf('첫 번째 장 다시') > -1);
  });

  t.test('picture 안의 그림을 바꾸면 화면에 보이는 그림이 바뀐다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>세 번째 장</h2>', '<h2>세 번째 장</h2><picture><source srcset="' + RED + '"><img id="pp" src="' + RED + '" width="50" height="50" alt=""></picture>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    await p.frameLocator('#hx-frame').locator('#pp').click();
    await p.setInputFiles('#hx-pic-file', { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(BLUE_B64, 'base64') });
    var d = await saved(p);
    lib.assert(d.html.src.indexOf('<source') < 0, '옛 그림을 가리키는 source가 없어야 함');
  });

  t.test('장마다 감싼 틀이 따로 있으면 틀째 순서를 바꾼다', async function (env) {
    var p = env.page;
    await importHTML(p, '<!DOCTYPE html><html><body><main><div id="w1"><section class="slide"><h2>가</h2></section></div><div id="w2"><section class="slide"><h2>나</h2></section></div></main></body></html>');
    await openFirst(p);
    await p.click('#hx-list button[data-i="1"]'); await p.click('#hx-up');
    lib.assert(/<div id="w2"><section class="slide"><h2>나<\/h2><\/section><\/div><div id="w1"><section class="slide"><h2>가/.test((await saved(p)).html.src));
  });

  t.test('내려받는 HTML은 브라우저가 앱 주소로 열 수 없는 형식으로 만든다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await p.evaluate(function () { window.__types = []; var make = URL.createObjectURL; URL.createObjectURL = function (b) { window.__types.push(b.type); return make.call(URL, b); }; });
    await download(p, function () { return p.click('#hx-save'); });
    await p.evaluate(function () { location.hash = '#/'; }); await p.waitForSelector('.deck-row');
    await exportedAppHTML(p);
    lib.eq(await p.evaluate(function () { return window.__types; }), ['application/octet-stream', 'application/octet-stream']);
  });

  t.test('그림 속 글: 안 바꾸면 모양 그대로, 바꾸면 누른 부분만 바뀐다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>세 번째 장</h2>', '<h2>세 번째 장</h2><svg id="tx" width="800" height="100"><text x="0" y="60" font-size="50">합계 <tspan fill="red">42</tspan> 개</text></svg>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    var text = p.frameLocator('#hx-frame').locator('#tx text');
    var open = function () { return text.click({ position: { x: 20, y: 20 } }); };
    await open(); await p.click('dialog button[value=ok]');
    await p.waitForTimeout(700);
    lib.assert((await lib.storedDeck(p)).html.src.indexOf('합계 <tspan fill="red">42</tspan> 개') > -1, '그대로');
    await open(); await p.locator('dialog input').nth(1).fill('57'); await p.click('dialog button[value=ok]');
    var d = await saved(p);
    lib.assert(d.html.src.indexOf('합계 <tspan fill="red">57</tspan> 개') > -1, d.html.src.slice(d.html.src.indexOf('id="tx"'), d.html.src.indexOf('id="tx"') + 200));
  });

  t.test('foreignObject 안의 글도 눌러 고친다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>세 번째 장</h2>', '<h2>세 번째 장</h2><svg width="600" height="120"><foreignObject width="600" height="120"><div id="fo">그림 안 설명</div></foreignObject></svg>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    await p.frameLocator('#hx-frame').locator('#fo').click();
    await p.keyboard.press('End'); await p.keyboard.type(' 고침');
    lib.assert((await saved(p)).html.src.indexOf('그림 안 설명 고침') > -1);
  });

  t.test('불러오지 못하고 매달린 그림이 있어도 바로 고칠 수 있다', async function (env) {
    var p = env.page;
    var held = [];
    await p.route('**/hang.png', function (r) { held.push(r); });
    await importHTML(p, FIXTURE.replace('<h2>세 번째 장</h2>', '<h2>세 번째 장</h2><img src="hang.png" alt="">'));
    await p.click('.deck-row a.deck-title');
    await p.frameLocator('#hx-frame').locator('[data-pt-cur] h2').waitFor({ timeout: 5000 });
    lib.assert(!(await p.frameLocator('#hx-frame').locator('#s3').isVisible()), '고른 장만 보임');
    for (var i = 0; i < held.length; i++) await held[i].fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(BLUE_B64, 'base64') }).catch(function () {});
    await p.unroute('**/hang.png');
  });

  t.test('발표는 고치던 장부터 시작하고, 저장 공간을 쓰는 발표 파일도 돈다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('var S=document', 'localStorage.setItem("x",localStorage.getItem("x")||"1");sessionStorage.getItem("y");var S=document'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    await p.click('#hx-present');
    var fr = await (await p.waitForSelector('#hx-show iframe')).contentFrame();
    await fr.waitForSelector('#s3.on', { timeout: 5000 });
    await p.click('#hx-exit');
    await p.waitForSelector('#hx-frame');
    dropHarnessErrors(env);
  });

  /* ---------- 두 번째 검토에서 나온 것 ---------- */
  function remoteDeck(id, title, at) {
    return JSON.stringify({ app: 'pt-tool', version: 2, id: id, title: title, theme: 'light', createdAt: at, updatedAt: at, slides: [{ els: [] }] });
  }
  async function syncNow(p) {
    await p.waitForSelector('#sync:not([hidden]):not([disabled])');
    await p.click('#sync');
    await p.waitForTimeout(200);
    await p.waitForSelector('#sync:not([disabled])');
    await p.waitForTimeout(200);
  }

  t.test('GitHub: 이름 바꾸기 중 지우기가 실패해도 다음에 바로잡고, 다른 발표도 받는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await lib.newDeck(p, '처음 이름');
    await p.waitForTimeout(700);
    await p.evaluate(function () { location.hash = '#/'; }); await p.waitForSelector('.deck-row');
    var opts = {};
    await gitHubTest(env, opts, async function (gh) {
      await p.reload(); await syncNow(p);
      await waitFor(function () { return Object.keys(gh.files).length === 1; }, '처음 올리기');
      await p.evaluate(async function () { var d = (await Store.all())[0]; d.title = '바꾼 이름'; d.updatedAt = Date.now() + 1000; await Store.put(d); });
      gh.files['decks/other__abcdefgh.json'] = { text: remoteDeck('abcdefgh', '다른 기기 발표', 5), sha: 'x1' };
      opts.failDelete = true;
      await syncNow(p);
      await syncNow(p);
      var names = Object.keys(gh.files).sort();
      lib.eq(names.length, 2, '파일: ' + names.join());
      lib.assert(names.some(function (n) { return n.indexOf('바꾼_이름') > -1; }) && !names.some(function (n) { return n.indexOf('처음_이름') > -1; }), names.join());
      var titles = await p.evaluate(async function () { return (await Store.all()).map(function (d) { return d.title; }).sort(); });
      lib.eq(titles, ['다른 기기 발표', '바꾼 이름']);
    });
    env.errors.splice(0, env.errors.length, ...env.errors.filter(function (e) { return e.indexOf('500') < 0; }));
  });

  async function deleteFirst(p) {
    await p.click('.deck-row [data-act="menu"]');
    await p.click('text=삭제');
    await p.waitForTimeout(300);
  }

  t.test('GitHub: 맞추는 중에 지운 발표는 다시 올라가지 않는다', async function (env) {
    var p = env.page, release, hold = false, waiting = false;
    var gate = new Promise(function (r) { release = r; });
    await importHTML(p);
    await gitHubTest(env, { beforeList: function () { if (!hold) return; waiting = true; return gate; } }, async function (gh) {
      await p.reload(); await syncNow(p);
      await waitFor(function () { return Object.keys(gh.files).length === 1; }, '처음 올리기');
      await p.evaluate(async function () { var d = (await Store.all())[0]; d.updatedAt = Date.now() + 1000; await Store.put(d); });
      hold = true;
      await p.click('#sync');
      await waitFor(function () { return waiting; }, '목록 읽기');
      await deleteFirst(p);
      hold = false; release();
      await p.waitForSelector('#sync:not([disabled])');
      await syncNow(p);
      lib.eq(Object.keys(gh.files), []);
      lib.eq(await p.evaluate(async function () { return (await Store.all()).length; }), 0);
    });
  });

  t.test('GitHub: 처음 올리는 중에 지운 발표도 저장소에서 지운다', async function (env) {
    var p = env.page, release, started = false;
    var gate = new Promise(function (r) { release = r; });
    await importHTML(p);
    await gitHubTest(env, { beforePut: function () { started = true; return gate; } }, async function (gh) {
      await p.reload();
      await waitFor(function () { return started; }, '올리기 시작');
      await deleteFirst(p);
      release();
      await p.waitForSelector('#sync:not([disabled])');
      await syncNow(p);
      lib.eq(Object.keys(gh.files), []);
      lib.eq(await p.evaluate(async function () { return (await Store.all()).length; }), 0);
    });
  });

  t.test('GitHub: 맞추는 중에 고친 예시 발표는 지우지 않는다', async function (env) {
    var p = env.page, release, hold = false, waiting = false;
    var gate = new Promise(function (r) { release = r; });
    await clearDecks(p);
    await p.evaluate(async function () {
      await Store.put({ id: 'samplexx01', title: '예시', theme: 'light', sample: true, createdAt: 10, updatedAt: 10, slides: [{ id: 'aaaaaaaa', els: [], notes: '', bg: '', bgImage: '' }] });
    });
    await gitHubTest(env, { beforeList: function () { if (!hold) return; waiting = true; return gate; } }, async function (gh) {
      gh.files['decks/other__abcdefgh.json'] = { text: remoteDeck('abcdefgh', '다른 기기 발표', 5), sha: 'x1' };
      await p.evaluate(function () { localStorage.setItem('pt-gh-last', String(Date.now())); });
      await p.reload(); await p.waitForSelector('#sync:not([hidden])');
      hold = true;
      await p.click('#sync');
      await waitFor(function () { return waiting; }, '목록 읽기');
      await p.evaluate(async function () { var d = await Store.get('samplexx01'); d.title = '내가 고친 예시'; d.updatedAt = 20; await Store.put(d); });
      hold = false; release();
      await p.waitForSelector('#sync:not([disabled])');
      await p.waitForTimeout(300);
      lib.eq(await p.evaluate(async function () { var d = await Store.get('samplexx01'); return d && d.title; }), '내가 고친 예시');
    });
  });

  t.test('HTML 편집 중 저장소에 더 새 판이 들어오면 덮어쓰지 않고 사본으로 남긴다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    var id = await p.evaluate(function () { return location.hash.split('/')[2]; });
    await p.evaluate(async function (id) {
      var d = await Store.get(id);
      d.html.src = d.html.src.replace('첫 번째 장', '다른 기기에서 고침'); d.updatedAt = Date.now() + 5000;
      await Store.put(d);
    }, id);
    await p.frameLocator('#hx-frame').locator('#s1 h2').click();
    await p.keyboard.press('End'); await p.keyboard.type(' 여기서');
    await p.waitForSelector('.toast.show:has-text("사본")');
    await p.waitForTimeout(700);
    var all = await p.evaluate(function () { return Store.all(); });
    lib.eq(all.length, 2);
    var theirs = all.filter(function (d) { return d.id === id; })[0], mine = all.filter(function (d) { return d.id !== id; })[0];
    lib.assert(theirs.html.src.indexOf('다른 기기에서 고침') > -1, '새 판은 그대로');
    lib.assert(mine.html.src.indexOf('첫 번째 장 여기서') > -1, '내가 친 것은 사본에');
    lib.eq(await p.evaluate(function () { return location.hash.split('/')[2]; }), mine.id);
  });

  // h2 자리에 다른 내용을 넣고, 고를 곳을 눌러 끝에 글을 친 뒤 저장된 원본을 돌려준다
  async function typeAt(env, body, target, text, keys) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>첫 번째 장</h2>', '<h2>첫 번째 장</h2>' + body));
    await openFirst(p);
    await p.frameLocator('#hx-frame').locator(target).click({ position: { x: 3, y: 3 } });
    await p.keyboard.press('End');
    if (keys) for (var i = 0; i < keys.length; i++) await p.keyboard.press(keys[i]);
    await p.keyboard.type(text);
    return (await saved(p)).html.src;
  }

  t.test('글 조각 하나를 고쳐도 옆 낱말과 띄어쓰기가 남는다', async function (env) {
    var src = await typeAt(env, '<h3><span id="a1" style="display:inline">화재 </span><span style="color:red">안전</span></h3>', '#a1', '!');
    lib.assert(/화재 !?<\/span>|화재 !<\/span>|!화재 <\/span>/.test(src), src.slice(src.indexOf('id="a1"') - 10, src.indexOf('id="a1"') + 120));
  });

  t.test('단추·숨긴 것 사이의 띄어쓰기가 남는다', async function (env) {
    var src = await typeAt(env, '<p id="pk">고르기 <button type="button">예</button> <button type="button">아니오</button> <span style="display:none">숨김</span> 끝</p>', '#pk', '!');
    lib.assert(src.indexOf('</button> <button') > -1, '단추 사이: ' + src.slice(src.indexOf('id="pk"'), src.indexOf('id="pk"') + 200));
  });

  t.test('그림 속 글에 줄바꿈이 있어도 안 바꾸면 그대로다', async function (env) {
    var p = env.page;
    await importHTML(p, FIXTURE.replace('<h2>세 번째 장</h2>', '<h2>세 번째 장</h2><svg id="tx" width="800" height="100"><text x="0" y="60" font-size="50">화재\n안전</text></svg>'));
    await openFirst(p);
    await p.click('#hx-list button[data-i="2"]');
    await p.frameLocator('#hx-frame').locator('#tx text').click({ position: { x: 20, y: 20 } });
    lib.eq(await p.inputValue('dialog input[name=v]'), '화재 안전');
    await p.click('dialog button[value=ok]');
    await p.waitForTimeout(700);
    lib.assert((await lib.storedDeck(p)).html.src.indexOf('화재\n안전') > -1);
  });

  t.test('그림 앞에서 누른 Enter가 남는다', async function (env) {
    var src = await typeAt(env, '<p id="cap">설명<img src="' + RED + '" width="20" height="20" alt=""></p>', '#cap', '', ['Home']);
    var p = env.page, f = p.frameLocator('#hx-frame');
    // 그림 바로 앞(글 끝)에 커서를 두고 줄을 바꾼다
    await f.locator('#cap').evaluate(function (el) {
      var r = el.ownerDocument.createRange(), s = el.ownerDocument.getSelection();
      r.setStart(el.firstChild, el.firstChild.length); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    });
    await p.keyboard.press('Enter');
    src = (await saved(p)).html.src;
    lib.assert(/설명<br[^>]*><img/.test(src), src.slice(src.indexOf('id="cap"'), src.indexOf('id="cap"') + 120));
  });

  t.test('안쪽의 pre 글은 줄바꿈 문자 그대로 둔다', async function (env) {
    var src = await typeAt(env, '<div id="mix">설명 <span style="white-space:pre">가\n나</span></div>', '#mix', '!');
    lib.assert(/가!?\n!?나/.test(src), src.slice(src.indexOf('id="mix"'), src.indexOf('id="mix"') + 120));
  });

  t.test('저장에 실패하면 손대지 않아도 잠시 뒤 다시 저장한다', async function (env) {
    var p = env.page;
    await importHTML(p); await openFirst(p);
    await p.evaluate(function () {
      var P = IDBObjectStore.prototype, put = P.put;
      P.put = function () { P.put = put; throw new DOMException('가득 참', 'QuotaExceededError'); };
    });
    await p.frameLocator('#hx-frame').locator('#s1 h2').click();
    await p.keyboard.press('End'); await p.keyboard.type(' 재시도');
    await p.waitForSelector('.toast.show:has-text("저장하지 못했습니다")');
    await waitFor(async function () { return (await lib.storedDeck(p)).html.src.indexOf('첫 번째 장 재시도') > -1; }, '다시 저장');
  });

  t.test('IndexedDB를 못 쓰는 브라우저에서도 저장한 발표가 목록에 나온다', async function (env) {
    var page = await env.context.newPage(), errors = [];
    page.on('pageerror', function (e) { errors.push(e.message); });
    await page.addInitScript(function () { Object.defineProperty(window, 'indexedDB', { value: undefined }); });
    await page.goto(env.server.url);
    await page.waitForSelector('#new');
    var out = await page.evaluate(async function () {
      await Store.put({ id: 'lsdeck0001', title: '가', slides: [], updatedAt: 1 });
      await Store.update('lsdeck0001', function (d) { d.title = '나'; return d; });
      var all = await Store.all(), one = await Store.get('lsdeck0001');
      await Store.remove('lsdeck0001');
      localStorage.removeItem('pt-tool-decks');
      return [Array.isArray(all), one && one.title];
    });
    await page.close();
    lib.eq(out, [true, '나']);
    lib.eq(errors, []);
  });

  /* ---------- 세 번째 검토에서 나온 것 ---------- */
  t.test('이름 바꾸기는 저장된 최신 내용을 지킨다', async function (env) {
    var p = env.page;
    await importHTML(p);
    await p.evaluate(async function () {
      var d = (await Store.all())[0];
      d.html.src = d.html.src.replace('첫 번째 장', '그 사이에 받은 새 내용'); d.updatedAt = Date.now() + 1000;
      await Store.put(d);
    });
    await p.click('.deck-row [data-act="menu"]');
    await p.click('text=이름 바꾸기');
    await p.fill('dialog input[name=v]', '새 이름');
    await p.click('dialog button[value=ok]');
    await p.waitForTimeout(400);
    var d = await p.evaluate(async function () { return (await Store.all())[0]; });
    lib.eq(d.title, '새 이름');
    lib.assert(d.html.src.indexOf('그 사이에 받은 새 내용') > -1, '새 내용이 옛 것으로 덮였음');
  });

  t.test('GitHub: 일부가 실패해도 받은 것은 목록에 보인다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await gitHubTest(env, {}, async function (gh) {
      gh.files['decks/good__abcdefgh.json'] = { text: remoteDeck('abcdefgh', '받아지는 발표', 5), sha: 'x1' };
      gh.files['decks/bad__zzzzzzzz.json'] = { text: '{깨진 파일', sha: 'x2' };
      await p.evaluate(function () { localStorage.setItem('pt-gh-last', String(Date.now())); });
      await p.reload(); await syncNow(p);
      await p.waitForSelector('.deck-row:has-text("받아지는 발표")', { timeout: 3000 });
    });
  });

  t.test('GitHub: 지우는 중에 되돌리면 발표가 남는다', async function (env) {
    var p = env.page, release, hold = false, waiting = false;
    var gate = new Promise(function (r) { release = r; });
    await importHTML(p);
    await gitHubTest(env, { beforeDelete: function () { if (!hold) return; waiting = true; return gate; } }, async function (gh) {
      await p.reload(); await syncNow(p);
      await waitFor(function () { return Object.keys(gh.files).length === 1; }, '처음 올리기');
      await deleteFirst(p);
      hold = true;
      await p.click('#sync');
      await waitFor(function () { return waiting; }, '저장소에서 지우기');
      await p.click('text=되돌리기');
      await p.waitForTimeout(300);
      hold = false; release();
      await p.waitForSelector('#sync:not([disabled])');
      await syncNow(p);
      await syncNow(p);
      lib.eq(await p.evaluate(async function () { return (await Store.all()).length; }), 1);
      lib.eq(Object.keys(gh.files).length, 1);
    });
  });

  t.test('HTML 발표가 아닌 파일은 알리고 넣지 않는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await p.setInputFiles('#imp', htmlFile('빈.html', '   '));
    await p.waitForSelector('.toast.show');
    lib.eq(await p.locator('.deck-row').count(), 0);
  });
};
