/* 슬라이드 관리·보기(f-slides) 시험: 숨기기, 여러 장 고르기, 복사·붙여넣기, 여러 슬라이드 보기, 확대·축소, 상태 줄 */
'use strict';
var fs = require('fs');
var path = require('path');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var SHOTS = '/tmp/claude-0/s/069951259565/scratchpad/shots/slides';
  try { fs.mkdirSync(SHOTS, { recursive: true }); } catch (x) { /* 이미 있음 */ }

  function settle(p) { return p.waitForTimeout(900); }
  function near(a, b, tol, msg) { assert(Math.abs(a - b) <= tol, (msg || '값') + ': 받은 값 ' + a + ', 기대한 값 ' + b + '(±' + tol + ')'); }

  // 편집 화면을 열기 전에 api를 받아 두고, n장짜리 발표를 만든다(장마다 "장 N"이라는 글상자 하나)
  async function setup(env, n) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '슬라이드 시험');
    await p.evaluate(function (n) {
      var api = window.__api;
      api.deck.slides.length = 0;
      for (var i = 0; i < n; i++) {
        api.deck.slides.push(Model.newSlide([Model.textEl(300, 300, 800, 120, { fs: 44, html: '<div>장 ' + (i + 1) + '</div>' })]));
      }
      api.setCur(0); api.drawThumbs(); api.drawPanel();
    }, n);
    await p.waitForTimeout(100);
  }
  function titles(p) { return p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return Model.slideTitle(s); }); }); }
  function cur(p) { return p.evaluate(function () { return window.__api.cur(); }); }
  function thumb(p, i) { return p.locator('#thumbs .thumb[data-i="' + i + '"]'); }
  function ctrlClick(p, i) { return thumb(p, i).click({ modifiers: ['Control'] }); }
  async function menuPick(p, name) {
    await p.waitForSelector('.menu');
    await p.waitForTimeout(100);
    await p.locator('.menu button', { hasText: name }).first().click();
  }
  function allIds(p) {
    return p.evaluate(function () {
      var out = [];
      window.__api.deck.slides.forEach(function (s) { out.push(s.id); s.els.forEach(function (e) { out.push(e.id); }); });
      return out;
    });
  }
  function unique(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }).length; }
  function setZoomPct(p, v) { return p.evaluate(function (v) { var r = document.getElementById('st-range'); r.value = v; r.dispatchEvent(new Event('input')); }, v); }

  t.test('슬라이드 숨기기: 메뉴·서식 칸·표시·실행 취소·새로고침', async function (env) {
    var p = env.page;
    await setup(env, 4);
    await thumb(p, 1).click({ button: 'right' });
    await menuPick(p, '이 장 숨기기');
    eq(await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.hidden === true; }); }), [false, true, false, false], '숨김 자료');
    eq(await p.locator('#thumbs .thumb-item.hid').count(), 1, '숨긴 장 표시');
    var ts = await p.locator('#thumbs .thumb-item.hid .thumb-n').evaluate(function (n) { return getComputedStyle(n).textDecorationLine; });
    assert(ts.indexOf('line-through') > -1, '번호에 빗금');
    var op = await p.locator('#thumbs .thumb-item.hid .thumb .slide').evaluate(function (n) { return +getComputedStyle(n).opacity; });
    assert(op < 0.6, '작은 그림이 흐림 ' + op);
    assert(await p.locator('#st-hid').isVisible(), '상태 줄 숨김 표시');
    eq(await p.locator('#st-pos').textContent(), '슬라이드 2 / 4');
    eq((await p.locator('#panel [data-slides=hide]').textContent()).trim(), '숨기기 풀기');
    await p.screenshot({ path: path.join(SHOTS, 'hidden.png') });
    // 저장 뒤 새로고침해도 남는다
    await settle(p);
    var st = await lib.storedDeck(p);
    eq(st.slides.map(function (s) { return s.hidden === true; }), [false, true, false, false], '저장된 숨김');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#thumbs .thumb-item.hid').count(), 1, '새로고침 뒤에도 숨김');
    // 서식 칸 단추로 풀고, 실행 취소로 다시 숨기기
    await thumb(p, 1).click();
    await p.click('#panel [data-slides=hide]');
    eq(await p.locator('#thumbs .thumb-item.hid').count(), 0, '풀림');
    await p.keyboard.press('Control+z');
    eq(await p.locator('#thumbs .thumb-item.hid').count(), 1, '실행 취소로 다시 숨김');
    // 정리 결과: true만 남고 이상한 값은 지워진다
    var cl = await p.evaluate(function () {
      return [Model.cleanSlide({ id: 'abcd1', els: [], hidden: true }).hidden, Model.cleanSlide({ id: 'abcd2', els: [], hidden: 'yes' }).hidden, Model.cleanSlide({ id: 'abcd3', els: [] }).hidden];
    });
    eq(cl, [true, null, null].map(function (v) { return v === null ? undefined : v; }), '정리');
  });

  t.test('여러 장 고르기: Ctrl·Shift, 표시, 숨기기·복제·삭제와 실행 취소', async function (env) {
    var p = env.page;
    await setup(env, 6);
    await ctrlClick(p, 2); await ctrlClick(p, 4);
    eq(await p.locator('#thumbs .thumb-item.on, #thumbs .thumb-item.pick').count(), 3, '0·2·4번 장을 고름');
    eq(await cur(p), 4, '마지막으로 누른 장이 지금 장');
    eq(await p.locator('#thumbs .thumb-item.on').count(), 1, '지금 장은 하나');
    // Shift 범위
    await thumb(p, 1).click();
    await thumb(p, 3).click({ modifiers: ['Shift'] });
    eq(await p.locator('#thumbs .thumb-item.on, #thumbs .thumb-item.pick').count(), 3, '범위 1~3');
    await p.screenshot({ path: path.join(SHOTS, 'multi.png') });
    // 서식 칸 단추로 숨기기(여러 장)
    await p.click('#panel [data-slides=hide]');
    eq(await p.evaluate(function () { return window.__api.deck.slides.map(function (s) { return s.hidden === true ? 1 : 0; }); }), [0, 1, 1, 1, 0, 0], '여러 장 숨김');
    await p.keyboard.press('Control+z');
    eq(await p.locator('#thumbs .thumb-item.hid').count(), 0, '숨김 취소');
    // 복제(Ctrl+D, 목록에 포커스)
    await thumb(p, 1).click(); await thumb(p, 2).click({ modifiers: ['Shift'] });
    await thumb(p, 2).focus();
    var before = await allIds(p);
    await p.keyboard.press('Control+d');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 2', '장 3', '장 4', '장 5', '장 6'], '복제 순서');
    var after = await allIds(p);
    eq(after.length, before.length + 4, '장·요소 수');
    eq(unique(after), after.length, '모든 id가 서로 다름');
    await p.keyboard.press('Control+z');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 4', '장 5', '장 6'], '복제 취소');
    // 삭제
    await thumb(p, 0).click(); await ctrlClick(p, 5);
    await thumb(p, 5).focus();
    await p.keyboard.press('Delete');
    eq(await titles(p), ['장 2', '장 3', '장 4', '장 5'], '두 장 삭제');
    await p.keyboard.press('Control+z');
    eq((await titles(p)).length, 6, '삭제 취소');
    // 전부 골라도 한 장은 남는다
    await thumb(p, 0).focus(); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    eq((await titles(p)).length, 6, '전부는 지울 수 없음');
    // Shift+화살표로 범위 넓히기
    await thumb(p, 0).click(); await thumb(p, 0).focus();
    await p.keyboard.press('Shift+ArrowDown'); await p.keyboard.press('Shift+ArrowDown');
    eq(await p.locator('#thumbs .thumb-item.on, #thumbs .thumb-item.pick').count(), 3, 'Shift+아래 두 번');
    await settle(p);
  });

  t.test('여러 장 끌어 옮기기, 맨 앞·맨 뒤, Ctrl+Shift+화살표, Home·End', async function (env) {
    var p = env.page;
    await setup(env, 6);
    await thumb(p, 0).click(); await ctrlClick(p, 1);
    var tgt = p.locator('#thumbs .thumb-item[data-i="4"]');
    var box = await tgt.boundingBox();
    await thumb(p, 1).dragTo(tgt, { targetPosition: { x: 40, y: box.height - 3 } });
    eq(await titles(p), ['장 3', '장 4', '장 5', '장 1', '장 2', '장 6'], '끌어 옮김');
    await p.keyboard.press('Control+z');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 4', '장 5', '장 6'], '취소');
    // 오른쪽 누름 메뉴
    await thumb(p, 2).click(); await ctrlClick(p, 3);
    await thumb(p, 3).click({ button: 'right' });
    await menuPick(p, '맨 뒤로');
    eq(await titles(p), ['장 1', '장 2', '장 5', '장 6', '장 3', '장 4'], '맨 뒤로');
    await thumb(p, 4).click({ button: 'right' });
    await menuPick(p, '맨 앞으로');
    eq(await titles(p), ['장 3', '장 4', '장 1', '장 2', '장 5', '장 6'], '맨 앞으로');
    await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 4', '장 5', '장 6'], '둘 다 취소');
    // Ctrl+Shift+아래/위
    await thumb(p, 0).click(); await thumb(p, 0).focus();
    await p.keyboard.press('Control+Shift+ArrowDown');
    eq((await titles(p)).slice(0, 2), ['장 2', '장 1'], 'Ctrl+Shift+아래');
    eq(await cur(p), 1);
    await p.keyboard.press('Control+Shift+ArrowUp');
    eq((await titles(p)).slice(0, 2), ['장 1', '장 2'], 'Ctrl+Shift+위');
    await p.keyboard.press('End'); eq(await cur(p), 5);
    await p.keyboard.press('Home'); eq(await cur(p), 0);
    // 한 장 끌기는 예전처럼
    var t3 = p.locator('#thumbs .thumb-item[data-i="3"]'), b3 = await t3.boundingBox();
    await thumb(p, 0).dragTo(t3, { targetPosition: { x: 40, y: b3.height - 3 } });
    eq(await titles(p), ['장 2', '장 3', '장 4', '장 1', '장 5', '장 6'], '한 장 끌기');
  });

  t.test('슬라이드 복사·잘라내기·붙여넣기: 새 id, 다른 발표, 이상한 값 정리', async function (env) {
    var p = env.page;
    await setup(env, 4);
    await p.evaluate(function () { window.__api.deck.slides[1].notes = '메모'; });
    await thumb(p, 1).click(); await ctrlClick(p, 2);
    await thumb(p, 2).focus();
    var orig = await allIds(p);
    await p.keyboard.press('Control+c');
    await thumb(p, 3).click(); await thumb(p, 3).focus();
    await p.keyboard.press('Control+v');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 4', '장 2', '장 3'], '붙여넣기 결과');
    var now = await allIds(p);
    eq(unique(now), now.length, '모두 새 id');
    eq(now.length, orig.length + 4, '들어온 수');
    eq(await cur(p), 4, '붙여넣은 첫 장이 지금 장');
    assert(await p.evaluate(function () { return window.__api.deck.slides[4].notes === '메모'; }), '메모도 따라옴');
    await p.keyboard.press('Control+z');
    eq((await titles(p)).length, 4, '붙여넣기 취소');
    // 잘라내기
    await thumb(p, 0).click(); await thumb(p, 0).focus();
    await p.keyboard.press('Control+x');
    eq(await titles(p), ['장 2', '장 3', '장 4'], '잘라냄');
    await p.keyboard.press('Control+v');
    eq((await titles(p)).length, 4, '붙여 넣음');
    // 다른 발표에서 붙여넣기
    await thumb(p, 1).click(); await thumb(p, 1).focus();
    await p.keyboard.press('Control+c');
    await settle(p);
    await p.click('a[href="#/"]');
    await p.waitForSelector('#new');
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '다른 발표');
    var n0 = await p.evaluate(function () { return window.__api.deck.slides.length; });
    await thumb(p, 0).focus();
    await p.keyboard.press('Control+v');
    eq(await p.evaluate(function () { return window.__api.deck.slides.length; }), n0 + 1, '다른 발표에 붙여넣음');
    // 이상한 값이 든 복사본도 정리된다
    await p.evaluate(function () {
      localStorage.setItem('pt-slide-clip', JSON.stringify({ pt: 1, slides: [{ id: 'zzzz1', hidden: 'x', els: [{ id: 'q1q1', type: 'nope', x: 1 }, { id: 'q2q2', type: 'text', x: 'a', html: '<script>x</script>글' }] }] }));
    });
    await thumb(p, 0).focus();
    await p.keyboard.press('Control+v');
    var last = await p.evaluate(function () { var s = window.__api.deck.slides[window.__api.cur()]; return { hidden: s.hidden === undefined, n: s.els.length, html: s.els[0] && s.els[0].html }; });
    eq(last.hidden, true); eq(last.n, 1); assert(last.html.indexOf('script') < 0, '글 정리');
    // 요소를 복사하면 슬라이드 복사본은 사라진다(요소 붙여넣기와 섞이지 않게)
    await p.evaluate(function () { document.dispatchEvent(new Event('copy')); });
    eq(await p.evaluate(function () { return localStorage.getItem('pt-slide-clip'); }), null, '복사본 비움');
  });

  t.test('여러 슬라이드 보기: 열기·고르기·순서 바꾸기·두 번 눌러 열기·닫기', async function (env) {
    var p = env.page;
    await setup(env, 7);
    await p.click('#rtab-view');
    await p.click('[data-c="slides-sorter"]');
    assert(await p.locator('#sorter').isVisible(), '격자가 보임');
    assert(!(await p.locator('#canvas').isVisible()), '캔버스는 가려짐');
    eq(await p.locator('#sorter .sort-item').count(), 7);
    eq(await p.locator('[data-c="slides-sorter"]').getAttribute('aria-pressed'), 'true');
    var tops = await p.locator('#sorter .sort-item').evaluateAll(function (l) { return l.map(function (x) { return x.offsetTop; }); });
    assert(tops[1] === tops[0], '한 줄에 둘 이상');
    // 오른쪽 누름 메뉴로 숨기기
    await p.locator('#sorter .sort-item[data-i="2"]').click({ button: 'right' });
    await menuPick(p, '이 장 숨기기');
    eq(await p.locator('#sorter .sort-item[data-i="2"].hid').count(), 1, '격자에서 숨김 표시');
    await p.screenshot({ path: path.join(SHOTS, 'sorter.png') });
    // 고르기
    await p.locator('#sorter .sort-item[data-i="0"]').click();
    await p.locator('#sorter .sort-item[data-i="1"]').click({ modifiers: ['Shift'] });
    eq(await p.locator('#sorter .sort-item.on, #sorter .sort-item.pick').count(), 2, '두 장 고름');
    // 끌어서 순서 바꾸기: 장 1·2를 장 5 앞에
    await p.locator('#sorter .sort-item[data-i="1"]').dragTo(p.locator('#sorter .sort-item[data-i="4"]'), { targetPosition: { x: 8, y: 20 } });
    eq(await titles(p), ['장 3', '장 4', '장 1', '장 2', '장 5', '장 6', '장 7'], '두 장이 같이 옮겨짐');
    await p.keyboard.press('Control+z');
    eq(await titles(p), ['장 1', '장 2', '장 3', '장 4', '장 5', '장 6', '장 7'], '순서 취소');
    assert(await p.locator('#sorter').isVisible(), '취소해도 격자 유지');
    // 화살표 이동, Delete
    await p.locator('#sorter .sort-item[data-i="0"]').click();
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    eq(await cur(p), 2, '화살표 이동');
    await p.keyboard.press('ArrowDown');
    assert((await cur(p)) > 2, '아래 화살표');
    await p.locator('#sorter .sort-item[data-i="6"]').click();
    await p.keyboard.press('Delete');
    eq((await titles(p)).length, 6, 'Delete로 삭제');
    await p.keyboard.press('Control+z');
    eq((await titles(p)).length, 7, '삭제 취소');
    // Enter로 열기
    await p.locator('#sorter .sort-item[data-i="3"]').click();
    await p.keyboard.press('Enter');
    assert(!(await p.locator('#sorter').isVisible()), '닫힘');
    assert(await p.locator('#canvas').isVisible(), '캔버스 돌아옴');
    eq(await cur(p), 3);
    eq((await p.locator('#canvas .slide .el-text').first().textContent()).trim(), '장 4');
    // 두 번 눌러 열기, Esc와 단추로 닫기
    await p.click('[data-c="slides-sorter"]');
    await p.locator('#sorter .sort-item[data-i="5"]').dblclick();
    assert(await p.locator('#canvas').isVisible(), '두 번 눌러 열림'); eq(await cur(p), 5);
    await p.click('[data-c="slides-sorter"]');
    await p.keyboard.press('Escape');
    assert(await p.locator('#canvas').isVisible(), 'Esc로 닫힘');
    await p.click('[data-c="slides-sorter"]'); await p.click('[data-c="slides-sorter"]');
    assert(await p.locator('#canvas').isVisible(), '단추 다시 눌러 닫힘');
    var s = await p.evaluate(function () { return window.__api.G().s; });
    assert(s > 0.2, '배율 복구 ' + s);
  });

  t.test('확대·축소: 단추·키·휠, 맞춤, 끌어 옮긴 거리, 스페이스로 화면 옮기기', async function (env) {
    var p = env.page;
    await setup(env, 2);
    var fit = await p.evaluate(function () { return window.__api.G().s; });
    eq(await p.locator('#st-pct').textContent(), Math.round(fit * 100) + '%', '맞춤 배율 표시');
    await p.keyboard.press('Control+=');
    var s1 = await p.evaluate(function () { return Math.round(window.__api.G().s * 100); });
    assert(s1 % 10 === 0 && s1 > Math.round(fit * 100), '10% 단위로 커짐 ' + s1);
    await p.keyboard.press('Control+-');
    // Ctrl+휠
    var box = await p.locator('#zoomwrap').boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.keyboard.down('Control');
    for (var k = 0; k < 4; k++) await p.mouse.wheel(0, -100);
    await p.keyboard.up('Control');
    await p.waitForTimeout(100);
    var s2 = await p.evaluate(function () { return Math.round(window.__api.G().s * 100); });
    assert(s2 > fit * 100 + 20, '휠로 커짐 ' + s2);
    // 커서 자리가 그대로 있다
    await setZoomPct(p, 100);
    var anchor = await p.evaluate(function () { return window.__api.toSlide(700, 500); });
    await p.mouse.move(700, 500);
    await p.keyboard.down('Control'); await p.mouse.wheel(0, -100); await p.mouse.wheel(0, -100); await p.keyboard.up('Control');
    await p.waitForTimeout(100);
    var back = await p.evaluate(function () { return window.__api.toSlide(700, 500); });
    near(back.x, anchor.x, 4, '커서 자리 x'); near(back.y, anchor.y, 4, '커서 자리 y');
    // 정확히 200%
    await setZoomPct(p, 200);
    near(await p.evaluate(function () { return window.__api.G().s; }), 2, 0.001, '200%');
    eq(await p.locator('#st-pct').textContent(), '200%');
    near(await p.locator('#canvas').evaluate(function (c) { return c.getBoundingClientRect().width; }), 3840, 2, '캔버스 너비');
    // 화면에서 끈 거리 / 배율 = 슬라이드 좌표 이동
    var el = p.locator('#canvas .el-text').first();
    await el.scrollIntoViewIfNeeded();
    var b = await el.boundingBox(), wb0 = await p.locator('#zoomwrap').boundingBox();
    var px = Math.max(b.x, wb0.x) + 80, py = Math.max(b.y, wb0.y) + 40;      // 요소가 화면보다 클 수 있어 화면 안의 점을 잡는다
    var x0 = await p.evaluate(function () { var e = window.__api.els()[0]; return { x: e.x, y: e.y }; });
    await p.mouse.move(px, py); await p.mouse.down();
    await p.mouse.move(px + 50, py + 30, { steps: 4 }); await p.mouse.move(px + 100, py + 60, { steps: 4 }); await p.mouse.up();
    var x1 = await p.evaluate(function () { var e = window.__api.els()[0]; return { x: e.x, y: e.y }; });
    near(x1.x - x0.x, 50, 3, '가로 이동량'); near(x1.y - x0.y, 30, 3, '세로 이동량');
    var ov = await p.locator('#ov .selbox').boundingBox(), eb = await el.boundingBox();
    near(ov.x, eb.x, 2, '선택 상자 x'); near(ov.y, eb.y, 2, '선택 상자 y'); near(ov.width, eb.width, 2, '선택 상자 너비');
    assert(eb.width > 1500, '요소가 화면 밖까지 이어짐: 확대가 실제로 적용됨');
    // 장을 바꿔도 배율 유지
    await thumb(p, 1).click();
    near(await p.evaluate(function () { return window.__api.G().s; }), 2, 0.001, '장을 바꿔도 200%');
    // 스페이스+끌기
    var wrap = p.locator('#zoomwrap');
    var sl0 = await wrap.evaluate(function (w) { w.scrollLeft = 600; w.scrollTop = 300; return [w.scrollLeft, w.scrollTop]; });
    var wb = await wrap.boundingBox();
    var before = await p.evaluate(function () { return JSON.stringify(window.__api.els()); });
    await p.mouse.move(wb.x + 300, wb.y + 300);
    await p.keyboard.down(' ');
    await p.mouse.down(); await p.mouse.move(wb.x + 220, wb.y + 250, { steps: 4 }); await p.mouse.up();
    await p.keyboard.up(' ');
    var sl1 = await wrap.evaluate(function (w) { return [w.scrollLeft, w.scrollTop]; });
    near(sl1[0] - sl0[0], 80, 2, '가로로 밀림'); near(sl1[1] - sl0[1], 50, 2, '세로로 밀림');
    eq(await p.evaluate(function () { return JSON.stringify(window.__api.els()); }), before, '요소는 그대로');
    // 맞춤과 한계
    await p.keyboard.press('Control+0');
    near(await p.evaluate(function () { return window.__api.G().s; }), fit, 0.002, '창에 맞춤');
    eq(await p.locator('#canvas').evaluate(function (c) { return c.style.width; }), '', '크기 지정 없음');
    for (var i = 0; i < 50; i++) await p.keyboard.press('Control+=');
    eq(await p.locator('#st-pct').textContent(), '400%');
    for (var j = 0; j < 50; j++) await p.keyboard.press('Control+-');
    eq(await p.locator('#st-pct').textContent(), '50%');
    await p.click('#st-pct');
    eq(await p.locator('#st-pct').textContent(), Math.round(fit * 100) + '%', '배율 단추로 맞춤');
  });

  t.test('확대 200%에서 선택 상자·손잡이·안내선이 요소에 맞는다', async function (env) {
    var p = env.page;
    await setup(env, 1);
    await p.evaluate(function () {
      var api = window.__api, sh = Model.shapeEl('rect', 700, 400, 400, 240, {});
      sh.html = '<div>도형</div>';
      api.slide().els.push(sh); api.drawCanvas();
    });
    await setZoomPct(p, 200);
    var shape = p.locator('#canvas .el-shape');
    await shape.scrollIntoViewIfNeeded();
    await shape.click();
    var eb = await shape.boundingBox(), ob = await p.locator('#ov .selbox').first().boundingBox();
    near(ob.x, eb.x, 2, 'x'); near(ob.y, eb.y, 2, 'y'); near(ob.width, eb.width, 2, '너비'); near(ob.height, eb.height, 2, '높이');
    var w0 = await p.evaluate(function () { return window.__api.els()[1].w; });
    var hd = await p.locator('#ov .hd.h-se').boundingBox();
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + hd.width / 2 + 100, hd.y + hd.height / 2 + 40, { steps: 5 }); await p.mouse.up();
    near((await p.evaluate(function () { return window.__api.els()[1].w; })) - w0, 50, 3, '크기 바뀐 양');
    await p.screenshot({ path: path.join(SHOTS, 'zoom200.png') });
    await p.click('#rtab-view'); await p.click('[data-c=guides]');
    var gs = await p.locator('#ov .gsafe').boundingBox();
    near(gs.width, 1728 * 2, 2, '안전 영역 너비');
    await p.click('[data-c=guides]');
  });

  // 다른 묶음의 화면 기능이 200%에서도 제자리에 그려지고 눌러지는지
  t.test('확대 200%: 묶음 선택 상자·그림 자르기·표 칸 경계선·표 칸 고치기', async function (env) {
    var p = env.page;
    await setup(env, 1);
    var PNG = await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 200; c.height = 100;
      var g = c.getContext('2d'); g.fillStyle = '#d33'; g.fillRect(0, 0, 100, 100); g.fillStyle = '#36c'; g.fillRect(100, 0, 100, 100);
      return c.toDataURL('image/png');
    });
    var ids = await p.evaluate(function (png) {
      var api = window.__api, s = api.slide(); s.els.length = 0;
      var a = Model.shapeEl('rect', 300, 200, 300, 200, {}), b = Model.shapeEl('rect', 700, 200, 300, 200, {});
      var im = Model.imageEl(png, 300, 600, 400, 200, { fit: 'contain', alt: '시험' });
      s.els.push(a, b, im);
      api.drawCanvas();
      return [a.id, b.id, im.id];
    }, PNG);
    await setZoomPct(p, 200);
    function near2(a, b, m) { near(a.x, b.x, 2, m + ' x'); near(a.y, b.y, 2, m + ' y'); near(a.width, b.width, 2, m + ' 너비'); near(a.height, b.height, 2, m + ' 높이'); }
    // 묶음 선택 상자
    await p.evaluate(function (ids) { var api = window.__api; api.setSel([ids[0], ids[1]]); }, ids);
    await p.keyboard.press('Control+g');
    await p.evaluate(function (ids) { window.__api.setSel([ids[0]]); }, ids);
    var gb = await p.evaluate(function () {
      var a = [].slice.call(document.querySelectorAll('#ov .selbox, #ov [class*="grp"], #ov [class*="group"]')).map(function (n) { var r = n.getBoundingClientRect(); return { c: n.className, x: r.x, y: r.y, w: r.width, h: r.height }; });
      return a;
    });
    var shapes = p.locator('#canvas .el-shape');
    var r0 = await shapes.nth(0).boundingBox(), r1 = await shapes.nth(1).boundingBox();
    var ux = Math.min(r0.x, r1.x), uy = Math.min(r0.y, r1.y), ux2 = Math.max(r0.x + r0.width, r1.x + r1.width), uy2 = Math.max(r0.y + r0.height, r1.y + r1.height);
    var hit = gb.filter(function (g) { return Math.abs(g.x - ux) < 3 && Math.abs(g.y - uy) < 3 && Math.abs(g.w - (ux2 - ux)) < 4 && Math.abs(g.h - (uy2 - uy)) < 4; });
    assert(hit.length >= 1, '묶음 전체를 감싸는 상자가 있어야 함: ' + JSON.stringify(gb));
    await p.screenshot({ path: path.join(SHOTS, 'zoom200-group.png') });
    // 그림 자르기: 손잡이를 화면에서 100px 끌면 (그림 너비 400 기준) 자르는 폭이 50(슬라이드 좌표)만큼
    await p.evaluate(function (ids) { window.__api.setSel([ids[2]]); }, ids);
    await p.locator('#canvas .el-image').scrollIntoViewIfNeeded();
    await p.click('#panel [data-pic-act=crop]');
    await p.waitForSelector('.pc-layer .pc-box');
    var pb = await p.locator('.pc-layer .pc-box').boundingBox(), ib = await p.locator('#canvas .el-image').boundingBox();
    var wins = await p.evaluate(function () { var n = document.querySelector('.pc-layer .pc-win'); var r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    near2({ x: wins.x, y: wins.y, width: wins.w, height: wins.h }, ib, '자르기 창');
    var hd = await p.locator('.pc-layer .h-e').boundingBox();
    var hx = Math.min(hd.x + hd.width / 2, 1090);
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + hd.width / 2 - 200, hd.y + hd.height / 2, { steps: 5 }); await p.mouse.up();
    await p.keyboard.press('Enter');
    var cr = await p.evaluate(function (id) { return window.__api.byId(id).crop; }, ids[2]);
    assert(cr, '자르기 값이 생김');
    near(cr.w, 0.75, 0.03, '화면 200px = 슬라이드 100 = 그림 너비 400의 4분의 1');
    // 표: 칸 경계선 끌기, 칸 고치기
    await p.evaluate(function () { window.__api.slide().els.length = 0; window.__api.drawCanvas(); });
    await setZoomPct(p, 100);
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=table-insert]');
    await p.click('.tbl-picker .tbl-gc[data-r="3"][data-c="3"]');
    await p.waitForSelector('#canvas .el-table table');
    await setZoomPct(p, 200);
    var tb0 = await p.evaluate(function () { var e = window.__api.els()[0]; return JSON.parse(JSON.stringify(e)); });
    await p.locator('#canvas .el-table').scrollIntoViewIfNeeded();
    var tbBox = await p.locator('#canvas .el-table').boundingBox(), tcBox = await p.locator('#canvas td[data-r="0"][data-c="0"]').boundingBox();
    // 칸 경계선 손잡이가 실제 칸 경계에 겹친다
    var h1 = await p.locator('#ov .tbl-hd.c[data-k="1"]').boundingBox();
    near(h1.x + h1.width / 2, tcBox.x + tcBox.width, 3, '칸 경계선 손잡이 위치');
    await p.mouse.move(h1.x + h1.width / 2, tbBox.y + tbBox.height / 2 > 880 ? 400 : Math.max(h1.y, 200) + 20);
    var hy = Math.max(h1.y, 200) + 20;
    await p.mouse.move(h1.x + h1.width / 2, hy); await p.mouse.down();
    await p.mouse.move(h1.x + h1.width / 2 + 100, hy, { steps: 5 }); await p.mouse.up();
    var tb1 = await p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.els()[0])); });
    near((tb1.cw[0] - tb0.cw[0]) * tb0.w, 50, 4, '칸 너비 바뀐 양(슬라이드 좌표)');
    // 칸 두 번 눌러 고치기: 편집 칸이 칸 위에 겹친다
    await p.locator('#canvas td[data-r="1"][data-c="1"]').scrollIntoViewIfNeeded();
    var cb = await p.locator('#canvas td[data-r="1"][data-c="1"]').boundingBox();
    await p.mouse.dblclick(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await p.waitForSelector('#canvas .tbc[contenteditable="true"]');
    await p.keyboard.type('가나다');
    await p.screenshot({ path: path.join(SHOTS, 'zoom200-table.png') });
    var ed = await p.locator('#canvas .tbc[contenteditable="true"]').boundingBox();
    var cell = await p.locator('#canvas td[data-r="1"][data-c="1"]').boundingBox();   // 고치는 칸은 안쪽 여백만큼 안에 있다(여백 12px × 배율 2 = 24)
    near(ed.x - cell.x, 24, 3, '고치는 칸 왼쪽 여백'); near(cell.x + cell.width - ed.x - ed.width, 24, 3, '고치는 칸 오른쪽 여백');
    assert(ed.y >= cell.y - 1 && ed.y + ed.height <= cell.y + cell.height + 1, '고치는 칸이 칸 안');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
  });

  t.test('상태 줄: 글자, 슬라이드 수, 위치', async function (env) {
    var p = env.page;
    await setup(env, 12);
    eq(await p.locator('#st-pos').textContent(), '슬라이드 1 / 12');
    await thumb(p, 2).click();
    eq(await p.locator('#st-pos').textContent(), '슬라이드 3 / 12');
    assert(!(await p.locator('#st-hid').isVisible()), '숨김 아님');
    var h = await p.locator('#statusbar').boundingBox();
    near(h.height, 32, 1, '상태 줄 높이');
    await p.evaluate(function () { window.__api.addSlide('content'); });
    eq(await p.locator('#st-pos').textContent(), '슬라이드 4 / 13');
    var e2 = await p.locator('.editor2').boundingBox(), sb = await p.locator('#statusbar').boundingBox();
    assert(sb.y >= e2.y + e2.height - 1, '상태 줄이 편집 영역 아래');
    assert(sb.y + sb.height <= 901, '화면 안');
    await p.screenshot({ path: path.join(SHOTS, 'status.png') });
  });

  t.test('좁은 화면(390×844)에서 깨지지 않는다', async function (env) {
    var p = env.page;
    await p.setViewportSize({ width: 390, height: 844 });
    await setup(env, 5);
    assert((await p.evaluate(function () { return document.documentElement.scrollWidth; })) <= 392, '가로로 넘치지 않음');
    assert(await p.locator('#statusbar').isVisible(), '상태 줄이 보임');
    var cb = await p.locator('#canvas').boundingBox();
    near(cb.width / cb.height, 16 / 9, 0.05, '캔버스 비율');
    await p.screenshot({ path: path.join(SHOTS, 'mobile.png'), fullPage: true });
    await p.click('#rtab-view');
    await p.click('[data-c="slides-sorter"]');
    assert(await p.locator('#sorter').isVisible(), '격자');
    assert((await p.evaluate(function () { return document.documentElement.scrollWidth; })) <= 392, '격자도 가로로 넘치지 않음');
    await p.screenshot({ path: path.join(SHOTS, 'mobile-sorter.png'), fullPage: true });
    await p.click('[data-c="slides-sorter"]');
    await p.setViewportSize({ width: 1400, height: 900 });
  });
};
