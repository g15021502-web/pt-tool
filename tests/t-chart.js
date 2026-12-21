/* 차트 시험: 종류별 넣기, 값 입력 창, 붙여넣기, 강조, 가장자리 값, 저장, 내보내기, 정리 */
'use strict';
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var KIND_LABEL = { bar: '세로 막대', hbar: '가로 막대', stack: '누적 막대', line: '꺾은선', donut: '도넛' };

  async function setup(env, title) {
    await env.page.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(env.page, title || '차트 시험');
  }
  async function addChart(p, kind, apply) {
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=chart-insert]');
    await p.waitForSelector('.menu button');
    await p.waitForTimeout(100);
    await p.click('.menu button:has-text("' + KIND_LABEL[kind] + '")');
    await p.waitForSelector('dialog.chart-dlg[open]');
    if (apply !== false) { await p.click('dialog.chart-dlg button[value=ok]'); await p.waitForSelector('dialog.chart-dlg', { state: 'detached' }); }
  }
  function chartEl(p) { return p.evaluate(function () { var l = __api.els().filter(function (e) { return e.type === 'chart'; }); return l.length ? JSON.parse(JSON.stringify(l[l.length - 1])) : null; }); }
  function count(p, sel) { return p.locator(sel).count(); }

  t.test('종류별로 넣기: 항목 수만큼 막대·선·조각이 그려진다', async function (env) {
    var p = env.page;
    await setup(env);
    var want = { bar: '#canvas .el-chart rect.cb', hbar: '#canvas .el-chart rect.cb', stack: '#canvas .el-chart rect.cb', line: '#canvas .el-chart path.ln', donut: '#canvas .el-chart path.cs' };
    var num = { bar: 4, hbar: 4, stack: 8, line: 2, donut: 4 };
    for (var k in want) {
      await addChart(p, k);
      eq(await count(p, '#canvas .el-chart:last-of-type svg') >= 0, true);
      var d = await chartEl(p);
      eq(d.kind, k);
      // 방금 넣은 것만 세기 위해 그 요소 안에서
      var n = await p.evaluate(function (a) { var id = __api.els().filter(function (e) { return e.type === 'chart'; }).pop().id; return document.querySelectorAll('#canvas [data-id="' + id + '"] ' + a.sel.replace('#canvas .el-chart ', '')).length; }, { sel: want[k] });
      eq(n, num[k], k + ' 그림 수');
    }
  });

  t.test('값 입력 창에서 값 바꾸고 적용, 취소, 실행 취소', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'bar', false);
    await p.fill('dialog.chart-dlg input[data-r="1"][data-c="1"]', '1,234');
    await p.fill('dialog.chart-dlg input[data-r="1"][data-c="0"]', '가나다');
    assert(await count(p, 'dialog.chart-dlg .cd-pv svg') === 1, '미리 보기');
    await p.click('dialog.chart-dlg button[value=cancel]');
    var d = await chartEl(p);
    eq(d.series[0].vals[0], 40, '취소하면 그대로');
    // 다시 열어 적용
    await p.dblclick('#canvas .el-chart');
    await p.waitForSelector('dialog.chart-dlg[open]');
    await p.fill('dialog.chart-dlg input[data-r="1"][data-c="1"]', '1,234');
    await p.fill('dialog.chart-dlg input[data-r="1"][data-c="0"]', '가나다');
    await p.fill('dialog.chart-dlg input[data-r="2"][data-c="1"]', '글자');   // 숫자가 아님 → 빈 값
    await p.click('dialog.chart-dlg button[value=ok]');
    await p.waitForSelector('dialog.chart-dlg', { state: 'detached' });
    d = await chartEl(p);
    eq(d.series[0].vals[0], 1234); eq(d.series[0].vals[1], null); eq(d.cats[0], '가나다');
    assert(/가나다/.test(await p.textContent('#canvas .el-chart')), '그림에 새 이름');
    // 줄·계열 넣기와 지우기
    await p.dblclick('#canvas .el-chart');
    await p.waitForSelector('dialog.chart-dlg[open]');
    await p.click('dialog.chart-dlg [data-cd=row]');
    await p.click('dialog.chart-dlg [data-cd=col]');
    eq(await count(p, 'dialog.chart-dlg tbody tr'), 5);
    eq(await count(p, 'dialog.chart-dlg thead input'), 3);
    await p.click('dialog.chart-dlg [data-del-row="5"]');
    eq(await count(p, 'dialog.chart-dlg tbody tr'), 4);
    await p.click('dialog.chart-dlg button[value=cancel]');
    // 실행 취소
    await p.keyboard.press('Control+z');
    d = await chartEl(p);
    eq(d.series[0].vals[0], 40, '적용을 되돌림');

    await p.keyboard.press('Control+y');
    d = await chartEl(p);
    eq(d.series[0].vals[0], 1234, '다시 실행');
  });

  t.test('엑셀 범위(탭·줄바꿈) 붙여넣기', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'bar', false);
    var tsv = '구분\t가\t나\n하나\t1\t2\n둘\t3\t4\n셋\t5\t없음\n';
    await p.evaluate(function (txt) {
      var el = document.querySelector('dialog.chart-dlg input[data-r="0"][data-c="0"]');
      var dt = new DataTransfer(); dt.setData('text/plain', txt);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, tsv);
    eq(await count(p, 'dialog.chart-dlg thead input'), 3);
    await p.click('dialog.chart-dlg button[value=ok]');
    await p.waitForSelector('dialog.chart-dlg', { state: 'detached' });
    var d = await chartEl(p);
    eq(d.series.map(function (s) { return s.name; }), ['가', '나']);
    eq(d.cats.length >= 3, true);
    eq(d.series[1].vals.slice(0, 3), [2, 4, null]);
    eq(d.series[0].vals.slice(0, 3), [1, 3, 5]);
    // 한 칸 붙여넣기는 평범하게
    await p.dblclick('#canvas .el-chart');
    await p.waitForSelector('dialog.chart-dlg[open]');
    var prevented = await p.evaluate(function () {
      var el = document.querySelector('dialog.chart-dlg input[data-r="1"][data-c="1"]');
      var dt = new DataTransfer(); dt.setData('text/plain', '77');
      var ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev); return ev.defaultPrevented;
    });
    eq(prevented, false);
    await p.click('dialog.chart-dlg button[value=cancel]');
  });

  t.test('강조 항목·강조 계열: 그 막대만 색이 다르다', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'bar');
    var fills = function () { return p.$$eval('#canvas .el-chart rect.cb', function (l) { return l.map(function (r) { return r.getAttribute('fill') + '/' + (r.getAttribute('fill-opacity') || 1); }); }); };
    var f0 = await fills();
    eq(f0.every(function (f) { return f === f0[0]; }), true, '강조 없으면 모두 같은 색');
    await p.selectOption('#panel select[data-chart=hiCat]', '2');
    var f1 = await fills();
    eq(f1.filter(function (f) { return f !== f1[2]; }).length, 3, '나머지 셋은 다른 색');
    assert(/accent/.test(f1[2]), '강조색');
    assert(!/accent/.test(f1[0] + f1[1] + f1[3]), '나머지는 회색 계열');
    var d = await chartEl(p); eq(d.opt.hiCat, 2);
    // 계열이 둘인 꺾은선: 강조 계열
    await addChart(p, 'line');
    await p.selectOption('#panel select[data-chart=hiSer]', '1');
    var cols = await p.$$eval('#canvas .el-chart:last-of-type path.ln', function (l) { return l.map(function (r) { return r.getAttribute('stroke'); }); });
    assert(cols.length === 2 && cols[0] !== cols[1], '강조 계열만 다른 색 ' + cols.join());
    // 점선·점 모양으로도 구분
    var dash = await p.$$eval('#canvas .el-chart:last-of-type path.ln', function (l) { return l.map(function (r) { return r.getAttribute('stroke-dasharray') || ''; }); });
    assert(dash[0] !== dash[1], '선 모양도 다름');
  });

  t.test('서식 칸: 종류·값 표시·눈금선·큰 값부터·제목·단위·출처·글자 크기', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'bar');
    await p.selectOption('#panel select[data-chart=kind]', 'hbar');
    eq((await chartEl(p)).kind, 'hbar');
    await p.fill('#panel input[data-chart=title]', '시험 제목'); await p.dispatchEvent('#panel input[data-chart=title]', 'change');
    await p.fill('#panel input[data-chart=unit]', '명'); await p.dispatchEvent('#panel input[data-chart=unit]', 'change');
    await p.fill('#panel input[data-chart=src]', '출처 글'); await p.dispatchEvent('#panel input[data-chart=src]', 'change');
    var txt = await p.textContent('#canvas .el-chart');
    assert(/시험 제목/.test(txt) && /단위: 명/.test(txt) && /출처: 출처 글/.test(txt), txt);
    await p.check('#panel input[data-chart=grid]');
    assert(await count(p, '#canvas .el-chart line.gl') > 0, '눈금선');
    await p.uncheck('#panel input[data-chart=labels]');
    eq(await count(p, '#canvas .el-chart text.cv'), 0, '값 표시 끔');
    await p.check('#panel input[data-chart=labels]');
    assert(await count(p, '#canvas .el-chart text.cv') === 4, '값 표시 켬');
    await p.check('#panel input[data-chart=sort]');
    var order = await p.$$eval('#canvas .el-chart rect.cb', function (l) { return l.map(function (r) { return r.getAttribute('data-i'); }); });
    eq(order, ['3', '1', '2', '0'], '큰 값부터(78, 65, 52, 40)');
    await p.fill('#panel input[data-chart=fs]', '40'); await p.dispatchEvent('#panel input[data-chart=fs]', 'change');
    eq((await chartEl(p)).opt.fs, 40);
    await p.waitForTimeout(1200);   // 같은 항목을 1초 안에 거듭 바꾸면 실행 취소가 한 번으로 묶임
    await p.fill('#panel input[data-chart=fs]', '5'); await p.dispatchEvent('#panel input[data-chart=fs]', 'change');
    eq((await chartEl(p)).opt.fs, 24, '글자 크기는 24 아래로 내려가지 않음');
    // 실행 취소가 한 단계씩 되돌린다
    await p.keyboard.press('Control+z');
    eq((await chartEl(p)).opt.fs, 40);
  });

  t.test('가장자리 값: 음수·0·빈 값·아주 큰 값·항목 1개·빈 자료에서도 그려진다', async function (env) {
    var p = env.page;
    await setup(env);
    var res = await p.evaluate(function () {
      var cases = {
        음수: { cats: ['가', '나', '다'], series: [{ name: 'a', vals: [-5, 10, -20] }] },
        영: { cats: ['가', '나'], series: [{ name: 'a', vals: [0, 0] }] },
        빈값: { cats: ['가', '나', '다'], series: [{ name: 'a', vals: [null, 3, null] }, { name: 'b', vals: [null, null, null] }] },
        큰값: { cats: ['가', '나'], series: [{ name: 'a', vals: [9e11, 123456789012] }] },
        하나: { cats: ['하나뿐인 아주 긴 항목 이름 하나뿐인 아주 긴 항목 이름'], series: [{ name: 'a', vals: [7] }] },
        빈자료: { cats: [], series: [] },
        서른: { cats: Array.apply(null, Array(30)).map(function (_, i) { return '항목' + i; }), series: [{ name: 'a', vals: Array.apply(null, Array(30)).map(function (_, i) { return i * 3; }) }] }
      };
      var out = {};
      Object.keys(cases).forEach(function (name) {
        ['bar', 'hbar', 'stack', 'line', 'donut'].forEach(function (k) {
          var e = JSON.parse(JSON.stringify(cases[name])); e.kind = k; e.w = 1280; e.h = 680; e.opt = { grid: true, title: '제목', unit: '명', src: '출처' };
          try {
            var s = Render.chartSVG(e);
            var doc = new DOMParser().parseFromString(s, 'image/svg+xml');
            if (doc.querySelector('parsererror')) throw new Error('SVG 문법 오류');
            if (/NaN|Infinity|undefined/.test(s)) throw new Error('NaN 또는 undefined 포함');
          } catch (x) { out[name + '/' + k] = String(x.message || x); }
        });
      });
      // 편집 화면에서도 그려 보기
      var sl = __api.slide();
      Object.keys(cases).forEach(function (name) {
        var e = JSON.parse(JSON.stringify(cases[name])); e.kind = 'bar'; e.id = Model.uid(); e.type = 'chart'; e.x = 0; e.y = 0; e.w = 600; e.h = 400; e.rot = 0; e.opt = {};
        sl.els.push(Model.cleanEl(e));
      });
      __api.drawCanvas();
      return out;
    });
    eq(res, {}, '실패한 경우');
    assert(await count(p, '#canvas .el-chart svg') >= 7, '편집 화면에 그려짐');
  });

  t.test('음수는 0선이 그려지고 막대는 0에서 시작한다', async function (env) {
    var p = env.page;
    await setup(env);
    var r = await p.evaluate(function () {
      var s = Render.chartSVG({ kind: 'bar', w: 1000, h: 600, cats: ['가', '나'], series: [{ name: 'a', vals: [-10, 30] }], opt: { labels: true } }, { primary: '#123456' });
      var d = new DOMParser().parseFromString(s, 'image/svg+xml');
      var z = d.querySelector('line.zero'), bars = [].slice.call(d.querySelectorAll('rect.cb')), zy = +z.getAttribute('y1');
      return { zero: zy, b0: [+bars[0].getAttribute('y'), +bars[0].getAttribute('height')], b1: [+bars[1].getAttribute('y'), +bars[1].getAttribute('height')], op: z.getAttribute('stroke-opacity') };
    });
    assert(Math.abs(r.b0[0] - r.zero) < 0.6, '음수 막대는 0선에서 아래로: ' + JSON.stringify(r));
    assert(Math.abs(r.b1[0] + r.b1[1] - r.zero) < 0.6, '양수 막대는 0선에서 위로');
  });

  t.test('독립 SVG와 내보낸 HTML', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'donut');
    var r = await p.evaluate(function () {
      var e = __api.els().filter(function (x) { return x.type === 'chart'; })[0];
      var svg = Render.chartSVG(e, { primary: '#112233', accent: '#aa3300', ink: '#101010', muted: '#707070', line: '#dddddd', soft: '#eeeeee', bg: '#ffffff' });
      var slideHTML = Render.slideHTML(__api.slide(), 'light', { play: true, deck: __api.deck, index: 0 });
      return { svg: svg, standalone: !/var\(/.test(svg) && /#112233/.test(svg) && /xmlns=/.test(svg) && /viewBox="0 0 1280 680"/.test(svg) && !/foreignObject/.test(svg), inSlide: /<svg[^>]*viewBox="0 0 1280 680"/.test(slideHTML), themed: /var\(--primary\)/.test(slideHTML) };
    });
    assert(r.standalone, '색이 실제 값으로 들어간 독립 SVG');
    assert(r.inSlide && r.themed, '발표·내보내기용 HTML에 SVG가 들어감');
    // 실제 내보내기 파일
    var dl = p.waitForEvent('download');
    await p.evaluate(function () { __api.h.exportHTML(__api.deck); });
    var d = await dl;
    var text = require('fs').readFileSync(await d.path(), 'utf8');
    assert(/el-chart/.test(text) && /<svg/.test(text) && /class="cs"/.test(text), '내보낸 HTML 파일에 차트 SVG');
  });

  t.test('저장 뒤 새로 고침해도 남는다, 복제·삭제', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'stack');
    await p.keyboard.press('Control+d');
    eq(await count(p, '#canvas .el-chart'), 2, '복제');
    await p.waitForTimeout(900);
    var d = await lib.storedDeck(p);
    eq(d.slides[0].els.filter(function (e) { return e.type === 'chart'; }).length, 2);
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    eq(await count(p, '#canvas .el-chart rect.cb'), 16, '새로 고침 뒤 막대(2개 × 8)');
    await p.click('#canvas .el-chart >> nth=1');
    await p.keyboard.press('Delete');
    eq(await count(p, '#canvas .el-chart'), 1, '삭제');
  });

  t.test('크기를 바꾸면 그 크기에 맞게 다시 그려진다', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'bar');
    await p.fill('#panel input[data-n=w]', '900'); await p.dispatchEvent('#panel input[data-n=w]', 'change');
    var vb = await p.getAttribute('#canvas .el-chart svg', 'viewBox');
    eq(vb, '0 0 900 680');
  });

  t.test('정리: 이상한 값은 안전하게 고친다', async function (env) {
    var p = env.page;
    await setup(env);
    var r = await p.evaluate(function () {
      var many = []; for (var i = 0; i < 12; i++) many.push({ name: 's' + i, vals: [1, 2] });
      var e = Model.cleanEl({ id: 'abcd1234', type: 'chart', x: 0, y: 0, w: 500, h: 300, kind: '<script>', cats: ['가', '나', '다'].concat(new Array(40).join('x').split('')),
        series: [{ name: 'a'.repeat(100), vals: ['12', '1,500', '글자', 5, null, 7, 8, 9] }, 'bad', null].concat(many),
        opt: { title: 't'.repeat(200), unit: 'u'.repeat(50), hiCat: 999, hiSer: -7, fs: 3, digits: 99, labels: 'x', legend: 'zzz', grid: 1 } });
      var f = Model.cleanEl({ id: 'abcd1235', type: 'chart', x: 0, y: 0, w: 500, h: 300, kind: 'donut', cats: 'abc', series: 'x', opt: 5 });
      var ex = Model.cleanEl({ id: 'abcd1236', type: 'chart', x: 0, y: 0, w: 500, h: 300, kind: 'bar', cats: ['a', 'b', 'c'], series: [{ name: 'a', vals: [1e30, -1e30, Infinity] }] });
      return { e: e, f: f, ex: ex, text: Model.elText(e) };
    });
    var e = r.e;
    eq(e.type, 'chart'); eq(e.kind, 'bar'); eq(e.cats.length, 30); eq(e.series.length, 8);
    eq(e.series[0].name.length, 40);
    eq(e.series[0].vals.length, 30, '길이를 항목 수에 맞춤');
    eq(e.series[0].vals.slice(0, 8), [12, 1500, null, 5, null, 7, 8, 9], '문자열 숫자는 숫자로, 글자는 빈 값');
    eq(e.series[1].name, '계열 2');
    eq(e.opt.title.length, 80); eq(e.opt.unit.length, 12); eq(e.opt.hiCat, -1); eq(e.opt.hiSer, -1); eq(e.opt.fs, 24); eq(e.opt.digits, 3);
    eq(e.opt.labels, true); eq(e.opt.legend, 'auto'); eq(e.opt.grid, false, 'true가 아니면 끔');
    eq(r.f.kind, 'donut'); eq(r.f.cats, ['항목 1']); eq(r.f.series.length, 1);
    eq(r.ex.series[0].vals, [1e12, -1e12, null], '아주 큰 값은 한도 안으로');
    assert(r.text.indexOf('가') > -1, '찾기용 글');
  });

  t.test('처방 한도를 넘으면 조용한 안내가 나온다', async function (env) {
    var p = env.page;
    await setup(env);
    await p.evaluate(function () {
      var s = []; for (var i = 0; i < 7; i++) s.push({ name: '계열 ' + (i + 1), vals: [i, i + 1, i + 2] });
      var e = Model.cleanEl({ id: 'abcd9999', type: 'chart', x: 100, y: 100, w: 1200, h: 600, kind: 'line', cats: ['가', '나', '다'], series: s, opt: {} });
      __api.slide().els.push(e); __api.drawCanvas(); __api.setSel([e.id]);
    });
    assert(/6개를 넘으면/.test(await p.textContent('#panel')), '꺾은선 안내');
    await p.selectOption('#panel select[data-chart=kind]', 'bar');
    assert(!/넘으면 읽기/.test(await p.textContent('#panel')), '막대는 3개라 안내 없음');
  });

  t.test('두 번 누르면 값 입력 창, 취소하면 그대로', async function (env) {
    var p = env.page;
    await setup(env);
    await addChart(p, 'line');
    await p.dblclick('#canvas .el-chart');
    await p.waitForSelector('dialog.chart-dlg[open]');
    eq(await count(p, 'dialog.chart-dlg tbody tr'), 5);
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog.chart-dlg', { state: 'detached' });
    await p.click('#panel [data-chart-act=data]');
    await p.waitForSelector('dialog.chart-dlg[open]');
    await p.click('dialog.chart-dlg button[value=cancel]');
  });

  t.test('화면 확인용 캡처', async function (env) {
    var p = env.page, fs = require('fs'), dir = '/tmp/claude-0/s/069951259565/scratchpad/shots/chart/';
    try { fs.mkdirSync(dir, { recursive: true }); } catch (x) {}
    await setup(env);
    var ids = await p.evaluate(function () {
      var cats = ['가', '나', '다', '라'], mk = function (id, kind, x, y, extra) {
        var e = Model.cleanEl(Object.assign({ id: id, type: 'chart', x: x, y: y, w: 880, h: 500, kind: kind, cats: cats, series: [{ name: '올해', vals: [40, 65, 52, 78] }, { name: '지난해', vals: [30, 50, 61, 49] }], opt: { title: '제목', unit: '명', src: '출처 글' } }, extra));
        __api.slide().els.push(e);
      };
      __api.slide().els.length = 0;
      mk('aaaa1111', 'bar', 20, 20, {}); mk('aaaa2222', 'hbar', 960, 20, { series: [{ name: '올해', vals: [40, 65, 52, 78] }], opt: { title: '제목', hiCat: 3, sort: true, unit: '명' } });
      mk('aaaa3333', 'stack', 20, 540, {}); mk('aaaa4444', 'line', 960, 540, { opt: { title: '제목', unit: '명', grid: true } });
      __api.drawCanvas();
    });
    await p.screenshot({ path: dir + 'a-four.png' });
    await p.evaluate(function () {
      __api.slide().els.length = 0;
      var d = function (id, x, y, extra) { __api.slide().els.push(Model.cleanEl(Object.assign({ id: id, type: 'chart', x: x, y: y, w: 880, h: 500, kind: 'donut', cats: ['가', '나', '다', '라'], series: [{ name: 'a', vals: [40, 30, 20, 10] }], opt: { title: '제목' } }, extra))); };
      d('bbbb1111', 20, 20, {}); d('bbbb2222', 960, 20, { opt: { title: '제목', hiCat: 1 } });
      __api.slide().els.push(Model.cleanEl({ id: 'bbbb3333', type: 'chart', x: 20, y: 540, w: 880, h: 500, kind: 'bar', cats: ['가', '나', '다'], series: [{ name: 'a', vals: [-20, 35, 12] }], opt: { title: '음수 포함', grid: true } }));
      __api.slide().els.push(Model.cleanEl({ id: 'bbbb4444', type: 'chart', x: 960, y: 540, w: 880, h: 500, kind: 'line', cats: ['1월', '2월', '3월', '4월'], series: [{ name: '선 하나', vals: [10, 22, 18, 40] }], opt: { title: '선 하나', hiSer: -1 } }));
      __api.drawCanvas();
    });
    await p.screenshot({ path: dir + 'b-four.png' });
    // 값 입력 창
    await p.evaluate(function () { __api.slide().els.length = 0; __api.drawCanvas(); });
    await addChart(p, 'line', false);
    await p.screenshot({ path: dir + 'c-dialog.png' });
    await p.click('dialog.chart-dlg button[value=ok]');
    await p.waitForTimeout(200);
    await p.screenshot({ path: dir + 'd-editor.png' });
  });
};
