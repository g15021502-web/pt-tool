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

  t.test('HTML 발표가 아닌 파일은 알리고 넣지 않는다', async function (env) {
    var p = env.page;
    await clearDecks(p);
    await p.setInputFiles('#imp', htmlFile('빈.html', '   '));
    await p.waitForSelector('.toast.show');
    lib.eq(await p.locator('.deck-row').count(), 0);
  });
};
