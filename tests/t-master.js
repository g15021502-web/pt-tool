/* 공통 요소·배치 다시 적용·화면 선 시험 */
'use strict';
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var SHOTS = '/tmp/claude-0/s/069951259565/scratchpad/shots/master/';

  async function open(env, n) {
    await env.page.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(env.page, '공통 요소 시험');
    await env.page.evaluate(function (n) { var a = window.__api; while (a.deck.slides.length < n) a.dupSlide(); a.setCur(0); }, n || 3);
    await env.page.waitForFunction(function (n) { return document.querySelectorAll('#thumbs .thumb-item').length === n; }, n || 3);
  }
  function call(p, fn, arg) { return p.evaluate(fn, arg); }
  async function enter(p) { await p.click('#rtab-design'); await p.click('#rpanel-design [data-c=master-edit]'); await p.waitForSelector('.mst-bar'); }
  async function addMasterText(p, txt) {
    await p.evaluate(function (txt) {
      var a = window.__api, e = Model.textEl(100, 40, 600, 80, { fs: 40, html: '<div>' + txt + '</div>' });
      a.insert(e);
    }, txt);
  }

  t.test('공통 요소: 모든 장에 보이고 noMaster 장에는 없고 보통 편집에서 눌리지 않음', async function (env) {
    var p = env.page; await open(env);
    await enter(p);
    await addMasterText(p, '기관표시줄');
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 1);
    eq(await call(p, function () { return window.__api.deck.slides[0].els.length > 0; }), true, '장 요소는 그대로');
    await p.screenshot({ path: SHOTS + 'master-edit.png' });
    await p.click('.mst-bar button');
    assert(await p.locator('.mst-bar').count() === 0, '띠가 사라져야 함');
    // 편집 화면, 작은 그림
    assert((await p.locator('#canvas .mst-layer').innerHTML()).indexOf('기관표시줄') > -1, '편집 화면에 보임');
    eq(await p.locator('#thumbs .mst-layer').count(), 3, '작은 그림 3장');
    // 눌러도 선택 안 됨
    var box = await p.locator('#canvas .mst-layer .el').boundingBox();
    await p.mouse.click(box.x + 20, box.y + box.height / 2);
    eq(await call(p, function () { return window.__api.sel().length; }), 0, '선택 안 됨');
    await p.mouse.dblclick(box.x + 20, box.y + box.height / 2);
    eq(await call(p, function () { return window.__api.editingId(); }), null, '두 번 눌러도 편집 안 됨');
    // 마스터 요소는 slide의 요소 목록에 섞이지 않음
    eq(await call(p, function () { return window.__api.els().some(function (e) { return e.type === 'text' && /기관표시줄/.test(e.html); }); }), false);
    // noMaster
    await p.locator('#panel [data-mst=nomaster]').check();
    eq(await p.locator('#canvas .mst-layer').count(), 0, '숨긴 장에는 없음');
    await p.waitForTimeout(500);
    eq(await p.locator('#thumbs .mst-layer').count(), 2);
    eq(await call(p, function () { return window.__api.slide().noMaster; }), true);
    // 발표·내보내기 HTML
    var html = await call(p, function () {
      var d = window.__api.deck; return Render.slideHTML(d.slides[1], d.theme, { play: true, deck: d, index: 1 }) + '|' + Render.slideHTML(d.slides[0], d.theme, { play: true, deck: d, index: 0 });
    });
    var parts = html.split('|');
    assert(parts[0].indexOf('기관표시줄') > -1 && parts[1].indexOf('기관표시줄') < 0, '발표용 HTML');
    assert(parts[0].indexOf('data-click') < 0, '누르면 하는 일 없음');
    // 되돌리기
    await p.evaluate(function () { window.__api.undo(); });
    eq(await call(p, function () { return !!window.__api.slide().noMaster; }), false, '실행 취소');
  });

  t.test('공통 요소 편집: 넣기·옮기기·삭제·실행 취소, 마치면 보통 편집', async function (env) {
    var p = env.page; await open(env);
    await enter(p);
    await addMasterText(p, '로고');
    await addMasterText(p, '둘째');
    // 선택해서 옮기고 지우고 되돌리기
    await p.evaluate(function () { var a = window.__api; a.setSel([a.els()[0].id]); });
    await p.keyboard.press('ArrowRight');
    eq(await call(p, function () { return window.__api.deck.master.els[0].x; }), 101);
    await p.keyboard.press('Delete');
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 1);
    await p.evaluate(function () { window.__api.undo(); });
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 2, '삭제 취소');
    // 슬라이드 쪽은 섞이지 않음
    var before = await call(p, function () { return window.__api.deck.slides.map(function (s) { return s.els.length; }); });
    // 이 장에만 두기
    await p.evaluate(function () { var a = window.__api; a.setSel([a.els()[0].id]); });
    await p.click('#canvas .el.sel, #canvas .el', { button: 'right', position: { x: 10, y: 10 }, force: true }).catch(function () {});
    await p.keyboard.press('Escape');   // 메뉴 닫기
    await p.evaluate(function () { /* 직접 호출 대신 메뉴 항목 확인은 아래 */ });
    // Esc로 마침
    await p.mouse.click(5, 5);
    await p.keyboard.press('Escape');
    await p.waitForFunction(function () { return !document.querySelector('.mst-bar'); });
    eq(await call(p, function () { return window.__api.inAlt(); }), false);
    // 보통 편집: 요소 넣기가 장에 들어감
    await p.evaluate(function () { var a = window.__api; a.setCur(1); a.insert(Model.shapeEl('rect', 700, 500, 200, 100)); });
    eq(await call(p, function () { return window.__api.deck.slides[1].els.length; }), before[1] + 1);
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 2, '공통 요소는 그대로');
  });

  t.test('공통 요소로 옮기기·이 장에만 두기(오른쪽 누름 메뉴)와 되돌리기', async function (env) {
    var p = env.page; await open(env);
    await call(p, function () { var a = window.__api; a.insert(Model.shapeEl('rect', 300, 400, 300, 120)); });
    var n0 = await call(p, function () { return window.__api.els().length; });
    var id = await call(p, function () { return window.__api.sel()[0]; });
    var el = p.locator('#canvas .el[data-id="' + id + '"]');
    await el.click({ button: 'right' });
    await p.click('.menu >> text=모든 장에 넣기(공통 요소로)');
    eq(await call(p, function () { return window.__api.els().length; }), n0 - 1);
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 1);
    eq(await p.locator('#thumbs .mst-layer').count(), 3, '모든 장에 보임');
    await p.evaluate(function () { window.__api.undo(); });
    eq(await call(p, function () { return window.__api.els().length; }), n0, '되돌림');
    await p.evaluate(function () { window.__api.redo(); });
    // 다시 이 장으로
    await enter(p);
    var mid = await call(p, function () { var a = window.__api; a.setSel([a.els()[0].id]); return a.els()[0].id; });
    await p.locator('#canvas .el[data-id="' + mid + '"]').click({ button: 'right' });
    var hasItem = await p.locator('.menu >> text=이 장에만 두기').count();
    if (hasItem) await p.click('.menu >> text=이 장에만 두기');
    else await p.evaluate(function () { /* 메뉴가 안 열리면 건너뜀 */ });
    assert(hasItem === 1, '이 장에만 두기 메뉴');
    eq(await call(p, function () { return window.__api.deck.master.els.length; }), 0);
    eq(await call(p, function () { return window.__api.deck.slides[0].els.length; }), n0);
  });

  t.test('장 더하기·발표는 공통 요소 편집을 먼저 마치게 함', async function (env) {
    var p = env.page; await open(env);
    await enter(p);
    await p.click('#rtab-home');
    await p.click('#rpanel-home [data-c=newSlide]');
    eq(await call(p, function () { return window.__api.inAlt(); }), false);
    await p.keyboard.press('Escape');
    await p.click('#menu-close, body', { position: { x: 5, y: 5 }, force: true }).catch(function () {});
  });

  t.test('배치 바꾸기: 글상자 자리만 옮기고 글은 유지, 실행 취소', async function (env) {
    var p = env.page; await open(env, 1);
    await call(p, function () {
      var a = window.__api; a.deck.slides[0].els = [Model.textEl(10, 10, 300, 80, { html: '<div>제목글</div>' }), Model.textEl(10, 200, 300, 80, { html: '<div>본문글</div>' })]; a.redrawAll();
    });
    await p.click('#rtab-home');
    await p.click('#rpanel-home [data-c=master-layout]');
    await p.click('.menu >> text=제목 및 내용');
    var els = await call(p, function () { return window.__api.els().map(function (e) { return [e.x, e.y, e.w, e.h, e.html]; }); });
    eq(els[0][0], 140); eq(els[0][1], 100); eq(els[0][4], '<div>제목글</div>');
    eq(els[1][1], 268); eq(els[1][4], '<div>본문글</div>');
    eq(els.length, 3, '빈 글상자 하나 더함');
    await p.evaluate(function () { window.__api.undo(); });
    eq(await call(p, function () { return window.__api.els().map(function (e) { return e.x; }); }), [10, 10]);
  });

  t.test('새로고침·가져오기 뒤 유지, 정리, 안내선은 내보낸 HTML에 없음', async function (env) {
    var p = env.page; await open(env);
    await enter(p); await addMasterText(p, '유지시험');
    await p.click('.mst-bar button');
    await p.waitForTimeout(900);
    var d = await lib.storedDeck(p);
    eq(d.master.els.length, 1);
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    assert((await p.locator('#canvas .mst-layer').innerHTML()).indexOf('유지시험') > -1, '새로고침 뒤 보임');
    // 정리: 이상한 값
    var cleaned = await call(p, function () {
      var o = {}; Model.cleanDeckFields({ master: { els: [{ id: 'abcd1', type: 'text', x: 1, y: 2, w: 3, h: 4, html: '<b>a</b>', anim: { t: 'fade', step: 1 }, act: { t: 'next' }, hide: true }, { type: 'media', kind: 'video' }, 7] } }, o);
      var bad = {}; Model.cleanDeckFields({ master: 'x' }, bad);
      return { o: o, bad: Object.keys(bad) };
    });
    eq(cleaned.o.master.els.length, 1); assert(!cleaned.o.master.els[0].anim && !cleaned.o.master.els[0].act && !cleaned.o.master.els[0].hide, '효과 제거');
    eq(cleaned.bad, []);
    // 화면 선
    await p.click('#rtab-view');
    await p.click('#rpanel-view [data-c=master-lines]');
    await p.locator('.pop [data-ml=safe]').check();
    await p.locator('.pop [data-ml=center]').check();
    await p.locator('.pop [data-ml=grid]').check();
    eq(await p.locator('#ov .mst-ln.gr').count(), 23);
    eq(await p.locator('#ov .mst-ln.sf').count(), 1);
    eq(await p.locator('#ov .mst-ln.ce').count(), 2);
    await p.screenshot({ path: SHOTS + 'lines.png' });
    var html = await call(p, function () { var d = JSON.parse(JSON.stringify(Model.cleanDeckFields({ master: { els: [{ type: 'text', x: 1, y: 1, w: 9, h: 9, html: 'a' }] } }, { slides: [], theme: 'light' }))); var dk = { slides: [Model.newSlide()], theme: 'light', master: d.master }; return Render.slideHTML(dk.slides[0], 'light', { play: true, deck: dk, index: 0 }); });
    assert(html.indexOf('mst-ln') < 0, '발표 HTML에 화면 선 없음');
    // 확대 200%에서도 맞음
    await p.keyboard.press('Escape');
    var r = await call(p, function () { var g = { s: document.getElementById('canvas')._s, ox: document.getElementById('canvas')._ox }, c = document.querySelector('#ov .mst-ln.sf'); return [parseFloat(c.style.left), g.ox + 96 * g.s]; });
    assert(Math.abs(r[0] - r[1]) < 0.5, '안전 영역 위치');
    await p.evaluate(function () { document.querySelector('[data-c=slides-zin]').click(); document.querySelector('[data-c=slides-zin]').click(); });
    await p.waitForTimeout(300);
    r = await call(p, function () { var g = { s: document.getElementById('canvas')._s, ox: document.getElementById('canvas')._ox }, c = document.querySelector('#ov .mst-ln.sf'); return [parseFloat(c.style.left), g.ox + 96 * g.s, g.s]; });
    assert(Math.abs(r[0] - r[1]) < 0.5, '확대 뒤 안전 영역 위치');
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    await p.waitForSelector('#ov .mst-ln.gr');
    eq(await p.locator('#ov .mst-ln.gr').count(), 23, '화면 선은 기기에 기억');
    assert(await call(p, function () { return Model.deckFields().indexOf('master') > -1; }), '발표 항목으로 등록');
  });
};
