/* 지금 기능이 깨지지 않았는지 보는 시험 + 확장 지점 기본 동작 */
'use strict';
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var HOME = '#rpanel-home ';

  function settle(page) { return page.waitForTimeout(900); }   // 저장 지연(0.5초)이 끝나길 기다림
  function count(page, sel) { return page.locator(sel).count(); }
  function thumbs(page) { return count(page, '#thumbs .thumb-item'); }
  async function openEditor(env, title) { await lib.newDeck(env.page, title); }

  t.test('새 발표 만들기', async function (env) {
    await openEditor(env, '첫 시험');
    assert(await count(env.page, '#canvas .slide') === 1, '슬라이드가 그려져야 함');
    assert(await count(env.page, '#canvas .el') >= 3, '제목 슬라이드 요소');
    eq(await env.page.inputValue('#dtitle'), '첫 시험');
    eq(await thumbs(env.page), 1);
  });

  t.test('텍스트 상자 넣고 글 쓰기', async function (env) {
    var p = env.page;
    await openEditor(env, '글 시험');
    var before = await count(p, '#canvas .el-text');
    await p.click(HOME + '[data-c=addText]');
    eq(await count(p, '#canvas .el-text'), before + 1);
    assert(await count(p, '#canvas .editing-el') === 1, '글 고치는 중이어야 함');
    await p.keyboard.type('안녕하세요 시험입니다');
    await p.keyboard.press('Escape');
    assert(await count(p, '#canvas .editing-el') === 0, '글 고치기가 끝나야 함');
    await settle(p);
    var d = await lib.storedDeck(p);
    var found = d.slides[0].els.filter(function (e) { return e.type === 'text' && /안녕하세요 시험입니다/.test(e.html); });
    eq(found.length, 1);
  });

  t.test('도형 넣기', async function (env) {
    var p = env.page;
    await openEditor(env, '도형 시험');
    var before = await count(p, '#canvas .el-shape');
    await p.click(HOME + '[data-c=addShape]');
    await p.click('.shape-grid .shape-b[data-v=ellipse]');
    eq(await count(p, '#canvas .el-shape'), before + 1);
    await settle(p);
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.kind === 'ellipse'; }), '저장된 도형');
  });

  t.test('서식 칸에서 위치와 너비 바꾸기', async function (env) {
    var p = env.page;
    await openEditor(env, '서식 시험');
    await p.click(HOME + '[data-c=addShape]');
    await p.click('.shape-grid .shape-b[data-v=rect]');
    var x = p.locator('#panel input[data-n=x]'), w = p.locator('#panel input[data-n=w]');
    await x.fill('300'); await x.dispatchEvent('change');
    await p.locator('#panel input[data-n=w]').fill('555'); await p.locator('#panel input[data-n=w]').dispatchEvent('change');
    eq(await p.inputValue('#panel input[data-n=x]'), '300');
    eq(await p.inputValue('#panel input[data-n=w]'), '555');
    await settle(p);
    var d = await lib.storedDeck(p);
    assert(d.slides[0].els.some(function (e) { return e.x === 300 && e.w === 555; }), '저장된 값');
  });

  t.test('탭 다섯 개와 각 탭의 단추', async function (env) {
    var p = env.page;
    await openEditor(env, '탭 시험');
    var names = await p.$$eval('.rtab', function (l) { return l.map(function (b) { return b.textContent; }); });
    eq(names, ['홈', '삽입', '디자인', '슬라이드 쇼', '보기']);
    eq(await p.getAttribute('#rtab-home', 'aria-selected'), 'true');
    eq(await p.locator('#rb [role=tabpanel]:visible').count(), 1);
    // 삽입
    await p.click('#rtab-insert');
    eq(await p.getAttribute('#rtab-insert', 'aria-selected'), 'true');
    eq(await p.locator('#rb [role=tabpanel]:visible').count(), 1);
    for (var c of ['addText', 'addShape', 'addImage', 'addMedia']) assert(await p.locator('#rpanel-insert [data-c=' + c + ']:visible').count() === 1, c);
    await p.click('#rpanel-insert [data-c=addMedia]');
    assert(await count(p, '.menu') === 1, '영상·소리 메뉴');
    await p.waitForTimeout(100);   // 메뉴가 열리자마자 닫으면 바깥 누름 감시가 남는 옛 문제를 피함
    await p.keyboard.press('Escape');
    var n0 = await count(p, '#canvas .el-text');
    await p.click('#rpanel-insert [data-c=addText]');
    eq(await count(p, '#canvas .el-text'), n0 + 1);
    await p.keyboard.press('Escape');
    // 디자인
    await p.click('#rtab-design');
    await p.click('#rpanel-design [data-c=themeMenu]');
    await p.click('.pop button:has-text("어둡게")');   // 색 조합 고르기가 메뉴에서 고르기 창(.pop)으로 바뀜
    eq(await p.getAttribute('#canvas .slide', 'data-theme'), 'dark');
    await p.click('#rpanel-design [data-c=bgColor]');
    assert(await count(p, '.pop') === 1, '배경색 고르기');
    await p.click('.pop .sw[data-v="#ffeb3b"]');
    assert(/ffeb3b/i.test(await p.getAttribute('#canvas .slide', 'style')), '배경색이 칠해져야 함');
    var fc = p.waitForEvent('filechooser');
    await p.click('#rpanel-design [data-c=bgImage]');
    await (await fc).setFiles([]);
    // 보기
    await p.click('#rtab-view');
    eq(await p.getAttribute('#rpanel-view [data-c=guides]', 'aria-pressed'), 'false');
    await p.click('#rpanel-view [data-c=guides]');
    eq(await p.getAttribute('#rpanel-view [data-c=guides]', 'aria-pressed'), 'true');
    assert(await count(p, '#canvas .gsafe') === 1, '안내선이 보여야 함');
    await p.click('#rpanel-view [data-c=guides]');
    await p.click('#rpanel-view [data-c=fxorder]');
    // 슬라이드 쇼
    await p.click('#rtab-show');
    for (var c2 of ['showFirst', 'showCur']) assert(await p.locator('#rpanel-show [data-c=' + c2 + ']:visible').count() === 1, c2);
    // 화살표 키로 탭 이동
    await p.focus('#rtab-show');
    await p.keyboard.press('ArrowRight');
    eq(await p.getAttribute('#rtab-view', 'aria-selected'), 'true');
    await p.keyboard.press('ArrowRight');
    eq(await p.getAttribute('#rtab-home', 'aria-selected'), 'true');
    await p.keyboard.press('ArrowLeft');
    eq(await p.getAttribute('#rtab-view', 'aria-selected'), 'true');
    eq(await p.evaluate(function () { return document.activeElement.id; }), 'rtab-view');
    // 홈으로 돌아와 글 서식 단추가 그대로 동작
    await p.click('#rtab-home');
    assert(await p.locator(HOME + '[data-c=bold]').isDisabled(), '고른 글이 없으면 굵게는 쓸 수 없음');
    await p.click(HOME + '[data-c=addText]');
    await p.keyboard.type('굵게');
    await p.keyboard.press('Control+a');
    await p.click(HOME + '[data-c=bold]');
    eq(await p.getAttribute(HOME + '[data-c=bold]', 'aria-pressed'), 'true');
  });

  t.test('실행 취소와 다시 실행', async function (env) {
    var p = env.page;
    await openEditor(env, '취소 시험');
    var n = await count(p, '#canvas .el-shape');
    await p.click(HOME + '[data-c=addShape]');
    await p.click('.shape-grid .shape-b[data-v=star]');
    eq(await count(p, '#canvas .el-shape'), n + 1);
    await p.keyboard.press('Control+z');
    eq(await count(p, '#canvas .el-shape'), n);
    await p.keyboard.press('Control+y');
    eq(await count(p, '#canvas .el-shape'), n + 1);
    await p.click('#undo');
    eq(await count(p, '#canvas .el-shape'), n);
    await p.click('#redo');
    eq(await count(p, '#canvas .el-shape'), n + 1);
  });

  t.test('슬라이드 추가·복제·삭제', async function (env) {
    var p = env.page;
    await openEditor(env, '슬라이드 시험');
    await p.click('#add');
    await p.click('.menu button:has-text("제목 및 내용")');
    eq(await thumbs(p), 2);
    await p.click('#panel [data-act=dupSlide]');
    eq(await thumbs(p), 3);
    await p.click('#panel [data-act=delSlide]');
    eq(await thumbs(p), 2);
    await p.click('#rtab-home');
    await p.click(HOME + '[data-c=newSlide]');
    await p.click('.menu button:has-text("빈 화면")');
    eq(await thumbs(p), 3);
  });

  t.test('요소 복제(Ctrl+D)', async function (env) {
    var p = env.page;
    await openEditor(env, '복제 시험');
    await p.click(HOME + '[data-c=addShape]');
    await p.click('.shape-grid .shape-b[data-v=diamond]');
    var n = await count(p, '#canvas .el-shape');
    await p.keyboard.press('Control+d');
    eq(await count(p, '#canvas .el-shape'), n + 1);
  });

  t.test('「현재 장부터」로 발표 화면 들어가 다음·이전', async function (env) {
    var p = env.page;
    await openEditor(env, '발표 시험');
    await p.click('#add');
    await p.click('.menu button:has-text("빈 화면")');
    eq(await thumbs(p), 2);
    await p.click('.thumb[data-i="0"]');
    await p.click('#rtab-show');
    await p.click('#rpanel-show [data-c=showCur]');
    await p.waitForSelector('#show .slide');
    assert(/^#\/present\//.test(await p.evaluate(function () { return location.hash; })), '발표 주소');
    assert(/^1 \/ 2/.test(await p.textContent('#pos')), '1번 장: ' + await p.textContent('#pos'));
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(function () { return /^2 \/ 2/.test(document.querySelector('#pos').textContent); });
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(function () { return /^1 \/ 2/.test(document.querySelector('#pos').textContent); });
    await p.dispatchEvent('#exit', 'click');   // 전체 화면이 켜져 있으면 Esc가 먼저 전체 화면을 끝내므로 단추로 나간다
    await p.waitForSelector('#canvas .slide');
    // 처음부터
    await p.click('.thumb[data-i="1"]');
    await p.click('#rtab-show');
    await p.click('#rpanel-show [data-c=showFirst]');
    await p.waitForSelector('#show .slide');
    assert(/^1 \/ 2/.test(await p.textContent('#pos')), '처음부터는 1번 장');
  });

  /* ---------- 확장 지점 ---------- */
  t.test('Model.defType: 정리·그리기·저장 후 다시 읽기', async function (env) {
    var p = env.page;
    var r = await p.evaluate(function () {
      Model.defType('probe', {
        clean: function (e, base) { return { txt: String(e.txt || '').slice(0, 40), n: Math.max(0, Math.min(9, +e.n || 0)) }; },
        plain: function (e) { return e.txt; }, name: '시험 요소'
      });
      Render.defType('probe', { html: function (e, edit) { return '<b class="pr">' + Render.esc(e.txt) + (edit ? '!' : '') + '</b>'; } });
      Render.addCSS('.slide .el-probe{outline:1px solid red}');
      var raw = { id: 'probe0001', type: 'probe', x: 11, y: 22, w: 333, h: 44, rot: 5, txt: '가나다', n: 99, op: 0.5, anim: { t: 'fade', step: 2 }, junk: 'x' };
      var e = Model.cleanEl(JSON.parse(JSON.stringify(raw)));
      var bad = Model.cleanEl({ id: 'zzzz0001', type: 'never', x: 1, y: 1, w: 1, h: 1 });
      var s = Model.cleanSlide({ id: 'slideprobe1', els: [raw, { type: 'never' }] });
      var html = Render.slideHTML(s, 'light', { edit: false });
      return { e: e, bad: bad, n: s.els.length, html: html, title: Model.slideTitle(s),
        cssIn: Render.CSS.indexOf('.el-probe') > -1, tag: (document.getElementById('slide-css') || {}).textContent.indexOf('.el-probe') > -1 };
    });
    eq(r.bad, null);
    eq(r.n, 1);
    eq([r.e.type, r.e.txt, r.e.n, r.e.op, r.e.rot, r.e.x, r.e.junk, r.e.anim.step], ['probe', '가나다', 9, 0.5, 5, 11, undefined, 2]);
    assert(/class="el el-probe"/.test(r.html) && /<b class="pr">가나다<\/b>/.test(r.html), '그려져야 함: ' + r.html);
    eq(r.title, '가나다');
    assert(r.cssIn && r.tag, 'addCSS가 Render.CSS와 style 태그에 반영');
    // 저장소에 넣고 다시 읽어도 살아남는지(정리를 한 번 더 거침)
    var back = await p.evaluate(async function () {
      var d = { id: 'probedeck01', version: 2, title: '시험', theme: 'light', createdAt: 1, updatedAt: 1,
        slides: [Model.cleanSlide({ id: 'slideprobe2', els: [{ id: 'probe0002', type: 'probe', x: 1, y: 2, w: 30, h: 40, txt: '저장' }] })] };
      await Store.put(d);
      var g = await Store.get('probedeck01');
      return Model.cleanSlide(JSON.parse(JSON.stringify(g.slides[0]))).els.map(function (e) { return [e.type, e.txt]; });
    });
    eq(back, [['probe', '저장']]);
  });

  t.test('Model.defField: 요소·장 항목과 발표 항목(가져오기·내보내기·실행 취소)', async function (env) {
    var p = env.page;
    await p.evaluate(function () {
      Model.defField('el', 'tagx', function (v) { return typeof v === 'string' ? v.slice(0, 10) : undefined; });
      Model.defField('slide', 'mood', function (v) { return v === 'calm' || v === 'loud' ? v : undefined; });
      Model.defField('deck', 'memox', function (v) { return typeof v === 'string' ? v.slice(0, 20) : undefined; });
      Editor.use(function (api) { window.__api = api; });
    });
    var s = await p.evaluate(function () {
      var x = Model.cleanSlide({ id: 'fieldslide1', mood: 'calm', els: [{ id: 'fieldel0001', type: 'shape', kind: 'rect', x: 0, y: 0, w: 5, h: 5, tagx: 'abc', zzz: 1 }] });
      var y = Model.cleanSlide({ id: 'fieldslide2', mood: 'weird', els: [] });
      return { mood: x.mood, tag: x.els[0].tagx, zzz: x.els[0].zzz, mood2: y.mood, keys: Model.deckFields().filter(function (k) { return k === 'memox'; }) };   // 기능 파일이 등록한 항목(colors·footer 등)은 거르고 본다
    });
    eq([s.mood, s.tag, s.zzz, s.mood2, s.keys], ['calm', 'abc', undefined, undefined, ['memox']]);
    // 파일 가져오기(cleanDeck)
    var json = JSON.stringify({ app: 'pt-tool', version: 1, decks: [{ id: 'importdeck01', version: 2, title: '가져옴', theme: 'dark', createdAt: 1, updatedAt: 2,
      memox: '메모가 남아야 함 그리고 아주 길게 쓴 글', slides: [{ id: 'importslide1', els: [] }] }] });
    await p.setInputFiles('#imp', { name: 'in.json', mimeType: 'application/json', buffer: Buffer.from(json) });
    await p.waitForSelector('.deck-row:has-text("가져옴")');
    var got = await p.evaluate(function () { return Store.all().then(function (l) { return l.filter(function (d) { return d.title === '가져옴'; })[0]; }); });
    eq(got.memox, '메모가 남아야 함 그리고 아주 길게 쓴 글'.slice(0, 20));   // 20자로 정리됨
    // 편집 화면에서 실행 취소가 발표 항목을 되돌림
    await p.click('.deck-row:has-text("가져옴") a.deck-title');
    await p.waitForSelector('#canvas .slide');
    var u = await p.evaluate(function () {
      var a = window.__api, out = {};
      out.before = a.deck.memox;
      a.push('시험'); a.deck.memox = '바뀜'; a.changed(true);
      a.push('시험2'); a.deck.memox = '또 바뀜'; a.changed(true);
      a.undo(); out.afterUndo = a.deck.memox;
      a.undo(); out.afterUndo2 = a.deck.memox;
      a.redo(); out.afterRedo = a.deck.memox;
      return out;
    });
    eq([u.afterUndo, u.afterUndo2, u.afterRedo], ['바뀜', u.before, '바뀜']);
    // 내보내기(plainDeck)에 항목이 들어감
    await p.evaluate(function () { window.__api.deck.memox = '내보냄'; window.__api.changed(true); });
    var dl = p.waitForEvent('download');
    await p.click('#exp');
    await p.click('.menu button:has-text("백업 파일")');
    var path = await (await dl).path();
    var saved = JSON.parse(require('fs').readFileSync(path, 'utf8'));
    eq(saved.decks[0].memox, '내보냄');
  });

  t.test('slideHTML이 deck과 장 번호를 끼어들기 함수에 넘김', async function (env) {
    var r = await env.page.evaluate(function () {
      var seen = [];
      Render.hook('el', function (e, c) { seen.push(['el', c.index, c.deck && c.deck.id, c.edit, c.play]); return { cls: 'hooked', attrs: 'data-hk="1"', style: 'outline-width:2px' }; });
      Render.hook('slide', function (s, c) { seen.push(['slide', c.index]); return { before: '<i class="bf"></i>', after: '<i class="af"></i>', cls: ' sh', attrs: 'data-sh="1"', style: 'letter-spacing:0' }; });
      var s = Model.cleanSlide({ id: 'hookslide01', bg: '#ffffff', els: [{ id: 'hookel00001', type: 'shape', kind: 'rect', x: 0, y: 0, w: 10, h: 10 }] });
      var withCtx = Render.slideHTML(s, 'light', { deck: { id: 'D1' }, index: 4, play: true });
      var plain = Render.slideHTML(s, 'light');
      return { seen: seen, withCtx: withCtx, plain: plain };
    });
    eq(r.seen[0], ['slide', 4]);
    eq(r.seen[1], ['el', 4, 'D1', false, true]);
    assert(/<div class="slide sh"[^>]*data-sh="1"/.test(r.withCtx) && /<i class="bf"><\/i><div class="el el-shape hooked"/.test(r.withCtx) && /<i class="af"><\/i><\/div>$/.test(r.withCtx), r.withCtx);
    assert(/style="[^"]*background-color:#ffffff;[^"]*letter-spacing:0/.test(r.withCtx), '슬라이드 style 합치기: ' + r.withCtx);
    assert(/data-hk="1"/.test(r.plain), '넘기지 않아도 동작');
  });

  t.test('Model.SHAPES·TRANS·ANIMS·EXITS·EMPHS에 push하면 정리 검사가 바로 인정', async function (env) {
    var r = await env.page.evaluate(function () {
      Model.SHAPES.push({ id: 'pentagon', name: '오각형' });
      Model.ANIMS.push({ id: 'spin', name: '돌며' });
      Model.EXITS.push({ id: 'shrink', name: '줄어들며' });
      Model.EMPHS.push({ id: 'pulse', name: '두근' });
      Model.TRANS.push({ id: 'blur', name: '흐리게', d: 400 });
      var e = Model.cleanEl({ id: 'pushtest001', type: 'shape', kind: 'pentagon', x: 0, y: 0, w: 5, h: 5, anim: { t: 'spin', step: 1 }, exit: { t: 'shrink', step: 2 }, emph: { t: 'pulse', step: 3 } });
      var s = Model.cleanSlide({ id: 'pushslide01', tr: { t: 'blur' }, els: [] });
      return [e.kind, e.anim.t, e.exit.t, e.emph.t, s.tr.t, s.tr.d];
    });
    eq(r, ['pentagon', 'spin', 'shrink', 'pulse', 'blur', 400]);
  });

  t.test('콘솔 오류 없음(전체)', async function (env) {
    await env.page.reload();
    await env.page.waitForSelector('#new');
    eq(env.errors.length, 0, env.errors.join(' | '));
  });
};
