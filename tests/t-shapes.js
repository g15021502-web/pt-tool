/* 도형·선·색 도구 시험 */
'use strict';

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var NEW = ['pill', 'pentagon', 'octagon', 'plus', 'parallelogram', 'trapezoid', 'arrowU', 'arrowD', 'arrowLR', 'ring', 'cylinder', 'bracketL', 'bracketR'];

  async function setup(env, title) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, title || '도형 시험');
  }
  function settle(p) { return p.waitForTimeout(900); }
  // 도형 하나를 넣고 고른다
  async function put(p, kind, w, h) {
    return p.evaluate(function (a) {
      var api = window.__api, e = Model.shapeEl(a.k, 300, 300, a.w || 400, a.h || 300);
      api.insert(e); window.__id = e.id; return e.id;
    }, { k: kind, w: w, h: h });
  }
  function el(p) { return p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.byId(window.__id))); }); }
  function svg(p) { return p.evaluate(function () { return document.querySelector('#canvas [data-id="' + window.__id + '"] svg').innerHTML; }); }

  t.test('새 도형 13종과 꺾인 선이 그려진다', async function (env) {
    var p = env.page; await setup(env);
    var kinds = NEW.concat(['elbow', 'elbowArrow']);
    for (var i = 0; i < kinds.length; i++) {
      await put(p, kinds[i]);
      var html = await svg(p);
      assert(/<(path|rect|ellipse|line)\b/.test(html), kinds[i] + ' 모양이 그려져야 함');
      assert(html.indexOf('NaN') < 0 && html.indexOf('undefined') < 0, kinds[i] + ' 값 오류');
    }
    assert(await p.locator('#canvas .el-shape svg').count() >= kinds.length, '도형 수');
    // 새 도형은 예전 지식 없이 SHAPES에 모두 있어야 한다
    var ids = await p.evaluate(function () { return Model.SHAPES.map(function (s) { return s.id; }); });
    kinds.forEach(function (k) { assert(ids.indexOf(k) > -1, 'SHAPES에 ' + k); });
    // 원통은 면 2개, 고리는 짝수-홀수 채움
    await put(p, 'cylinder'); assert((await svg(p)).indexOf('<ellipse') > -1, '원통 윗면');
    await put(p, 'ring'); assert((await svg(p)).indexOf('evenodd') > -1, '고리 구멍');
    await put(p, 'bracketL'); var b = await svg(p); assert(b.indexOf('fill="none"') > -1, '대괄호는 채우기 없음');
    var br = await el(p); eq(br.fill, 'none', '대괄호 기본 채우기'); assert(br.sw > 0, '대괄호 기본 선 두께');
  });

  t.test('도형 안 글·윤곽선·점선·투명도·그림자가 새 도형에도 된다', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'pentagon');
    await p.evaluate(function () {
      var api = window.__api, e = api.byId(window.__id);
      api.setProp([e], function (x) { x.html = '가나다'; x.stroke = '#112233'; x.sw = 6; x.dash = true; x.op = 0.5; x.shadow = true; }, 't');
    });
    var html = await svg(p);
    assert(html.indexOf('stroke-dasharray="18 12"') > -1, '점선');
    assert(html.indexOf('stroke="#112233"') > -1, '윤곽선');
    var st = await p.evaluate(function () { var n = document.querySelector('#canvas [data-id="' + window.__id + '"]'); return n.getAttribute('style') + '|' + n.textContent; });
    assert(st.indexOf('opacity:0.5') > -1 && st.indexOf('drop-shadow') > -1 && st.indexOf('가나다') > -1, '투명도·그림자·글: ' + st);
  });

  t.test('도형 고르기 창: 세 구역과 방향키', async function (env) {
    var p = env.page; await setup(env);
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=addShape]');
    await p.waitForSelector('.pop.shapes');
    var heads = await p.locator('.pop.shapes .pop-h').allTextContents();
    eq(heads, ['기본 도형', '화살표', '선·괄호'], '구역 제목');
    eq(await p.locator('.pop.shapes .shape-grid').count(), 3, '격자 3개');
    var n = await p.locator('.pop.shapes .shape-b').count();
    var total = await p.evaluate(function () { return Model.SHAPES.length; });
    eq(n, total, '모든 도형이 한 번씩');
    // 방향키로 다음 칸으로
    var first = await p.evaluate(function () { return document.activeElement.dataset.v; });
    await p.keyboard.press('ArrowRight');
    var second = await p.evaluate(function () { return document.activeElement.dataset.v; });
    assert(first && second && first !== second, '방향키로 초점 이동 ' + first + '→' + second);
    await p.keyboard.press('ArrowDown');
    var third = await p.evaluate(function () { return document.activeElement.dataset.v; });
    assert(third && third !== second, '아래 방향키');
    var c0 = await p.evaluate(function () { return window.__api.els().length; });
    await p.keyboard.press('Enter');
    var cnt = await p.evaluate(function () { return window.__api.els().length; });
    eq(cnt, c0 + 1, '엔터로 도형이 들어감');
    eq(await p.locator('.pop.shapes').count(), 0, '창이 닫힘');
    // 꺾인 선·대괄호 넣기
    for (var k of ['elbowArrow', 'bracketR']) {
      await p.click('#rpanel-insert [data-c=addShape]');
      await p.waitForSelector('.pop.shapes');
      await p.click('.pop.shapes [data-v=' + k + ']');
    }
    var kinds = await p.evaluate(function () { return window.__api.els().map(function (e) { return e.kind; }); });
    eq(kinds.slice(c0 + 1), ['elbowArrow', 'bracketR']);
    var e2 = await p.evaluate(function (i) { var a = window.__api.els(); return a[i]; }, c0 + 1);
    eq(e2.arrowE, true, '꺾인 화살표 선은 끝 화살표');
  });

  t.test('선 모양 4가지가 stroke-dasharray에 반영되고 예전 dash:true도 그대로', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'rect');
    await p.evaluate(function () { var e = window.__api.byId(window.__id); window.__api.setProp([e], function (x) { x.stroke = '#000000'; x.sw = 4; }, 't'); });
    await p.evaluate(function () { window.__api.setSel([window.__id]); });
    var sel = '#panel select[data-shapes=dash]';
    await p.waitForSelector(sel);
    var want = { 'false': null, 'true': 'stroke-dasharray="12 8"', dot: 'stroke-dasharray="0.1 8"', 'long': 'stroke-dasharray="24 12"' };
    for (var v of ['true', 'dot', 'long', 'false']) {
      await p.selectOption(sel, v);
      var html = await svg(p), e = await el(p);
      if (want[v]) assert(html.indexOf(want[v]) > -1, v + ': ' + html);
      else assert(html.indexOf('stroke-dasharray') < 0, '실선');
      eq(e.dash, v === 'true' ? true : v === 'false' ? false : v, '저장 값');
    }
    // 예전 값
    var old = await p.evaluate(function () {
      var a = Model.cleanEl({ type: 'shape', kind: 'rect', x: 0, y: 0, w: 100, h: 50, dash: true, stroke: '#000000', sw: 4 });
      var b = Model.cleanEl({ type: 'shape', kind: 'rect', x: 0, y: 0, w: 100, h: 50, dash: false });
      return [a.dash, b.dash, Render.shapeSVG(a).indexOf('stroke-dasharray="12 8"') > -1];
    });
    eq(old, [true, false, true], '예전 true/false');
    // 선(line)에도 4가지
    await put(p, 'line', 600, 40);
    await p.evaluate(function () { var e = window.__api.byId(window.__id); window.__api.setProp([e], function (x) { x.dash = 'dot'; }, 't'); });
    assert((await svg(p)).indexOf('stroke-dasharray="0.1 12"') > -1, '선 짧은 점');
    await p.evaluate(function () { var e = window.__api.byId(window.__id); window.__api.setProp([e], function (x) { x.dash = 'long'; }, 't'); });
    assert((await svg(p)).indexOf('stroke-dasharray="36 18"') > -1, '선 긴 점선');
  });

  t.test('선 모양을 고르고 실행 취소·새로고침 뒤에도 남는다', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'round');
    await p.evaluate(function () { var e = window.__api.byId(window.__id); window.__api.setProp([e], function (x) { x.stroke = '#000000'; x.sw = 4; }, 't'); window.__api.setSel([window.__id]); });
    await p.selectOption('#panel select[data-shapes=dash]', 'long');
    eq((await el(p)).dash, 'long');
    await p.evaluate(function () { window.__api.undo(); });
    eq((await el(p)).dash, false, '실행 취소');
    await p.evaluate(function () { window.__api.redo(); });
    eq((await el(p)).dash, 'long', '다시 실행');
    await settle(p);
    var id = await p.evaluate(function () { return window.__id; });
    await p.reload(); await p.waitForSelector('#canvas .slide');
    var d = await lib.storedDeck(p);
    var e = d.slides[0].els.filter(function (x) { return x.id === id; })[0];
    eq(e.dash, 'long', '저장된 값');
    assert((await p.locator('#canvas [data-id="' + id + '"] svg').innerHTML()).indexOf('stroke-dasharray="24 12"') > -1, '다시 열어도 긴 점선');
  });

  t.test('화살표 머리 모양', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'arrowLine', 600, 40);
    var tri = await svg(p);
    assert(/<path d="M600 20 L/.test(tri) && tri.indexOf('<circle') < 0, '기본은 삼각형');
    await p.evaluate(function () { window.__api.setSel([window.__id]); });
    var sel = '#panel select[data-shapes=ah]';
    await p.waitForSelector(sel);
    await p.selectOption(sel, 'open');
    var open = await svg(p);
    assert(open.indexOf('fill="none" stroke="') > -1 && open.indexOf('stroke-linejoin="round"') > -1 && open.indexOf('Z"') < 0, '열린 화살표: ' + open);
    eq((await el(p)).ah, 'open');
    await p.selectOption(sel, 'dot');
    assert((await svg(p)).indexOf('<circle') > -1, '둥근 점');
    // 시작 화살표도 같은 머리
    await p.evaluate(function () { var e = window.__api.byId(window.__id); window.__api.setProp([e], function (x) { x.arrowS = true; }, 't'); });
    eq((await p.evaluate(function () { return document.querySelector('#canvas [data-id="' + window.__id + '"] svg').querySelectorAll('circle').length; })), 2, '양쪽 점');
    await p.selectOption(sel, 'tri');
    var e = await el(p); assert(e.ah === undefined, '삼각형은 저장하지 않음');
    // 꺾인 선에서도 머리
    await put(p, 'elbowArrow'); await p.evaluate(function () { window.__api.setSel([window.__id]); });
    await p.selectOption(sel, 'dot');
    var eb = await svg(p); assert(eb.indexOf(' V') > -1 && eb.indexOf('<circle') > -1, '꺾인 선 머리');
    // 실행 취소
    await p.evaluate(function () { window.__api.undo(); });
    assert((await el(p)).ah === undefined, '실행 취소');
  });

  t.test('꺾인 선: 가로-세로-가로 경로', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'elbow', 500, 240);
    var h = await svg(p);
    assert(/d="M0 3 H250 V237 H500"/.test(h), '경로: ' + h);
    var e = await el(p); eq(e.fill, 'none'); eq(e.arrowE, false);
    var ea = await put(p, 'elbowArrow', 500, 240); assert((await el(p)).arrowE === true, '화살표');
    // 글이 들어가지 않는다
    eq(await p.evaluate(function () { return window.__api.hasText(window.__api.byId(window.__id)); }), false, '꺾인 선에는 글이 없음');
  });

  t.test('색 고르기: 최근 쓴 색, 색 번호 입력, 두께', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'rect');
    await p.evaluate(function () { window.__api.setSel([window.__id]); localStorage.removeItem('pt-recent-colors'); });
    await p.click('#rtab-home');
    // 처음엔 최근 쓴 색 없음
    await p.click('#rb [data-c=fill]');
    await p.waitForSelector('.pop.colors');
    eq(await p.locator('.pop.colors .sw-recent').count(), 0, '처음에는 최근 색 없음');
    // 색 번호 입력: 잘못된 값은 무시
    await p.fill('.pop.colors [data-hex]', 'zzz'); await p.keyboard.press('Enter');
    eq(await p.locator('.pop.colors').count(), 1, '잘못된 값은 창이 그대로');
    eq((await el(p)).fill, 'theme:primary', '잘못된 값은 적용 안 됨');
    await p.fill('.pop.colors [data-hex]', '#1F5FAD'); await p.keyboard.press('Enter');
    eq((await el(p)).fill, '#1f5fad', '색 번호 적용');
    eq(await p.locator('.pop.colors').count(), 0, '창 닫힘');
    // 번호 앞 # 없이도 된다
    await p.click('#rb [data-c=fill]'); await p.waitForSelector('.pop.colors');
    await p.fill('.pop.colors [data-hex]', 'e53935'); await p.keyboard.press('Enter');
    eq((await el(p)).fill, '#e53935');
    // 다시 열면 최근 쓴 색(최근 것이 앞)
    await p.click('#rb [data-c=fill]'); await p.waitForSelector('.pop.colors .sw-recent');
    var rec = await p.locator('.pop.colors .sw-recent .sw').evaluateAll(function (a) { return a.map(function (b) { return b.dataset.v; }); });
    eq(rec, ['#e53935', '#1f5fad'], '최근 쓴 색');
    // 테마 색은 기억하지 않는다
    await p.click('.pop.colors [data-v="theme:accent"]');
    var stored = await p.evaluate(function () { return JSON.parse(localStorage.getItem('pt-recent-colors')); });
    eq(stored, ['#e53935', '#1f5fad'], '테마 색 제외');
    // 최근 색을 눌러 쓰기
    await p.click('#rb [data-c=fill]'); await p.waitForSelector('.pop.colors .sw-recent');
    await p.click('.pop.colors .sw-recent [data-v="#1f5fad"]');
    eq((await el(p)).fill, '#1f5fad');
    eq(await p.evaluate(function () { return JSON.parse(localStorage.getItem('pt-recent-colors')); }), ['#1f5fad', '#e53935'], '눌러 쓰면 맨 앞으로');
    // 8개까지만
    await p.evaluate(function () { localStorage.setItem('pt-recent-colors', JSON.stringify(['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007', '#000008', '#000009'])); });
    await p.click('#rb [data-c=fill]'); await p.waitForSelector('.pop.colors .sw-recent');
    eq(await p.locator('.pop.colors .sw-recent .sw').count(), 8, '최근 색 8개');
    await p.keyboard.press('Escape');
    // 다시 불러와도 남는다(기기에 기억)
    await p.evaluate(function () { localStorage.removeItem('pt-recent-colors'); });
    await p.click('#rb [data-c=stroke]'); await p.waitForSelector('.pop.colors');
    await p.fill('.pop.colors [data-hex]', '#00b050'); await p.keyboard.press('Enter');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.evaluate(function () { return JSON.parse(localStorage.getItem('pt-recent-colors')); }), ['#00b050'], '새로고침 뒤에도 기억');
  });

  t.test('윤곽선 두께 빠른 고르기와 실행 취소', async function (env) {
    var p = env.page; await setup(env);
    await put(p, 'ellipse');
    await p.evaluate(function () { window.__api.setSel([window.__id]); localStorage.removeItem('pt-recent-colors'); });
    await p.click('#rtab-home');
    eq((await el(p)).sw, 0);
    await p.click('#rb [data-c=stroke]'); await p.waitForSelector('.pop.colors .sw-w');
    eq(await p.locator('.pop.colors .sw-w button').allTextContents(), ['없음', '2', '4', '8']);
    await p.click('.pop.colors [data-v="sw:4"]');
    await p.waitForTimeout(1100);
    var e = await el(p); eq(e.sw, 4); assert(e.stroke !== 'none', '윤곽선 색이 생김');
    assert((await svg(p)).indexOf('stroke-width="4"') > -1, '화면 반영');
    await p.click('#rb [data-c=stroke]'); await p.waitForSelector('.pop.colors .sw-w');
    await p.click('.pop.colors [data-v="sw:8"]'); eq((await el(p)).sw, 8);
    await p.waitForTimeout(1100);
    await p.click('#rb [data-c=stroke]'); await p.waitForSelector('.pop.colors .sw-w');
    await p.click('.pop.colors [data-v="sw:0"]'); eq((await el(p)).sw, 0);
    assert((await svg(p)).indexOf('stroke="none"') > -1, '두께 없음');
    await p.evaluate(function () { window.__api.undo(); });
    eq((await el(p)).sw, 8, '실행 취소');
    // 최근 쓴 색에 두께 고르기가 끼어들지 않는다
    eq(await p.evaluate(function () { return localStorage.getItem('pt-recent-colors'); }), null, '두께는 색이 아님');
  });

  t.test('정리: 모르는 도형·선 모양·화살표 머리는 기본값으로', async function (env) {
    var p = env.page; await setup(env);
    var r = await p.evaluate(function () {
      var base = { type: 'shape', x: 0, y: 0, w: 100, h: 50, sw: 2, stroke: '#000000' };
      function c(o) { var e = {}; for (var k in base) e[k] = base[k]; for (var q in o) e[q] = o[q]; return Model.cleanEl(e); }
      return {
        kind: c({ kind: 'nope' }).kind, newKind: c({ kind: 'cylinder' }).kind,
        d1: c({ kind: 'rect', dash: 'zzz' }).dash, d2: c({ kind: 'rect', dash: 'dot' }).dash, d3: c({ kind: 'rect', dash: 0 }).dash, d4: c({ kind: 'rect', dash: 'long' }).dash,
        a1: c({ kind: 'line', ah: 'weird' }).ah, a2: c({ kind: 'line', ah: 'open' }).ah, a3: c({ kind: 'line', ah: 'tri' }).ah, a4: c({ kind: 'line', ah: { x: 1 } }).ah,
        img: Model.cleanEl({ type: 'image', x: 0, y: 0, w: 10, h: 10, ah: 'open' }).ah
      };
    });
    eq(r.kind, 'rect'); eq(r.newKind, 'cylinder');
    eq([r.d1, r.d2, r.d3, r.d4], [true, 'dot', false, 'long'], '선 모양 정리');
    eq([r.a1, r.a2, r.a3, r.a4, r.img], [undefined, 'open', undefined, undefined, undefined], '머리 정리');
  });

  t.test('내보낸 HTML에 새 도형·선 모양·머리가 들어간다', async function (env) {
    var p = env.page; await setup(env);
    var html = await p.evaluate(function () {
      var api = window.__api, a = Model.shapeEl('ring', 100, 100, 300, 300), b = Model.shapeEl('arrowLine', 100, 500, 600, 40);
      b.dash = 'dot'; b.ah = 'open';
      var c = Model.shapeEl('elbow', 800, 100, 400, 200); c.dash = 'long';
      api.insert(a); api.insert(b); api.insert(c);
      return Render.slideHTML(api.slide(), 'light' in Render.THEMES ? 'light' : Object.keys(Render.THEMES)[0], { play: true });
    });
    assert(html.indexOf('evenodd') > -1, '고리');
    assert(html.indexOf('stroke-dasharray="0.1 12"') > -1, '짧은 점');
    assert(html.indexOf('stroke-dasharray="36 18"') > -1, '긴 점선(꺾인 선)');
    assert(html.indexOf('M0 3 H200 V197 H400') > -1 || html.indexOf('H200') > -1, '꺾인 선 경로');
  });

  t.test('새 항목이 없는 도형의 그림은 그대로(예전 모양)', async function (env) {
    var p = env.page; await setup(env);
    var out = await p.evaluate(function () {
      var kinds = ['rect', 'round', 'ellipse', 'triangle', 'rtriangle', 'diamond', 'hexagon', 'arrowR', 'arrowL', 'chevron', 'star', 'callout', 'line', 'arrowLine'];
      return kinds.map(function (k) {
        var e = Model.shapeEl(k, 0, 0, 400, k.indexOf('ine') > 0 ? 40 : 300);
        e.stroke = '#112233'; e.sw = 4; e.dash = true; e.arrowS = k === 'line';
        return Render.shapeSVG(e);
      });
    });
    // 점선 값 true 는 선 길이의 3배·2배
    out.forEach(function (h, i) { assert(h.indexOf('stroke-dasharray="12 8"') > -1, i + '번째 예전 점선: ' + h.slice(0, 120)); });
  });
};
