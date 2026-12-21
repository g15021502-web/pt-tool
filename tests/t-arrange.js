/* 개체 다루기(f-arrange) 시험: 그룹, 잠금, 뒤집기, 비율 고정, 여러 개 크기·돌리기, 90도, 같은 크기, 선택 창, 서식 복사 */
'use strict';
var fs = require('fs');
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;

  function settle(p) { return p.waitForTimeout(900); }
  // 편집 화면을 열기 전에 api를 얻어 두고, 새 발표를 만든 뒤 슬라이드를 비운다
  async function setup(env, n) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '개체 시험');
    return p.evaluate(function (n) {
      var api = window.__api;
      api.slide().els.length = 0;
      var ids = [];
      for (var i = 0; i < n; i++) {
        var e = Model.shapeEl('rect', 200 + i * 400, 300, 300, 200, {});
        e.html = '<div>글 ' + (i + 1) + '</div>';
        api.slide().els.push(e); ids.push(e.id);
      }
      api.setSel([]); api.drawCanvas(); api.drawPanel(); api.drawThumbs();
      return ids;
    }, n || 3);
  }
  function pt(p, x, y) {
    return p.evaluate(function (a) { var api = window.__api, r = api.canvas.getBoundingClientRect(), g = api.G(); return { x: r.left + g.ox + a[0] * g.s, y: r.top + g.oy + a[1] * g.s }; }, [x, y]);
  }
  async function click(p, x, y, opts) {
    var c = await pt(p, x, y); await p.waitForTimeout(400);
    var mods = (opts && opts.modifiers) || [];
    for (var m of mods) await p.keyboard.down(m);
    await p.mouse.click(c.x, c.y, opts && opts.button ? { button: opts.button } : undefined);
    for (var m2 of mods) await p.keyboard.up(m2);
  }   // 400ms 쉬어 두 번 누름으로 읽히지 않게
  async function drag(p, x0, y0, x1, y1) {
    var a = await pt(p, x0, y0), b = await pt(p, x1, y1);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 }); await p.mouse.move(b.x, b.y, { steps: 3 }); await p.mouse.up();
  }
  function els(p) { return p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.els())); }); }
  function sel(p) { return p.evaluate(function () { return window.__api.sel(); }); }
  function selectIds(p, ids) { return p.evaluate(function (ids) { window.__api.setSel(ids); }, ids); }
  function by(list, id) { return list.filter(function (e) { return e.id === id; })[0]; }
  function eqSet(a, b, msg) { eq(a.slice().sort(), b.slice().sort(), msg); }
  function near(a, b, msg) { assert(Math.abs(a - b) < 1.5, (msg || '') + ' 받은 값 ' + a + ', 기대한 값 ' + b); }
  var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  t.test('묶기·묶음 풀기와 선택 넓히기, 안쪽 선택, 실행 취소', async function (env) {
    var p = env.page, ids = await setup(env, 3);
    await selectIds(p, [ids[0], ids[1]]);
    await p.keyboard.press('Control+g');
    var l = await els(p);
    assert(by(l, ids[0]).gid && by(l, ids[0]).gid === by(l, ids[1]).gid, '같은 묶음 번호');
    assert(!by(l, ids[2]).gid, '고르지 않은 것은 묶이지 않음');
    // 묶음의 하나를 누르면 묶음 전체가 골라짐
    await click(p, 350, 400, { modifiers: [] });
    await click(p, 1150, 400);
    eqSet(await sel(p), [ids[2]], 'S1');
    await click(p, 350, 400);
    eqSet(await sel(p), [ids[0], ids[1]], 'S2');
    // 이미 고른 묶음의 하나를 다시 누르면 그 요소만(안쪽 선택)
    await click(p, 350, 400);
    eqSet(await sel(p), [ids[0]], 'S3');
    // 빈 곳을 끌어 범위로 고르면 묶음 전체
    await selectIds(p, []);
    await drag(p, 150, 250, 400, 550);
    eqSet(await sel(p), [ids[0], ids[1]], 'S4');
    // 묶음 전체가 한 덩어리로 움직임
    var x0 = by(await els(p), ids[0]).x, x1 = by(await els(p), ids[1]).x;
    await drag(p, 350, 400, 450, 400);
    var l2 = await els(p);
    near(by(l2, ids[0]).x, x0 + 100, '첫째'); near(by(l2, ids[1]).x, x1 + 100, '둘째');
    // 묶음 풀기
    await p.keyboard.press('Control+Shift+g');
    l = await els(p);
    assert(!by(l, ids[0]).gid && !by(l, ids[1]).gid, '풀림');
    await selectIds(p, []);
    await click(p, 450, 400);
    eqSet(await sel(p), [ids[0]], 'S5');
    // 실행 취소: 풀기 취소 → 다시 묶임
    await p.keyboard.press('Control+z');
    await p.keyboard.press('Control+z'); // 이동 취소
    await p.keyboard.press('Control+y');
    var d = await els(p);
    assert(by(d, ids[0]).gid && by(d, ids[0]).gid === by(d, ids[1]).gid, '취소 뒤 다시 묶임');
    // 서식 칸 단추로도 묶기·풀기
    await selectIds(p, [ids[0], ids[2]]);
    await p.click('#panel [data-arr-cmd=group]');
    d = await els(p);
    assert(by(d, ids[0]).gid && by(d, ids[0]).gid === by(d, ids[2]).gid, '서식 칸 단추로 묶기(이미 묶인 것이 섞이면 하나의 새 묶음)');
    assert(by(d, ids[1]).gid === by(d, ids[0]).gid, '같은 묶음 전체가 합쳐짐');
    await p.click('#panel [data-arr-cmd=ungroup]');
    d = await els(p);
    assert(d.every(function (e) { return !e.gid; }), '모두 풀림');
    // Shift로 묶음 전체를 넣고 빼기
    await selectIds(p, [ids[0], ids[1]]); await p.keyboard.press('Control+g');
    await click(p, 1150, 400);
    await click(p, 350, 400, { modifiers: ['Shift'] });
    eqSet(await sel(p), ids, 'S6');
    await click(p, 350, 400, { modifiers: ['Shift'] });
    eqSet(await sel(p), [ids[2]], 'S7');
  });

  t.test('묶음 안쪽 글 고치기, 묶음 복제·붙여넣기·슬라이드 복제 때 새 묶음 번호', async function (env) {
    var p = env.page, ids = await setup(env, 2);
    await selectIds(p, ids); await p.keyboard.press('Control+g');
    var g0 = by(await els(p), ids[0]).gid;
    // 묶음 선택 상태에서 두 번 누르면 그 요소 글 고치기
    await click(p, 350, 400);
    await p.mouse.dblclick((await pt(p, 350, 400)).x, (await pt(p, 350, 400)).y);
    assert(await p.evaluate(function () { return window.__api.editingId(); }) !== null, '글 고치기가 시작돼야 함');
    await p.keyboard.press('Escape');
    // 복제(Ctrl+D): 새 번호
    await selectIds(p, ids);
    await p.keyboard.press('Control+d');
    var l = await els(p);
    eq(l.length, 4);
    var copies = l.slice(2);
    assert(copies[0].gid && copies[0].gid === copies[1].gid, '복제본끼리는 같은 묶음');
    assert(copies[0].gid !== g0, '원본과는 다른 묶음 번호');
    eqSet(await sel(p), copies.map(function (e) { return e.id; }));
    // 복사·붙여넣기도 새 번호
    await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v');
    l = await els(p);
    eq(l.length, 6);
    var gs = {}; l.forEach(function (e) { gs[e.gid] = (gs[e.gid] || 0) + 1; });
    eq(Object.keys(gs).length, 3);
    // 슬라이드 복제
    await p.evaluate(function () { window.__api.dupSlide(); });
    var s2 = await p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.els())); });
    eq(s2.length, 6);
    var g2 = {}; s2.forEach(function (e) { g2[e.gid] = 1; });
    assert(Object.keys(g2).every(function (g) { return !gs[g]; }), '복제한 장의 묶음 번호는 모두 새것');
    // 앞뒤 순서: 묶음 전체가 함께
    await p.evaluate(function () { window.__api.setCur(0); });
    await click(p, 350, 400);
    var before = (await els(p)).map(function (e) { return e.id; });
    await p.keyboard.press('Control+Shift+BracketLeft');
    var after = (await els(p)).map(function (e) { return e.id; });
    var selIds = await sel(p);
    assert(after.slice(0, selIds.length).every(function (id) { return selIds.indexOf(id) > -1; }), '맨 뒤로 보내면 묶음 전체가 맨 뒤: ' + after.join());
    assert(before.join() !== after.join());
  });

  t.test('여러 개 한꺼번에 크기 바꾸기와 돌리기', async function (env) {
    var p = env.page, ids = await setup(env, 2);
    await selectIds(p, ids);
    assert(await p.locator('#ov .selbox.multi [data-gh]').count() === 9, '여덟 손잡이와 돌리기 손잡이');
    eq(await p.locator('#ov .selbox:not(.multi) .hd').count(), 0);
    var l0 = await els(p), A = by(l0, ids[0]), B = by(l0, ids[1]);
    var bw = B.x + B.w - A.x;
    // 오른쪽 아래 손잡이를 상자 너비만큼 끌어 가로 2배
    var hd = await p.locator('#ov .selbox.multi [data-gh=se]').boundingBox();
    var s = (await p.evaluate(function () { return window.__api.G().s; }));
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + hd.width / 2 + bw * s / 2, hd.y + hd.height / 2, { steps: 4 });
    await p.mouse.move(hd.x + hd.width / 2 + bw * s, hd.y + hd.height / 2, { steps: 4 }); await p.mouse.up();
    var l1 = await els(p), A1 = by(l1, ids[0]), B1 = by(l1, ids[1]);
    near(A1.x, A.x, '첫째 x'); near(A1.w, A.w * 2, '첫째 너비'); near(B1.x, A.x + (B.x - A.x) * 2, '둘째 x'); near(B1.w, B.w * 2, '둘째 너비');
    near(A1.h, A.h, '높이는 그대로'); near(A1.y, A.y, 'y 그대로');
    assert(A1.s.fs === A.s.fs, '글자 크기는 그대로');
    // 실행 취소
    await p.keyboard.press('Control+z');
    near(by(await els(p), ids[1]).x, B.x, '취소 뒤 x');
    // 돌리기 손잡이: 중심 기준 오른쪽으로 90도
    var bx = await p.evaluate(function (ids) {
      var api = window.__api, b = api.bbox(api.selEls());
      return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, top: b.y };
    }, ids);
    var rh = await p.locator('#ov .selbox.multi [data-gh=rot]').boundingBox();
    var cc = await pt(p, bx.cx, bx.cy);
    await p.mouse.move(rh.x + rh.width / 2, rh.y + rh.height / 2); await p.mouse.down();
    await p.mouse.move(cc.x + 200, cc.y, { steps: 6 }); await p.mouse.move(cc.x + 400, cc.y, { steps: 4 });
    await p.keyboard.down('Shift'); await p.mouse.move(cc.x + 401, cc.y, { steps: 1 }); await p.keyboard.up('Shift');
    await p.mouse.up();
    var l2 = await els(p), A2 = by(l2, ids[0]), B2 = by(l2, ids[1]);
    near(((A2.rot % 360) + 360) % 360, 90, '첫째 돌림'); near(((B2.rot % 360) + 360) % 360, 90, '둘째 돌림');
    var cA = { x: A2.x + A2.w / 2, y: A2.y + A2.h / 2 }, cB = { x: B2.x + B2.w / 2, y: B2.y + B2.h / 2 };
    near((cA.x + cB.x) / 2, bx.cx, '중심 유지'); near((cA.y + cB.y) / 2, bx.cy, '중심 유지');
    assert(Math.abs(cA.y - cB.y) > 100 && Math.abs(cA.x - cB.x) < 5, '가로로 놓였던 둘이 세로로 놓임');
  });

  t.test('잠금: 끌기·크기·방향키·지우기·서식 칸 숫자가 막힘, 선택은 됨', async function (env) {
    var p = env.page, ids = await setup(env, 2);
    await selectIds(p, [ids[0]]);
    await p.click('#panel [data-arr-cmd=lock]');
    assert(by(await els(p), ids[0]).lock === true, '잠김');
    eq(await p.locator('#canvas .el[data-lock]').count(), 1);
    eq(await p.locator('#ov .selbox.lock').count(), 1);
    eq(await p.locator('#ov .hd').count(), 0);
    assert(await p.locator('#ov .arr-lockb').count() === 1, '자물쇠 표시');
    var x0 = by(await els(p), ids[0]).x;
    await selectIds(p, []);
    await drag(p, 350, 400, 600, 600);                 // 잠긴 요소를 끌기
    eqSet(await sel(p), [ids[0]]);
    eq(by(await els(p), ids[0]).x, x0);
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowDown');
    eq(by(await els(p), ids[0]).x, x0);
    await p.keyboard.press('Delete');
    eq((await els(p)).length, 2);
    // 서식 칸에서 숫자 바꾸기도 막힘
    await p.fill('#panel input[data-n=x]', '777'); await p.dispatchEvent('#panel input[data-n=x]', 'change');
    eq(by(await els(p), ids[0]).x, x0);
    // 서식은 바꿀 수 있음(잠금과 상관없음)
    await p.evaluate(function (id) { window.__api.setProp([window.__api.byId(id)], function (e) { e.fill = '#ff0000'; }); }, ids[0]);
    eq(by(await els(p), ids[0]).fill, '#ff0000');
    // 여럿 중 잠긴 것은 안 움직이고 나머지만 움직임
    await selectIds(p, ids);
    var x1 = by(await els(p), ids[1]).x;
    await p.keyboard.press('ArrowRight');
    eq(by(await els(p), ids[0]).x, x0);
    eq(by(await els(p), ids[1]).x, x1 + 1);
    await p.keyboard.press('Delete');
    var left = await els(p);
    eq(left.length, 1); eq(left[0].id, ids[0]);
    // 잠금 풀기 → 움직임
    await selectIds(p, [ids[0]]);
    await p.click('#panel [data-arr-cmd=lock]');
    assert(!by(await els(p), ids[0]).lock, '풀림');
    eq(await p.locator('#ov .hd').count() > 0, true);
    await p.keyboard.press('ArrowRight');
    eq(by(await els(p), ids[0]).x, x0 + 1);
    // 실행 취소
    await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');
    assert(by(await els(p), ids[0]).lock === true, '잠금 풀기를 취소하면 다시 잠김');
    // 저장 뒤 다시 열어도 유지
    await settle(p);
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.lock === true; }), '저장된 잠금');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#canvas .el[data-lock]').count(), 1);
  });

  t.test('뒤집기: 도형·그림만 뒤집히고 도형 안 글은 그대로, 내보낸 HTML에도 반영', async function (env) {
    var p = env.page, ids = await setup(env, 1);
    var imgId = await p.evaluate(function (src) { var api = window.__api, e = Model.imageEl(src, 900, 300, 300, 200, {}); api.slide().els.push(e); api.drawCanvas(); return e.id; }, PNG);
    await selectIds(p, [ids[0]]);
    await p.click('#panel [data-arr-cmd=flipH]');
    assert(await p.locator('#canvas .el[data-id="' + ids[0] + '"].flip-h').count() === 1, '좌우 뒤집기 class');
    var m = await p.evaluate(function (id) { var n = document.querySelector('#canvas .el[data-id="' + id + '"]'); return [getComputedStyle(n.querySelector('svg')).transform, getComputedStyle(n.querySelector('.tx')).transform]; }, ids[0]);
    eq(m[0], 'matrix(-1, 0, 0, 1, 0, 0)'); eq(m[1], 'none');
    await selectIds(p, [imgId]);
    await p.click('#panel [data-arr-cmd=flipV]');
    var m2 = await p.evaluate(function (id) { var n = document.querySelector('#canvas .el[data-id="' + id + '"]'); return getComputedStyle(n.querySelector('img')).transform; }, imgId);
    eq(m2, 'matrix(1, 0, 0, -1, 0, 0)');
    await p.click('#panel [data-arr-cmd=flipH]');
    eq(await p.evaluate(function (id) { return getComputedStyle(document.querySelector('#canvas .el[data-id="' + id + '"] img')).transform; }, imgId), 'matrix(-1, 0, 0, -1, 0, 0)');
    // 글상자는 뒤집기 대상이 아님
    var txt = await p.evaluate(function () { var api = window.__api, e = Model.textEl(100, 100, 300, 100, { html: '<div>글</div>' }); api.slide().els.push(e); api.drawCanvas(); api.setSel([e.id]); return e.id; });
    assert(await p.locator('#panel [data-arr-cmd=flipH]').isDisabled(), '글상자는 뒤집기 단추가 꺼짐');
    // 내보낸 HTML
    await settle(p);
    var dl = p.waitForEvent('download');
    await p.click('#exp'); await p.waitForTimeout(150);
    await p.click('.menu button:has-text("HTML 파일")');
    var f = await (await dl).path();
    var html = fs.readFileSync(f, 'utf8');
    assert(html.indexOf('flip-h') > -1 && html.indexOf('.slide .el.flip-v') > -1, '내보낸 파일에 뒤집기 규칙');
    // 저장 뒤 다시 열기
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.flipH === true; }) && d.slides[0].els.some(function (e) { return e.flipV === true && e.flipH === true; }), '저장된 뒤집기');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#canvas .el.flip-h').count(), 2);
  });

  t.test('비율 고정: 모서리 끌기와 서식 칸 너비·높이', async function (env) {
    var p = env.page, ids = await setup(env, 1);
    await selectIds(p, [ids[0]]);
    // 고정 없이 모서리를 끌면 자유롭게
    var hd = await p.locator('#ov .hd.h-se').boundingBox();
    var s = await p.evaluate(function () { return window.__api.G().s; });
    async function dragSE(dx, dy) {
      var b = await p.locator('#ov .hd.h-se').boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2 + dx * s, b.y + b.height / 2 + dy * s, { steps: 6 }); await p.mouse.up();
    }
    await dragSE(150, 0);
    var e1 = by(await els(p), ids[0]);
    near(e1.w, 450, '자유 끌기 너비'); near(e1.h, 200, '자유 끌기 높이');
    // 고정을 켜고 끌면 비율 유지
    await p.check('#panel input[data-k=ar]');
    assert(by(await els(p), ids[0]).ar === true, 'ar 저장');
    await dragSE(150, 0);
    var e2 = by(await els(p), ids[0]);
    near(e2.w / e2.h, 450 / 200, '비율 유지'); assert(e2.w > 500, '커짐');
    // Shift를 누르고 끌면 반대(자유)
    var b = await p.locator('#ov .hd.h-se').boundingBox(); var w2 = e2.w, h2 = e2.h;
    await p.keyboard.down('Shift');
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2 + 100 * s, b.y + b.height / 2, { steps: 6 }); await p.mouse.up();
    await p.keyboard.up('Shift');
    var e3 = by(await els(p), ids[0]);
    near(e3.w, w2 + 100, 'Shift 너비'); near(e3.h, h2, 'Shift 높이');
    // 서식 칸 너비 숫자: 높이도 같은 비율
    var ratio = e3.w / e3.h;
    await p.fill('#panel input[data-n=w]', '600'); await p.dispatchEvent('#panel input[data-n=w]', 'change');
    var e4 = by(await els(p), ids[0]);
    near(e4.w, 600, '숫자 너비'); near(e4.h, 600 / ratio, '숫자 높이');
    await p.fill('#panel input[data-n=h]', '120'); await p.dispatchEvent('#panel input[data-n=h]', 'change');
    var e5 = by(await els(p), ids[0]);
    near(e5.h, 120, '숫자 높이2'); near(e5.w, 120 * ratio, '숫자 너비2');
    // 끄면 다시 자유
    await p.uncheck('#panel input[data-k=ar]');
    assert(by(await els(p), ids[0]).ar === undefined, 'ar 지워짐');
    await p.fill('#panel input[data-n=w]', '300'); await p.dispatchEvent('#panel input[data-n=w]', 'change');
    near(by(await els(p), ids[0]).h, e5.h, '끈 뒤 높이');
    // 실행 취소
    await p.keyboard.press('Control+z');
    near(by(await els(p), ids[0]).w, e5.w, '취소 뒤 너비');
  });

  t.test('90도 돌리기와 같은 크기로', async function (env) {
    var p = env.page, ids = await setup(env, 3);
    await selectIds(p, [ids[0]]);
    await p.click('#panel [data-arr-cmd=rotR]');
    eq(by(await els(p), ids[0]).rot, 90);
    await p.click('#panel [data-arr-cmd=rotR]'); eq(by(await els(p), ids[0]).rot, 180);
    await p.click('#panel [data-arr-cmd=rotL]'); await p.click('#panel [data-arr-cmd=rotL]');
    eq(by(await els(p), ids[0]).rot, 0);
    await p.click('#panel [data-arr-cmd=rotL]');
    eq(by(await els(p), ids[0]).rot, -90);
    await p.keyboard.press('Control+z');
    eq(by(await els(p), ids[0]).rot, 0);
    // 같은 크기
    await p.evaluate(function (ids) { var api = window.__api; api.byId(ids[1]).w = 500; api.byId(ids[1]).h = 120; api.byId(ids[2]).w = 100; api.byId(ids[2]).h = 90; api.drawCanvas(); }, ids);
    await selectIds(p, [ids[1], ids[0], ids[2]]);                   // 처음 고른 것이 기준
    await p.click('#panel [data-arr-cmd=sameW]');
    var l = await els(p);
    eq([by(l, ids[0]).w, by(l, ids[2]).w], [500, 500]); eq(by(l, ids[0]).h, 200);
    await p.click('#panel [data-arr-cmd=sameH]');
    l = await els(p); eq([by(l, ids[0]).h, by(l, ids[2]).h], [120, 120]);
    await p.evaluate(function (ids) { var api = window.__api; api.byId(ids[0]).w = 111; api.byId(ids[0]).h = 77; }, ids);
    await p.click('#panel [data-arr-cmd=sameWH]');
    l = await els(p); eq([by(l, ids[0]).w, by(l, ids[0]).h, by(l, ids[2]).w, by(l, ids[2]).h], [500, 120, 500, 120]);
    // 여러 개 90도: 중심 기준으로 돎
    await p.click('#panel [data-arr-cmd=rotR]');
    l = await els(p);
    near(by(l, ids[0]).rot, 90); near(by(l, ids[1]).rot, 90); near(by(l, ids[2]).rot, 90);
  });

  t.test('메뉴: 정렬 메뉴와 오른쪽 누름 메뉴에 묶기·잠금·뒤집기·돌리기', async function (env) {
    var p = env.page, ids = await setup(env, 2);
    await selectIds(p, ids);
    await p.click('#rpanel-home [data-c=arrange]');
    var items = await p.$$eval('.menu button', function (l) { return l.map(function (b) { return b.textContent; }); });
    ['묶기', '잠그기', '좌우 뒤집기', '상하 뒤집기', '오른쪽으로 90도 돌리기', '왼쪽으로 90도 돌리기', '같은 크기로', '선택 창 켜기'].forEach(function (x) { assert(items.indexOf(x) > -1, '정렬 메뉴에 ' + x + ': ' + items.join()); });
    await p.click('.menu button:has-text("묶기")');
    assert(by(await els(p), ids[0]).gid, '메뉴로 묶음');
    await click(p, 350, 400, { button: 'right' });
    var items2 = await p.$$eval('.menu button', function (l) { return l.map(function (b) { return b.textContent; }); });
    ['묶음 풀기', '잠그기', '좌우 뒤집기', '오른쪽으로 90도 돌리기'].forEach(function (x) { assert(items2.indexOf(x) > -1, '오른쪽 누름 메뉴에 ' + x + ': ' + items2.join()); });
    await p.click('.menu button:has-text("잠그기")');
    assert(by(await els(p), ids[0]).lock && by(await els(p), ids[1]).lock, '묶음 전체 잠김');
  });

  t.test('선택 창: 켜기, 이름 바꾸기, 숨기기, 순서 바꾸기, 묶음, 발표용 HTML에서 빠짐', async function (env) {
    var p = env.page, ids = await setup(env, 3);
    await p.click('#rtab-view');
    eq(await p.getAttribute('#rpanel-view [data-c=arr-pane]', 'aria-pressed'), 'false');
    await p.click('#rpanel-view [data-c=arr-pane]');
    eq(await p.getAttribute('#rpanel-view [data-c=arr-pane]', 'aria-pressed'), 'true');
    eq(await p.locator('#panel .arr-pane .arr-row').count(), 3);
    eq(await p.$eval('#panel .pgroup h3', function (h) { return h.textContent; }), '선택 창');
    // 위가 맨 앞(마지막 요소)
    var first = await p.$eval('#panel .arr-row', function (r) { return r.dataset.arrRow; });
    eq(first, ids[2]);
    // 이름 바꾸기: 두 번 누르기
    var nm = p.locator('#panel .arr-row[data-arr-row="' + ids[0] + '"] .arr-name');
    await nm.click(); await nm.dispatchEvent('click');
    // 바꾸는 중에 다시 그려지므로 칸을 찾아서
    await p.waitForSelector('#panel .arr-rename');
    await p.fill('#panel .arr-rename', '큰 제목');
    await p.keyboard.press('Enter');
    eq(by(await els(p), ids[0]).name, '큰 제목');
    eq(await p.$eval('#panel .arr-row[data-arr-row="' + ids[0] + '"] .arr-name', function (b) { return b.textContent; }), '큰 제목');
    // F2로 이름 바꾸기, Esc로 취소
    await p.focus('#panel .arr-row[data-arr-row="' + ids[1] + '"] .arr-name');
    await p.keyboard.press('F2');
    await p.waitForSelector('#panel .arr-rename');
    await p.fill('#panel .arr-rename', '버릴 이름'); await p.keyboard.press('Escape');
    assert(!by(await els(p), ids[1]).name, 'Esc는 취소');
    // 이름을 비우면 자동 이름으로 돌아감
    assert(await p.locator('#panel .arr-rename').count() === 0, '입력 칸이 닫힘');
    // 숨기기
    await p.click('#panel [data-arr-eye="' + ids[1] + '"]');
    assert(by(await els(p), ids[1]).off === true, 'off 저장');
    eq(await p.locator('#canvas .el[data-id="' + ids[1] + '"].off').count(), 1);       // 편집 화면에서는 흐리게
    await p.waitForTimeout(500);
    eq(await p.locator('#thumbs .el').count(), 2);                                       // 작은 그림에서는 안 그림
    var htmlPlay = await p.evaluate(function () { var api = window.__api; return Render.slideHTML(api.slide(), api.deck.theme, { play: true, deck: api.deck, index: 0 }); });
    assert(htmlPlay.indexOf('data-id="' + ids[1] + '"') < 0, '발표용 HTML에 없음');
    assert(htmlPlay.indexOf('data-id="' + ids[0] + '"') > -1, '나머지는 있음');
    // 순서 바꾸기: ids[0]을 한 칸 앞으로(둘째 줄이 첫째 줄이 됨)
    await p.click('#panel [data-arr-up="' + ids[0] + '"]');
    eq((await els(p)).map(function (e) { return e.id; }), [ids[1], ids[0], ids[2]]);
    await p.click('#panel [data-arr-up="' + ids[0] + '"]');
    eq((await els(p)).map(function (e) { return e.id; }), [ids[1], ids[2], ids[0]]);
    eq(await p.$eval('#panel .arr-row', function (r) { return r.dataset.arrRow; }), ids[0]);
    await p.click('#panel [data-arr-down="' + ids[0] + '"]');
    await p.click('#panel [data-arr-down="' + ids[0] + '"]');
    eq((await els(p)).map(function (e) { return e.id; }), [ids[0], ids[1], ids[2]]);
    // 끌어서 순서 바꾸기(ids[1]을 ids[2] 위로)
    await p.dragAndDrop('#panel .arr-row[data-arr-row="' + ids[1] + '"]', '#panel .arr-row[data-arr-row="' + ids[2] + '"]');
    eq((await els(p)).map(function (e) { return e.id; }), [ids[0], ids[2], ids[1]]);
    // 보이게 하기 → 다시 그려짐
    await p.click('#panel [data-arr-eye="' + ids[1] + '"]');
    assert(!by(await els(p), ids[1]).off, 'off 지워짐');
    await p.waitForTimeout(500);
    eq(await p.locator('#thumbs .el').count(), 3);
    // 잠금 단추
    await p.click('#panel [data-arr-lk="' + ids[2] + '"]');
    assert(by(await els(p), ids[2]).lock === true, '선택 창에서 잠금');
    // 묶음은 묶여 보임
    await selectIds(p, [ids[0], ids[1]]); await p.keyboard.press('Control+g');
    eq(await p.locator('#panel .arr-row.grp').count(), 1);
    eq(await p.locator('#panel .arr-row.in').count(), 2);
    // 묶음 한 줄로 숨기기
    await p.click('#panel .arr-row.grp [data-arr-eye]');
    var l = await els(p); assert(by(l, ids[0]).off && by(l, ids[1]).off, '묶음 전체 숨김');
    await p.click('#panel .arr-row.grp [data-arr-eye]');
    // 저장 뒤 다시 열면 선택 창 상태·이름이 남음
    await settle(p);
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.name === '큰 제목'; }), '저장된 이름');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#panel .arr-pane').count(), 1);
    assert((await p.$eval('#panel .arr-pane', function (n) { return n.textContent; })).indexOf('큰 제목') > -1, '다시 열어도 이름');
    // 선택 창 끄기
    await p.click('#rtab-view'); await p.click('#rpanel-view [data-c=arr-pane]');
    eq(await p.locator('#panel .arr-pane').count(), 0);
  });

  t.test('숨긴 요소는 내보낸 HTML·인쇄 쪽에서 빠지고 서식 칸 이름이 효과 순서 목록에도 쓰임', async function (env) {
    var p = env.page, ids = await setup(env, 2);
    await p.evaluate(function (ids) { var api = window.__api; api.byId(ids[0]).name = '내 이름'; api.byId(ids[1]).off = true; api.drawCanvas(); api.changed(); }, ids);
    assert((await p.evaluate(function (id) { return window.__api.elName(window.__api.byId(id)); }, ids[0])) === '내 이름', 'elName이 이름을 먼저 씀');
    await settle(p);
    var dl = p.waitForEvent('download');
    await p.click('#exp'); await p.waitForTimeout(150);
    await p.click('.menu button:has-text("HTML 파일")');
    var html = fs.readFileSync(await (await dl).path(), 'utf8');
    assert(html.indexOf(ids[0]) > -1, '보이는 요소는 있음');
    assert(html.indexOf(ids[1]) < 0, '숨긴 요소는 파일 어디에도 없음(발표·인쇄)');
  });

  t.test('서식 복사: 단추, 두 번 눌러 계속, Ctrl+Shift+C·V, 실행 취소', async function (env) {
    var p = env.page, ids = await setup(env, 3);
    await p.evaluate(function (ids) {
      var api = window.__api, a = api.byId(ids[0]);
      a.fill = '#ff0000'; a.stroke = '#00ff00'; a.sw = 8; a.dash = true; a.r = 40; a.op = 0.5; a.shadow = true; a.s.fs = 96; a.s.color = '#0000ff'; a.s.fw = 700; a.html = '<div><b>굵은 글</b></div>';
      api.drawCanvas(); api.setSel([ids[0]]);
    }, ids);
    assert(!(await p.locator('#rpanel-home [data-c=arr-painter]').isDisabled()), '고르면 켜짐');
    await p.click('#rpanel-home [data-c=arr-painter]');
    eq(await p.getAttribute('#rpanel-home [data-c=arr-painter]', 'aria-pressed'), 'true');
    assert(await p.evaluate(function () { return window.__api.canvas.classList.contains('arr-painter'); }), '커서 모양 class');
    await p.waitForTimeout(600);
    await click(p, 750, 400);                                   // 둘째 요소
    var l = await els(p), B = by(l, ids[1]);
    eq([B.fill, B.stroke, B.sw, B.dash, B.r, B.op, B.shadow], ['#ff0000', '#00ff00', 8, true, 40, 0.5, true]);
    eq([B.s.fs, B.s.color, B.s.fw], [96, '#0000ff', 700]);
    assert(B.x === 600 && B.w === 300, '위치와 크기는 그대로');
    assert(B.html.indexOf('글 2') > -1, '글 내용은 그대로');
    eq(await p.getAttribute('#rpanel-home [data-c=arr-painter]', 'aria-pressed'), 'false');
    // 한 번 입히면 끝: 셋째를 눌러도 그냥 고르기
    await click(p, 1150, 400);
    assert(by(await els(p), ids[2]).fill !== '#ff0000', '끝난 뒤에는 입히지 않음');
    // 실행 취소
    await p.keyboard.press('Control+z');
    assert(by(await els(p), ids[1]).fill !== '#ff0000', '입히기 취소');
    // 두 번 눌러 계속 입히기
    await selectIds(p, [ids[0]]);
    await p.dblclick('#rpanel-home [data-c=arr-painter]');
    await click(p, 750, 400); await click(p, 1150, 400);
    l = await els(p);
    eq([by(l, ids[1]).fill, by(l, ids[2]).fill], ['#ff0000', '#ff0000']);
    eq(await p.getAttribute('#rpanel-home [data-c=arr-painter]', 'aria-pressed'), 'true');
    await p.keyboard.press('Escape');
    eq(await p.getAttribute('#rpanel-home [data-c=arr-painter]', 'aria-pressed'), 'false');
    // 단축키: 기억 → 입히기
    await p.evaluate(function (ids) { var api = window.__api; api.byId(ids[2]).fill = '#123456'; api.byId(ids[2]).s.fs = 40; api.drawCanvas(); api.setSel([ids[2]]); }, ids);
    await p.keyboard.press('Control+Shift+C');
    await selectIds(p, [ids[0], ids[1]]);
    await p.keyboard.press('Control+Shift+V');
    l = await els(p);
    eq([by(l, ids[0]).fill, by(l, ids[1]).fill, by(l, ids[0]).s.fs], ['#123456', '#123456', 40]);
    // 글상자끼리: 글 서식만 입힘(채우기는 글상자에 없음)
    var tx = await p.evaluate(function () {
      var api = window.__api, a = Model.textEl(100, 700, 400, 80, { html: '<div>가</div>', fs: 90, color: '#ff0000' }), b = Model.textEl(600, 700, 400, 80, { html: '<div>나</div>', fs: 30 });
      api.slide().els.push(a, b); api.drawCanvas(); api.setSel([a.id]); return [a.id, b.id];
    });
    await p.keyboard.press('Control+Shift+C');
    await selectIds(p, [tx[1]]); await p.keyboard.press('Control+Shift+V');
    l = await els(p);
    eq([by(l, tx[1]).s.fs, by(l, tx[1]).s.color], [90, '#ff0000']);
    assert(!('fill' in by(l, tx[1])), '글상자에는 채우기가 생기지 않음');
  });

  t.test('이상한 값은 정리되고, 묶음·잠금 값이 저장·다시 읽기 뒤 남음', async function (env) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, '정리 시험');
    var r = await p.evaluate(function () {
      var base = { type: 'shape', kind: 'rect', x: 1, y: 2, w: 3, h: 4 };
      function c(o) { return Model.cleanEl(Object.assign({}, base, o)); }
      var long = new Array(100).join('가');
      return {
        gid: c({ gid: 'abc123' }).gid, badGid: c({ gid: '<x>' }).gid, numGid: c({ gid: 5 }).gid,
        lock: c({ lock: true }).lock, badLock: c({ lock: 'yes' }).lock,
        name: c({ name: long }).name.length, ctl: c({ name: 'a\u0000b\nc' }).name, emptyName: c({ name: '   ' }).name,
        flip: [c({ flipH: true }).flipH, c({ flipV: 1 }).flipV], ar: c({ ar: true }).ar, off: c({ off: true }).off, offBad: c({ off: 'x' }).off,
        plain: Object.keys(c({})).filter(function (k) { return /^(gid|lock|name|flipH|flipV|ar|off)$/.test(k); })
      };
    });
    eq(r.gid, 'abc123'); eq(r.badGid, undefined); eq(r.numGid, undefined);
    eq(r.lock, true); eq(r.badLock, undefined);
    eq(r.name, 40); eq(r.ctl, 'a b c'); eq(r.emptyName, undefined);
    eq(r.flip, [true, undefined]); eq(r.ar, true); eq(r.off, true); eq(r.offBad, undefined); eq(r.plain, []);
    // 새 항목이 없는 요소의 그림은 예전과 같음(빈 속성·빈 style을 덧붙이지 않음)
    var h = await p.evaluate(function () { return Render.elHTML(Model.shapeEl('rect', 1, 2, 3, 4, {}), false, false, {}).replace(/data-id="[^"]*"/, ''); });
    assert(!/class="el el-shape"[^>]*data-/.test(h) && h.indexOf('class="el el-shape"') > -1, '클래스가 그대로: ' + h.slice(0, 80));
    assert(h.indexOf('style=";') < 0 && h.indexOf('data-lock') < 0, '덧붙임 없음');
  });
};
