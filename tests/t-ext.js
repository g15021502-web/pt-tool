/* 확장 지점 시험: 기능 파일 자리(js/f-table.js)를 가짜 기능으로 바꿔 끼워 Editor.use의 길을 모두 지나가 본다 */
'use strict';
var FAKE = [
  "Model.defType('tbx', { clean: function (e, base) { return { txt: String(e.txt || '').slice(0, 60) }; }, plain: function (e) { return e.txt; }, name: '가짜 표' });",
  "Model.defField('el', 'lock', function (v) { return v === true ? true : undefined; });",
  "Model.defField('el', 'grp', function (v) { return typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v) ? v : undefined; });",
  "Model.defField('deck', 'fk', function (v) { return typeof v === 'string' ? v.slice(0, 30) : undefined; });",
  "Render.defType('tbx', { html: function (e, edit) { return '<div class=\"tbx-in\">' + Render.esc(e.txt) + '</div>'; } });",
  "Render.addCSS('.slide .tbx-in{position:absolute;inset:0;background:#eef;border:2px solid #447}');",
  "Render.hook('el', function (e, c) { var o = {}; if (e.lock) o.attrs = 'data-lock=\"1\"'; if (e.grp) o.attrs = (o.attrs || '') + ' data-grp=\"' + e.grp + '\"'; return o; });",
  "window.__log = { draw: 0, teardown: 0, keys: [], dbl: 0, panelChange: 0 };",
  "Editor.use(function (api) {",
  "  window.__api = api;",
  "  api.addIcon('tbxi', '<rect x=\"3\" y=\"3\" width=\"14\" height=\"14\"/>');",
  "  api.ribbon.add('insert', '<div class=\"rg\"><button class=\"tb wide\" data-c=\"tbx-add\" aria-pressed=\"false\">' + api.icon('tbxi') + '<span>가짜 표</span></button></div>', {",
  "    'tbx-add': function (b) { api.insert({ id: Model.uid(), type: 'tbx', x: 300 + 400 * (api.els().length % 3), y: 300, w: 300, h: 200, rot: 0, txt: '칸' + api.els().length, grp: window.__grp || undefined }); window.__grp = null; }",
  "  }, function () { var b = api.$('[data-c=\"tbx-add\"]', api.rb); b.setAttribute('aria-pressed', String(api.sel().length > 0)); });",
  "  api.panel.add(function (list, e) { return '<div class=\"pgroup tbx-pre\"><h3>앞 묶음</h3></div>'; }, -1);",
  "  api.panel.add(function (list, e) { return e && e.type === 'tbx' ? '<div class=\"pgroup tbx-mid\"><h3>가짜 표 설정</h3><input class=\"input\" data-tbx=\"txt\" value=\"' + api.esc(e.txt) + '\"></div>' : ''; }, 5);",
  "  api.panel.on('change', function (ev, list) { var t = ev.target; if (t.dataset.tbx !== 'txt') return false; window.__log.panelChange++; api.setProp(list, function (x) { x.txt = t.value; }); return true; });",
  "  api.ctx.add(function (list, ev) { return list.length ? [{ label: '가짜 메뉴 항목', run: function () { window.__ctxRun = list.length; } }] : []; });",
  "  api.keys.add(function (e, st) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); window.__log.keys.push([st.editing, st.busy]); return true; } return false; });",
  "  api.hook('sel', function (ids) { var out = ids.slice(); api.els().forEach(function (x) { if (x.grp && ids.some(function (id) { var o = api.byId(id); return o && o.grp === x.grp; }) && out.indexOf(x.id) < 0) out.push(x.id); }); return out; });",
  "  api.hook('overlay', function (g) { return api.sel().length ? '<div class=\"tbx-ov\" data-n=\"' + api.sel().length + '\"></div>' : ''; });",
  "  api.hook('pointerdown', function (ev) { return !!ev.target.closest('.el[data-lock]'); });",
  "  api.hook('dblclick', function (e, ev) { if (e.type === 'tbx') { window.__log.dbl++; return true; } return false; });",
  "  api.hook('draw', function () { window.__log.draw++; });",
  "  api.hook('teardown', function () { window.__log.teardown++; });",
  "  api.exportMenu.add(function () { return [{ label: '가짜 내보내기', run: function () { window.__exp = 1; } }]; });",
  "});"
].join('\n');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;

  async function setup(env) {
    await env.page.route('**/js/f-table.js', function (r) { r.fulfill({ contentType: 'text/javascript', body: FAKE }); });
    await env.goto('');
    await lib.newDeck(env.page, '확장 시험');
  }
  function settle(p) { return p.waitForTimeout(900); }
  async function addTbx(p) { await p.click('#rtab-insert'); await p.click('#rpanel-insert [data-c=tbx-add]'); }

  t.test('새 종류 요소: 넣기·고르기·옮기기·크기·복사·삭제·순서·취소', async function (env) {
    var p = env.page;
    await setup(env);
    await addTbx(p);
    eq(await p.locator('#canvas .el-tbx .tbx-in').count(), 1);
    eq(await p.locator('#rpanel-insert [data-c=tbx-add]').isDisabled(), false);
    // 서식 칸: 앞 묶음이 맨 위, 가짜 표 설정은 효과 묶음(나타나기) 앞
    var heads = await p.$$eval('#panel .pgroup h3', function (l) { return l.map(function (h) { return h.textContent; }); });
    eq(heads[0], '앞 묶음');
    assert(heads.indexOf('가짜 표 설정') > heads.indexOf('위치와 크기') && heads.indexOf('가짜 표 설정') < heads.indexOf('나타나기'), heads.join(','));
    // 서식 칸 처리기가 먼저 받음
    await p.fill('#panel input[data-tbx=txt]', '바뀐 글'); await p.dispatchEvent('#panel input[data-tbx=txt]', 'change');
    assert(await p.evaluate(function () { return window.__log.panelChange; }) >= 1, '서식 칸 처리기가 불려야 함');
    assert(/바뀐 글/.test(await p.textContent('#canvas .el-tbx')), '그림에 반영');
    // 옮기기
    var box = await p.locator('#canvas .el-tbx').boundingBox();
    var cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 120, cy + 60, { steps: 6 }); await p.mouse.up();
    var moved = await p.evaluate(function () { var e = window.__api.selEls()[0]; return [e.x, e.y]; });
    assert(moved[0] > 300 && moved[1] > 300, '끌어서 옮겨져야 함: ' + moved);
    // 크기 바꾸기(모서리 점)
    var hd = await p.locator('#ov .hd.h-se').boundingBox();
    var w0 = await p.evaluate(function () { return window.__api.selEls()[0].w; });
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down(); await p.mouse.move(hd.x + 80, hd.y + 60, { steps: 5 }); await p.mouse.up();
    assert(await p.evaluate(function () { return window.__api.selEls()[0].w; }) > w0, '크기가 커져야 함');
    // 복사·붙여넣기·복제·삭제
    await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v');
    eq(await p.locator('#canvas .el-tbx').count(), 2);
    await p.keyboard.press('Control+d');
    eq(await p.locator('#canvas .el-tbx').count(), 3);
    await p.keyboard.press('Delete');
    eq(await p.locator('#canvas .el-tbx').count(), 2);
    // 순서 바꾸기: 맨 앞으로
    await p.click('#canvas .el-tbx >> nth=1');
    await p.click('#panel [data-arr=back]');
    eq(await p.evaluate(function () { return window.__api.els()[0].type; }), 'tbx');
    // 되돌리기
    await p.keyboard.press('Control+z');
    // 저장 후 다시 읽기(새로 고침 뒤에도 기능 파일이 다시 등록되므로 요소가 살아남음)
    await settle(p);
    var id = await p.evaluate(function () { return location.hash; });
    await p.reload(); await p.waitForSelector('#canvas .slide');
    eq(await p.locator('#canvas .el-tbx').count(), 2);
    assert(/#\/edit\//.test(id), '편집 주소');
  });

  t.test('글자 서식 규칙이 확장 단추에는 적용되지 않고, 확장의 sync가 동작', async function (env) {
    var p = env.page;
    await setup(env);
    await p.click('#rtab-insert');
    eq(await p.locator('#rpanel-insert [data-c=tbx-add]').isDisabled(), false);
    eq(await p.getAttribute('#rpanel-insert [data-c=tbx-add]', 'aria-pressed'), 'false');
    await p.click('#rpanel-insert [data-c=tbx-add]');
    eq(await p.getAttribute('#rpanel-insert [data-c=tbx-add]', 'aria-pressed'), 'true');
    await p.click('#canvas .slide', { position: { x: 5, y: 5 } });   // 빈 곳을 눌러 선택 풀기
    eq(await p.getAttribute('#rpanel-insert [data-c=tbx-add]', 'aria-pressed'), 'false');
    eq(await p.locator('#rpanel-insert [data-c=tbx-add]').isDisabled(), false);
  });

  t.test('오른쪽 누름 메뉴·단축키·선택·겹침 표시·두 번 누름·잠금·그리기·내보내기 메뉴', async function (env) {
    var p = env.page;
    await setup(env);
    await addTbx(p);
    // 오른쪽 누름 메뉴
    await p.click('#canvas .el-tbx', { button: 'right' });
    var items = await p.$$eval('.menu button', function (l) { return l.map(function (b) { return b.textContent; }); });
    assert(items.indexOf('삭제') > -1 && items.indexOf('가짜 메뉴 항목') > items.indexOf('삭제'), items.join(','));
    await p.click('.menu button:has-text("가짜 메뉴 항목")');
    eq(await p.evaluate(function () { return window.__ctxRun; }), 1);
    // 겹침 층 확장
    assert(await p.locator('#ov .tbx-ov').count() === 1, '선택 표시 층에 덧붙음');
    // 두 번 누름 처리
    await p.dblclick('#canvas .el-tbx');
    assert(await p.evaluate(function () { return window.__log.dbl; }) >= 1, 'dblclick 훅');
    // 단축키: 글 고치는 중에도 먼저 불림
    await p.click('#rtab-home');
    await p.click('#rpanel-home [data-c=addText]');
    await p.keyboard.type('글');
    await p.keyboard.press('Control+k');
    var ks = await p.evaluate(function () { return window.__log.keys; });
    eq(ks[ks.length - 1], [true, true]);
    await p.keyboard.press('Escape');
    // 잠금: pointerdown 훅이 true면 고르기·옮기기 없음
    await p.evaluate(function () { var a = window.__api; a.selEls().length; var e = a.els().filter(function (x) { return x.type === 'tbx'; })[0]; e.lock = true; a.redrawEl(e); a.setSel([]); });
    var before = await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'tbx'; })[0].x; });
    var box = await p.locator('#canvas .el-tbx').boundingBox();
    await p.mouse.move(box.x + 20, box.y + 20); await p.mouse.down(); await p.mouse.move(box.x + 160, box.y + 90, { steps: 5 }); await p.mouse.up();
    eq(await p.evaluate(function () { return window.__api.sel().length; }), 0);
    eq(await p.evaluate(function () { return window.__api.els().filter(function (x) { return x.type === 'tbx'; })[0].x; }), before);
    // 그리기 훅
    var d0 = await p.evaluate(function () { return window.__log.draw; });
    await p.evaluate(function () { window.__api.drawCanvas(); });
    eq(await p.evaluate(function () { return window.__log.draw; }), d0 + 1);
    // 내보내기 메뉴
    await p.click('#exp');
    var ex = await p.$$eval('.menu button', function (l) { return l.map(function (b) { return b.textContent; }); });
    assert(ex.indexOf('가짜 내보내기') > ex.indexOf('백업 파일(.json)로 내보내기'), ex.join(','));
    await p.click('.menu button:has-text("가짜 내보내기")');
    eq(await p.evaluate(function () { return window.__exp; }), 1);
  });

  t.test('선택 훅(그룹처럼 함께 선택)과 끝낼 때 정리 훅', async function (env) {
    var p = env.page;
    await setup(env);
    await p.evaluate(function () { window.__grp = 'g1'; });
    await addTbx(p);
    await p.evaluate(function () { window.__grp = 'g1'; });
    await p.click('#rpanel-insert [data-c=tbx-add]');
    await p.click('#canvas .slide', { position: { x: 5, y: 5 } });
    eq(await p.evaluate(function () { return window.__api.sel().length; }), 0);
    await p.click('#canvas .el-tbx >> nth=0');
    eq(await p.evaluate(function () { return window.__api.sel().length; }), 2);
    // 범위 끌기로도
    await p.click('#canvas .slide', { position: { x: 5, y: 5 } });
    var b = await p.locator('#canvas .slide').boundingBox();
    await p.mouse.move(b.x + b.width * 0.18, b.y + b.height * 0.2);
    await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5, { steps: 5 }); await p.mouse.up();
    assert(await p.evaluate(function () { return window.__api.sel().length; }) >= 1, '범위 선택');
    // 편집 화면을 떠남
    await p.evaluate(function () { location.hash = '#/'; });
    await p.waitForSelector('#new');
    eq(await p.evaluate(function () { return window.__log.teardown; }), 1);
  });

  t.test('깨진 기능은 편집기를 멈추지 않고 콘솔에만 남김', async function (env) {
    var p = env.page;
    await env.goto('');
    await p.evaluate(function () {
      Editor.use(function () { throw new Error('일부러 낸 오류'); });
      Editor.use(function (api) { window.__after = typeof api.ribbon.add; });
    });
    await lib.newDeck(p, '깨짐 시험');
    eq(await p.evaluate(function () { return window.__after; }), 'function');
    assert(env.errors.length >= 1 && /일부러 낸 오류/.test(env.errors.join('|')), '오류가 콘솔에 남아야 함');
    env.errors.length = 0;   // 일부러 낸 오류이므로 비운다
  });
};
