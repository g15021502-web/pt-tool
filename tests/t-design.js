/* 디자인(색 조합 8종·색 바꾸기·배경 모든 장에·바닥글) 시험 */
'use strict';
var fs = require('fs');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var DS = '#rpanel-design ';

  function settle(p) { return p.waitForTimeout(900); }
  function count(p, sel) { return p.locator(sel).count(); }

  // 화면 밖 시험용 대비 계산(WCAG 상대 휘도). 앱 코드와 따로 만들어 서로 확인한다
  function lum(h) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function cr(a, b) { var x = lum(a), y = lum(b); if (x < y) { var q = x; x = y; y = q; } return (x + 0.05) / (y + 0.05); }

  var IDS = ['light', 'dark', 'paper', 'public', 'navy', 'gov', 'data', 'calm'];
  // 요청서에 적힌 새 5종의 값(바뀌면 안 되는 것만)
  var SPEC = {
    'public': { bg: '#f8fafc', ink: '#020617', muted: '#334155', primary: '#0369a1', accent: '#c2410c' },
    navy: { bg: '#f2f3f4', ink: '#041e42', accent: '#c2410c' },
    gov: { bg: '#ffffff', primary: '#1b4f72', accent: '#c2410c' },
    data: { bg: '#1a237e', ink: '#ffffff', accent: '#ff9800' },
    calm: { bg: '#ffffff', ink: '#0f2c59', primary: '#0f2c59', soft: '#f5f5f5', accent: '#c2410c' }
  };

  async function open(env, title) {
    await env.page.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(env.page, title || '디자인 시험');
  }
  // 슬라이드를 n장으로 늘린다(복제)
  async function slides(p, n) {
    await p.evaluate(function (n) { var a = window.__api; while (a.deck.slides.length < n) a.dupSlide(); a.setCur(0); }, n);
    await p.waitForFunction(function (n) { return document.querySelectorAll('#thumbs .thumb-item').length === n; }, n);
  }
  function deckOf(p) { return p.evaluate(function () { return JSON.parse(JSON.stringify(window.__api.deck)); }); }
  function thumbFooters(p) {
    return p.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#thumbs .thumb-item'), function (t) {
        var r = t.querySelector('.ft-r'), b = t.querySelector('.ft-bar');
        return b ? (r ? r.textContent : '') : null;
      });
    });
  }
  async function setFooter(p, o) {
    await p.click('#rtab-design');
    await p.click(DS + '[data-c=design-footer]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    var d = 'dialog.dz-dlg ';
    if (o.num != null) await p.locator(d + '[data-f=num]').setChecked(o.num);
    if (o.text != null) await p.fill(d + '[data-f=text]', o.text);
    if (o.date != null) await p.fill(d + '[data-f=date]', o.date);
    if (o.skipFirst != null) await p.locator(d + '[data-f=skipFirst]').setChecked(o.skipFirst);
    await p.click(d + 'button[value=ok]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
  }

  t.test('색 조합 8종: CSS 변수, 대비 4.5:1 이상, 고르기 창', async function (env) {
    var p = env.page;
    await open(env);
    var rows = [];
    for (var i = 0; i < IDS.length; i++) {
      var id = IDS[i];
      var v = await p.evaluate(function (id) {
        var a = window.__api; a.deck.theme = id; a.redrawAll();
        var sl = document.querySelector('#canvas .slide'), cs = getComputedStyle(sl), o = { th: sl.dataset.theme };
        Model.THEME_KEYS.forEach(function (k) { o[k] = cs.getPropertyValue('--' + k).trim(); });
        o.table = Render.themeColors[id];
        return o;
      }, id);
      eq(v.th, id);
      ['ink', 'muted', 'primary', 'accent', 'bg', 'soft', 'line'].forEach(function (k) {
        assert(/^#[0-9a-f]{6}$/i.test(v[k]), id + ' ' + k + ' 변수가 있어야 함: ' + v[k]);
        eq(v[k].toLowerCase(), v.table[k], id + ' ' + k + ' 표와 같아야 함');
      });
      var s = SPEC[id] || {};
      Object.keys(s).forEach(function (k) { eq(v[k].toLowerCase(), s[k], id + ' ' + k + ' 요청한 값'); });
      var line = [id];
      ['ink', 'muted', 'primary', 'accent'].forEach(function (k) {
        var r = cr(v[k], v.bg);
        assert(r >= 4.5, id + ' ' + k + ' 대비 ' + r.toFixed(2) + ' (4.5 이상이어야 함)');
        line.push(r.toFixed(2));
      });
      rows.push(line.join('\t'));
    }
    // 앱 안의 대비 계산 함수도 같은 값을 내는지
    var inApp = await p.evaluate(function () { return Render.contrast('#000000', '#ffffff'); });
    assert(Math.abs(inApp - 21) < 0.01, '앱의 대비 계산');
    console.log('\n  테마\t글자\t보조\t주색\t강조 (바탕과의 대비)\n  ' + rows.join('\n  '));
  });

  t.test('색 조합 고르기 창(도구 줄·서식 칸)과 실행 취소', async function (env) {
    var p = env.page;
    await open(env);
    await p.click('#rtab-design');
    await p.click(DS + '[data-c=themeMenu]');
    eq(await count(p, '.pop .dz-th'), 8);
    assert(await count(p, '.pop .dz-th .dz-pv') === 8, '작은 미리 보기');
    await p.click('.pop .dz-th[data-v=navy]');
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'navy');
    eq((await deckOf(p)).theme, 'navy');
    // 서식 칸: 한 줄짜리 단추 하나가 고르기 창을 연다
    var pb = await p.locator('#panel .dz-cur').boundingBox(), pn = await p.locator('#panel').boundingBox();
    assert(pb && pb.x >= pn.x - 1 && pb.x + pb.width <= pn.x + pn.width + 1, '서식 칸 안에 들어가야 함');
    assert(await count(p, '#panel [data-seg=theme]') === 0, '넘치던 단추 줄은 없어짐');
    await p.click('#panel .dz-cur');
    eq(await count(p, '.pop .dz-th'), 8);
    await p.waitForTimeout(100);
    await p.click('.pop .dz-th[data-v=data]');
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'data');
    await p.click('#undo');
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'navy');
    await p.click('#undo');
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'light');
    // 새로고침 뒤에도
    await p.click('#redo'); await settle(p);
    eq((await lib.storedDeck(p)).theme, 'navy');
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'navy');
  });

  t.test('색 직접 바꾸기: 바꾼 키만 저장, 대비 안내, 되돌리기, 실행 취소', async function (env) {
    var p = env.page;
    await open(env);
    await p.click('#rtab-design');
    await p.click(DS + '[data-c=design-colors]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    assert(await count(p, 'dialog.dz-dlg input[type=color]') === 7, '일곱 가지 색');
    eq((await p.locator('dialog.dz-dlg [data-note]').textContent()).trim(), '');
    // 글자색을 바탕과 거의 같게 → 안내 글
    await p.fill('dialog.dz-dlg #dz-c-ink', '#fafafa');
    assert(/낮아/.test(await p.locator('dialog.dz-dlg [data-note]').textContent()), '대비 안내 글');
    assert(await count(p, 'dialog.dz-dlg [data-ratio=ink].low') === 1, '낮은 칸 표시');
    await p.fill('dialog.dz-dlg #dz-c-ink', '#112233');
    eq((await p.locator('dialog.dz-dlg [data-note]').textContent()).trim(), '');
    await p.fill('dialog.dz-dlg #dz-c-accent', '#aa3300');
    await p.click('dialog.dz-dlg button[value=ok]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    eq((await deckOf(p)).colors, { ink: '#112233', accent: '#aa3300' });
    var vars = await p.evaluate(function () {
      var cs = getComputedStyle(document.querySelector('#canvas .slide'));
      return { ink: cs.getPropertyValue('--ink').trim(), accent: cs.getPropertyValue('--accent').trim(), primary: cs.getPropertyValue('--primary').trim(), tc: window.__api.themeColor('ink') };
    });
    eq(vars.ink, '#112233'); eq(vars.accent, '#aa3300'); eq(vars.primary, '#1f5fad'); eq(vars.tc, '#112233');
    // 편집 화면의 색 고르기 창(테마 색 줄)도 바뀐 색을 보여 줌
    var sw = await p.evaluate(function () {
      var a = window.__api; var b = document.createElement('button'); document.body.appendChild(b);
      a.colorPop(b, {}, function () {});
      var el = document.querySelector('.pop [data-v="theme:ink"]'), bg = el.style.background;
      a.closePop(); b.remove(); return bg;
    });
    assert(/17, 34, 51|#112233/i.test(sw), '색 고르기 창의 테마 색 줄: ' + sw);
    // 작은 그림에도 반영
    assert(/--ink:#112233/.test(await p.getAttribute('#thumbs .thumb .slide', 'style')), '작은 그림에 반영');
    // 서식 칸 되돌리기 단추
    await p.click('#panel [data-design=colors-reset]');
    assert(!(await deckOf(p)).colors, '테마 색으로 되돌아감');
    assert(!(await p.getAttribute('#canvas .slide', 'style') || '').includes('--ink'), '그려진 변수도 사라짐');
    await p.click('#undo');
    eq((await deckOf(p)).colors, { ink: '#112233', accent: '#aa3300' });
    await p.click('#undo');
    assert(!(await deckOf(p)).colors, '실행 취소로 처음 상태');
    // 대화상자 안의 「테마 색으로 되돌리기」
    await p.click('#redo');
    await p.click(DS + '[data-c=design-colors]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    eq(await p.inputValue('dialog.dz-dlg #dz-c-ink'), '#112233');
    await p.click('dialog.dz-dlg [data-dz=reset]');
    eq(await p.inputValue('dialog.dz-dlg #dz-c-ink'), '#16202a');
    await p.click('dialog.dz-dlg button[value=ok]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    assert(!(await deckOf(p)).colors, '대화상자에서 되돌리면 colors가 지워짐');
    // 취소하면 아무것도 안 바뀜
    await p.click(DS + '[data-c=design-colors]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    await p.fill('dialog.dz-dlg #dz-c-bg', '#000000');
    await p.click('dialog.dz-dlg [data-dz=cancel]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    assert(!(await deckOf(p)).colors, '취소');
    // 바꾼 색은 새로고침 뒤에도 남음
    await p.click(DS + '[data-c=design-colors]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    await p.fill('dialog.dz-dlg #dz-c-primary', '#006600');
    await p.click('dialog.dz-dlg button[value=ok]');
    await settle(p);
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq((await lib.storedDeck(p)).colors, { primary: '#006600' });
    assert(/--primary:#006600/.test(await p.getAttribute('#canvas .slide', 'style')), '다시 열어도 그려짐');
  });

  t.test('색 조합을 바꾸면 테마 색 요소만 바뀌고 직접 넣은 색은 그대로', async function (env) {
    var p = env.page;
    await open(env);
    var ids = await p.evaluate(function () {
      var a = window.__api, x = Model.shapeEl('rect', 100, 700, 300, 200, { fill: '#ff0000' }), y = Model.shapeEl('rect', 500, 700, 300, 200, { fill: 'theme:primary' });
      a.insert(x); a.insert(y);
      return [x.id, y.id];
    });
    function fills(p) {
      return p.evaluate(function (ids) {
        return ids.map(function (id) { return getComputedStyle(document.querySelector('#canvas .el[data-id="' + id + '"] svg rect')).fill; });
      }, ids);
    }
    var a = await fills(p);
    await p.evaluate(function () { var a = window.__api; a.push(); a.deck.theme = 'data'; a.changed(true); a.redrawAll(); });
    var b = await fills(p);
    eq(b[0], a[0]); assert(a[1] !== b[1], '테마 색은 바뀜');
    eq(b[1], 'rgb(129, 212, 250)');
    eq(b[0], 'rgb(255, 0, 0)');
  });

  t.test('배경을 모든 장에 적용하고 실행 취소 한 번으로 되돌리기', async function (env) {
    var p = env.page;
    await open(env);
    await slides(p, 3);
    await p.click('#rtab-design');
    await p.click(DS + '[data-c=bgColor]');
    await p.click('.pop .sw[data-v="#ffeb3b"]');
    await p.evaluate(function () {
      window.__api.slide().bgImage = 'data:image/png;base64,iVBORw0KGgo=';
    });
    await p.click(DS + '[data-c=design-bgall]');
    var d = await deckOf(p);
    eq(d.slides.map(function (s) { return s.bg; }), ['#ffeb3b', '#ffeb3b', '#ffeb3b']);
    eq(d.slides.map(function (s) { return s.bgImage; }), ['data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgo=']);
    assert(/ffeb3b/i.test(await p.getAttribute('#thumbs .thumb-item[data-i="2"] .slide', 'style')), '작은 그림에 반영');
    await p.click('#undo');
    d = await deckOf(p);
    eq(d.slides.map(function (s) { return s.bg; }), ['#ffeb3b', '', '']);   // 이 장에 직접 정한 배경은 남고, 나머지는 원래대로
    // 서식 칸 단추(아무것도 안 골랐을 때)
    await p.click('#panel [data-design=bgall]');
    eq((await deckOf(p)).slides.map(function (s) { return s.bg; }), ['#ffeb3b', '#ffeb3b', '#ffeb3b']);
    await p.click('#undo');
    eq((await deckOf(p)).slides.map(function (s) { return s.bg; }), ['#ffeb3b', '', '']);
  });

  t.test('바닥글: 쪽 번호·날짜·글, 첫 장 제외, 이 장 숨기기, 장 순서', async function (env) {
    var p = env.page;
    await open(env);
    await slides(p, 3);
    assert(await count(p, '#canvas .ft-bar') === 0, '설정 전에는 바닥글이 없음');
    await setFooter(p, { num: true, text: '바닥글 시험', date: '2026. 12. 21.', skipFirst: false });
    eq((await deckOf(p)).footer, { num: true, text: '바닥글 시험', date: '2026. 12. 21.', skipFirst: false });
    eq(await thumbFooters(p), ['1', '2', '3']);
    eq((await p.locator('#canvas .ft-l').textContent()), '바닥글 시험');
    eq((await p.locator('#canvas .ft-c').textContent()), '2026. 12. 21.');
    // 자리와 글자 크기, 색
    var g = await p.evaluate(function () {
      var b = document.querySelector('#canvas .ft-bar'), cs = getComputedStyle(b), sl = document.querySelector('#canvas .slide');
      return { left: b.offsetLeft, top: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight, fs: cs.fontSize, color: cs.color, muted: getComputedStyle(sl).getPropertyValue('--muted').trim(), pe: cs.pointerEvents };
    });
    eq(g.left, 96); eq(g.w, 1728); eq(g.top + g.h, 1080 - 54); eq(g.fs, '28px'); eq(g.pe, 'none');
    eq(g.color, 'rgb(85, 96, 107)');   // 밝은 색 조합의 보조 색(--muted)
    // 눌러도 선택되지 않음(요소가 아님)
    var pt = await p.evaluate(function () {
      var r = document.querySelector('#canvas .ft-bar').getBoundingClientRect();
      var e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { inBar: !!(e && e.closest('.ft-bar')), x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    assert(!pt.inBar, '바닥글은 눌림을 받지 않음');
    assert(await count(p, '#canvas .ft-bar.el') === 0 && await count(p, '#ov .ft-bar') === 0, '요소로 다뤄지지 않음');
    // 이 장에는 바닥글 숨기기(둘째 장)
    await p.evaluate(function () { window.__api.setCur(1); });
    await p.locator('#panel [data-design=nofooter]').check();
    eq(await thumbFooters(p), ['1', null, '3']);
    eq((await deckOf(p)).slides[1].noFooter, true);
    // 장을 옮기면 번호가 따라 바뀜: 둘째 장(숨김)을 앞으로 → 첫째 칸이 숨김, 나머지는 2, 3
    await p.evaluate(function () { window.__api.moveSlide(-1); });
    eq(await thumbFooters(p), [null, '2', '3']);
    await p.evaluate(function () { window.__api.moveSlide(1); });
    eq(await thumbFooters(p), ['1', null, '3']);
    await p.locator('#panel [data-design=nofooter]').uncheck();
    assert(!(await deckOf(p)).slides[1].noFooter, '숨김 풀기');
    // 첫 장에는 표시 안 함
    await setFooter(p, { skipFirst: true });
    eq(await thumbFooters(p), [null, '2', '3']);
    // 쪽 번호만 끄기, 글·날짜만 남음
    await setFooter(p, { num: false, skipFirst: false });
    eq(await thumbFooters(p), ['', '', '']);
    // 모두 비우면 바닥글 항목이 사라짐
    await p.click(DS + '[data-c=design-footer]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    await p.click('dialog.dz-dlg [data-dz=clear]');
    await p.click('dialog.dz-dlg button[value=ok]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    assert(!(await deckOf(p)).footer, '바닥글 지움');
    eq(await count(p, '#canvas .ft-bar'), 0);
    // 실행 취소
    await p.click('#undo');
    eq((await deckOf(p)).footer.text, '바닥글 시험');
  });

  t.test('바닥글: 오늘 날짜 넣기(글자), 삽입 탭 단추, 저장 뒤 새로고침', async function (env) {
    var p = env.page;
    await open(env);
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=design-footer-ins]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    await p.click('dialog.dz-dlg [data-dz=today]');
    var v = await p.inputValue('dialog.dz-dlg [data-f=date]');
    assert(/^\d{4}\. \d{1,2}\. \d{1,2}\.$/.test(v), '2026. 12. 21. 모양: ' + v);
    var want = await p.evaluate(function () { var d = new Date(); return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; });
    eq(v, want);
    await p.locator('dialog.dz-dlg [data-f=num]').check();
    await p.click('dialog.dz-dlg button[value=ok]');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    await settle(p);
    eq((await lib.storedDeck(p)).footer.date, want);
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#canvas .ft-c').textContent(), want);
    eq(await p.locator('#canvas .ft-r').textContent(), '1');
    // 입력 칸에서 Enter를 누르면 확인(취소가 아님)
    await p.click('#rtab-design');
    await p.click(DS + '[data-c=design-footer]');
    await p.waitForSelector('dialog.dz-dlg[open]');
    await p.fill('dialog.dz-dlg [data-f=text]', '엔터');
    await p.press('dialog.dz-dlg [data-f=text]', 'Enter');
    await p.waitForSelector('dialog.dz-dlg', { state: 'detached' });
    await settle(p);
    eq((await lib.storedDeck(p)).footer.text, '엔터');
  });

  t.test('그리기: index를 모르면 번호 없음, 항목이 없으면 예전과 한 글자도 같음', async function (env) {
    var p = env.page;
    await open(env);
    var r = await p.evaluate(function () {
      var a = window.__api, d = a.deck, s = d.slides[0];
      var plain = Render.slideHTML(s, d.theme), withDeck = Render.slideHTML(s, d.theme, { deck: d, index: 0 });
      d.footer = { num: true, text: '글', date: '', skipFirst: false };
      d.colors = { ink: '#123456' };
      var noIdx = Render.slideHTML(s, d.theme, { deck: d });
      var noDeck = Render.slideHTML(s, d.theme);
      var play = Render.slideHTML(s, d.theme, { play: true, deck: d, index: 4 });
      d.footer = { num: false, text: '<b>x</b>"', date: '', skipFirst: false };
      var escd = Render.slideHTML(s, d.theme, { deck: d, index: 0 });
      return { plain: plain, withDeck: withDeck, noIdx: noIdx, noDeck: noDeck, play: play, escd: escd };
    });
    eq(r.plain, r.withDeck);
    assert(/ft-l">글<\/span>/.test(r.noIdx) && /<span class="ft-r"><\/span>/.test(r.noIdx), 'index 없으면 번호 없음');
    eq(r.noDeck, r.plain);
    assert(/<span class="ft-r">5<\/span>/.test(r.play) && /--ink:#123456/.test(r.play), '발표용 HTML');
    assert(!/<b>x/.test(r.escd) && /&lt;b&gt;x/.test(r.escd), '바닥글 글은 이스케이프됨');
  });

  t.test('자료 정리: colors·footer·noFooter 범위와 가져오기·내보내기 길', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '정리 시험');
    var r = await p.evaluate(function () {
      var o = {};
      Model.cleanDeckFields({ colors: { ink: '#ABCDEF', bg: 'red', accent: 'javascript:1', primary: '#12345', line: '#000000;x', soft: 5 } }, o);
      var a = o.colors; o = {};
      Model.cleanDeckFields({ colors: { ink: 'red' } }, o); var b = 'colors' in o;
      o = {}; Model.cleanDeckFields({ colors: 'x', footer: 'y' }, o); var c = Object.keys(o);
      o = {}; Model.cleanDeckFields({ footer: { num: 'yes', text: new Array(400).join('가'), date: new Array(100).join('9'), skipFirst: 1 } }, o);
      var f = o.footer; o = {};
      Model.cleanDeckFields({ footer: { num: false, text: '  ', date: '', skipFirst: true } }, o); var e = 'footer' in o;
      o = {}; Model.cleanDeckFields({ footer: { text: { a: 1 }, num: true } }, o); var h = o.footer;
      var s1 = Model.cleanSlide({ id: 'nofootslide1', noFooter: true, els: [] }), s2 = Model.cleanSlide({ id: 'nofootslide2', noFooter: 'yes', els: [] });
      return { a: a, b: b, c: c, f: { num: f.num, tl: f.text.length, dl: f.date.length, sk: f.skipFirst }, e: e, h: h, s1: s1.noFooter, s2: s2.noFooter };
    });
    eq(r.a, { ink: '#abcdef' });
    eq(r.b, false); eq(r.c, []);
    eq(r.f, { num: false, tl: 120, dl: 40, sk: false });
    eq(r.e, false);
    eq(r.h, { num: true, text: '', date: '', skipFirst: false });
    eq(r.s1, true); assert(r.s2 === undefined, '장 noFooter는 true만');
    // 파일로 내보냈다 가져오기: 목록 화면의 가져오기(cleanDeck)
    var json = JSON.stringify({ app: 'pt-tool', version: 1, decks: [{ id: 'designdeck01', version: 2, title: '디자인 가져옴', theme: 'navy', createdAt: 1, updatedAt: 2,
      colors: { ink: '#102030', zzz: '#ffffff' }, footer: { num: true, text: '가져온 바닥글', date: '2026. 12. 21.', skipFirst: true },
      slides: [{ id: 'designslide1', els: [] }, { id: 'designslide2', noFooter: true, els: [] }] }] });
    await p.evaluate(function () { location.hash = '#/'; });
    await p.waitForSelector('#imp', { state: 'attached' });
    await p.setInputFiles('#imp', { name: 'in.json', mimeType: 'application/json', buffer: Buffer.from(json) });
    await p.waitForSelector('.deck-row:has-text("디자인 가져옴")');
    var got = await p.evaluate(function () { return Store.all().then(function (l) { return l.filter(function (d) { return d.title === '디자인 가져옴'; })[0]; }); });
    eq(got.theme, 'navy');
    eq(got.colors, { ink: '#102030' });
    eq(got.footer, { num: true, text: '가져온 바닥글', date: '2026. 12. 21.', skipFirst: true });
    eq(got.slides.map(function (s) { return s.noFooter; }), [undefined, true]);
    // 저장소로 올리는 쪽(plainDeck)에도 두 항목이 실리는지
    var keys = await p.evaluate(function () { return Model.deckFields(); });
    assert(keys.indexOf('colors') > -1 && keys.indexOf('footer') > -1, 'Model.deckFields: ' + keys.join(','));
  });

  t.test('발표 화면과 내보낸 HTML 파일에 바닥글과 색 변수가 들어감', async function (env) {
    var p = env.page;
    await open(env, '내보내기 시험');
    await slides(p, 2);
    await p.evaluate(function () { var a = window.__api; a.deck.theme = 'gov'; a.deck.colors = { accent: '#aa3300' }; a.deck.footer = { num: true, text: '내보내기 바닥글', date: '', skipFirst: false }; a.changed(true); a.redrawAll(); });
    await settle(p);
    var id = await p.evaluate(function () { return location.hash.split('/')[2].split('?')[0]; });
    // 인쇄용(작은 그림 형태) 그리기
    var pr = await p.evaluate(function () { var a = window.__api, d = a.deck; return d.slides.map(function (s, i) { return Render.slideHTML(s, d.theme, { deck: d, index: i }); }).join(''); });
    assert(/ft-r">2</.test(pr) && /--accent:#aa3300/.test(pr), '인쇄·작은 그림 쪽 HTML');
    // 실제 내보내기 파일
    var dl = p.waitForEvent('download');
    await p.click('#exp'); await p.waitForTimeout(150);
    await p.click('.menu >> text=HTML 파일로 내보내기');
    var txt = fs.readFileSync(await (await dl).path(), 'utf8');
    assert(/내보내기 바닥글/.test(txt), '내보낸 파일에 바닥글 글');
    assert(/class="ft-r">2</.test(txt) || /ft-r">2</.test(txt), '내보낸 파일에 둘째 장 번호');
    assert(/--accent:#aa3300/.test(txt), '내보낸 파일에 바꾼 색 변수');
    assert(/\.slide\[data-theme=gov\]\{/.test(txt) && /\.slide\[data-theme=data\]\{/.test(txt), '내보낸 파일 CSS에 새 색 조합');
    assert(/\.ft-bar\{/.test(txt), '내보낸 파일 CSS에 바닥글 규칙');
    // 발표 화면
    await p.evaluate(function (id) { location.hash = '#/present/' + id; }, id);
    await p.waitForSelector('.slide .ft-bar');
    assert((await p.locator('.slide .ft-l').first().textContent()) === '내보내기 바닥글', '발표 화면 바닥글');
    assert(/--accent:#aa3300/.test(await p.locator('.slide').first().getAttribute('style')), '발표 화면 색 변수');
  });
};
