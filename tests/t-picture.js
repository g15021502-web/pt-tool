/* 그림 도구(자르기·보정·테두리·원래대로) 시험 */
'use strict';
var fs = require('fs');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;

  function settle(p) { return p.waitForTimeout(900); }
  function near(a, b, tol, msg) { assert(Math.abs(a - b) <= tol, (msg || '값') + ': 받은 값 ' + a + ', 기대한 값 ' + b + '(±' + tol + ')'); }

  // 시험 그림: 200×100 PNG(왼쪽 붉은색, 오른쪽 푸른색, 왼쪽 위 초록 네모). 외부 파일을 쓰지 않는다
  var MAKE = function (w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.fillStyle = '#d33'; g.fillRect(0, 0, w / 2, h);
    g.fillStyle = '#36c'; g.fillRect(w / 2, 0, w / 2, h);
    g.fillStyle = '#3a3'; g.fillRect(0, 0, w / 5, h / 3);
    return c.toDataURL('image/png');
  };

  // 편집 화면을 열고 api를 window.__api로 받고, 그림 하나(400×200)를 넣어 고른다
  async function setup(env, opts) {
    var p = env.page;
    opts = opts || {};
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '그림 시험');
    await p.evaluate(function (o) {
      var api = window.__api;
      var url = (function (w, h) {
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var g = c.getContext('2d');
        g.fillStyle = '#d33'; g.fillRect(0, 0, w / 2, h);
        g.fillStyle = '#36c'; g.fillRect(w / 2, 0, w / 2, h);
        g.fillStyle = '#3a3'; g.fillRect(0, 0, w / 5, h / 3);
        return c.toDataURL('image/png');
      })(200, 100);
      window.__url = url;
      var e = Model.imageEl(url, 700, 400, 400, 200, { fit: o.fit || 'contain', alt: '시험 그림' });
      if (o.rot) e.rot = o.rot;
      api.insert(e);
      window.__id = e.id;
    }, { fit: opts.fit, rot: opts.rot });
    await p.waitForSelector('#canvas .el-image img');
  }
  function el(p) { return p.evaluate(function () { var e = window.__api.byId(window.__id); return JSON.parse(JSON.stringify(e)); }); }
  async function box(p, sel) { return p.locator(sel).first().boundingBox(); }
  async function center(p, sel) { var b = await box(p, sel); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }
  async function drag(p, from, to) {
    await p.mouse.move(from.x, from.y); await p.mouse.down();
    await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 });
    await p.mouse.move(to.x, to.y, { steps: 3 }); await p.mouse.up();
  }
  async function startCrop(p) {
    await p.click('#panel [data-pic-act=crop]');
    await p.waitForSelector('.pc-layer .pc-box');
    await p.waitForSelector('.pc-layer .pc-win');
  }
  // fill은 input만 일으키므로 change도 보내 서식 칸이 값을 확정하게 한다
  async function setVal(p, sel, v) { await p.fill(sel, String(v)); await p.dispatchEvent(sel, 'change'); }
  async function stored(p) { await settle(p); return lib.storedDeck(p); }
  function imgOf(d, id) { return d.slides[0].els.filter(function (x) { return x.id === id; })[0]; }

  t.test('자르기: 상태 진입, 손잡이 끌기, 확정', async function (env) {
    var p = env.page;
    await setup(env);
    var before = await el(p);
    await startCrop(p);
    eq(await p.locator('.pc-layer .hd').count(), 8, '손잡이 8개');
    eq(await p.locator('#canvas .el-image').evaluate(function (n) { return n.style.visibility; }), 'hidden', '원래 그림은 숨김');
    assert(await p.locator('#panel .pc-crop').count() === 1, '자르기 묶음');
    // 오른쪽 가운데 손잡이를 상자 가운데로 끌면 가로가 절반
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    await p.keyboard.press('Enter');
    assert(await p.locator('.pc-layer').count() === 0, '자르기가 끝나야 함');
    var e = await el(p);
    near(e.crop.x, 0, 0.001, 'crop.x'); near(e.crop.y, 0, 0.001, 'crop.y'); near(e.crop.w, 0.5, 0.02, 'crop.w'); near(e.crop.h, 1, 0.001, 'crop.h');
    near(e.w, 200, 8, '요소 너비'); near(e.h, 200, 0.5, '요소 높이');
    near(e.x, before.x, 0.5, '왼쪽 위치는 그대로'); near(e.y, before.y, 0.5, '위쪽 위치는 그대로');
    // 그려진 모양: 틀 안에서 그림이 2배 너비
    var st = await p.locator('#canvas .el-image .pc-fr img').getAttribute('style');
    assert(/width:\s*(1\d\d|2\d\d)(\.\d+)?%/.test(st), '그림을 크게 그림: ' + st);
    // 실행 취소
    await p.click('#undo');
    var u = await el(p);
    assert(!u.crop, '실행 취소로 자르기가 사라져야 함'); eq(u.w, 400);
    await p.click('#redo');
    assert((await el(p)).crop, '다시 실행');
  });

  t.test('자르기: 다시 자르기는 원본 전체에서, 상자 안 끌기, 취소, 지우기', async function (env) {
    var p = env.page;
    await setup(env);
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    await p.click('#panel [data-pic-act=crop-end]');
    var first = await el(p);
    // 다시 자르기: 원본 전체(너비 2배)가 흐리게 보이고 상자는 지금 모양
    await startCrop(p);
    var full = await box(p, '.pc-layer .pc-full'), win = await box(p, '.pc-layer .pc-win');
    near(full.width / win.width, 2, 0.05, '원본 전체는 상자의 2배');
    // 상자 안을 끌면 그림이 옮겨진다(상자는 그대로)
    var c = await center(p, '.pc-layer .pc-win');
    await drag(p, c, { x: c.x - win.width * 0.4, y: c.y });
    var win2 = await box(p, '.pc-layer .pc-win');
    near(win2.width, win.width, 1, '상자는 그대로');
    await p.keyboard.press('Enter');
    var second = await el(p);
    near(second.crop.w, first.crop.w, 0.001, '크기 그대로'); assert(second.crop.x > first.crop.x + 0.15, '자른 범위가 오른쪽으로 옮겨짐 ' + second.crop.x);
    near(second.w, first.w, 0.5); near(second.x, first.x, 0.5);
    // Esc는 취소
    await startCrop(p);
    var hd2 = await center(p, '.pc-layer .h-s'), b2 = await box(p, '.pc-layer .pc-box');
    await drag(p, hd2, { x: hd2.x, y: b2.y + b2.height / 2 });
    await p.keyboard.press('Escape');
    assert(await p.locator('.pc-layer').count() === 0, '취소로 닫힘');
    var after = await el(p);
    eq(after.crop, second.crop, '취소하면 그대로'); eq(after.h, second.h);
    eq(await p.locator('#canvas .el-image').evaluate(function (n) { return n.style.visibility; }), '', '그림이 다시 보임');
    // 자르기 지우기: 그림 전체가 같은 크기로 보이게 상자가 넓어진다
    await p.click('#panel [data-pic-act=crop-clear]');
    var cl = await el(p);
    assert(!cl.crop, '자르기 사라짐');
    near(cl.w / cl.h, 2, 0.01, '원래 비율');
    near(cl.h, second.h, 0.5, '높이는 그대로');
    near(cl.w, second.w / second.crop.w, 1, '너비는 자르기 전 크기');
  });

  t.test('자르기: 비율 고르기', async function (env) {
    var p = env.page;
    await setup(env);
    await startCrop(p);
    await p.click('#panel [data-seg=picture-ratio][data-v="1:1"]');
    var b = await box(p, '.pc-layer .pc-box');
    near(b.width / b.height, 1, 0.02, '1:1');
    // 모서리를 끌어도 비율이 유지된다
    var hd = await center(p, '.pc-layer .h-nw');
    await drag(p, hd, { x: hd.x + 30, y: hd.y + 10 });
    var b2 = await box(p, '.pc-layer .pc-box');
    near(b2.width / b2.height, 1, 0.02, '끈 뒤에도 1:1');
    assert(b2.width < b.width, '줄어듦');
    await p.click('#panel [data-seg=picture-ratio][data-v="16:9"]');
    var b3 = await box(p, '.pc-layer .pc-box');
    near(b3.width / b3.height, 16 / 9, 0.03, '16:9');
    await p.click('#panel [data-seg=picture-ratio][data-v=orig]');
    var b4 = await box(p, '.pc-layer .pc-box');
    near(b4.width / b4.height, 2, 0.03, '원본 비율(2:1)');
    await p.keyboard.press('Escape');
  });

  t.test('자르기: 채우기(cover)·돌린 그림에서도 보이는 부분이 같게', async function (env) {
    var p = env.page;
    await setup(env, { fit: 'cover', rot: 90 });
    var before = await el(p);
    await startCrop(p);
    // 상자 가운데 쪽(화면에서는 돌아가 있음)으로 'e' 손잡이를 상자 가운데까지 끈다
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: bx.y + bx.height / 2 });
    await p.keyboard.press('Enter');
    var e = await el(p);
    near(e.crop.w, 0.5, 0.03, 'crop.w'); near(e.crop.x, 0, 0.001, 'crop.x');
    // 남긴 부분은 처음 상자의 왼쪽 절반 → 가운데는 90도 돌린 방향으로 (-100, 0)만큼 옮겨진 자리
    var cx = e.x + e.w / 2, cy = e.y + e.h / 2, bcx = before.x + before.w / 2, bcy = before.y + before.h / 2;
    near(cx, bcx, 4, '가운데 x'); near(cy, bcy - 100, 4, '가운데 y(돌린 방향)');
    eq(e.rot, 90);
    // 화면에 그려진 틀의 위치도 맞다
    var nb = await box(p, '#canvas .el-image');
    assert(nb.width > 0 && nb.height > 0);
  });

  t.test('자르기: 바깥을 누르면 확정, 새로고침 뒤에도 유지', async function (env) {
    var p = env.page;
    await setup(env);
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    var cb = await box(p, '#canvas');
    await p.mouse.click(cb.x + 30, cb.y + cb.height - 30);      // 슬라이드 빈 곳
    assert(await p.locator('.pc-layer').count() === 0, '바깥을 누르면 끝남');
    var e = await el(p);
    assert(e.crop && e.crop.w < 0.6, '확정됨');
    var d = await stored(p);
    eq(imgOf(d, e.id).crop, e.crop);
    await p.reload();
    await p.waitForSelector('#canvas .el-image .pc-fr img');
    var st = await p.locator('#canvas .el-image .pc-fr img').getAttribute('style');
    assert(/width:\s*(1\d\d|2\d\d)(\.\d+)?%/.test(st), '새로고침 뒤에도 잘린 모양: ' + st);
  });

  t.test('보정: 밝기·대비·채도·흑백, 끄는 동안 바로 보이기, 보정 지우기', async function (env) {
    var p = env.page;
    await setup(env);
    // 끄는 동안(input만) 화면에는 보이고 자료는 아직 그대로
    await p.evaluate(function () {
      var r = document.querySelector('#panel [data-pic=b]'); r.value = 150; r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert(/brightness\(1\.5\)/.test(await p.locator('#canvas .el-image img').evaluate(function (n) { return n.style.filter; })), '바로 보임');
    assert(!(await el(p)).flt, '놓기 전에는 자료가 그대로');
    await setVal(p, '#panel [data-pic=b]', '150');          // change까지
    await setVal(p, '#panel [data-pic=c]', '80');
    await setVal(p, '#panel [data-pic=s]', '0');
    await p.locator('#panel [data-pic=g]').check();
    var e = await el(p);
    eq(e.flt, { b: 1.5, c: 0.8, s: 0, g: 1 });
    var f = await p.locator('#canvas .el-image img').evaluate(function (n) { return n.style.filter; });
    assert(/brightness\(1\.5\)/.test(f) && /contrast\(0\.8\)/.test(f) && /saturate\(0\)/.test(f) && /grayscale\(1\)/.test(f), '필터: ' + f);
    eq(await p.locator('#panel [data-pic-v=b]').textContent(), '150%');
    // 그림자와 함께: 그림자는 바깥 요소, 보정은 그림
    await p.check('#panel [data-k=shadow]');
    var outer = await p.locator('#canvas .el-image').evaluate(function (n) { return n.style.filter; });
    assert(/drop-shadow/.test(outer) && !/brightness/.test(outer), '그림자는 바깥 요소: ' + outer);
    assert(/brightness/.test(await p.locator('#canvas .el-image img').evaluate(function (n) { return n.style.filter; })), '보정은 그림에');
    // 저장 후 다시 열어도 남음
    var d = await stored(p);
    eq(imgOf(d, e.id).flt, { b: 1.5, c: 0.8, s: 0, g: 1 });
    await p.reload();
    await p.waitForSelector('#canvas .el-image img');
    assert(/grayscale\(1\)/.test(await p.locator('#canvas .el-image img').evaluate(function (n) { return n.style.filter; })), '새로고침 뒤에도 보정');
    // 보정 지우기(새로고침 뒤에는 api가 없으므로 저장된 자료로 확인)
    await p.click('#canvas .el-image', { position: { x: 20, y: 20 } });
    await p.click('#panel [data-pic-act=flt-clear]');
    eq(await p.locator('#canvas .el-image img').evaluate(function (n) { return n.style.filter; }), '');
    var d2 = await stored(p);
    assert(!imgOf(d2, e.id).flt, '보정이 사라져야 함');
  });

  t.test('테두리: 두께·색, 둥글기를 따라감, 실행 취소', async function (env) {
    var p = env.page;
    await setup(env);
    await setVal(p, '#panel [data-n=r]', '30');
    await setVal(p, '#panel [data-pic=sw]', '6');
    var e = await el(p);
    eq(e.sw, 6); eq(e.stroke, 'theme:ink');
    var bd = await p.locator('#canvas .el-image .pc-bd').getAttribute('style');
    assert(/border:\s*6px solid/.test(bd) && /border-radius:\s*30px/.test(bd), '테두리가 둥글기를 따라감: ' + bd);
    // 색 고르기(서식 칸 색 단추)
    await p.click('#panel [data-pick=stroke]');
    await p.waitForTimeout(150);
    await p.locator('.pop [data-c], .pop button').nth(2).click();
    var c = (await el(p)).stroke;
    assert(c && c !== 'none', '색이 바뀜: ' + c);
    // 두께 0이면 테두리 없음
    await setVal(p, '#panel [data-pic=sw]', '0');
    eq(await p.locator('#canvas .el-image .pc-bd').count(), 0);
    assert(!(await el(p)).sw, 'sw 지워짐');
    await p.click('#undo');
    assert((await el(p)).sw === 6, '실행 취소');
    // 자른 그림에도 테두리와 둥글기가 자른 뒤 모양에 적용
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    await p.keyboard.press('Enter');
    var fr = await p.locator('#canvas .el-image .pc-fr').getAttribute('style');
    assert(/border-radius:\s*30px/.test(fr), '자른 틀의 둥글기: ' + fr);
    eq(await p.locator('#canvas .el-image .pc-bd').count(), 1);
  });

  t.test('그림 원래대로, 오른쪽 누름 메뉴', async function (env) {
    var p = env.page;
    await setup(env);
    await setVal(p, '#panel [data-n=r]', '24');
    await setVal(p, '#panel [data-pic=b]', '120');
    await setVal(p, '#panel [data-pic=sw]', '4');
    await p.evaluate(function () { var a = window.__api; a.setProp(a.selEls(), function (x) { x.op = 0.5; }); });
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-s'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: hd.x, y: bx.y + bx.height / 2 });
    await p.keyboard.press('Enter');
    var m = await el(p);
    assert(m.crop && m.flt && m.sw && m.r && m.op === 0.5, '고친 상태');
    // 오른쪽 누름 메뉴
    await p.click('#canvas .el-image', { button: 'right' });
    await p.waitForSelector('.menu');
    var labels = await p.$$eval('.menu [role=menuitem], .menu button', function (l) { return l.map(function (b) { return b.textContent.trim(); }); });
    assert(labels.indexOf('자르기') > -1 && labels.indexOf('자르기 지우기') > -1 && labels.indexOf('그림 원래대로') > -1, '메뉴: ' + labels.join('|'));
    await p.keyboard.press('Escape');
    await p.click('#panel [data-pic-act=reset]');
    var r = await el(p);
    assert(!r.crop && !r.flt && !r.sw && !r.stroke && r.r === 0 && r.op === 1, '모두 지워짐: ' + JSON.stringify(r));
    near(r.w / r.h, 2, 0.01);
    eq(await p.locator('#canvas .el-image .pc-fr, #canvas .el-image .pc-bd').count(), 0);
    await p.click('#undo');
    assert((await el(p)).crop, '한 번에 되돌아감');
  });

  t.test('그림 바꾸기: 크기·위치·보정·테두리는 유지, 자르기는 지움', async function (env) {
    var p = env.page;
    await setup(env);
    await setVal(p, '#panel [data-pic=b]', '130');
    await setVal(p, '#panel [data-pic=sw]', '3');
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    await p.keyboard.press('Enter');
    var b = await el(p);
    assert(b.crop, '자른 상태');
    await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 60; c.height = 60;
      var g = c.getContext('2d'); g.fillStyle = '#393'; g.fillRect(0, 0, 60, 60);
      return new Promise(function (res) {
        c.toBlob(function (bl) { window.__api.addImageFile(new File([bl], 'n.png', { type: 'image/png' }), window.__api.byId(window.__id)); res(); }, 'image/png');
      });
    });
    await p.waitForFunction(function () { return window.__api.byId(window.__id).src !== window.__url; });
    var a = await el(p);
    assert(!a.crop, '자르기는 지워짐');
    eq(a.flt, b.flt); eq(a.sw, b.sw); eq(a.stroke, b.stroke);
    eq([a.x, a.y, a.w, a.h], [b.x, b.y, b.w, b.h]);
  });

  t.test('발표용·내보낸 HTML·작은 그림에 같은 스타일', async function (env) {
    var p = env.page;
    await setup(env);
    await setVal(p, '#panel [data-pic=b]', '140');
    await p.locator('#panel [data-pic=g]').check();
    await setVal(p, '#panel [data-pic=sw]', '5');
    await startCrop(p);
    var hd = await center(p, '.pc-layer .h-e'), bx = await box(p, '.pc-layer .pc-box');
    await drag(p, hd, { x: bx.x + bx.width / 2, y: hd.y });
    await p.keyboard.press('Enter');
    var html = await p.evaluate(function () {
      var a = window.__api, d = a.deck, s = d.slides[a.cur()];
      return { play: Render.slideHTML(s, d.theme, { play: true, deck: d, index: 0 }), thumb: Render.slideHTML(s, d.theme, { deck: d, index: 0 }), css: Render.CSS };
    });
    ['play', 'thumb'].forEach(function (k) {
      assert(/class="pc-fr"/.test(html[k]) && /brightness\(1\.4\)/.test(html[k]) && /grayscale\(1\)/.test(html[k]) && /class="pc-bd" style="border:5px solid/.test(html[k]), k + ' HTML에 반영');
    });
    assert(/\.pc-fr\{/.test(html.css) && /\.pc-bd\{/.test(html.css), 'Render.CSS에 들어감');
    // 실제 내보내기 파일
    var dl = p.waitForEvent('download');
    await p.click('#exp'); await p.waitForTimeout(150);
    await p.click('.menu >> text=HTML 파일로 내보내기');
    var file = await (await dl).path();
    var txt = fs.readFileSync(file, 'utf8');
    assert(/pc-fr/.test(txt) && /brightness\(1\.4\)/.test(txt) && /class="pc-bd"/.test(txt), '내보낸 파일에 반영');
  });

  t.test('자료 정리: 범위를 벗어난 값, 그림이 아닌 요소', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '정리 시험');
    var r = await p.evaluate(function () {
      var png = 'data:image/png;base64,iVBORw0KGgo=';
      var a = Model.cleanEl({ id: 'abcd', type: 'image', src: png, crop: { x: -3, y: 9, w: 7, h: 0 }, flt: { b: 9, c: -3, s: 'x', g: 5 }, stroke: 'javascript:1', sw: 99 });
      var b = Model.cleanEl({ id: 'abce', type: 'image', src: png, crop: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 }, flt: { b: 1, c: 1, s: 1, g: 0 }, stroke: '#ff0000', sw: 3.26 });
      var c = Model.cleanEl({ id: 'abcf', type: 'image', src: png, crop: { x: 0, y: 0, w: 1, h: 1 }, stroke: 'none', sw: -4 });
      var d = Model.cleanEl({ id: 'abcg', type: 'media', kind: 'video', crop: { x: 0, y: 0, w: 0.5, h: 0.5 }, flt: { b: 2, c: 1, s: 1, g: 1 }, sw: 5 });
      var s = Model.cleanEl({ id: 'abch', type: 'shape', kind: 'rect', stroke: '#00ff00', sw: 7 });
      var n = Model.cleanEl({ id: 'abci', type: 'image', src: png, crop: 'x', flt: 3 });
      return { a: a, b: b, c: c, d: d, s: s, n: n };
    });
    eq(r.a.crop, { x: 0, y: 0.98, w: 1, h: 0.02 });
    eq(r.a.flt, { b: 2, c: 0, s: 1, g: 1 });
    assert(r.a.stroke === undefined, '이상한 색은 지워짐');
    eq(r.a.sw, 40);
    eq(r.b.crop, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    assert(r.b.flt === undefined, '기본값뿐인 보정은 지워짐');
    eq(r.b.stroke, '#ff0000'); eq(r.b.sw, 3.5);
    assert(r.c.crop === undefined && r.c.sw === undefined, '전체 자르기·음수 두께는 지워짐'); eq(r.c.stroke, 'none');
    assert(r.d.crop === undefined && r.d.flt === undefined && r.d.sw === undefined, '영상에는 적용 안 함');
    eq(r.s.stroke, '#00ff00'); eq(r.s.sw, 7);
    assert(r.n.crop === undefined && r.n.flt === undefined);
  });

  t.test('영상 요소에는 그림 서식이 없음, 항목 없는 예전 그림은 그대로', async function (env) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '영상 시험');
    var out = await p.evaluate(function () {
      var api = window.__api, m = Model.mediaEl('video', 400, 300, 600, 340);
      api.insert(m);
      var has = !!document.querySelector('#panel .pgroup h3') && Array.prototype.some.call(document.querySelectorAll('#panel .pgroup h3'), function (h) { return h.textContent === '그림 서식'; });
      var e = Model.imageEl('data:image/png;base64,iVBORw0KGgo=', 0, 0, 300, 200, { fit: 'cover' });
      var plain = Render.elHTML(e, false, false);
      return { has: has, plain: plain };
    });
    assert(!out.has, '영상에는 그림 서식 묶음이 없어야 함');
    assert(!/pc-|filter|crop/.test(out.plain), '새 항목이 없으면 예전 그대로: ' + out.plain);
    eq(out.plain, '<div class="el el-image" data-id="' + /data-id="([^"]+)"/.exec(out.plain)[1] + '" style="left:0px;top:0px;width:300px;height:200px"><img src="data:image/png;base64,iVBORw0KGgo=" alt="" draggable="false" style="object-fit:cover"></div>');
  });
};
