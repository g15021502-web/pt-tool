/* 글 도구 묶음 시험: 글 속 링크(정리·편집·발표·내보내기), 찾기·바꾸기, 첨자·서식 지우기, 문단 간격, 목록 모양, 기호, 맞춤법 밑줄 */
'use strict';
var fs = require('fs');
var path = require('path');
var os = require('os');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var SHOTS = process.env.PT_SHOTS || '/tmp/claude-0/s/069951259565/scratchpad/shots/text';
  try { fs.mkdirSync(SHOTS, { recursive: true }); } catch (e) {}

  async function open(env, title) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, title || '글 도구 시험');
    return p;
  }
  function settle(p) { return p.waitForTimeout(900); }
  // 글상자를 넣고 id를 돌려준다
  function addText(p, html, o) {
    return p.evaluate(function (a) {
      var e = Model.textEl(a.x || 200, a.y || 200, a.w || 900, a.h || 300, { html: a.html, fs: a.fs || 44 });
      if (a.s) for (var k in a.s) e.s[k] = a.s[k];
      window.__api.insert(e); return e.id;
    }, { html: html, x: o && o.x, y: o && o.y, w: o && o.w, h: o && o.h, fs: o && o.fs, s: o && o.s });
  }
  function elOf(p, id) { return p.evaluate(function (id) { return JSON.parse(JSON.stringify(window.__api.byId(id))); }, id); }
  async function edit(p, id) {
    await p.evaluate(function (id) { window.__api.setSel([id]); window.__api.beginEdit(id); }, id);
    await p.waitForSelector('#canvas .tc[contenteditable="true"]');
  }
  async function selWord(p, word, which) {
    var ok = await p.evaluate(function (a) {
      var tc = document.querySelector('#canvas .tc[contenteditable="true"]'), tw = document.createTreeWalker(tc, NodeFilter.SHOW_TEXT), n, k = 0;
      while ((n = tw.nextNode())) {
        var i = n.nodeValue.indexOf(a.w);
        if (i > -1 && k++ >= (a.n || 0)) { var r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + a.w.length); var s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; }
      }
      return false;
    }, { w: word, n: which });
    assert(ok, '글에서 "' + word + '"를 찾지 못함');
    await p.waitForTimeout(80);
  }
  async function caretIn(p, word) {   // 글자 가운데에 커서만 둔다
    await p.evaluate(function (w) {
      var tc = document.querySelector('#canvas .tc[contenteditable="true"]'), tw = document.createTreeWalker(tc, NodeFilter.SHOW_TEXT), n;
      while ((n = tw.nextNode())) { var i = n.nodeValue.indexOf(w); if (i > -1) { var r = document.createRange(); r.setStart(n, i + 1); r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } }
    }, word);
    await p.waitForTimeout(80);
  }
  async function dlgFill(p, v, btn) {
    await p.waitForSelector('dialog[open]');
    if (v != null) await p.fill('dialog input[name=v]', v);
    await p.click('dialog button[value=' + (btn || 'ok') + ']');
    await p.waitForSelector('dialog', { state: 'detached' });
  }
  // 시험용 발표를 저장소에 바로 넣는다. spec = [{ els: [{ html, ... } | 요소], notes }]
  function mk(p, spec) {
    return p.evaluate(function (spec) {
      var slides = spec.map(function (s) {
        var els = (s.els || []).map(function (x) {
          if (x.type) return Model.cleanEl(x);
          var e = Model.textEl(x.x || 160, x.y || 160, x.w || 1200, x.h || 300, { html: x.html, fs: x.fs || 48 });
          if (x.act) e.act = x.act;
          if (x.s) for (var k in x.s) e.s[k] = x.s[k];
          return e;
        });
        var sl = Model.newSlide(els); sl.notes = s.notes || ''; return sl;
      });
      var id = 'tx' + Math.random().toString(36).slice(2, 9);
      return Store.put({ id: id, version: 2, title: '글 도구', theme: 'light', createdAt: 1, updatedAt: 1, slides: slides }).then(function () { return id; });
    }, spec);
  }
  async function openDeck(env, id) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await env.goto('#/edit/' + id);
    await p.waitForSelector('#canvas .slide');
    return p;
  }
  function curSlide(p) { return p.evaluate(function () { return window.__api.cur(); }); }
  function deckJSON(p) { return p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.deck.slides)); }); }

  /* ---------- 정리(sanitize·자료 형식) ---------- */
  t.test('정리: 링크는 http(s) 주소 하나만 남고, 나쁜 주소·다른 속성·겹친 링크는 지워진다', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await p.evaluate(function () {
      var S = Model.sanitize;
      return {
        ok: S('가<a href="https://example.com/a?x=1&y=2" target="_blank" onclick="alert(1)" style="color:red" class="k">링크</a>나'),
        js: S('<a href="javascript:alert(1)">나쁜</a>'),
        data: S('<a href="data:text/html,x">나쁜</a>'),
        rel: S('<a href="/상대">상대</a>'),
        none: S('<a>주소 없음</a>'),
        nested: S('<a href="https://a.com">바깥<a href="https://b.com">안쪽</a></a>'),
        long: S('<a href="https://a.com/' + new Array(600).join('x') + '">길다</a>'),
        empty: S('<a href="https://a.com"></a>'),
        inner: S('<a href="https://a.com"><b>굵게</b> 글</a>'),
        script: S('<a href="https://a.com"><script>alert(1)</script>글</a>'),
        quote: S('<a href=\'https://a.com/"x\'>따옴표</a>'),
        ls: S('<ul style="list-style-type:hangul"><li>가</li></ul><ol style="list-style-type:lower-alpha"><li>나</li></ol>'),
        lsDash: S('<ul style="list-style-type:\'– \'"><li>가</li></ul>'),
        lsBad: S('<ul style="list-style-type:url(x)"><li>가</li></ul><ul style="list-style-type:upper-roman"><li>나</li></ul>')
      };
    });
    eq(r.ok, '가<a href="https://example.com/a?x=1&amp;y=2">링크</a>나');
    eq(r.js, '나쁜'); eq(r.data, '나쁜'); eq(r.rel, '상대'); eq(r.none, '주소 없음');
    eq(r.nested, '<a href="https://a.com">바깥</a><a href="https://b.com">안쪽</a>');   // 브라우저가 겹친 링크를 둘로 나눔
    eq(r.long, '길다'); eq(r.empty, '');
    eq(r.inner, '<a href="https://a.com"><b>굵게</b> 글</a>');
    assert(r.script.indexOf('script') < 0 && r.script.indexOf('<a href="https://a.com">') === 0, '링크 안 스크립트 제거: ' + r.script);
    assert(r.quote.indexOf('"x') < 0 || r.quote.indexOf('<a') < 0, '따옴표가 든 주소는 링크가 아님: ' + r.quote);
    assert(r.ls.indexOf('list-style-type:hangul') > -1 && r.ls.indexOf('list-style-type:lower-alpha') > -1, '허용한 목록 모양 유지: ' + r.ls);
    assert(r.lsDash.indexOf('list-style-type') > -1, '줄표 목록 모양 유지: ' + r.lsDash);
    assert(r.lsBad.indexOf('list-style-type') < 0, '허용하지 않은 목록 모양 제거: ' + r.lsBad);
  });

  t.test('정리: 문단 간격 s.ps는 0~3으로, 없거나 0이면 예전 모양 그대로', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await p.evaluate(function () {
      function clean(ps) { var e = Model.textEl(0, 0, 400, 100, { html: '<div>가</div><div>나</div>' }); if (ps !== undefined) e.s.ps = ps; return Model.cleanEl(JSON.parse(JSON.stringify(e))); }
      var base = Model.textEl(0, 0, 400, 100, {});
      return {
        none: 'ps' in clean(undefined).s, zero: 'ps' in clean(0).s, neg: 'ps' in clean(-2).s, bad: 'ps' in clean('abc').s,
        half: clean(0.5).s.ps, big: clean(9).s.ps,
        oldStyle: Render.textStyle(base.s),
        newNone: Render.elHTML(clean(undefined), false, true).indexOf('--ps') > -1,
        newHas: Render.elHTML(clean(0.5), false, true).indexOf('--ps:0.5em') > -1
      };
    });
    eq([r.none, r.zero, r.neg, r.bad], [false, false, false, false]);
    eq(r.half, 0.5); eq(r.big, 3);
    assert(r.oldStyle.indexOf('--ps') < 0, '값이 없으면 스타일에 --ps가 붙지 않음: ' + r.oldStyle);
    eq(r.newNone, false); eq(r.newHas, true);
  });

  /* ---------- 링크: 편집 ---------- */
  t.test('링크: 글자를 고르고 Ctrl+K로 걸기, 주소 고치기, 없애기, 새로고침 뒤 유지', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>첫 줄 누르면 열리는 곳 입니다</div>');
    await edit(p, id);
    await selWord(p, '누르면');
    await p.keyboard.press('Control+k');
    await p.waitForSelector('dialog[open]');
    eq(await p.textContent('dialog h2'), '링크 걸기');
    // 잘못된 주소는 닫히지 않고 알림
    await p.fill('dialog input[name=v]', 'javascript:alert(1)');
    await p.click('dialog button[value=ok]');
    assert(await p.locator('dialog[open]').count() === 1, '잘못된 주소는 창이 닫히지 않음');
    assert(await p.locator('dialog .lk-err').isVisible(), '안내 문구가 보임');
    await p.fill('dialog input[name=v]', 'example.com/a');   // 주소만 쓰면 https를 붙임
    await p.click('dialog button[value=ok]');
    await p.waitForSelector('dialog', { state: 'detached' });
    var e = await elOf(p, id);
    assert(e.html.indexOf('<a href="https://example.com/a">누르면</a>') > -1, '링크가 걸림: ' + e.html);
    // 편집 중 링크를 눌러도 이동하지 않고 밑줄·주색
    var st = await p.evaluate(function () { var a = document.querySelector('#canvas .tc a'); var c = getComputedStyle(a); return { u: c.textDecorationLine, col: c.color, ptr: c.pointerEvents }; });
    eq(st.u, 'underline'); eq(st.col, 'rgb(31, 95, 173)');
    // 주소 고치기
    await caretIn(p, '누르면');
    await p.keyboard.press('Control+k');
    await p.waitForSelector('dialog[open]');
    eq(await p.textContent('dialog h2'), '링크 고치기');
    eq(await p.inputValue('dialog input[name=v]'), 'https://example.com/a');
    await dlgFill(p, 'https://example.org/b');
    e = await elOf(p, id);
    assert(e.html.indexOf('<a href="https://example.org/b">누르면</a>') > -1, '주소 고침: ' + e.html);
    // 없애기
    await caretIn(p, '누르면');
    await p.keyboard.press('Control+k');
    await dlgFill(p, null, 'remove');
    e = await elOf(p, id);
    assert(e.html.indexOf('<a') < 0 && e.html.indexOf('누르면') > -1, '링크 없앰, 글은 그대로: ' + e.html);
    // 다시 걸고 끝낸 뒤 저장·새로고침
    await selWord(p, '열리는');
    await p.keyboard.press('Control+k');
    await dlgFill(p, 'https://example.com/c');
    await p.keyboard.press('Escape');
    await settle(p);
    var s1 = await lib.storedDeck(p);
    assert(JSON.stringify(s1.slides[0].els).indexOf('<a href=\\"https://example.com/c\\">열리는</a>') > -1, '저장됨');
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await p.reload(); await p.waitForSelector('#canvas .slide');
    assert(await p.locator('#canvas .tc a[href="https://example.com/c"]').count() === 1, '새로고침 뒤에도 링크가 남음');
  });

  t.test('링크: 삽입 탭 「링크」(글자 고르지 않고 커서만이면 주소를 글로), 편집 화면에서 눌러도 이동하지 않음', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>앞 뒤</div>');
    await edit(p, id);
    await caretIn(p, '앞');
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=text-link]');
    await dlgFill(p, 'https://example.net/');
    var e = await elOf(p, id);
    assert(e.html.indexOf('<a href="https://example.net/">https://example.net/</a>') > -1, '커서만 있으면 주소가 글로 들어감: ' + e.html);
    await p.keyboard.press('Escape');
    // 글을 고치지 않을 때 링크를 눌러도 같은 화면에 머문다
    var url0 = p.url();
    await p.click('#canvas .tc a');
    await p.waitForTimeout(200);
    eq(p.url(), url0);
    assert(await p.locator('#canvas .slide').count() === 1, '편집 화면에 그대로 있음');
    eq(await p.evaluate(function () { return window.__api.sel().length; }), 1);
  });

  t.test('링크: 요소 하나를 고른 상태에서는 요소 전체에 「누르면 웹 주소 열기」', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>누르세요</div>');
    await p.evaluate(function (id) { window.__api.endEdit(); window.__api.setSel([id]); }, id);
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=text-link]');
    eq(await p.textContent('dialog h2'), '누르면 웹 주소 열기');
    await dlgFill(p, 'https://example.com/whole');
    var e = await elOf(p, id);
    eq(e.act, { t: 'url', href: 'https://example.com/whole' });
    // 다시 열면 현재 주소가 들어 있고 없앨 수 있다
    await p.click('#rpanel-insert [data-c=text-link]');
    eq(await p.inputValue('dialog input[name=v]'), 'https://example.com/whole');
    await dlgFill(p, null, 'remove');
    e = await elOf(p, id);
    assert(!e.act, '연결이 없어짐');
    await p.evaluate(function () { window.__api.undo(); });
    e = await elOf(p, id);
    eq(e.act, { t: 'url', href: 'https://example.com/whole' });
  });

  /* ---------- 링크: 발표 화면·내보낸 HTML ---------- */
  t.test('발표 화면: 링크를 누르면 새 창이 열리고 장은 넘어가지 않는다(레이저가 켜져 있으면 열리지 않음)', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, [
      { els: [{ html: '<div>누르면 <a href="https://example.com/p">여기</a> 입니다</div>' }] },
      { els: [{ html: '<div>둘째 장</div>' }] }
    ]);
    await env.goto('#/present/' + id);
    await p.waitForSelector('#show .slide');
    await p.waitForTimeout(450);
    await p.evaluate(function () { window.__opened = []; window.open = function (u, n, f) { window.__opened.push([u, n, f]); return null; }; });
    assert(await p.locator('#show a[href]').count() === 1, '발표 화면에 링크가 그려짐');
    var pos0 = await p.textContent('#pos');
    await p.click('#show a[href]');
    await p.waitForTimeout(500);
    eq(await p.textContent('#pos'), pos0);
    eq(await p.evaluate(function () { return window.__opened; }), [['https://example.com/p', '_blank', 'noopener']]);
    assert(p.url().indexOf('#/present/') > -1, '화면이 그대로');
    // 링크 밖을 누르면 예전처럼 다음 장
    await p.mouse.click(1250, 500);
    await p.waitForTimeout(500);
    assert((await p.textContent('#pos')) !== pos0, '링크 밖을 누르면 넘어감');
    // 키보드: 링크에 초점이 있을 때 Enter는 링크를 연다
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500);
    await p.evaluate(function () { window.__opened = []; document.querySelector('#show a[href]').focus(); });
    await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    eq(await p.evaluate(function () { return window.__opened.length; }), 1);
    eq(await p.textContent('#pos'), pos0);
    // 레이저를 켜면 링크도 열리지 않고 장도 넘어가지 않는다
    await p.evaluate(function () { window.__opened = []; });
    await p.keyboard.press('l'); await p.waitForTimeout(200);
    var b = await p.locator('#show a[href]').boundingBox();
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(400);
    eq(await p.evaluate(function () { return window.__opened.length; }), 0);
    eq(await p.textContent('#pos'), pos0);
  });

  t.test('내보낸 HTML: 링크가 들어 있고 눌러도 장이 넘어가지 않으며 새 창으로 열린다', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, [
      { els: [{ html: '<div>누르면 <a href="https://example.com/x">여기</a> 입니다</div>' }] },
      { els: [{ html: '<div>둘째 장</div>' }] }
    ]);
    await env.goto('#/edit/' + id);
    await p.waitForSelector('#canvas .slide');
    var dl = p.waitForEvent('download');
    await p.click('#exp');
    await p.click('.menu button:has-text("HTML 파일로")');
    var d = await dl;
    var f = path.join(os.tmpdir(), 'pt-text-' + Date.now() + '.html');
    await d.saveAs(f);
    var html = fs.readFileSync(f, 'utf8');
    assert(html.indexOf('href=\\"https://example.com/x\\"') > -1, '파일에 링크가 들어감');
    assert(html.indexOf('.tc a{') > -1, '링크 모양 CSS가 들어감');
    var x = await env.context.newPage();
    var errs = [];
    x.on('console', function (m) { if (m.type() === 'error') errs.push(m.text()); });
    x.on('pageerror', function (e) { errs.push(e.message); });
    await x.goto('file://' + f); await x.waitForTimeout(500);
    await x.evaluate(function () { window.__opened = []; window.open = function (u, n, f) { window.__opened.push([u, n, f]); return null; }; });
    eq(await x.textContent('.num'), '1 / 2');
    await x.click('a[href]'); await x.waitForTimeout(500);
    eq(await x.textContent('.num'), '1 / 2');
    eq(await x.evaluate(function () { return window.__opened; }), [['https://example.com/x', '_blank', 'noopener']]);
    await x.mouse.click(1250, 500); await x.waitForTimeout(500);
    eq(await x.textContent('.num'), '2 / 2');
    eq(errs, []);
    await x.close();
  });

  /* ---------- 위·아래 첨자, 서식 지우기 ---------- */
  t.test('첨자와 서식 지우기: 고치는 중 고른 글자, 요소 전체, 표 칸', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>H2O 와 <b>굵은</b> <span style="color:#ff0000">빨강</span> 글</div>');
    await edit(p, id);
    await selWord(p, '2');
    await p.click('#rpanel-home [data-c=subscript]');
    var e = await elOf(p, id);
    assert(e.html.indexOf('H<sub>2</sub>O') > -1, '아래 첨자: ' + e.html);
    assert((await p.getAttribute('#rpanel-home [data-c=subscript]', 'aria-pressed')) === 'true', '커서가 첨자 안이면 눌린 표시');
    await p.click('#rpanel-home [data-c=subscript]');
    e = await elOf(p, id);
    assert(e.html.indexOf('<sub>') < 0, '다시 누르면 풀림: ' + e.html);
    await selWord(p, 'O');
    await p.click('#rpanel-home [data-c=superscript]');
    e = await elOf(p, id);
    assert(e.html.indexOf('<sup>O</sup>') > -1, '위 첨자: ' + e.html);
    // 서식 지우기(고른 글자)
    await selWord(p, '굵은');
    await p.click('#rpanel-home [data-c=removeFormat]');
    e = await elOf(p, id);
    assert(e.html.indexOf('<b>') < 0 && e.html.indexOf('굵은') > -1 && e.html.indexOf('color:') > -1, '고른 글자의 굵게만 지워짐: ' + e.html);
    await p.keyboard.press('Escape');
    // 요소 전체 서식 지우기
    await p.evaluate(function (id) { window.__api.setSel([id]); }, id);
    await p.click('#rpanel-home [data-c=removeFormat]');
    e = await elOf(p, id);
    assert(!/<(b|i|u|s|sub|sup|span)[ >]/.test(e.html) && e.html.indexOf('color') < 0, '안쪽 서식이 모두 지워짐: ' + e.html);
    eq(e.s.fs, 44);
    assert(e.html.indexOf('빨강') > -1 && e.html.indexOf('H2O') > -1, '글은 그대로');
    // 요소 전체에 첨자
    await p.click('#rpanel-home [data-c=superscript]');
    e = await elOf(p, id);
    assert(e.html.indexOf('<sup>') > -1, '요소 전체 위 첨자: ' + e.html);
    await p.evaluate(function () { window.__api.undo(); });
    e = await elOf(p, id);
    assert(e.html.indexOf('<sup>') < 0, '실행 취소');
  });

  t.test('첨자·서식 지우기·목록 모양은 표 칸 안에서도 된다', async function (env) {
    var p = await open(env);
    var tid = await p.evaluate(function () {
      var e = Model.cleanEl({ id: 'tbl0001', type: 'table', x: 200, y: 200, w: 900, h: 200, rows: 2, cols: 2,
        cells: [[{ html: 'H2O' }, { html: '<b>굵게</b> 글' }], [{ html: '가' }, { html: '나' }]] });
      window.__api.insert(e); return e.id;
    });
    var b = await p.locator('#canvas td[data-r="0"][data-c="0"]').boundingBox();
    await p.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
    await p.waitForSelector('#canvas .tbc[contenteditable="true"]');
    await p.evaluate(function () {
      var tc = document.querySelector('#canvas .tbc[contenteditable="true"]'), n = tc.firstChild;
      var r = document.createRange(); r.setStart(n, 1); r.setEnd(n, 2); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await p.waitForTimeout(100);
    await p.click('#rpanel-home [data-c=subscript]');
    var e = await elOf(p, tid);
    assert(e.cells[0][0].html.indexOf('<sub>2</sub>') > -1, '표 칸 아래 첨자: ' + e.cells[0][0].html);
    // 목록 모양
    await p.click('#rpanel-home [data-c=text-ol-style]');
    await p.click('.menu button:has-text("가. 나. 다.")');
    await p.waitForTimeout(100);
    e = await elOf(p, tid);
    assert(/<ol[^>]*list-style-type:\s*hangul/.test(e.cells[0][0].html), '표 칸 목록 모양: ' + e.cells[0][0].html);
  });

  /* ---------- 문단 간격 ---------- */
  t.test('문단 간격: 서식 칸 입력, 값이 없으면 예전과 같은 모양, 실행 취소, 새로고침 뒤 유지, 내보내기에 반영', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>첫째</div><div>둘째</div><div>셋째</div>');
    await p.evaluate(function (id) { window.__api.endEdit(); window.__api.setSel([id]); }, id);
    var gaps = function () { return p.evaluate(function (id) { var d = document.querySelectorAll('#canvas .el[data-id="' + id + '"] .tc>div'); return [d[1].getBoundingClientRect().top - d[0].getBoundingClientRect().bottom, d[2].getBoundingClientRect().top - d[1].getBoundingClientRect().bottom].map(function (v) { return v / document.querySelector('#canvas')._s; }); }, id); };
    var g0 = await gaps();
    assert(Math.abs(g0[0]) < 1, '값이 없으면 간격 0: ' + g0);
    var e = await elOf(p, id);
    assert(!('ps' in e.s), '값이 없으면 자료에 항목도 없음');
    assert((await p.getAttribute('#canvas .el[data-id="' + id + '"] .tc', 'style')).indexOf('--ps') < 0, '값이 없으면 스타일에도 없음');
    await p.fill('#panel [data-n=ps]', '0.5');
    await p.press('#panel [data-n=ps]', 'Tab');
    e = await elOf(p, id);
    eq(e.s.ps, 0.5);
    var g1 = await gaps();
    assert(g1[0] > 21 && g1[0] < 23, '0.5em(44px의 절반=22px) 간격: ' + g1[0]);
    // 범위 밖은 끝값으로
    await p.fill('#panel [data-n=ps]', '9');
    await p.press('#panel [data-n=ps]', 'Tab');
    eq((await elOf(p, id)).s.ps, 3);
    await p.fill('#panel [data-n=ps]', '0');
    await p.press('#panel [data-n=ps]', 'Tab');
    e = await elOf(p, id);
    assert(!('ps' in e.s), '0이면 항목이 지워짐');
    await p.evaluate(function () { window.__api.undo(); });
    eq((await elOf(p, id)).s.ps, 3);
    await p.fill('#panel [data-n=ps]', '1');
    await p.press('#panel [data-n=ps]', 'Tab');
    await settle(p);
    await p.reload(); await p.waitForSelector('#canvas .slide');
    var st = await lib.storedDeck(p);
    eq(st.slides[0].els.filter(function (x) { return x.id === id; })[0].s.ps, 1);
    var html = await p.evaluate(function (sl) { return Render.slideHTML(Model.cleanSlide(sl), 'light', { play: true }); }, st.slides[0]);
    assert(html.indexOf('--ps:1em') > -1, '발표·내보내기 HTML에 간격이 들어감');
  });

  /* ---------- 목록 모양 ---------- */
  t.test('목록 모양: 번호 3가지·글머리 3가지, 요소 전체와 커서가 있는 목록, 새로고침 뒤 유지', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>항목 1</div><div>항목 2</div>');
    await p.evaluate(function (id) { window.__api.endEdit(); window.__api.setSel([id]); }, id);
    // 목록이 없는 요소 전체: 줄마다 항목이 된다
    await p.click('#rpanel-home [data-c=text-ol-style]');
    await p.click('.menu button:has-text("가. 나. 다.")');
    var e = await elOf(p, id);
    assert(/^<ol style="list-style-type:\s*hangul;?"><li>항목 1<\/li><li>항목 2<\/li><\/ol>$/.test(e.html), '번호 목록으로 바뀜: ' + e.html);
    var marker = await p.evaluate(function () { return getComputedStyle(document.querySelector('#canvas .tc li')).listStyleType; });
    eq(marker, 'hangul');
    for (var i = 0, names = [['a. b. c.', 'lower-alpha'], ['1. 2. 3.', 'decimal']]; i < names.length; i++) {
      await p.click('#rpanel-home [data-c=text-ol-style]');
      await p.click('.menu button:has-text("' + names[i][0] + '")');
      e = await elOf(p, id);
      assert(e.html.indexOf('list-style-type:' + (e.html.indexOf(' ' + names[i][1]) > -1 ? ' ' : '') + names[i][1]) > -1 || e.html.indexOf(names[i][1]) > -1, names[i][1] + ': ' + e.html);
    }
    // 글머리: 번호 목록이 글머리 목록으로 바뀌며 모양이 붙음
    await p.click('#rpanel-home [data-c=text-ul-style]');
    await p.click('.menu button:has-text("줄표")');
    e = await elOf(p, id);
    assert(e.html.indexOf('<ul') === 0 && e.html.indexOf('– ') > -1, '줄표 글머리: ' + e.html);
    await p.click('#rpanel-home [data-c=text-ul-style]');
    await p.click('.menu button:has-text("네모")');
    e = await elOf(p, id);
    assert(e.html.indexOf('square') > -1, '네모 글머리: ' + e.html);
    await p.click('#rpanel-home [data-c=text-ul-style]');
    await p.click('.menu button:has-text("점")');
    e = await elOf(p, id);
    assert(e.html.indexOf('disc') > -1, '점 글머리: ' + e.html);
    // 고치는 중: 커서가 있는 목록만
    var id2 = await addText(p, '<ul><li>가</li></ul><ul><li>나</li></ul>', { y: 600 });
    await edit(p, id2);
    await caretIn(p, '나');
    await p.click('#rpanel-home [data-c=text-ul-style]');
    await p.click('.menu button:has-text("네모")');
    var e2 = await elOf(p, id2);
    assert(/^<ul><li>가<\/li><\/ul><ul style="list-style-type:\s*square;?"><li>나<\/li><\/ul>$/.test(e2.html), '커서가 있는 목록만: ' + e2.html);
    // 목록이 아닌 줄에서 고르면 목록이 만들어짐
    var id3 = await addText(p, '<div>보통 줄</div>', { y: 800 });
    await edit(p, id3);
    await caretIn(p, '보통');
    await p.click('#rpanel-home [data-c=text-ol-style]');
    await p.click('.menu button:has-text("1. 2. 3.")');
    var e3 = await elOf(p, id3);
    assert(/<ol[^>]*list-style-type:\s*decimal/.test(e3.html), '줄이 번호 목록으로: ' + e3.html);
    await p.keyboard.press('Escape');
    await settle(p);
    await p.reload(); await p.waitForSelector('#canvas .slide');
    var st = await lib.storedDeck(p);
    assert(JSON.stringify(st.slides[0].els).indexOf('square') > -1, '저장됨');
    assert(await p.locator('#canvas .tc ol li').count() >= 1, '새로고침 뒤에도 목록이 보임');
  });

  /* ---------- 기호 ---------- */
  t.test('기호 넣기: 글을 고치는 중이면 커서 자리에, 아니면 새 글상자로, 표 칸 안에서도', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>면적 100</div>');
    await edit(p, id);
    await caretIn(p, '100');
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=text-sym]');
    assert(await p.locator('.sym-b').count() === 43, '기호 43개: ' + await p.locator('.sym-b').count());
    await p.click('.sym-b[data-v="㎡"]');
    var e = await elOf(p, id);
    eq(e.html.replace(/<[^>]+>/g, ''), '면적 1㎡00');   // 커서(1 뒤) 자리에 들어감
    await p.keyboard.press('Escape');
    // 고치지 않을 때: 새 글상자
    await p.evaluate(function () { window.__api.setSel([]); });
    var n0 = await p.evaluate(function () { return window.__api.els().length; });
    await p.click('#rpanel-insert [data-c=text-sym]');
    await p.click('.sym-b[data-v="※"]');
    eq(await p.evaluate(function () { return window.__api.els().length; }), n0 + 1);
    eq(await p.evaluate(function () { return window.__api.editingId() !== null; }), true);
    var last = await p.evaluate(function () { var l = window.__api.els(); return l[l.length - 1].html; });
    assert(last.indexOf('※') > -1, '새 글상자에 기호: ' + last);
    await p.keyboard.press('Escape');
    // 키보드: 방향키로 옮기고 Enter
    await p.click('#rpanel-insert [data-c=text-sym]');
    await p.keyboard.press('ArrowRight');
    assert(await p.evaluate(function () { return document.activeElement.classList.contains('sym-b'); }), '방향키로 기호 사이를 옮김');
    await p.screenshot({ path: path.join(SHOTS, 'symbols.png') });
    await p.keyboard.press('Escape');
    // 표 칸 안에서도 커서 자리에
    await p.evaluate(function () { window.__api.endEdit(); window.__api.insert(Model.cleanEl({ id: 'tbl0009', type: 'table', x: 200, y: 700, w: 900, h: 120, rows: 1, cols: 2, cells: [[{ html: '온도 20' }, { html: '다' }]] })); });
    var cb = await p.locator('#canvas td[data-r="0"][data-c="0"]').boundingBox();
    await p.mouse.dblclick(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await p.waitForSelector('#canvas .tbc[contenteditable="true"]');
    await p.evaluate(function () { var tc = document.querySelector('#canvas .tbc[contenteditable="true"]'), n = tc.firstChild; var r = document.createRange(); r.setStart(n, n.nodeValue.length); r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await p.waitForTimeout(100);
    await p.click('#rpanel-insert [data-c=text-sym]');
    await p.click('.sym-b[data-v="℃"]');
    eq(await p.evaluate(function () { return window.__api.byId('tbl0009').cells[0][0].html; }), '온도 20℃');
  });

  /* ---------- 맞춤법 밑줄 ---------- */
  t.test('맞춤법 밑줄: 보기 탭에서 켜고 끄기(기본 켬, 기기에 기억)', async function (env) {
    var p = await open(env);
    await addText(p, '<div>글</div>');
    var sp = function () { return p.evaluate(function () { return document.querySelector('#canvas .slide').getAttribute('spellcheck') + '|' + document.querySelector('#notes').spellcheck; }); };
    eq(await sp(), 'true|true');
    await p.click('#rtab-view');
    eq(await p.getAttribute('#rpanel-view [data-c=text-spell]', 'aria-pressed'), 'true');
    await p.click('#rpanel-view [data-c=text-spell]');
    eq(await sp(), 'false|false');
    eq(await p.getAttribute('#rpanel-view [data-c=text-spell]', 'aria-pressed'), 'false');
    // 장을 다시 그려도 유지, 새로고침해도 기억
    await p.evaluate(function () { window.__api.drawCanvas(); });
    eq(await sp(), 'false|false');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await sp(), 'false|false');
    await p.click('#rtab-view');
    await p.click('#rpanel-view [data-c=text-spell]');
    eq(await sp(), 'true|true');
  });

  /* ---------- 찾기·바꾸기 ---------- */
  var DECK = [
    { els: [{ html: '<div>사과 하나</div><div>Apple 사과</div>', y: 100 }, { html: '<div>배 둘</div>', y: 500 }], notes: '메모에도 사과가 있다' },
    { els: [{ html: '<div>사<b>과</b> 쪼개짐</div>', y: 100 }, { html: '<div>apple pie</div>', y: 500 }] },
    { els: [{ html: '<div>끝 사과</div>' }, {
      type: 'table', id: 'tbl0002', x: 200, y: 500, w: 900, h: 200, rows: 1, cols: 2, cells: [[{ html: '표 사과' }, { html: '다른 글' }]] }] }
  ];
  async function find(p, q) {
    await p.keyboard.press('Control+f');
    await p.waitForSelector('.find-bar:not([hidden])');
    await p.fill('.find-bar [data-f=q]', q);
  }
  var counter = function (p) { return p.textContent('.find-bar .fb-count'); };

  t.test('찾기: Ctrl+F, 모든 장·메모·표 칸에서 찾고 3 / 12 식으로 센다, 다음·이전·대소문자', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, DECK);
    await openDeck(env, id);
    await find(p, '사과');
    // 1장 2 + 메모 1, 2장 1(쪼개진 것도 센다), 3장 1 + 표 1 = 6
    eq(await counter(p), '1 / 6');
    eq(await curSlide(p), 0);
    eq(await p.evaluate(function () { return window.__api.sel().length; }), 1);
    await p.keyboard.press('Enter'); eq(await counter(p), '2 / 6');
    await p.keyboard.press('Enter'); eq(await counter(p), '3 / 6');       // 메모
    assert(await p.evaluate(function () { return document.querySelector('#notes').classList.contains('find-hit'); }), '메모 칸이 표시됨');
    await p.keyboard.press('Enter'); eq(await counter(p), '4 / 6'); eq(await curSlide(p), 1);
    await p.keyboard.press('Enter'); eq(await counter(p), '5 / 6'); eq(await curSlide(p), 2);
    await p.keyboard.press('Enter'); eq(await counter(p), '6 / 6');
    // 표 칸을 골라 보임
    eq(await p.evaluate(function () { return window.__api.sel(); }), ['tbl0002']);
    await p.keyboard.press('Enter'); eq(await counter(p), '1 / 6'); eq(await curSlide(p), 0);   // 처음으로 돌아감
    await p.keyboard.press('Shift+Enter'); eq(await counter(p), '6 / 6');
    await p.click('.find-bar [data-f=prev]'); eq(await counter(p), '5 / 6');
    await p.click('.find-bar [data-f=next]'); eq(await counter(p), '6 / 6');
    // 눈에 띄게(글 안의 그 부분)
    if (await p.evaluate(function () { return !!(window.CSS && CSS.highlights); })) {
      eq(await p.evaluate(function () { return CSS.highlights.has('pt-find-cur'); }), true);
    }
    await p.screenshot({ path: path.join(SHOTS, 'find.png') });
    // 대소문자: 기본은 구분하지 않음
    await p.fill('.find-bar [data-f=q]', 'apple');
    eq(await counter(p), '1 / 2');
    await p.check('.find-bar [data-f=case]');
    eq(await counter(p), '1 / 1');
    await p.uncheck('.find-bar [data-f=case]');
    eq(await counter(p), '2 / 2');      // 지금 있는 장(2장)의 것부터
    await p.fill('.find-bar [data-f=q]', '없는말');
    eq(await counter(p), '0 / 0');
    assert((await p.textContent('.find-bar .fb-msg')).indexOf('찾지 못했습니다') > -1, '못 찾음 알림');
    // 닫기: Esc, 표시도 사라짐
    await p.keyboard.press('Escape');
    eq(await p.locator('.find-bar:not([hidden])').count(), 0);
    if (await p.evaluate(function () { return !!(window.CSS && CSS.highlights); })) eq(await p.evaluate(function () { return CSS.highlights.has('pt-find-cur'); }), false);
  });

  t.test('바꾸기: 하나씩 바꾸기(서식은 그대로), 서식 경계에 걸친 곳은 건너뛰고 알림, 실행 취소', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, DECK);
    await openDeck(env, id);
    await p.keyboard.press('Control+h');
    await p.waitForSelector('.find-bar:not([hidden])');
    assert(await p.evaluate(function () { return document.activeElement.dataset.f === 'r'; }), 'Ctrl+H는 바꿀 말에 초점');
    await p.fill('.find-bar [data-f=q]', '사과');
    await p.fill('.find-bar [data-f=r]', '귤');
    eq(await counter(p), '1 / 6');
    await p.click('.find-bar [data-f=rep]');
    var s = await deckJSON(p);
    eq(s[0].els[0].html, '<div>귤 하나</div><div>Apple 사과</div>');
    eq(await counter(p), '1 / 5');                 // 다음 찾은 곳으로 넘어감
    await p.click('.find-bar [data-f=rep]');
    s = await deckJSON(p);
    eq(s[0].els[0].html, '<div>귤 하나</div><div>Apple 귤</div>');
    await p.click('.find-bar [data-f=rep]');       // 메모
    s = await deckJSON(p);
    eq(s[0].notes, '메모에도 귤가 있다');
    // 서식 경계에 걸친 2장의 사<b>과</b>: 건너뜀
    await p.click('.find-bar [data-f=rep]');
    s = await deckJSON(p);
    eq(s[1].els[0].html, '<div>사<b>과</b> 쪼개짐</div>');
    assert((await p.textContent('.find-bar .fb-msg')).indexOf('서식이 달라') > -1, '건너뛴 알림');
    eq(await curSlide(p), 2);                       // 건너뛰고 다음으로 이동
    // 실행 취소로 되돌리기(하나씩 바꾼 것은 한 번에 하나씩)
    await p.evaluate(function () { window.__api.undo(); });
    s = await deckJSON(p);
    eq(s[0].notes, '메모에도 사과가 있다');
  });

  t.test('모두 바꾸기: 한 번에 바꾸고 실행 취소 한 번으로 되돌린다, 굵게·색은 유지, 표·메모도 바뀜, 건너뛴 곳을 알림', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, [
      { els: [{ html: '<div>사과 <b>사과</b> <span style="color:#ff0000">사과</span></div>' }], notes: '사과 메모' },
      { els: [{ html: '<div>사<b>과</b></div>' }, { type: 'table', id: 'tbl0003', x: 200, y: 500, w: 900, h: 200, rows: 1, cols: 2, cells: [[{ html: '사과 표' }, { html: '<i>사과</i>' }]] }] }
    ]);
    await openDeck(env, id);
    await find(p, '사과');
    eq(await counter(p), '1 / 7');
    await p.fill('.find-bar [data-f=r]', '배');
    await p.click('.find-bar [data-f=all]');
    var s = await deckJSON(p);
    eq(s[0].els[0].html, '<div>배 <b>배</b> <span style="color:rgb(255, 0, 0)">배</span></div>');
    eq(s[0].notes, '배 메모');
    eq(s[1].els[0].html, '<div>사<b>과</b></div>');
    eq(s[1].els[1].cells[0][0].html, '배 표');
    eq(s[1].els[1].cells[0][1].html, '<i>배</i>');
    var m = await p.textContent('.find-bar .fb-msg');
    assert(m.indexOf('6곳을 바꿨습니다') > -1 && m.indexOf('서식이 달라 바꾸지 못한 곳 1개') > -1, '알림: ' + m);
    eq(await counter(p), '1 / 1');                  // 남은 것은 서식에 걸친 1곳
    // 화면에도 반영(표 칸)
    eq(await p.evaluate(function () { window.__api.setCur(1); return document.querySelector('#canvas td[data-r="0"][data-c="0"]').textContent; }), '배 표');
    // 실행 취소 한 번
    await p.evaluate(function () { window.__api.undo(); });
    s = await deckJSON(p);
    eq(s[0].els[0].html, '<div>사과 <b>사과</b> <span style="color:#ff0000">사과</span></div>');
    eq(s[0].notes, '사과 메모');
    eq(s[1].els[1].cells[0][0].html, '사과 표');
    // 다시 실행으로 다시 바뀜
    await p.evaluate(function () { window.__api.redo(); });
    s = await deckJSON(p);
    eq(s[0].notes, '배 메모');
    // 저장 뒤 새로고침
    await settle(p);
    var st = await lib.storedDeck(p);
    eq(st.slides[0].notes, '배 메모');
  });

  t.test('바꾸기: 바꿀 말이 비어 있으면 지우기, 찾는 말이 든 말로 바꿔도 끝없이 되풀이하지 않음, 다른 종류(차트 등)는 찾기만', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var id = await mk(p, [{ els: [{ html: '<div>가나 가나</div>' }, { html: '<div>다 가나</div>', y: 600 }] }]);
    await openDeck(env, id);
    await find(p, '가나');
    eq(await counter(p), '1 / 3');
    await p.fill('.find-bar [data-f=r]', '가나가나');
    await p.click('.find-bar [data-f=rep]');
    var s = await deckJSON(p);
    eq(s[0].els[0].html, '<div>가나가나 가나</div>');
    assert((await counter(p)).indexOf('/ 4') > -1, '새로 생긴 글도 센다: ' + await counter(p));
    // 바꾼 글 안의 찾는 말은 건너뛰고 다음으로 간다
    eq(await counter(p), '3 / 4');
    await p.fill('.find-bar [data-f=r]', '');
    await p.click('.find-bar [data-f=all]');
    s = await deckJSON(p);
    eq(s[0].els[0].html, '<div> </div>');
    eq(s[0].els[1].html, '<div>다 </div>');
    // 차트처럼 plain만 있는 종류
    await p.evaluate(function () {
      Model.defType('plainx', { clean: function (e) { return { txt: String(e.txt || '') }; }, plain: function (e) { return e.txt; }, name: '시험' });
      Render.defType('plainx', { html: function (e) { return '<div style="position:absolute;inset:0">' + Render.esc(e.txt) + '</div>'; } });
    });
    // 글만 있는(plain) 종류를 직접 넣어 찾기만 되는지 본다
    await p.evaluate(function () { var e = Model.cleanEl({ id: 'px01', type: 'plainx', x: 10, y: 10, w: 200, h: 100, txt: '찾을 가나 글' }); window.__api.slide().els.push(e); window.__api.redrawAll(); });
    await p.fill('.find-bar [data-f=q]', '가나');
    eq(await counter(p), '1 / 1');
    await p.fill('.find-bar [data-f=r]', '다라');
    await p.click('.find-bar [data-f=all]');
    assert((await p.textContent('.find-bar .fb-msg')).indexOf('바꿀 수 없는 종류 1곳') > -1, '찾기만 되는 종류 알림: ' + await p.textContent('.find-bar .fb-msg'));
    eq(await p.evaluate(function () { return window.__api.byId('px01').txt; }), '찾을 가나 글');
  });

  t.test('찾기 창: 글을 고치는 중에도 열리고(편집을 막지 않음) 고르던 글자가 찾을 말로 들어간다', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>사과와 배와 사과</div>');
    await edit(p, id);
    await selWord(p, '배');
    await p.keyboard.press('Control+f');
    await p.waitForSelector('.find-bar:not([hidden])');
    eq(await p.inputValue('.find-bar [data-f=q]'), '배');
    eq(await counter(p), '1 / 1');
    // 닫은 뒤 글 고치기 계속
    await p.keyboard.press('Escape');
    await p.evaluate(function (id) { window.__api.beginEdit(id); }, id);
    await p.keyboard.type('끝');
    assert((await elOf(p, id)).html.indexOf('끝') > -1, '계속 고칠 수 있음');
  });

  t.test('캡처: 홈·삽입 도구 줄과 링크 창, 목록 메뉴(눈으로 확인용)', async function (env) {
    var p = await open(env);
    var id = await addText(p, '<div>글머리 <a href="https://example.com">링크 글</a> 첨자 H<sub>2</sub>O</div><div>두 번째 줄</div>', { y: 300 });
    await edit(p, id);
    await selWord(p, '두 번째');
    await p.screenshot({ path: path.join(SHOTS, 'home.png') });
    await p.click('#rpanel-home [data-c=text-ol-style]');
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(SHOTS, 'listmenu.png') });
    await p.keyboard.press('Escape');
    await p.click('#rtab-insert');
    await p.screenshot({ path: path.join(SHOTS, 'insert.png') });
    await p.keyboard.press('Control+k');
    await p.waitForSelector('dialog[open]');
    await p.screenshot({ path: path.join(SHOTS, 'linkdlg.png') });
    await p.click('dialog button[value=cancel]');
  });
};
