/* 발표·효과 묶음 시험: 발표 중 도구, 숨긴 장, 자동 넘김·반복, 문단별 나타나기, 새 효과, F5, 쇼 설정, 내보낸 HTML */
'use strict';
var fs = require('fs');
var path = require('path');
var os = require('os');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var SHOTS = process.env.PT_SHOTS || '/tmp/claude-0/s/069951259565/scratchpad/shots/show';
  try { fs.mkdirSync(SHOTS, { recursive: true }); } catch (e) {}

  // 시험용 발표를 저장소에 바로 넣는다. spec = { show, slides: [{ title, hidden, auto, tr, els }] }
  function mk(p, spec) {
    return p.evaluate(function (spec) {
      Model.defField('slide', 'hidden', function (v) { return v === true ? true : undefined; });   // 슬라이드 묶음이 등록하는 항목을 대신 등록
      var slides = spec.slides.map(function (s, i) {
        var els = (s.els || []).slice();
        els.unshift(Model.textEl(140, 100, 1640, 130, { html: Model.linesToHTML(s.title || ('장 ' + (i + 1))), fs: 64 }));
        var sl = Model.newSlide(els);
        if (s.hidden) sl.hidden = true;
        if (s.auto) sl.auto = s.auto;
        if (s.tr) sl.tr = s.tr;
        return sl;
      });
      var id = 'sh' + Math.random().toString(36).slice(2, 9);
      var d = { id: id, version: 2, title: '쇼 시험', theme: 'light', createdAt: 1, updatedAt: 1, slides: slides };
      if (spec.show) d.show = spec.show;
      return Store.put(d).then(function () { return id; });
    }, spec);
  }
  async function present(env, id, q) {
    await env.goto('#/present/' + id + (q || ''));
    await env.page.waitForSelector('#show .slide');
    await env.page.waitForTimeout(450);   // 넘김 효과가 끝나길 기다림
  }
  function pos(p) { return p.textContent('#pos'); }
  async function nth(p, k) {   // 「3 / 12」에서 앞 숫자
    return +(await pos(p)).split('/')[0];
  }
  function slides(n, extra) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(Object.assign({ title: '장 ' + (i + 1) }, extra && extra[i] || {}));
    return a;
  }
  function titleOf(p) { return p.evaluate(function () { var c = document.querySelector('#stage .pw:last-child .tc'); return c ? c.textContent.trim() : ''; }); }
  function inkCount(p) { return p.locator('.ink-svg path').count(); }
  // 화면에서 슬라이드 위 점(슬라이드 안 좌표 비율)의 화면 좌표
  function at(p, fx, fy) {
    return p.evaluate(function (a) { var r = document.querySelector('.ink-layer').getBoundingClientRect(); return { x: r.left + r.width * a[0], y: r.top + r.height * a[1] }; }, [fx, fy]);
  }
  async function drag(p, a, b) {
    var s = await at(p, a[0], a[1]), e = await at(p, b[0], b[1]);
    await p.mouse.move(s.x, s.y); await p.mouse.down();
    await p.mouse.move((s.x + e.x) / 2, (s.y + e.y) / 2 + 20, { steps: 4 });
    await p.mouse.move(e.x, e.y, { steps: 4 }); await p.mouse.up();
  }

  /* ---------- 자료 정리 ---------- */
  t.test('항목 정리: 쇼 설정·장 자동 넘김·문단별(anim.by)·새 효과 이름', async function (env) {
    var r = await env.page.evaluate(function () {
      var sl = Model.cleanSlide({ id: 'autoslide01', auto: 1000, els: [] });
      var s2 = Model.cleanSlide({ id: 'autoslide02', auto: 0.1, els: [] });
      var s3 = Model.cleanSlide({ id: 'autoslide03', auto: 'abc', els: [] });
      var s4 = Model.cleanSlide({ id: 'autoslide04', auto: 2.26, els: [] });
      var d = {}; Model.cleanDeckFields({ show: { loop: 'yes', auto: -3, x: 1 } }, d);
      var d2 = {}; Model.cleanDeckFields({ show: { loop: true, auto: 9999 } }, d2);
      var d3 = {}; Model.cleanDeckFields({ show: 'x' }, d3);
      function el(anim) { return Model.cleanEl({ id: 'byel00001', type: 'text', x: 0, y: 0, w: 100, h: 50, html: 'a', anim: anim }); }
      var e1 = el({ t: 'fade', step: 1, by: 'p' }), e2 = el({ t: 'fade', step: 1, by: 'x' }), e3 = el({ t: 'down', step: 2 });
      var e4 = Model.cleanEl({ id: 'byel00002', type: 'text', x: 0, y: 0, w: 100, h: 50, html: 'a', emph: { t: 'pulse', step: 1 }, exit: { t: 'up', step: 2 } });
      var e5 = Model.cleanEl({ id: 'byel00003', type: 'text', x: 0, y: 0, w: 100, h: 50, html: 'a', anim: { t: 'nope', step: 1, by: 'p' } });
      var tr = Model.cleanSlide({ id: 'trslide0001', els: [], tr: { t: 'cover' } }), tr2 = Model.cleanSlide({ id: 'trslide0002', els: [], tr: { t: 'uncover' } });
      return { a: [sl.auto, s2.auto, s3.auto, s4.auto], d: d.show, d2: d2.show, d3: d3.show, by: [e1.anim.by, e2.anim.by, e3.anim.t, e3.anim.by],
        e4: [e4.emph.t, e4.exit.t], e5: e5.anim, tr: [tr.tr.t, tr.tr.d, tr2.tr.t, tr2.tr.d] };
    });
    eq(r.a, [600, 0.5, undefined, 2.3]);
    eq(r.d, undefined); eq(r.d2, { loop: true, auto: 600 }); eq(r.d3, undefined);
    eq(r.by, ['p', undefined, 'down', undefined]);
    eq(r.e4, ['pulse', 'up']); eq(r.e5, undefined);
    eq(r.tr, ['cover', 450, 'uncover', 450]);
  });

  /* ---------- 발표 중 도구 ---------- */
  t.test('도구: 레이저·펜·형광펜·지우개·되돌리기, 장마다 따로, 창 크기가 바뀌어도 자리 유지', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(3) });
    await present(env, id);
    // 레이저
    await p.keyboard.press('l');
    var s = await at(p, 0.5, 0.5);
    await p.mouse.move(s.x, s.y); await p.mouse.move(s.x + 30, s.y + 10);
    assert(await p.locator('.laser-dot:visible').count() === 1, '레이저 점이 보여야 함');
    var box = await p.locator('.laser-dot').boundingBox();
    assert(box.width >= 14 && Math.abs(box.x + box.width / 2 - (s.x + 30)) < 3, '점이 커서를 따라가야 함: ' + JSON.stringify(box));
    await p.mouse.click(s.x, s.y);
    eq(await nth(p), 1);                                       // 레이저를 켠 동안에는 눌러도 안 넘어감
    await p.screenshot({ path: path.join(SHOTS, 'laser.png') });
    await p.keyboard.press('l');
    assert(await p.locator('.laser-dot:visible').count() === 0, '레이저를 끄면 점이 사라져야 함');
    // 펜
    await p.keyboard.press('d');
    assert(/펜 · 빨강/.test(await p.textContent('.tool-hud')), 'HUD에 펜 이름과 색');
    await drag(p, [0.2, 0.3], [0.6, 0.5]);
    eq(await inkCount(p), 1);
    eq(await p.getAttribute('.ink-svg path', 'stroke'), '#d92d20');
    eq(await nth(p), 1);                                       // 펜을 켠 동안에는 눌러도 안 넘어감
    await p.keyboard.press('d');                               // 같은 키를 또 누르면 색이 바뀜
    assert(/파랑/.test(await p.textContent('.tool-hud')), '파랑으로');
    await drag(p, [0.2, 0.6], [0.7, 0.7]);
    eq(await inkCount(p), 2);
    eq(await p.getAttribute('.ink-svg path:nth-child(2)', 'stroke'), '#1d5fd0');
    await p.keyboard.press('d'); await p.keyboard.press('d');   // 검정을 거쳐 다시 빨강
    assert(/빨강/.test(await p.textContent('.tool-hud')), '색이 한 바퀴 돌아야 함');
    await p.click('.th-sw[aria-label=검정]');
    assert(/검정/.test(await p.textContent('.tool-hud')), '단추로 색 고르기');
    // 형광펜
    await p.keyboard.press('h');
    await drag(p, [0.2, 0.2], [0.8, 0.2]);
    eq(await inkCount(p), 3);
    eq(await p.getAttribute('.ink-svg path:nth-child(3)', 'stroke'), '#ffe600');
    await p.screenshot({ path: path.join(SHOTS, 'pen.png') });
    // 창 크기가 바뀌어도 선이 슬라이드 위 같은 자리에 있음
    var rel = function () {
      return p.evaluate(function () {
        var l = document.querySelector('.ink-layer').getBoundingClientRect(), b = document.querySelector('.ink-svg path').getBoundingClientRect();
        return [(b.left - l.left) / l.width, (b.top - l.top) / l.height, b.width / l.width].map(function (v) { return Math.round(v * 100) / 100; });
      });
    };
    var before = await rel();
    await p.setViewportSize({ width: 900, height: 700 });
    await p.waitForTimeout(250);
    eq(await rel(), before);
    await p.setViewportSize({ width: 1400, height: 900 });
    await p.waitForTimeout(250);
    // 키보드로는 넘어가고, 장마다 선이 따로
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^2 \//.test(document.querySelector('#pos').textContent); });
    eq(await inkCount(p), 0);
    await drag(p, [0.3, 0.4], [0.5, 0.6]);
    eq(await inkCount(p), 1);
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(function () { return /^1 \//.test(document.querySelector('#pos').textContent); });
    eq(await inkCount(p), 3);
    // Ctrl+Z로 마지막 선, E로 이 장의 선 모두
    await p.keyboard.press('Control+z');
    eq(await inkCount(p), 2);
    await p.keyboard.press('e');
    eq(await inkCount(p), 0);
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^2 \//.test(document.querySelector('#pos').textContent); });
    eq(await inkCount(p), 1);   // 다른 장의 선은 그대로
  });

  t.test('도구: Esc 순서(도구 먼저, 그다음 발표 끝내기)와 검은·흰 화면', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(2) });
    await present(env, id);
    await p.keyboard.press('d');
    assert(await p.locator('.tool-hud:visible').count() === 1, '펜 HUD');
    await p.keyboard.press('Escape');
    assert(await p.locator('.tool-hud:visible').count() === 0, 'Esc가 도구를 먼저 끔');
    assert(/#\/present\//.test(await p.evaluate(function () { return location.hash; })), '아직 발표 중');
    // 검은 화면
    await p.keyboard.press('b');
    assert(await p.locator('.scr-cover.black').count() === 1, '검은 화면');
    await p.keyboard.press('b');
    assert(await p.locator('.scr-cover').count() === 0, 'B를 또 누르면 돌아옴');
    await p.keyboard.press('w');
    assert(await p.locator('.scr-cover.white').count() === 1, '흰 화면');
    await p.keyboard.press('ArrowRight');                       // 아무 키로 돌아오되, 그 키가 장을 넘기지는 않음
    assert(await p.locator('.scr-cover').count() === 0, '아무 키로 돌아옴');
    eq(await nth(p), 1);
    await p.keyboard.press('b');
    await p.mouse.click(300, 300);
    assert(await p.locator('.scr-cover').count() === 0, '눌러도 돌아옴');
    await p.keyboard.press('b'); await p.keyboard.press('Escape');
    assert(await p.locator('.scr-cover').count() === 0, 'Esc로도 돌아옴');
    assert(/#\/present\//.test(await p.evaluate(function () { return location.hash; })), '검은 화면의 Esc는 발표를 끝내지 않음');
    await p.keyboard.press('Escape');                           // 꺼진 상태의 Esc는 발표 끝내기
    await p.waitForSelector('#canvas .slide');
    assert(/#\/edit\//.test(await p.evaluate(function () { return location.hash; })), '편집 화면으로');
  });

  t.test('도구: 모든 장 보기(G)와 도구 메뉴', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(5, [null, { hidden: true }]) });
    await present(env, id);
    await p.keyboard.press('g');
    eq(await p.locator('.grid-it').count(), 5);
    eq(await p.locator('.grid-it.hid').count(), 1);
    assert(/숨김/.test(await p.textContent('.grid-it.hid')), '숨긴 장 표시');
    assert(await p.locator('.grid-it .slide').count() === 5, '작은 그림이 그려져야 함');
    await p.screenshot({ path: path.join(SHOTS, 'grid.png') });
    await p.keyboard.press('Escape');
    eq(await p.locator('.grid-ov').count(), 0);
    assert(/#\/present\//.test(await p.evaluate(function () { return location.hash; })), 'Esc는 모든 장 보기만 닫음');
    await p.keyboard.press('g');
    await p.click('.grid-it[data-i="3"]');
    await p.waitForFunction(function () { return /^3 \/ 4/.test(document.querySelector('#pos').textContent); });
    eq(await p.locator('.grid-ov').count(), 0);
    // 숨긴 장도 이 길로는 갈 수 있다
    await p.keyboard.press('g'); await p.click('.grid-it[data-i="1"]');
    await p.waitForFunction(function () { return /숨긴 장/.test(document.querySelector('#pos').textContent); });
    // 도구 메뉴
    await p.mouse.move(700, 800);
    await p.click('#ttools');
    var items = await p.locator('.menu button').allTextContents();
    eq(items.length, 7);
    assert(/\(L\)/.test(items[0]) && /\(D\)/.test(items[1]) && /\(H\)/.test(items[2]) && /\(E\)/.test(items[3]) && /\(B\)/.test(items[4]) && /\(W\)/.test(items[5]) && /\(G\)/.test(items[6]), '단축키 글자: ' + items.join('|'));
    await p.screenshot({ path: path.join(SHOTS, 'menu.png') });
    await p.click('.menu button:has-text("레이저")');
    assert(/레이저/.test(await p.textContent('.tool-hud')), '메뉴로 레이저 켜기');
  });

  /* ---------- 숨긴 장 ---------- */
  t.test('숨긴 장 건너뛰기와 쪽 수 표시, 이동 동작으로는 갈 수 있음', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(6, [{ hidden: true }, null, { hidden: true }, null, { hidden: true }, null]) });
    // 6장 중 0·2·4번이 숨김 → 보이는 장은 1·3·5번
    await present(env, id);
    eq((await pos(p)).split(' ')[0] + ' ' + (await pos(p)).split(' ')[1] + ' ' + (await pos(p)).split(' ')[2], '1 / 3');
    eq(await titleOf(p), '장 2');                                 // 처음 장이 숨겼으면 첫 보이는 장부터
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^2 \/ 3/.test(document.querySelector('#pos').textContent); });
    eq(await titleOf(p), '장 4');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^3 \/ 3/.test(document.querySelector('#pos').textContent); });
    eq(await titleOf(p), '장 6');
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500);
    eq(await titleOf(p), '장 6');
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(function () { return /^2 \/ 3/.test(document.querySelector('#pos').textContent); });
    eq(await p.evaluate(function () { return +document.querySelector('#prog').style.width.replace('%', ''); }) | 0, 66);
    // 숫자 이동은 숨긴 장도 간다
    await p.keyboard.press('3');
    await p.waitForFunction(function () { return /숨긴 장/.test(document.querySelector('#pos').textContent); });
    eq(await titleOf(p), '장 3');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^2 \/ 3/.test(document.querySelector('#pos').textContent); });
    eq(await titleOf(p), '장 4');
    // 「다른 장으로 이동」으로 숨긴 장에 가기
    var id2 = await p.evaluate(function () {
      var hid = null;
      return Store.get(location.hash.split('/')[2].split('?')[0]).then(function (d) {
        hid = d.slides[0].id;
        var e = Model.shapeEl('rect', 100, 700, 400, 150, {});
        e.act = { t: 'go', to: hid };
        d.slides[3].els.push(e);
        d.id = 'shgo' + Math.random().toString(36).slice(2, 7);
        return Store.put(d).then(function () { return d.id; });
      });
    });
    await present(env, id2, '?i=3');
    eq(await titleOf(p), '장 4');
    await p.click('#stage .el-shape');
    await p.waitForFunction(function () { return /숨긴 장/.test(document.querySelector('#pos').textContent); });
    eq(await titleOf(p), '장 1');
  });

  /* ---------- 자동 넘김·반복 ---------- */
  t.test('자동 넘김: 전체·장별 시간, 직접 넘기면 시간을 다시 잼, 반복 재생, S로 멈춤', async function (env) {
    var p = env.page;
    // 장별 시간이 전체보다 먼저. 0번 장 0.5초, 1번 장은 전체 설정(없음)이라 서 있음
    var id = await mk(p, { slides: slides(3, [{ auto: 0.5 }]) });
    await present(env, id);
    await p.waitForFunction(function () { return /^2 \/ 3/.test(document.querySelector('#pos').textContent); }, null, { timeout: 3000 });
    await p.waitForTimeout(1200);
    eq(await nth(p), 2);                                          // 1번 장에는 시간이 없어 안 넘어감
    assert(await p.locator('#aind:visible').count() === 1, '자동 넘김 표시');
    // 전체 1.2초: 직접 넘기면 그 장의 시간을 다시 잼
    var id2 = await mk(p, { show: { auto: 1.2 }, slides: slides(3) });
    await present(env, id2);
    await p.waitForTimeout(500);
    await p.keyboard.press('ArrowRight');                        // 0.95초쯤에 직접 넘김
    await p.waitForFunction(function () { return /^2 \//.test(document.querySelector('#pos').textContent); });
    await p.waitForTimeout(800);                                  // 처음부터 재면 이미 3장이어야 하는 때
    eq(await nth(p), 2);
    await p.waitForFunction(function () { return /^3 \//.test(document.querySelector('#pos').textContent); }, null, { timeout: 3000 });
    await p.waitForTimeout(1600);
    eq(await nth(p), 3);                                          // 반복이 아니면 끝에서 멈춤
    // 반복 재생 + S로 멈춤·이어 하기
    var id3 = await mk(p, { show: { auto: 0.4, loop: true }, slides: slides(2) });
    await present(env, id3);
    await p.evaluate(function () {
      window.__seen = [];
      new MutationObserver(function () { window.__seen.push(document.querySelector('#pos').textContent.split(' ')[0]); }).observe(document.querySelector('#pos'), { childList: true, characterData: true, subtree: true });
    });
    await p.waitForTimeout(2200);
    var seen = await p.evaluate(function () { return window.__seen; });
    assert(seen.indexOf('2') > -1 && seen.lastIndexOf('1') > seen.indexOf('2'), '끝에서 처음으로 돌아와야 함: ' + seen.join(','));
    await p.keyboard.press('s');
    assert(/멈춤/.test(await p.textContent('#aind')), '멈춤 표시: ' + await p.textContent('#aind'));
    await p.waitForTimeout(150);
    var a = await pos(p);
    await p.waitForTimeout(1200);
    eq(await pos(p), a);
    await p.keyboard.press('s');
    assert(/중/.test(await p.textContent('#aind')), '이어 하기 표시');
    var n0 = await p.evaluate(function () { return window.__seen.length; });
    await p.waitForTimeout(1000);
    assert(await p.evaluate(function () { return window.__seen.length; }) > n0, '이어 하면 다시 넘어가야 함');
    // 단계가 있는 장은 자동으로 단계부터
    var id4 = await mk(p, { show: { auto: 0.4 }, slides: [{ title: '단계' }, { title: '다음' }] });
    await p.evaluate(function (id) {
      return Store.get(id).then(function (d) {
        var e = Model.shapeEl('rect', 100, 700, 300, 120, {}); e.anim = { t: 'fade', step: 1, d: 200, delay: 0 };
        d.slides[0].els.push(e); return Store.put(d);
      });
    }, id4);
    await present(env, id4);
    await p.waitForFunction(function () { return /1\/1/.test(document.querySelector('#pos').textContent); }, null, { timeout: 3000 });
    await p.waitForFunction(function () { return /^2 \//.test(document.querySelector('#pos').textContent); }, null, { timeout: 3000 });
  });

  /* ---------- 문단별 나타나기 ---------- */
  t.test('문단별로 하나씩: 3문단 + 뒤 효과는 4번째 클릭, 뒤로 가기는 한 문단씩', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(2) });
    await p.evaluate(function (id) {
      return Store.get(id).then(function (d) {
        var a = Model.textEl(140, 300, 900, 400, { html: '<div>첫째</div><div>둘째</div><div>셋째</div>', fs: 44 });
        a.anim = { t: 'up', step: 1, d: 200, delay: 0, by: 'p' };
        var b = Model.shapeEl('rect', 1200, 300, 300, 200, {}); b.anim = { t: 'fade', step: 2, d: 200, delay: 0 };
        var c = Model.shapeEl('ellipse', 1200, 600, 200, 200, {}); c.exit = { t: 'up', step: 3, d: 200 };
        var l = Model.textEl(140, 750, 900, 250, { html: '<ul><li>가<ul><li>가-1</li></ul></li><li>나</li></ul>', fs: 40 });
        l.anim = { t: 'fade', step: 1, d: 200, delay: 0, by: 'p' };
        d.slides[0].els.push(a, b, c, l);
        return Store.put(d);
      });
    }, id);
    await present(env, id);
    var vis = function () {
      return p.evaluate(function () {
        var w = document.querySelector('#stage .pw:last-child');
        var u = [].slice.call(w.querySelectorAll('[data-pstep]')).map(function (x) { return x.style.visibility === 'hidden' ? 0 : 1; });
        var shp = [].slice.call(w.querySelectorAll('.el-shape')).map(function (x) { return x.style.visibility === 'hidden' ? 0 : 1; });
        return { u: u, shp: shp, steps: [].slice.call(w.querySelectorAll('[data-pstep]')).map(function (x) { return +x.getAttribute('data-pstep'); }) };
      });
    };
    // 글상자 하나가 3문단이 아니라 목록(2문단)도 같은 1번 단계에서 시작: 두 글상자가 같은 단계를 공유
    var v = await vis();
    eq(v.u, [0, 0, 0, 0, 0]);
    assert(/0\/\d/.test(await pos(p)), '단계 표시: ' + await pos(p));
    // 첫 클릭: 셋째 문단 글상자의 1번째와 목록의 1번째
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 0, 0, 1, 0]); eq(v.shp, [0, 1]);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 1, 0, 1, 1]);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 1, 1, 1, 1]); eq(v.shp, [0, 1]);    // 3번째 클릭까지 뒤 효과는 안 나옴
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(80);
    v = await vis(); eq(v.shp, [1, 1]);                                // 4번째 클릭에 뒤 효과
    await p.screenshot({ path: path.join(SHOTS, 'bypara.png') });
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
    v = await vis(); eq(v.shp, [1, 0]);                                // 5번째: 사라지기 (원래 3번 → 5번)
    // 뒤로 가기는 한 번에 한 단계
    await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 1, 1, 1, 1]); eq(v.shp, [0, 1]);
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 1, 0, 1, 1]);
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(80);
    v = await vis(); eq(v.u, [1, 0, 0, 1, 0]);
  });

  t.test('문단별: 편집 화면의 체크 칸, 효과 순서의 「문단별」 표시, 저장 뒤에도 남음', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '문단별 시험');
    // 글상자 하나 고르기 → 나타나기 효과 넣기 → 체크
    await p.click('#canvas .el-text');
    await p.selectOption('#panel select[data-sel=anim]', 'fade');
    assert(await p.locator('#panel input[data-k=abyp]').count() === 1, '문단별 체크 칸');
    await p.check('#panel input[data-k=abyp]');
    await p.waitForTimeout(900);
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.anim && e.anim.by === 'p'; }), '저장된 by');
    // 효과 순서 목록
    await p.keyboard.press('Escape');
    await p.click('#canvas', { position: { x: 5, y: 5 } });
    await p.waitForTimeout(100);
    assert(/문단별/.test(await p.textContent('#panel')), '효과 순서 목록에 문단별 표시: ' + (await p.textContent('#panel')).slice(0, 400));
    // 종류를 바꿔도 문단별은 그대로
    await p.click('#canvas .el-text');
    await p.selectOption('#panel select[data-sel=anim]', 'down');
    assert(await p.isChecked('#panel input[data-k=abyp]'), '효과 종류를 바꿔도 문단별 유지');
    // 실행 취소
    await p.uncheck('#panel input[data-k=abyp]');
    await p.waitForTimeout(900);
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    await p.click('#canvas .el-text');
    assert(await p.locator('#panel input[data-k=abyp]').count() === 1, '다시 열어도 칸이 있음');
    assert(!(await p.isChecked('#panel input[data-k=abyp]')), '해제한 값이 저장됨');
  });

  /* ---------- 새 효과 ---------- */
  t.test('새 효과: 덮기·걷어내기, 위에서 아래로, 한 번 깜빡, 위로 사라지기(움직임 줄이기 포함)', async function (env) {
    var p = env.page;
    async function run(reduce) {
      await p.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
      var id = await mk(p, { slides: [{ title: '하나' }, { title: '둘', tr: { t: 'cover', d: 450 } }, { title: '셋', tr: { t: 'uncover', d: 450 } }] });
      await p.evaluate(function (id) {
        return Store.get(id).then(function (d) {
          var a = Model.shapeEl('rect', 100, 400, 300, 200, {}); a.anim = { t: 'down', step: 1, d: 300, delay: 0 }; a.emph = { t: 'pulse', step: 2, d: 200 }; a.exit = { t: 'up', step: 3, d: 200 };
          d.slides[0].els.push(a); return Store.put(d);
        });
      }, id);
      await present(env, id);
      var el = '#stage .pw:last-child .el-shape';
      eq(await p.locator(el).evaluate(function (n) { return n.style.visibility; }), 'hidden');
      await p.keyboard.press('ArrowRight');
      assert(await p.locator(el).evaluate(function (n) { return n.getAnimations().length; }) >= 1, '나타나기 움직임');
      await p.waitForTimeout(400);
      eq(await p.locator(el).evaluate(function (n) { return n.style.visibility; }), 'visible');
      await p.keyboard.press('ArrowRight');
      assert(await p.locator(el).evaluate(function (n) { return n.getAnimations().length; }) >= 1, '깜빡이는 움직임');
      await p.waitForTimeout(700);
      eq(await p.locator(el).evaluate(function (n) { return n.getAnimations().length; }), 0);
      await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500);
      eq(await p.locator(el).evaluate(function (n) { return n.style.visibility; }), 'hidden');
      // 덮기, 걷어내기
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(80);
      assert(await p.locator('#stage .pw').count() === 2, '덮는 중에는 두 장이 겹침(' + reduce + ')');
      await p.waitForTimeout(700);
      eq(await p.locator('#stage .pw').count(), 1);
      eq(await titleOf(p), '둘');
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(80);
      if (!reduce) {
        var z = await p.evaluate(function () { return [].map.call(document.querySelectorAll('#stage .pw'), function (n) { return n.style.zIndex; }); });
        eq(z, ['2', '1']);                                        // 걷어내기는 옛 장이 위
      }
      await p.waitForTimeout(700);
      eq(await p.locator('#stage .pw').count(), 1);
      eq(await p.evaluate(function () { return document.querySelector('#stage .pw').style.zIndex; }), '');
      eq(await titleOf(p), '셋');
    }
    await run(false);
    await run(true);
    // 편집 화면의 목록에 새 효과가 보임
    await env.goto('#/');
    await lib.newDeck(p, '효과 목록');
    await p.click('#canvas .el-text');
    var opts = await p.locator('#panel select[data-sel=anim] option').allTextContents();
    assert(opts.indexOf('위에서 아래로') > -1, '나타나기 목록');
    assert((await p.locator('#panel select[data-sel=emph] option').allTextContents()).indexOf('한 번 깜빡') > -1, '강조 목록');
    assert((await p.locator('#panel select[data-sel=exit] option').allTextContents()).indexOf('위로 사라지기') > -1, '사라지기 목록');
    await p.keyboard.press('Escape');
    await p.click('#canvas', { position: { x: 5, y: 5 } });
    var tr = await p.locator('#panel select[data-sel=tr] option').allTextContents();
    assert(tr.indexOf('덮기') > -1 && tr.indexOf('걷어내기') > -1, '넘김 효과 목록');
  });

  /* ---------- 편집 화면: F5, 쇼 설정, 장 자동 넘김 ---------- */
  t.test('F5는 처음부터, Shift+F5와 Ctrl+Enter는 현재 장부터', async function (env) {
    var p = env.page;
    await lib.newDeck(p, 'F5 시험');
    await p.click('#add'); await p.click('.menu button:has-text("빈 화면")');
    await p.click('#add'); await p.click('.menu button:has-text("빈 화면")');
    await p.click('.thumb[data-i="1"]');
    await p.keyboard.press('Shift+F5');
    await p.waitForSelector('#show .slide');
    assert(/^2 \/ 3/.test(await pos(p)), 'Shift+F5: 현재 장(2번)부터: ' + await pos(p));
    await p.dispatchEvent('#exit', 'click');
    await p.waitForSelector('#canvas .slide');
    await p.click('.thumb[data-i="2"]');
    await p.keyboard.press('F5');
    await p.waitForSelector('#show .slide');
    assert(/^1 \/ 3/.test(await pos(p)), 'F5: 처음부터: ' + await pos(p));
    await p.dispatchEvent('#exit', 'click');
    await p.waitForSelector('#canvas .slide');
    await p.click('.thumb[data-i="2"]');
    await p.keyboard.press('Control+Enter');
    await p.waitForSelector('#show .slide');
    assert(/^3 \/ 3/.test(await pos(p)), 'Ctrl+Enter: 현재 장부터: ' + await pos(p));
  });

  t.test('쇼 설정 대화상자와 이 장 자동 넘김 칸: 저장·실행 취소·다시 열기', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '쇼 설정 시험');
    await p.click('#rtab-show');
    assert(await p.locator('#rpanel-show [data-c=show-config]').count() === 1, '쇼 설정 단추');
    await p.click('#rpanel-show [data-c=show-config]');
    await p.check('dialog input[name=loop]');
    await p.fill('dialog input[name=auto]', '3');
    await p.click('dialog button[value=ok]');
    await p.waitForTimeout(900);
    var d = await lib.storedDeck(p);
    eq(d.show, { loop: true, auto: 3 });
    await p.screenshot({ path: path.join(SHOTS, 'config.png') });
    // 이 장 자동 넘김
    await p.fill('#panel input[data-show=auto]', '7.5'); await p.dispatchEvent('#panel input[data-show=auto]', 'change');
    await p.waitForTimeout(900);
    d = await lib.storedDeck(p);
    eq(d.slides[0].auto, 7.5);
    await p.waitForTimeout(300);
    await p.fill('#panel input[data-show=auto]', '9999'); await p.dispatchEvent('#panel input[data-show=auto]', 'change');
    eq(await p.inputValue('#panel input[data-show=auto]'), '600');
    await p.waitForTimeout(1100);
    // 실행 취소: 600 → 7.5 → 없음 → 쇼 설정 없음
    await p.click('#undo');
    eq(await p.inputValue('#panel input[data-show=auto]'), '7.5');
    await p.click('#undo');
    eq(await p.inputValue('#panel input[data-show=auto]'), '');
    await p.waitForTimeout(900);
    d = await lib.storedDeck(p);
    eq(d.slides[0].auto, undefined);
    eq(d.show, { loop: true, auto: 3 });
    await p.click('#undo');
    await p.waitForTimeout(900);
    d = await lib.storedDeck(p);
    eq(d.show, undefined);
    await p.click('#redo');
    await p.waitForTimeout(900);
    d = await lib.storedDeck(p);
    eq(d.show, { loop: true, auto: 3 });
    // 다시 열어도 남아 있음, 0으로 하면 끔
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    await p.click('#rtab-show'); await p.click('#rpanel-show [data-c=show-config]');
    eq(await p.isChecked('dialog input[name=loop]'), true);
    eq(await p.inputValue('dialog input[name=auto]'), '3');
    await p.uncheck('dialog input[name=loop]'); await p.fill('dialog input[name=auto]', '0');
    await p.click('dialog button[value=ok]');
    await p.waitForTimeout(900);
    d = await lib.storedDeck(p);
    eq(d.show, undefined);
  });

  /* ---------- 발표자 화면 ---------- */
  t.test('발표자 화면: 숨긴 장 건너뛴 다음 장 미리 보기, 메모 글자 크기를 기억', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(4, [null, { hidden: true }, null]) });
    await env.goto('#/presenter/' + id);
    await p.waitForSelector('#stage .slide');
    await p.waitForTimeout(450);
    assert(/^1 \/ 3/.test(await pos(p)), '숨긴 장을 뺀 쪽 수: ' + await pos(p));
    assert(/장 3/.test(await p.textContent('#next')), '다음 장 미리 보기는 숨긴 장을 건너뜀: ' + (await p.textContent('#next')));
    var fs0 = await p.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('#notes')).fontSize); });
    await p.click('#nfsp'); await p.waitForTimeout(100);
    var fs1 = await p.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('#notes')).fontSize); });
    assert(fs1 > fs0, '크게: ' + fs0 + ' → ' + fs1);
    await p.click('#nfsm'); await p.click('#nfsm'); await p.waitForTimeout(100);
    var fs2 = await p.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('#notes')).fontSize); });
    assert(fs2 < fs0, '작게: ' + fs2);
    await p.screenshot({ path: path.join(SHOTS, 'presenter.png') });
    await p.reload();
    await p.waitForSelector('#stage .slide');
    eq(await p.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('#notes')).fontSize); }), fs2);
  });

  /* ---------- 내보낸 HTML ---------- */
  t.test('내보낸 HTML: 다음·숨긴 장 건너뛰기·쪽 수·자동 넘김·반복·S', async function (env) {
    var p = env.page;
    async function exportOf(id) {
      await env.goto('#/edit/' + id);
      await p.waitForSelector('#canvas .slide');
      var dl = p.waitForEvent('download');
      await p.click('#exp');
      await p.click('.menu button:has-text("HTML 파일로")');
      var d = await dl;
      var f = path.join(os.tmpdir(), 'pt-show-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '.html');
      await d.saveAs(f);
      return f;
    }
    async function open(file) {
      var pg = await env.context.newPage();
      var errs = [];
      pg.on('console', function (m) { if (m.type() === 'error') errs.push(m.text()); });
      pg.on('pageerror', function (e) { errs.push(e.message); });
      await pg.goto('file://' + file);
      await pg.waitForTimeout(500);
      pg._errs = errs;
      return pg;
    }
    var num = function (pg) { return pg.textContent('.num'); };
    var title = function (pg) { return pg.evaluate(function () { var c = document.querySelector('#stage .pw:last-child .tc'); return c ? c.textContent.trim() : ''; }); };

    var id = await mk(p, { slides: slides(5, [{ hidden: true }, null, { hidden: true }, null, null]) });
    var f1 = await exportOf(id);
    var h = fs.readFileSync(f1, 'utf8');
    assert(/"hidden":\[true,false,true,false,false\]/.test(h), '숨김 정보가 파일에 들어감');
    var x = await open(f1);
    eq(await num(x), '1 / 3');                                    // 처음 장이 숨겼으면 첫 보이는 장부터
    eq(await title(x), '장 2');
    await x.keyboard.press('ArrowRight'); await x.waitForTimeout(450);
    eq(await num(x), '2 / 3'); eq(await title(x), '장 4');
    await x.keyboard.press('ArrowRight'); await x.waitForTimeout(450);
    eq(await num(x), '3 / 3'); eq(await title(x), '장 5');
    await x.keyboard.press('ArrowRight'); await x.waitForTimeout(450);
    eq(await title(x), '장 5');
    await x.keyboard.press('ArrowLeft'); await x.waitForTimeout(450);
    eq(await title(x), '장 4');
    await x.mouse.click(1200, 400); await x.waitForTimeout(450);  // 눌러서 넘기기
    eq(await title(x), '장 5');
    assert(await x.locator('.ai:visible').count() === 0, '자동 넘김이 없으면 표시도 없음');
    eq(x._errs, []);
    await x.close();

    // 자동 넘김 + 반복 + S
    var id2 = await mk(p, { show: { auto: 0.4, loop: true }, slides: slides(2) });
    var f2 = await exportOf(id2);
    var y = await open(f2);
    assert(await y.locator('.ai:visible').count() === 1, '자동 넘김 표시');
    await y.evaluate(function () {
      window.__seen = [];
      new MutationObserver(function () { window.__seen.push(document.querySelector('.num').textContent.split(' ')[0]); }).observe(document.querySelector('.num'), { childList: true, characterData: true, subtree: true });
    });
    await y.waitForTimeout(2200);
    var seen = await y.evaluate(function () { return window.__seen; });
    assert(seen.indexOf('2') > -1 && seen.lastIndexOf('1') > seen.indexOf('2'), '내보낸 파일에서도 반복: ' + seen.join(','));
    await y.keyboard.press('s');
    assert(/멈춤/.test(await y.textContent('.ai')), '멈춤 표시');
    await y.waitForTimeout(150);
    var a = await num(y);
    await y.waitForTimeout(1200);
    eq(await num(y), a);
    await y.keyboard.press('s');
    assert(/중/.test(await y.textContent('.ai')), '이어 하기');
    eq(y._errs, []);
    await y.close();

    // 문단별: 내보낸 파일에서도
    var id3 = await mk(p, { slides: slides(1) });
    await p.evaluate(function (id) {
      return Store.get(id).then(function (d) {
        var a = Model.textEl(140, 300, 900, 400, { html: '<div>첫째</div><div>둘째</div><div>셋째</div>', fs: 44 });
        a.anim = { t: 'fade', step: 1, d: 200, delay: 0, by: 'p' };
        var b = Model.shapeEl('rect', 1200, 300, 300, 200, {}); b.anim = { t: 'fade', step: 2, d: 200, delay: 0 };
        d.slides[0].els.push(a, b); return Store.put(d);
      });
    }, id3);
    var f3 = await exportOf(id3);
    var z = await open(f3);
    var vis = function () {
      return z.evaluate(function () {
        var w = document.querySelector('#stage .pw:last-child');
        return { u: [].map.call(w.querySelectorAll('[data-pstep]'), function (n) { return n.style.visibility === 'hidden' ? 0 : 1; }),
          s: [].map.call(w.querySelectorAll('.el-shape'), function (n) { return n.style.visibility === 'hidden' ? 0 : 1; }) };
      });
    };
    eq(await vis(), { u: [0, 0, 0], s: [0] });
    for (var k = 0; k < 3; k++) { await z.keyboard.press('ArrowRight'); await z.waitForTimeout(60); }
    eq(await vis(), { u: [1, 1, 1], s: [0] });
    await z.keyboard.press('ArrowRight'); await z.waitForTimeout(60);
    eq((await vis()).s, [1]);
    await z.keyboard.press('ArrowLeft'); await z.waitForTimeout(60);
    eq((await vis()).s, [0]);
    eq(z._errs, []);
    await z.close();
    for (var q of [f1, f2, f3]) { try { fs.unlinkSync(q); } catch (e) {} }
  });

  t.test('발표 화면 캡처(도구 단추가 있는 아래 줄)', async function (env) {
    var p = env.page;
    var id = await mk(p, { slides: slides(3) });
    await present(env, id);
    await p.mouse.move(700, 800);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(SHOTS, 'ctrl.png') });
    await p.keyboard.press('d');
    await drag(p, [0.1, 0.4], [0.5, 0.45]);
    await p.mouse.move(700, 800);
    await p.screenshot({ path: path.join(SHOTS, 'pen-hud.png') });
  });
};
