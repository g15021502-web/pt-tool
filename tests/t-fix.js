/* 검토에서 나온 문제 고치기 시험 */
'use strict';
var cp = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');
var fx = require('./fx-pptx');
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var SHOTS = '/tmp/claude-0/s/069951259565/scratchpad/shots/fix/';
  var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  async function openEd(env, title, n) {
    await env.page.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(env.page, title || '고치기 시험');
    if (n) {
      await env.page.evaluate(function (n) { var a = window.__api; while (a.deck.slides.length < n) a.dupSlide(); a.setCur(0); }, n);
      await env.page.waitForFunction(function (n) { return document.querySelectorAll('#thumbs .thumb-item').length === n; }, n);
    }
    return env.page;
  }

  /* ---------- 1. 객체 키 조회 ---------- */
  t.test('1 글꼴 이름이 객체 속성 이름이어도 정리하면 기본 글꼴', async function (env) {
    await env.goto('');
    var r = await env.page.evaluate(function () {
      return ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'serif'].map(function (k) {
        var e = Model.cleanEl({ type: 'text', id: 'abcd1234', x: 0, y: 0, w: 100, h: 50, html: '<div>가</div>', s: { ff: k } });
        return e.s.ff;
      });
    });
    eq(r, ['sans', 'sans', 'sans', 'sans', 'serif']);
  });

  t.test('1 그릴 때 모르는 글꼴 값은 기본 글꼴로(저장돼 있던 값도)', async function (env) {
    await env.goto('');
    var r = await env.page.evaluate(function () {
      var out = [];
      ['constructor', 'toString', '__proto__'].forEach(function (k) {
        var s = Model.newSlide([{ id: 'abcd1234', type: 'text', x: 0, y: 0, w: 100, h: 50, rot: 0, html: '<div>가</div>', ph: '', auto: false, s: { fs: 40, fw: 400, color: 'theme:ink', align: 'left', valign: 'top', lh: 1.3, ff: k, ls: 0, pad: 8, fi: false, td: '' } }]);
        try { out.push(Render.slideHTML(s, 'light').indexOf('Pretendard') > -1); } catch (x) { out.push('오류 ' + x.message); }
      });
      return out;
    });
    eq(r, [true, true, true]);
  });

  t.test('1 글 속 font size·태그 이름이 객체 속성 이름이어도 쓰레기가 남지 않음', async function (env) {
    await env.goto('');
    var r = await env.page.evaluate(function () {
      var a = Model.sanitize('<font size="constructor">가</font><font size="toString">나</font><font size="__proto__">다</font>');
      var b;
      try { b = Model.sanitize('<svg><constructor>가</constructor><valueof>나</valueof></svg>다'); } catch (x) { b = '오류 ' + x.message; }
      return { a: a, b: b };
    });
    assert(r.a.indexOf('function') < 0 && r.a.indexOf('object') < 0 && r.a.indexOf('style') < 0, '글 크기 쓰레기: ' + r.a);
    assert(r.b.indexOf('오류') < 0, '태그 이름: ' + r.b);
  });

  t.test('1 요소 종류·옛 배치 이름이 객체 속성 이름이어도 안전', async function (env) {
    await env.goto('');
    var r = await env.page.evaluate(function () {
      var out = {};
      ['constructor', 'toString', '__proto__'].forEach(function (k) {
        out[k] = [Model.cleanEl({ type: k, id: 'abcd1234', x: 0, y: 0, w: 100, h: 50 }),
          Model.typeDef(k), Model.elText({ type: k }), Model.slideTitle({ els: [{ type: k }] })];
      });
      var s = Model.cleanSlide({ id: 'abcd1234', layout: 'constructor', title: '제목' });
      return { o: out, n: s.els.length };
    });
    Object.keys(r.o).forEach(function (k) { eq(r.o[k], [null, null, '', ''], k); });
    assert(r.n > 0, '옛 배치 이름이 이상해도 기본 배치');
  });

  t.test('1 장 id·묶음 id가 constructor여도 복제·붙여넣기가 망가지지 않음', async function (env) {
    await openEd(env, '키 시험');
    var r = await env.page.evaluate(function () {
      var a = window.__api, s = a.slide();
      var e1 = Model.textEl(100, 100, 300, 100, { html: '<div>가</div>' }), e2 = Model.textEl(500, 100, 300, 100, { html: '<div>나</div>' });
      e1.gid = 'constructor'; e2.gid = 'constructor';
      e1.act = { t: 'go', to: 'constructor' };
      s.els.push(e1, e2); a.redrawAll();
      a.setSel([e1.id, e2.id]);
      a.dupSlide();
      var n = a.slide().els.slice(-2);
      return { gid: n.map(function (x) { return typeof x.gid + ':' + (x.gid === 'constructor'); }), act: n[0].act && n[0].act.to };
    });
    eq(r.gid, ['string:false', 'string:false']);
  });

  t.test('1 발표 목록: 한 발표의 첫 장이 그려지다 오류가 나도 나머지 목록은 그려지고 지울 수 있음', async function (env) {
    await env.goto('');
    await env.page.evaluate(function () {
      function mk(id, title, ff) {
        var s = Model.newSlide([{ id: 'abcd1234', type: 'text', x: 0, y: 0, w: 100, h: 50, rot: 0, html: '<div>가</div>', ph: '', auto: false, s: { fs: 40, fw: 400, color: 'theme:ink', align: 'left', valign: 'top', lh: 1.3, ff: ff, ls: 0, pad: 8, fi: false, td: '' } }]);
        return { id: id, version: 2, title: title, theme: 'light', createdAt: 1, updatedAt: 1, slides: [s] };
      }
      return Store.put(mk('aaaaaa01', '정상 발표', 'sans')).then(function () { return Store.put(mk('aaaaaa02', '깨진 발표', 'constructor')); }).then(function () {
        // 그리기에서 오류가 나는 값을 일부러 만든다(저장값을 정리하지 않고 쓰는 길)
        return Store.put({ id: 'aaaaaa03', version: 2, title: '오류 발표', theme: 'light', createdAt: 1, updatedAt: 1, slides: [{ id: 'bbbb0001', els: [{ id: 'cccc0001', type: 'text', x: 0, y: 0, w: 10, h: 10, rot: 0, html: 'x', s: null }] }] });
      });
    });
    await env.page.reload();
    await env.page.waitForSelector('.deck-row');
    var titles = await env.page.$$eval('.deck-row .deck-title', function (l) { return l.map(function (x) { return x.textContent; }); });
    eq(titles.filter(function (x) { return /발표$/.test(x) && x !== '키 시험'; }).filter(function (x) { return ['깨진 발표', '오류 발표', '정상 발표'].indexOf(x) > -1; }).sort(), ['깨진 발표', '오류 발표', '정상 발표']);
    // 지우기 메뉴가 열려야 한다
    await env.page.click('.deck-row[data-id=aaaaaa03] [data-act=menu]');
    assert(await env.page.locator('.menu button:has-text("삭제"), .menu [role=menuitem]:has-text("삭제")').count() > 0, '삭제 항목');
    await env.page.keyboard.press('Escape');
    await env.page.evaluate(function () { return Promise.all(['aaaaaa01', 'aaaaaa02', 'aaaaaa03'].map(function (i) { return Store.remove(i); })); });
    env.errors.length = 0;
  });

  /* ---------- 2. data: 주소 본문 제한 ---------- */
  t.test('2 배경 그림·그림·영상 주소 뒤에 CSS를 끼워 넣을 수 없고 정상 그림은 통과', async function (env) {
    await env.goto('');
    var r = await env.page.evaluate(function (PNG) {
      var bad = [PNG + ');width:200px;background-image:url(https://example.com/x.png', PNG + '")onerror="x', PNG + ' ', PNG + '\n', PNG + 'a)b'];
      var big = 'data:image/jpeg;base64,' + new Array(4000001).join('A') + '==';
      var out = { bg: [], img: [], media: [] };
      bad.forEach(function (b) {
        out.bg.push(Model.cleanSlide({ id: 'abcd1234', els: [], bgImage: b }).bgImage);
        out.img.push(Model.cleanEl({ type: 'image', id: 'abcd1234', x: 0, y: 0, w: 10, h: 10, src: b }).src);
      });
      out.media.push(Model.cleanEl({ type: 'media', kind: 'video', id: 'abcd1234', x: 0, y: 0, w: 10, h: 10, src: 'data:video/mp4;base64,AAAA);background:url(https://e.com/' }).src);
      out.media.push(Model.cleanEl({ type: 'media', kind: 'audio', id: 'abcd1234', x: 0, y: 0, w: 10, h: 10, src: 'data:audio/mpeg;base64,AAAA' }).src);
      out.ok = [Model.cleanSlide({ id: 'abcd1234', els: [], bgImage: PNG }).bgImage === PNG, Model.cleanSlide({ id: 'abcd1234', els: [], bgImage: big }).bgImage === big,
        Model.cleanEl({ type: 'image', id: 'abcd1234', x: 0, y: 0, w: 10, h: 10, src: big }).src === big];
      var h = Render.slideHTML(Model.cleanSlide({ id: 'abcd1234', els: [], bgImage: bad[0] }), 'light');
      out.html = h.indexOf('https://') > -1 || h.indexOf('width:200px') > -1;
      return out;
    }, PNG);
    eq(r.bg, ['', '', '', '', '']);
    eq(r.img, ['', '', '', '', '']);
    eq(r.media, ['', 'data:audio/mpeg;base64,AAAA']);
    eq(r.ok, [true, true, true]);
    eq(r.html, false);
  });

  /* ---------- 3. 공통 요소 편집 중 배경 명령 ---------- */
  t.test('3 공통 요소 편집 중에는 배경색·배경 그림·배경 모든 장에가 막히고 안내가 나옴', async function (env) {
    var p = env.page;
    await openEd(env, '공통 요소 배경', 3);
    // 장마다 배경을 다르게 둔다
    await p.evaluate(function () { var a = window.__api; a.deck.slides[0].bg = '#ff0000'; a.deck.slides[1].bg = '#00ff00'; a.deck.slides[2].bg = '#0000ff'; });
    await p.click('#rtab-design');
    await p.click('#rpanel-design [data-c=master-edit]');
    await p.waitForSelector('.mst-bar');
    for (var i = 0; i < 3; i++) {
      var c = ['bgColor', 'bgImage', 'design-bgall'][i];
      var b = p.locator('#rpanel-design [data-c=' + c + ']');
      eq(await b.getAttribute('aria-disabled'), 'true', c + ' 끔 표시');
      await b.click({ force: true });
      await p.waitForTimeout(80);
      var msg = await p.evaluate(function () { return (document.body.innerText || ''); });
      assert(msg.indexOf('공통 요소 편집을 마친 뒤에 바꿀 수 있습니다') > -1, c + ' 안내 문구');
      assert(await p.locator('.pop, .menu, dialog[open]').count() === 0, c + ' 창이 열리면 안 됨');
    }
    eq(await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.bg; }); }), ['#ff0000', '#00ff00', '#0000ff'], '배경이 그대로여야 함');
    // 서식 칸의 같은 단추
    var panelBtn = p.locator('#panel [data-design=bgall]');
    if (await panelBtn.count()) { eq(await panelBtn.first().getAttribute('aria-disabled'), 'true'); await panelBtn.first().click({ force: true }); }
    eq(await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.bg; }); }), ['#ff0000', '#00ff00', '#0000ff'], '서식 칸 단추 뒤에도 그대로');
    // 발표 전체 설정은 그대로 쓸 수 있다
    eq(await p.locator('#rpanel-design [data-c=themeMenu]').getAttribute('aria-disabled'), null);
    eq(await p.locator('#rpanel-design [data-c=design-footer]').getAttribute('aria-disabled'), null);
    eq(await p.locator('#rpanel-design [data-c=design-colors]').getAttribute('aria-disabled'), null);
    // 마치면 다시 쓸 수 있다
    await p.click('.mst-bar button');
    await p.waitForSelector('.mst-bar', { state: 'detached' });
    eq(await p.locator('#rpanel-design [data-c=bgColor]').getAttribute('aria-disabled'), null, '마친 뒤 풀림');
    eq(await p.locator('#rpanel-design [data-c=design-bgall]').getAttribute('aria-disabled'), null, '마친 뒤 풀림');
    await p.click('#rpanel-design [data-c=design-bgall]');
    eq(await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.bg; }); }), ['#ff0000', '#ff0000', '#ff0000'], '평소에는 모든 장에 적용');
  });

  /* ---------- 4. 잠금이 안 막던 곳 ---------- */
  async function addTable(p, r, c) {
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=table-insert]');
    await p.click('.tbl-picker .tbl-gc[data-r="' + r + '"][data-c="' + c + '"]');
    await p.waitForSelector('#canvas .el-table table');
  }
  function tblOf(p) { return p.evaluate(function () { var l = window.__api.els().filter(function (e) { return e.type === 'table'; }); return JSON.parse(JSON.stringify(l[l.length - 1])); }); }
  function toastText(p) { return p.evaluate(function () { return document.body.innerText; }); }
  var LOCKMSG = '잠긴 요소입니다. 잠금을 풀고 고쳐 주세요';

  t.test('4 잠근 표: 손잡이·경계선 끌기와 칸 너비·줄 높이 입력이 막히고 줄·칸 넣기와 칸 글은 됨', async function (env) {
    var p = await openEd(env, '잠근 표');
    await addTable(p, 3, 3);
    await p.waitForTimeout(450);
    await p.click('#canvas .el-table', { position: { x: 24, y: 20 } });
    await p.waitForSelector('#ov .tbl-grip');
    var before = await tblOf(p);
    // 풀려 있을 때 손잡이가 있다. 그 상태에서 잠그고(다시 그리기 전에) 끌어 본다
    await p.evaluate(function () { var a = window.__api, e = a.els().filter(function (x) { return x.type === 'table'; })[0]; e.lock = true; });
    var gp = await p.locator('#ov .tbl-grip').boundingBox();
    await p.mouse.move(gp.x + gp.width / 2, gp.y + gp.height / 2); await p.mouse.down();
    await p.mouse.move(gp.x + 160, gp.y + 90, { steps: 5 }); await p.mouse.up();
    var after = await tblOf(p);
    eq([after.x, after.y], [before.x, before.y], '이동 손잡이');
    var hd = await p.locator('#ov .tbl-hd.c[data-k="1"]').boundingBox();
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + 80, hd.y + hd.height / 2, { steps: 5 }); await p.mouse.up();
    var hr = await p.locator('#ov .tbl-hd.r[data-k="1"]').boundingBox();
    await p.mouse.move(hr.x + hr.width / 2, hr.y + hr.height / 2); await p.mouse.down();
    await p.mouse.move(hr.x + hr.width / 2, hr.y + 60, { steps: 5 }); await p.mouse.up();
    after = await tblOf(p);
    eq([after.cw, after.rh, after.x, after.y, after.w, after.h], [before.cw, before.rh, before.x, before.y, before.w, before.h], '경계선');
    // 다시 그린 뒤에는 손잡이 자체가 없다
    await p.evaluate(function () { window.__api.drawOverlay(); });
    eq(await p.locator('#ov .tbl-grip, #ov .tbl-hd').count(), 0, '잠그면 손잡이를 그리지 않음');
    // 서식 칸
    await p.evaluate(function () { window.__api.drawPanel(); });
    await p.fill('#panel [data-n=tbl-cw]', '300'); await p.press('#panel [data-n=tbl-cw]', 'Tab');
    after = await tblOf(p);
    eq(after.cw, before.cw, '칸 너비 입력');
    assert((await toastText(p)).indexOf(LOCKMSG) > -1, '잠금 안내');
    await p.fill('#panel [data-n=tbl-rh]', '300'); await p.press('#panel [data-n=tbl-rh]', 'Tab');
    eq((await tblOf(p)).rh, before.rh, '줄 높이 입력');
    // 같게: 먼저 풀고 다르게 만든 뒤 잠근다
    await p.evaluate(function () { var e = window.__api.els().filter(function (x) { return x.type === 'table'; })[0]; e.cw = [0.5, 0.3, 0.2]; e.rh = [0.5, 0.3, 0.2]; window.__api.redrawAll(); window.__api.setSel([e.id]); });
    await p.click('#panel [data-tbl=eq-cols]'); await p.click('#panel [data-tbl=eq-rows]');
    after = await tblOf(p);
    eq(after.cw, [0.5, 0.3, 0.2], '칸 너비 같게');
    assert(after.rh[0] > after.rh[1] && after.rh[1] > after.rh[2], '줄 높이 같게가 막혀 비율이 그대로(글 때문에 조금 다시 맞춰지는 것은 허용): ' + after.rh);
    // 줄 넣기·칸 글은 된다
    await p.click('#panel [data-tbl=row-below]');
    eq((await tblOf(p)).rows, 4, '줄 넣기');
    await p.evaluate(function () { var e = window.__api.els().filter(function (x) { return x.type === 'table'; })[0]; window.__api.setSel([e.id]); });
    var cell = await p.locator('#canvas td[data-r="0"][data-c="0"]').boundingBox();
    await p.mouse.dblclick(cell.x + cell.width / 2, cell.y + cell.height / 2);
    await p.waitForSelector('#canvas .tbc[contenteditable="true"]');
    await p.keyboard.type('글자');
    await p.keyboard.press('Escape');
    assert((await tblOf(p)).cells[0][0].html.indexOf('글자') > -1, '칸 글 고치기');
    // 풀면 다시 된다
    await p.evaluate(function () { var e = window.__api.els().filter(function (x) { return x.type === 'table'; })[0]; delete e.lock; window.__api.drawOverlay(); window.__api.drawPanel(); });
    await p.fill('#panel [data-n=tbl-cw]', '300'); await p.press('#panel [data-n=tbl-cw]', 'Tab');
    assert((await tblOf(p)).cw[0] !== 0.5, '풀면 칸 너비가 바뀜');
    await p.screenshot({ path: SHOTS + 'lock-table.png' });
  });

  t.test('4 잠근 그림: 자르기 시작·자르기 지우기·그림 원래대로가 막히고 보정·테두리는 됨', async function (env) {
    var p = await openEd(env, '잠근 그림');
    await p.evaluate(function (PNG) {
      var a = window.__api, e = Model.imageEl(PNG, 400, 300, 600, 400);
      e.crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }; e.flt = { b: 1.2, c: 1, s: 1, g: 0 }; e.lock = true;
      a.insert(e); a.setSel([e.id]);
    }, PNG);
    await p.waitForSelector('#panel [data-pic-act=crop]');
    var snap = await p.evaluate(function () { return JSON.stringify(window.__api.els().filter(function (x) { return x.type === 'image'; })[0]); });
    await p.click('#panel [data-pic-act=crop]');
    await p.waitForTimeout(250);
    eq(await p.locator('.pc-layer').count(), 0, '자르기 화면이 열리면 안 됨');
    assert((await toastText(p)).indexOf(LOCKMSG) > -1, '자르기 안내');
    await p.click('#panel [data-pic-act=crop-clear]');
    await p.click('#panel [data-pic-act=reset]');
    var now = await p.evaluate(function () { return JSON.stringify(window.__api.els().filter(function (x) { return x.type === 'image'; })[0]); });
    eq(now, snap, '자르기 지우기·원래대로 뒤에도 그대로');
    // 오른쪽 누름 메뉴로도 막힘
    await p.evaluate(function () { window.__api.drawPanel(); });
    var box = await p.locator('#canvas .el-image').boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    var item = p.locator('.menu button:has-text("자르기")').first();
    if (await item.count()) { await item.click(); await p.waitForTimeout(200); }
    eq(await p.locator('.pc-layer').count(), 0, '메뉴로도 자르기가 열리면 안 됨');
    // 보정·테두리는 된다
    await p.evaluate(function () { var a = window.__api; a.setSel([a.els().filter(function (x) { return x.type === 'image'; })[0].id]); });
    await p.fill('#panel [data-pic=sw]', '4'); await p.press('#panel [data-pic=sw]', 'Tab');
    var e2 = await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'image'; })[0]; });
    eq(e2.sw, 4, '테두리');
    await p.click('#panel [data-pic-act=flt-clear]');
    eq(await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'image'; })[0].flt; }), undefined, '보정 지우기');
    // 풀면 다시 된다
    await p.evaluate(function () { var a = window.__api, e = a.els().filter(function (x) { return x.type === 'image'; })[0]; delete e.lock; a.drawPanel(); });
    await p.click('#panel [data-pic-act=crop-clear]');
    eq(await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'image'; })[0].crop; }), undefined, '풀면 자르기 지우기가 됨');
  });

  t.test('4 배치 바꾸기는 잠긴 글상자를 건너뜀(이미 되는지 확인)', async function (env) {
    var p = await openEd(env, '배치 잠금');
    var r = await p.evaluate(function () {
      var a = window.__api, s = a.slide(); s.els.forEach(function (e) { if (e.type === 'text') e.lock = true; });
      var before = JSON.stringify(s.els.map(function (e) { return [e.x, e.y, e.w, e.h]; }));
      a.setSel([]); a.redrawAll();
      return before;
    });
    await p.click('#rpanel-home [data-c=master-layout]');
    await p.click('.menu button:has-text("제목 및 내용")');
    var after = await p.evaluate(function () { var s = window.__api.slide(); return JSON.stringify(s.els.filter(function (e) { return e.type !== 'text' || e.lock; }).map(function (e) { return [e.x, e.y, e.w, e.h]; })); });
    var lockedBefore = JSON.parse(r).length;
    var moved = await p.evaluate(function (b) { var s = window.__api.slide(); var cur = s.els.filter(function (e) { return e.lock; }).map(function (e) { return [e.x, e.y, e.w, e.h]; }); var old = JSON.parse(b); return cur.every(function (c) { return old.some(function (o) { return o.join() === c.join(); }); }); }, r);
    assert(lockedBefore > 0 && moved, '잠긴 글상자는 그대로');
  });

  /* ---------- 5. 자른 그림 + 뒤집기 ---------- */
  t.test('5 자른 그림도 좌우·상하 뒤집기가 편집·발표·내보낸 HTML에서 같다', async function (env) {
    var p = await openEd(env, '자른 그림 뒤집기');
    var want = { h: 'matrix(-1, 0, 0, 1, 0, 0)', v: 'matrix(1, 0, 0, -1, 0, 0)', hv: 'matrix(-1, 0, 0, -1, 0, 0)', none: 'none' };
    var ids = await p.evaluate(function (PNG) {
      var a = window.__api, out = {};
      [['h', true, false], ['v', false, true], ['hv', true, true], ['none', false, false]].forEach(function (k, i) {
        var e = Model.imageEl(PNG, 100 + i * 400, 300, 300, 300); e.crop = { x: 0, y: 0, w: 0.5, h: 0.5 };
        if (k[1]) e.flipH = true; if (k[2]) e.flipV = true;
        a.insert(e); out[k[0]] = e.id;
      });
      a.setSel([]);
      return out;
    }, PNG);
    eq(await p.evaluate(function (ids) { return Object.keys(ids).reduce(function (o, k) { var n = document.querySelector('#canvas .el[data-id="' + ids[k] + '"] > .pc-fr'); o[k] = n ? getComputedStyle(n).transform : 'missing'; return o; }, {}); }, ids), want, '편집 화면');
    // 발표 화면·내보낸 HTML: Render가 만든 글자만으로
    var pg = await env.context.newPage();
    var html = await p.evaluate(function () { return '<style>' + Render.CSS + '</style><div class="stage">' + Render.slideHTML(window.__api.slide(), 'light', { play: true, deck: window.__api.deck, index: 0 }) + '</div>'; });
    await pg.setContent(html);
    var got = await pg.evaluate(function (ids) { return Object.keys(ids).reduce(function (o, k) { var n = document.querySelector('.el[data-id="' + ids[k] + '"] > .pc-fr'); o[k] = n ? getComputedStyle(n).transform : 'missing'; return o; }, {}); }, ids);
    eq(got, want, '내보낸 HTML');
    await pg.close();
    // 자르는 중에도 오류 없이 열린다
    await p.evaluate(function (id) { window.__api.setSel([id]); }, ids.h);
    await p.click('#panel [data-pic-act=crop]');
    await p.waitForSelector('.pc-layer', { state: 'attached' });
    await p.screenshot({ path: SHOTS + 'crop-flipped.png' });
    await p.keyboard.press('Escape');
  });

  /* ---------- 6. 찾기·바꾸기 범위 ---------- */
  async function findSetup(env) {
    var p = await openEd(env, '찾기 범위', 2);
    await p.evaluate(function () {
      var a = window.__api, d = a.deck;
      a.slide().els.push(Model.textEl(100, 500, 600, 80, { html: '<div>사과 하나</div>' }));
      d.master = { els: [Model.textEl(100, 40, 600, 60, { html: '<div>사과 공통</div>' })] };
      d.footer = { num: false, text: '사과 바닥글', date: '사과 날짜', skipFirst: false };
      a.redrawAll();
    });
    return p;
  }
  async function openFind(p, q, r) {
    await p.keyboard.press('Control+h');
    await p.fill('.find-bar [data-f=q]', q);
    if (r != null) await p.fill('.find-bar [data-f=r]', r);
  }
  t.test('6 찾기: 공통 요소·바닥글의 개수를 따로 알려 줌, 모두 바꾸기가 거기까지 바꾸고 한 번에 되돌려짐', async function (env) {
    var p = await findSetup(env);
    await openFind(p, '사과', '배');
    await p.waitForTimeout(100);
    eq((await p.textContent('.find-bar .fb-count')).trim(), '1 / 1', '장 안의 개수');
    var ex = (await p.textContent('.find-bar .fb-extra')).trim();
    assert(ex.indexOf('공통 요소·바닥글에 3곳') > -1, '공통 요소·바닥글 개수: ' + ex);
    await p.click('.find-bar [data-f=all]');
    var r = await p.evaluate(function () { var d = window.__api.deck; return { m: d.master.els[0].html, f: d.footer, s: d.slides[0].els.filter(function (e) { return /하나/.test(e.html || ''); })[0].html }; });
    assert(r.m.indexOf('배 공통') > -1 && r.m.indexOf('사과') < 0, '공통 요소: ' + r.m);
    eq([r.f.text, r.f.date], ['배 바닥글', '배 날짜']);
    assert(r.s.indexOf('배 하나') > -1, '장 글');
    assert((await p.textContent('.find-bar .fb-msg')).indexOf('4곳') > -1, '바꾼 곳 수: ' + await p.textContent('.find-bar .fb-msg'));
    // 한 번에 되돌아간다
    await p.evaluate(function () { window.__api.undo(); });
    r = await p.evaluate(function () { var d = window.__api.deck; return { m: d.master.els[0].html, f: d.footer }; });
    assert(r.m.indexOf('사과 공통') > -1, '실행 취소(공통 요소)');
    eq([r.f.text, r.f.date], ['사과 바닥글', '사과 날짜']);
  });

  t.test('6 공통 요소 편집 중에는 찾기·바꾸기가 열리지 않고, 열려 있어도 바꾸지 않음', async function (env) {
    var p = await findSetup(env);
    await p.click('#rtab-design'); await p.click('#rpanel-design [data-c=master-edit]'); await p.waitForSelector('.mst-bar');
    await p.keyboard.press('Control+h');
    await p.waitForTimeout(150);
    assert(await p.locator('.find-bar:not([hidden])').count() === 0, '찾기 창이 열리면 안 됨');
    assert((await toastText(p)).indexOf('공통 요소 편집을 마친 뒤에') > -1, '안내');
    await p.click('.mst-bar button');
    await openFind(p, '사과', '배');
    await p.evaluate(function () { document.querySelector('#rtab-design').click(); document.querySelector('#rpanel-design [data-c=master-edit]').click(); });
    await p.waitForSelector('.mst-bar');
    await p.click('.find-bar [data-f=all]');
    eq(await p.evaluate(function () { return window.__api.deck.footer.text; }), '사과 바닥글', '편집 중에는 바꾸지 않음');
  });

  t.test('6 모두 바꾸기로 표 칸 글이 길어지면 표 높이가 다시 맞춰짐(현재 장과 다른 장 모두)', async function (env) {
    var p = await openEd(env, '찾기 표', 2);
    await p.click('#rtab-insert'); await p.click('#rpanel-insert [data-c=table-insert]');
    await p.click('.tbl-picker .tbl-gc[data-r="2"][data-c="2"]'); await p.waitForSelector('#canvas .el-table table');
    await p.evaluate(function () {
      var a = window.__api, e = a.els().filter(function (x) { return x.type === 'table'; })[0];
      e.cells[0][0].html = '<div>짧은</div>'; a.redrawAll();
      // 같은 표를 둘째 장에도 둔다
      var c = Model.copy(e); c.id = Model.uid(); a.deck.slides[1].els.push(c);
    });
    await p.waitForTimeout(450);
    var h0 = await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'table'; })[0].h; });
    await openFind(p, '짧은', '아주 아주 긴 글이 여러 줄로 이어져서 칸 하나가 높아지는 문장입니다 아주 아주 긴 글이 여러 줄로 이어져서 칸 하나가 높아지는 문장입니다');
    await p.click('.find-bar [data-f=all]');
    await p.waitForTimeout(300);
    var h1 = await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'table'; })[0].h; });
    assert(h1 > h0 + 10, '현재 장 표 높이가 늘어야 함 ' + h0 + ' -> ' + h1);
    await p.evaluate(function () { window.__api.setCur(1); });
    await p.waitForTimeout(300);
    var h2 = await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'table'; })[0].h; });
    assert(h2 > h0 + 10, '다른 장 표도 열면 높이가 맞춰져야 함 ' + h0 + ' -> ' + h2);
  });

  /* ---------- 7. 장 이동 연결 ---------- */
  function linkSetup(p) {
    return p.evaluate(function () {
      var a = window.__api, d = a.deck;
      var s0 = d.slides[0], s1 = d.slides[1], s2 = d.slides[2];
      function btn(to) { var e = Model.shapeEl('rect', 100, 100, 200, 80); e.act = { t: 'go', to: to }; return e; }
      s0.els.push(btn(s0.id), btn(s1.id), btn(s2.id)); a.changed(); a.redrawAll();
      return { ids: d.slides.map(function (s) { return s.id; }) };
    });
  }
  function links(p, i) {
    return p.evaluate(function (i) { var d = window.__api.deck; return { ids: d.slides.map(function (s) { return s.id; }), to: d.slides[i].els.filter(function (e) { return e.act; }).map(function (e) { return e.act && e.act.to; }) }; }, i);
  }

  t.test('7 슬라이드 복제: 복사된 장(자기 자신)을 가리키는 연결은 새 장으로, 다른 장은 그대로', async function (env) {
    var p = await openEd(env, '연결 복제', 3);
    var o = await linkSetup(p);
    await p.evaluate(function () { window.__api.dupSlide(); });
    var r = await links(p, 1);
    eq(r.to, [r.ids[1], o.ids[1], o.ids[2]], '코어 복제(자기 연결은 새 장)');
    // 여러 장 복제(f-slides): 함께 복사된 장끼리는 새 id
    await p.evaluate(function () { var a = window.__api; a.setCur(0); });
    await p.focus('#thumbs .thumb >> nth=0');
    await p.keyboard.press('Control+d');
    r = await links(p, 1);
    assert(r.ids.length === 5, '장이 하나 더 생김');
    eq(r.to, [r.ids[1], o.ids[1], o.ids[2]].map(function (x, i) { return i === 0 ? r.ids[1] : x; }), '여러 장 복제');
  });

  t.test('7 슬라이드 붙여넣기: 같은 발표면 그대로, 다른 발표에서 대상이 없으면 연결을 지움', async function (env) {
    var p = await openEd(env, '연결 붙여넣기', 3);
    var o = await linkSetup(p);
    await p.evaluate(function () { window.__api.setCur(0); });
    await p.focus('#thumbs .thumb >> nth=0');
    await p.keyboard.press('Control+c');
    await p.keyboard.press('Control+v');
    var r = await links(p, 1);
    assert(r.ids.length === 4, '붙여넣은 장이 생김');
    eq(r.to, [r.ids[1], o.ids[1], o.ids[2]], '같은 발표: 복사된 장은 새 id, 다른 장은 그대로');
    // 다른 발표
    await p.click('a[aria-label="목록으로"]');
    await p.waitForSelector('#new');
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '다른 발표');
    await p.focus('#thumbs .thumb >> nth=0');
    await p.keyboard.press('Control+v');
    await p.waitForFunction(function () { return window.__api.deck.slides.length === 2; });
    var r2 = await p.evaluate(function () { var d = window.__api.deck; return { ids: d.slides.map(function (s) { return s.id; }), els: d.slides[1].els.map(function (e) { return e.act ? e.act.to : null; }) }; });
    var acts = r2.els.filter(function (x) { return x; });
    eq(acts, [r2.ids[1]], '다른 발표: 함께 복사된 장(자기 자신)만 남고 나머지 연결은 지워짐');
  });

  t.test('7 발표 복제: 장 id가 모두 바뀌어도 이동 연결이 새 장을 가리킴', async function (env) {
    var p = await openEd(env, '연결 발표 복제', 3);
    var o = await linkSetup(p);
    await p.waitForTimeout(900);
    await p.click('a[aria-label="목록으로"]');
    await p.waitForSelector('.deck-row');
    await p.click('.deck-row:has-text("연결 발표 복제") [data-act=menu]');
    await p.click('.menu >> text=복제');
    await p.waitForSelector('.deck-row:has-text("사본")');
    var r = await p.evaluate(function () { return Store.all().then(function (l) { var c = l.filter(function (d) { return /연결 발표 복제 사본/.test(d.title); })[0]; return { ids: c.slides.map(function (s) { return s.id; }), to: c.slides[0].els.filter(function (e) { return e.act; }).map(function (e) { return e.act.to; }) }; }); });
    eq(r.to, [r.ids[0], r.ids[1], r.ids[2]], '복제본 안의 새 장 id');
    assert(r.ids.every(function (x) { return o.ids.indexOf(x) < 0; }), '장 id는 모두 새것');
  });

  /* ---------- 8. 붙여넣기 가로채기 ---------- */
  function fire(p, type, text) {
    return p.evaluate(function (a) {
      var dt = new DataTransfer(); if (a.text != null) dt.setData('text/plain', a.text);
      var ev = new ClipboardEvent(a.type, { clipboardData: dt, bubbles: true, cancelable: true });
      document.body.dispatchEvent(ev);
      return { text: dt.getData('text/plain'), prevented: ev.defaultPrevented };
    }, { type: type, text: text });
  }
  t.test('8 앱에서 방금 복사한 요소의 글에 탭이 있어도 표로 만들지 않고 요소 붙여넣기로 넘김', async function (env) {
    await env.page.evaluate(function () {
      Model.defType('tabbox', { clean: function () { return {}; }, plain: function () { return '가\t나\n다\t라'; }, name: '탭 상자' });
      Render.defType('tabbox', { html: function () { return '<div style="position:absolute;inset:0;background:#ddd"></div>'; } });
    });
    var p = await openEd(env, '붙여넣기 가로채기');
    await p.evaluate(function () { var a = window.__api, e = { id: Model.uid(), type: 'tabbox', x: 200, y: 200, w: 300, h: 200, rot: 0 }; a.insert(e); a.setSel([e.id]); });
    await p.locator('#canvas').focus().catch(function () {});
    var c = await fire(p, 'copy');
    eq(c.text, '가\t나\n다\t라', '복사한 글');
    await fire(p, 'paste', c.text);
    await p.waitForTimeout(150);
    var r = await p.evaluate(function () { var l = window.__api.els(); return { tab: l.filter(function (e) { return e.type === 'tabbox'; }).length, tbl: l.filter(function (e) { return e.type === 'table'; }).length }; });
    eq(r, { tab: 2, tbl: 0 }, '요소가 붙고 표는 안 생김');
    // 다른 곳에서 복사한 탭 글은 여전히 표가 된다
    await fire(p, 'paste', '가\t나\n다\t라\n마\t바');
    await p.waitForSelector('#canvas .el-table');
  });

  t.test('8 여러 슬라이드 보기에서 글을 붙여넣어도 보이지 않는 장에 글상자·표가 생기지 않음', async function (env) {
    var p = await openEd(env, '여러 장 붙여넣기', 2);
    await p.click('#rtab-view'); await p.click('[data-c=slides-sorter]');
    await p.waitForSelector('.editor2.sorting');
    var before = await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.els.length; }); });
    await fire(p, 'paste', '그냥 글');
    await fire(p, 'paste', '가\t나\n다\t라');
    var after = await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.els.length; }); });
    eq(after, before, '장의 요소 수');
    assert((await toastText(p)).indexOf('여러 슬라이드 보기') > -1, '안내');
    // 닫으면 다시 붙여넣을 수 있다
    await p.click('#rtab-view'); await p.click('[data-c=slides-sorter]');
    await p.waitForFunction(function () { return !document.querySelector('.editor2.sorting'); });
    await fire(p, 'paste', '그냥 글');
    await p.waitForTimeout(150);
    eq(await p.evaluate(function () { return window.__api.slide().els.length; }), before[0] + 1);
  });

  /* ---------- 9. 유인물 인쇄가 쪽을 고르게 채움 ---------- */
  function hasPdftoppm() { try { return cp.spawnSync('pdftoppm', ['-v']).status === 0; } catch (x) { return false; } }
  t.test('9 유인물(2·3·4·6장): 쪽의 아래까지 고르게 채움', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '유인물 시험');
    await p.evaluate('window.__d = (' + fx.makeDeck.toString() + ')();');
    var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-fix-print-'));
    var blank = await env.context.newPage();
    var res = {};
    for (var per of [2, 3, 4, 6]) {
      await p.evaluate(function (n) { PtPrint.build(window.__d, { mode: 'handout', per: n }); }, per);
      await p.emulateMedia({ media: 'print' });
      var buf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
      await p.emulateMedia({ media: 'screen' });
      await p.evaluate(function () { document.getElementById('print-root').remove(); document.getElementById('print-style').remove(); document.body.classList.remove('printing', 'pr-gray'); });
      var f = path.join(tmp, 'h' + per + '.pdf'); fs.writeFileSync(f, buf);
      if (!hasPdftoppm()) continue;
      cp.spawnSync('pdftoppm', ['-r', '48', '-png', '-f', '1', '-l', '1', f, path.join(tmp, 'h' + per)]);
      var png = fs.readdirSync(tmp).filter(function (n) { return n.indexOf('h' + per + '-') === 0 && /png$/.test(n); })[0];
      var b64 = fs.readFileSync(path.join(tmp, png)).toString('base64');
      res[per] = await blank.evaluate(function (b64) {
        return new Promise(function (ok) {
          var im = new Image(); im.onload = function () {
            var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var g = c.getContext('2d'); g.drawImage(im, 0, 0);
            var d = g.getImageData(0, 0, c.width, c.height).data, top = c.height, bot = 0, left = c.width, right = 0;
            for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) { var i = (y * c.width + x) * 4; if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { if (y < top) top = y; if (y > bot) bot = y; if (x < left) left = x; if (x > right) right = x; } }
            ok({ w: c.width, h: c.height, top: top, bot: bot, left: left, right: right });
          }; im.src = 'data:image/png;base64,' + b64;
        });
      }, b64);
    }
    await blank.close();
    if (!hasPdftoppm()) return;   // pdftoppm이 없는 기계에서는 쪽 그림을 확인할 수 없다
    [2, 3, 4, 6].forEach(function (per) {
      var r = res[per];
      assert(r.bot / r.h > 0.78, per + '장: 아래 끝이 쪽의 ' + Math.round(r.bot / r.h * 100) + '%까지만 채움(78% 이상이어야 함)');
      assert(r.top / r.h < 0.2 && r.left / r.w < 0.2 && r.right / r.w > 0.7, per + '장: 쪽 안에 고르게 놓임 ' + JSON.stringify(r));
    });
  });

  /* ---------- 10. PPT 내보내기: 목록 안의 목록 글자 크기 ---------- */
  t.test('10 PPT 내보내기: 목록 안의 목록(li 안·ul 바로 안 모두) 글자 크기가 앱 화면과 같음', async function (env) {
    var p = env.page;
    await env.goto('');
    var r = await p.evaluate(async function () {
      var forms = {
        inLi: '<ul><li>가가<ul><li>나나<ul><li>다다</li></ul></li></ul></li></ul>',
        inUl: '<ul><li>가가</li><ul><li>나나</li><ul><li>다다</li></ul></ul></ul>',
        ol: '<ol><li>가가</li><ol><li>나나</li></ol></ol>'
      };
      var out = {};
      for (var k in forms) {
        var e = Model.textEl(100, 100, 1200, 700, { html: forms[k], fs: 40 });
        var d = { title: 'x', theme: 'light', slides: [Model.newSlide([e])], version: 2 };
        // 앱 화면에서 실제 계산된 글자 크기
        var host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1920px;height:1080px';
        host.innerHTML = Render.slideHTML(d.slides[0], 'light', { deck: d, index: 0 });
        document.body.appendChild(host);
        var app = {};
        [].slice.call(host.querySelectorAll('.tc li')).forEach(function (li) {
          var tn = li.firstChild; while (tn && tn.nodeType !== 3) tn = tn.firstChild;
          if (tn && /\S/.test(tn.nodeValue)) app[tn.nodeValue.trim()] = parseFloat(getComputedStyle(tn.parentNode).fontSize);
        });
        host.remove();
        var files = await PtZip.read(await PtPptx.build(d, {}));
        var xml = new TextDecoder().decode(files['ppt/slides/slide1.xml']), pptx = {};
        ['가가', '나나', '다다'].forEach(function (w) {
          var m = new RegExp('<a:rPr[^>]* sz="(\\d+)"[^>]*>(?:(?!</a:rPr>).)*</a:rPr><a:t>' + w + '</a:t>').exec(xml);
          if (m) pptx[w] = +m[1] / 50;
        });
        out[k] = { app: app, pptx: pptx };
      }
      return out;
    });
    Object.keys(r).forEach(function (k) {
      Object.keys(r[k].pptx).forEach(function (w) {
        assert(Math.abs(r[k].app[w] - r[k].pptx[w]) < 0.2, k + ' ' + w + ': 앱 ' + r[k].app[w] + 'px, PPT ' + r[k].pptx[w] + 'px');
      });
    });
    assert(r.inLi.pptx['나나'] < r.inLi.pptx['가가'] && r.inUl.pptx['나나'] < r.inUl.pptx['가가'], '아래 단계가 더 작아야 함 ' + JSON.stringify(r));
    assert(Object.keys(r.inUl.pptx).length === 3 && Object.keys(r.inLi.pptx).length === 3, '글을 모두 찾음 ' + JSON.stringify(r));
  });
};
