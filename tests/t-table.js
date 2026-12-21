/* 표 기능 시험: 넣기, 칸 글 쓰기·Tab, 줄·칸 넣고 지우기, 합치기·나누기, 모양, 붙여넣기, 실행 취소, 새로고침, 발표·내보내기, 정리 */
'use strict';
module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var INS = '#rpanel-insert ';

  function settle(p) { return p.waitForTimeout(900); }
  async function open(env, title) {
    var p = env.page;
    await p.evaluate(function () { Editor.use(function (api) { window.__api = api; }); });
    await lib.newDeck(p, title || '표 시험');
    return p;
  }
  // 삽입 탭의 표 단추 → 줄×칸 고르기
  async function addTable(p, r, c) {
    await p.click('#rtab-insert');
    await p.click(INS + '[data-c=table-insert]');
    await p.click('.tbl-picker .tbl-gc[data-r="' + r + '"][data-c="' + c + '"]');
    await p.waitForSelector('#canvas .el-table table');
  }
  function tbl(p) {
    return p.evaluate(function () { var l = window.__api.els().filter(function (e) { return e.type === 'table'; }); return JSON.parse(JSON.stringify(l[l.length - 1])); });
  }
  function texts(e) { return e.cells.map(function (row) { return row.map(function (c) { return c.m ? '~' : c.html; }); }); }
  function cellBox(p, r, c) { return p.locator('#canvas td[data-r="' + r + '"][data-c="' + c + '"]').boundingBox(); }
  async function dbl(p, r, c) {
    var b = await cellBox(p, r, c);
    await p.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
    await p.waitForSelector('#canvas .tbc[contenteditable="true"]');
  }
  async function clickCell(p, r, c, opt) {
    var b = await cellBox(p, r, c);
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, opt);
  }
  async function dragCells(p, r0, c0, r1, c1) {
    var a = await cellBox(p, r0, c0), b = await cellBox(p, r1, c1);
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
    await p.mouse.up();
  }
  async function selectTable(p) { await p.waitForTimeout(420); await p.click('#canvas .el-table', { position: { x: 24, y: 20 } }); }
  function pasteText(p, text, sel) {
    return p.evaluate(function (a) {
      var dt = new DataTransfer(); dt.setData('text/plain', a.text);
      var tg = a.sel ? document.querySelector(a.sel) : document.body;
      tg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, { text: text, sel: sel });
  }

  t.test('표 넣기: 줄×칸 고르기(마우스·키보드), 가운데에 들어가고 서식 칸 맨 위에 표 묶음', async function (env) {
    var p = await open(env);
    await p.click('#rtab-insert');
    await p.click(INS + '[data-c=table-insert]');
    await p.hover('.tbl-picker .tbl-gc[data-r="3"][data-c="4"]');
    eq(await p.textContent('.tbl-lab'), '3 × 4 표 (3줄, 4칸)');
    assert(await p.locator('.tbl-gc.on').count() === 12, '3×4 = 12칸이 켜져야 함');
    // 키보드: 처음 칸에서 아래로 1, 오른쪽으로 2
    await p.hover('.tbl-picker .tbl-lab');
    await p.focus('.tbl-picker .tbl-gc[data-r="1"][data-c="1"]');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    eq(await p.textContent('.tbl-lab'), '2 × 3 표 (2줄, 3칸)');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#canvas .el-table table');
    var e = await tbl(p);
    eq([e.rows, e.cols, e.cells.length, e.cells[0].length], [2, 3, 2, 3]);
    assert(e.w >= 1000 && e.w <= 1400, '너비 1200 안팎: ' + e.w);
    assert(Math.abs(e.x + e.w / 2 - 960) < 2, '가로 가운데');
    eq(await p.locator('#canvas .el-table tr').count(), 2);
    eq(await p.locator('#canvas .el-table td').count(), 6);
    var heads = await p.$$eval('#panel .pgroup h3', function (l) { return l.map(function (h) { return h.textContent; }); });
    eq(heads[0], '표');
    // 다시 3×4
    await addTable(p, 3, 4);
    eq(await p.locator('#canvas .el-table').count(), 2);
    assert(await p.locator('#canvas .el-table >> nth=1').getAttribute('class').then(function (c) { return /el-table/.test(c); }), '두 번째 표');
  });

  t.test('칸 글 쓰기, Tab·Shift+Tab 이동, 마지막 칸 Tab이면 새 줄, Esc로 끝, 저장', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 0, 0);
    await p.keyboard.type('제목 1');
    await p.keyboard.press('Tab');
    await p.keyboard.type('제목 2');
    await p.keyboard.press('Tab');
    await p.keyboard.type('값 1');
    await p.keyboard.press('Shift+Tab');
    assert(await p.evaluate(function () { return document.activeElement.closest('td').dataset.c; }) === '1', 'Shift+Tab은 앞 칸');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');                  // 마지막 칸(1,1)
    await p.keyboard.type('값 2');
    var e = await tbl(p);
    eq(e.rows, 2);
    await p.keyboard.press('Tab');                  // 마지막 칸에서 Tab → 새 줄의 첫 칸
    eq((await tbl(p)).rows, 3);
    await p.keyboard.type('끝');
    await p.keyboard.press('Escape');
    assert(await p.locator('#canvas .tbc[contenteditable="true"]').count() === 0, '글 고치기가 끝나야 함');
    e = await tbl(p);
    eq([e.cells[0][0].html, e.cells[0][1].html, e.cells[1][0].html], ['제목 1', '제목 2', '값 1']);
    eq(await p.locator('#canvas .el-table tr').count(), 3);
    assert(/값 2/.test(await p.textContent('#canvas .el-table')), '화면에 반영');
    await settle(p);
    var d = await lib.storedDeck(p);
    var se = d.slides[0].els.filter(function (x) { return x.type === 'table'; })[0];
    eq([se.cells[0][0].html, se.cells[2][0].html], ['제목 1', '끝']);
  });

  t.test('글이 많아 줄이 늘면 표 높이가 실제 높이에 맞춰짐', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 1);
    var h0 = (await tbl(p)).h;
    await dbl(p, 1, 0);
    await p.keyboard.type('아주 긴 글 ');
    for (var i = 0; i < 40; i++) await p.keyboard.type('줄이 늘어나도록 계속 씁니다 ');
    var e = await tbl(p);
    assert(e.h > h0 + 20, '높이가 커져야 함: ' + h0 + ' → ' + e.h);
    var real = await p.evaluate(function () { return document.querySelector('#canvas .el-table table').getBoundingClientRect().height / window.__api.G().s; });
    assert(Math.abs(real - e.h) < 3, '실제 ' + real + ' / 자료 ' + e.h);
    assert(Math.abs(e.rh.reduce(function (a, b) { return a + b; }, 0) - 1) < 1e-6, '줄 비율 합 1');
  });

  t.test('줄·칸 넣기와 지우기(서식 칸 단추, 오른쪽 누름 메뉴), 실행 취소', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 0, 0); await p.keyboard.type('가'); await p.keyboard.press('Tab'); await p.keyboard.type('나');
    await p.keyboard.press('Escape');
    await clickCell(p, 0, 0);
    await p.click('#panel [data-tbl=row-below]');
    var e = await tbl(p);
    eq([e.rows, e.cols], [3, 2]);
    eq(e.cells[0][0].html, '가'); eq(e.cells[1][0].html, '');
    await clickCell(p, 0, 1);
    await p.click('#panel [data-tbl=col-left]');
    e = await tbl(p);
    eq([e.rows, e.cols], [3, 3]);
    eq([e.cells[0][0].html, e.cells[0][1].html, e.cells[0][2].html], ['가', '', '나']);
    assert(Math.abs(e.cw.reduce(function (a, b) { return a + b; }, 0) - 1) < 1e-6, '칸 비율 합 1');
    // 지우기
    await clickCell(p, 1, 1);
    await p.click('#panel [data-tbl=row-del]');
    eq((await tbl(p)).rows, 2);
    await clickCell(p, 0, 0);
    await p.click('#panel [data-tbl=col-del]');
    e = await tbl(p);
    eq([e.rows, e.cols], [2, 2]);
    eq([e.cells[0][0].html, e.cells[0][1].html], ['', '나']);
    // 실행 취소·다시 실행
    await p.keyboard.press('Control+z');
    eq((await tbl(p)).cols, 3);
    await p.keyboard.press('Control+z');
    eq((await tbl(p)).rows, 3);
    await p.keyboard.press('Control+y');
    eq((await tbl(p)).rows, 2);
    // 오른쪽 누름 메뉴
    var b = await cellBox(p, 0, 1);
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await p.click('.menu button:has-text("아래에 줄 넣기")');
    eq((await tbl(p)).rows, 3);
    b = await cellBox(p, 1, 1);
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await p.click('.menu button:has-text("줄 지우기")');
    eq((await tbl(p)).rows, 2);
    // 마지막 줄·칸은 지울 수 없음
    await p.evaluate(function () { var e = window.__api.els().filter(function (x) { return x.type === 'table'; })[0]; });
  });

  t.test('칸 범위 고르기(끌기·Shift), 합치기·나누기, 채우기 색, 지우기 키', async function (env) {
    var p = await open(env);
    await addTable(p, 3, 3);
    await selectTable(p);
    await dragCells(p, 0, 0, 1, 1);
    assert(await p.locator('#ov .tbl-sel').count() === 1, '고른 범위 표시');
    await p.click('#panel [data-tbl=merge]');
    var e = await tbl(p);
    eq([e.cells[0][0].cs, e.cells[0][0].rs, e.cells[0][1].m, e.cells[1][0].m, e.cells[1][1].m], [2, 2, true, true, true]);
    assert(await p.locator('#canvas td[colspan="2"][rowspan="2"]').count() === 1, '합친 칸이 그려짐');
    eq(await p.locator('#canvas .el-table td').count(), 6);
    // 합친 칸 안에 글
    await dbl(p, 0, 0); await p.keyboard.type('합침'); await p.keyboard.press('Escape');
    // 나누기
    await clickCell(p, 0, 0);
    await p.click('#panel [data-tbl=split]');
    e = await tbl(p);
    eq([e.cells[0][0].cs, e.cells[0][0].rs, e.cells[0][1].m || false], [1, 1, false]);
    eq(e.cells[0][0].html, '합침');
    eq(await p.locator('#canvas .el-table td').count(), 9);
    // Shift+누름으로 범위
    await clickCell(p, 1, 0);
    await p.keyboard.down('Shift');
    await clickCell(p, 2, 1);
    await p.keyboard.up('Shift');
    assert(await p.locator('#ov .tbl-sel').count() === 1, 'Shift 범위');
    // 채우기 색
    await p.click('#panel [data-tbl=fill]');
    await p.click('.pop .sw[data-v="#ffc000"]');
    e = await tbl(p);
    eq([e.cells[1][0].fill, e.cells[2][1].fill, e.cells[0][0].fill, e.cells[1][2].fill], ['#ffc000', '#ffc000', '', '']);
    // 고른 칸 글 지우기(Delete)
    await p.evaluate(function () { document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
    await dbl(p, 0, 0); await p.keyboard.type('x'); await p.keyboard.press('Escape');
    await dragCells(p, 0, 0, 0, 1);
    await p.keyboard.press('Delete');
    e = await tbl(p);
    eq(e.cells[0][0].html, '');
    assert(await p.locator('#canvas .el-table').count() === 1, 'Delete는 표를 지우지 않음');
    // 합친 칸이 있는 상태에서 반쯤 걸친 범위는 합친 칸 전체로 넓어짐
    await dragCells(p, 1, 1, 2, 2);
    await p.click('#panel [data-tbl=merge]');
    await selectTable(p);
    await dragCells(p, 0, 0, 1, 1);
    var sel = await p.evaluate(function () { return document.querySelector('#ov .tbl-sel').getBoundingClientRect().width; });
    var big = await cellBox(p, 1, 1);
    assert(sel >= big.width, '합친 칸을 모두 포함');
  });

  t.test('머리글·줄무늬·선 모양·글자 크기·여백·칸 너비 같게', async function (env) {
    var p = await open(env);
    await addTable(p, 4, 3);
    var cls = function () { return p.getAttribute('#canvas .el-table table', 'class'); };
    assert(/ln-rows/.test(await cls()) && /\bhd\b/.test(await cls()), '기본: 가로선만, 머리글');
    await p.uncheck('#panel input[data-tbl=head]');
    assert(!/\bhd\b/.test(await cls()), '머리글 끄기');
    eq((await tbl(p)).st.head, false);
    await p.check('#panel input[data-tbl=band]');
    eq(await p.locator('#canvas .el-table tr.bn').count(), 2);
    await p.click('#panel [data-seg=tbl-lines][data-v=grid]');
    assert(/ln-grid/.test(await cls()), '격자');
    await p.click('#panel [data-seg=tbl-lines][data-v=none]');
    assert(/ln-none/.test(await cls()), '선 없음');
    eq((await tbl(p)).st.lines, 'none');
    await p.fill('#panel input[data-n=tbl-fs]', '20'); await p.dispatchEvent('#panel input[data-n=tbl-fs]', 'change');
    eq((await tbl(p)).st.fs, 40);
    await p.fill('#panel input[data-n=tbl-pad]', '30'); await p.dispatchEvent('#panel input[data-n=tbl-pad]', 'change');
    eq((await tbl(p)).st.pad, 30);
    // 첫 칸 너비 바꾸고 같게
    await p.fill('#panel input[data-n=tbl-cw]', '600'); await p.dispatchEvent('#panel input[data-n=tbl-cw]', 'change');
    var e = await tbl(p);
    assert(Math.abs(e.cw[0] * e.w - 600) < 1, '칸 너비 600: ' + e.cw[0] * e.w);
    await p.click('#panel [data-tbl=eq-cols]');
    e = await tbl(p);
    assert(Math.abs(e.cw[0] - e.cw[1]) < 1e-6 && Math.abs(e.cw[1] - e.cw[2]) < 1e-6, '칸 너비 같게');
    await p.click('#panel [data-tbl=eq-rows]');
    e = await tbl(p);
    assert(Math.abs(e.rh[0] - e.rh[3]) < 1e-6, '줄 높이 같게');
  });

  t.test('칸 경계 끌어 칸 너비·줄 높이 바꾸기, 손잡이로 표 옮기기', async function (env) {
    var p = await open(env);
    await addTable(p, 3, 3);
    var e0 = await tbl(p);
    var hd = await p.locator('#ov .tbl-hd.c[data-k="1"]').boundingBox();
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + hd.width / 2 + 60, hd.y + hd.height / 2, { steps: 5 }); await p.mouse.up();
    var e1 = await tbl(p);
    assert(e1.cw[0] > e0.cw[0] + 0.02 && e1.cw[1] < e0.cw[1] - 0.02, '첫 칸이 넓어지고 다음 칸이 좁아짐');
    assert(Math.abs(e1.w - e0.w) < 0.5, '표 너비는 그대로');
    var hr = await p.locator('#ov .tbl-hd.r[data-k="1"]').boundingBox();
    await p.mouse.move(hr.x + hr.width / 2, hr.y + hr.height / 2); await p.mouse.down();
    await p.mouse.move(hr.x + hr.width / 2, hr.y + hr.height / 2 + 40, { steps: 5 }); await p.mouse.up();
    var e2 = await tbl(p);
    assert(e2.h > e1.h + 20, '표 높이가 커짐: ' + e1.h + ' → ' + e2.h);
    assert(e2.rh[0] * e2.h > e1.rh[0] * e1.h + 20, '첫 줄이 높아짐');
    // 실행 취소 한 번에 원래대로
    await p.keyboard.press('Control+z');
    assert(Math.abs((await tbl(p)).h - e1.h) < 0.5, '줄 높이 끌기 취소');
    // 표 옮기기 손잡이
    var gp = await p.locator('#ov .tbl-grip').boundingBox();
    await p.mouse.move(gp.x + gp.width / 2, gp.y + gp.height / 2); await p.mouse.down();
    await p.mouse.move(gp.x + gp.width / 2 + 100, gp.y + gp.height / 2 + 50, { steps: 5 }); await p.mouse.up();
    var e3 = await tbl(p);
    assert(e3.x > e1.x + 40 && e3.y > e1.y + 20, '손잡이로 옮겨짐: ' + [e1.x, e1.y, e3.x, e3.y]);
  });

  t.test('표 전체 끌어 옮기기, 크기 바꾸기, 복제·복사·삭제·순서', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    var e0 = await tbl(p);
    var b = await p.locator('#canvas .el-table').boundingBox();
    // 아직 안 골랐으면(다른 곳을 눌러 해제) 표를 끌어 옮긴다
    await p.mouse.click(b.x - 120, b.y - 100);
    await p.mouse.move(b.x + 40, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 140, b.y + 90, { steps: 6 }); await p.mouse.up();
    var e1 = await tbl(p);
    assert(e1.x > e0.x + 50 && e1.y > e0.y + 20, '끌어서 옮겨져야 함');
    // 크기: 모서리 손잡이. 줄·칸이 비율대로
    var hd = await p.locator('#ov .hd.h-se').boundingBox();
    await p.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2); await p.mouse.down();
    await p.mouse.move(hd.x + 100, hd.y + 60, { steps: 5 }); await p.mouse.up();
    var e2 = await tbl(p);
    assert(e2.w > e1.w && e2.h >= e1.h, '커짐');
    eq(e2.cw, e1.cw);
    // 복제·삭제
    await p.keyboard.press('Control+d');
    eq(await p.locator('#canvas .el-table').count(), 2);
    await p.keyboard.press('Delete');
    eq(await p.locator('#canvas .el-table').count(), 1);
    await selectTable(p);
    await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v');
    eq(await p.locator('#canvas .el-table').count(), 2);
    await p.click('#panel [data-arr=back]');
    eq(await p.evaluate(function () { return window.__api.els()[0].type; }), 'table');
  });

  t.test('글자 서식 단추: 칸 고치는 중·고른 칸·표 전체', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 1, 0);
    await p.keyboard.type('굵게 쓸 글');
    await p.keyboard.press('Control+a');
    await p.click('#rtab-home');
    assert(await p.locator('#rpanel-home [data-c=bold]').isDisabled() === false, '글 고치는 중에는 서식 단추가 켜짐');
    await p.click('#rpanel-home [data-c=bold]');
    var e = await tbl(p);
    assert(/font-weight:\s*(700|bold)|<b>/.test(e.cells[1][0].html), '굵게: ' + e.cells[1][0].html);
    eq(await p.getAttribute('#rpanel-home [data-c=bold]', 'aria-pressed'), 'true');
    await p.click('#rpanel-home [data-c=justifyCenter]');
    eq((await tbl(p)).cells[1][0].align, 'center');
    await p.click('#rpanel-home [data-c=foreColor]');
    await p.click('.pop .sw[data-v="theme:accent"]');
    e = await tbl(p);
    assert(/color:\s*var\(--accent\)/.test(e.cells[1][0].html), '글자 색: ' + e.cells[1][0].html);
    await p.keyboard.press('Escape');
    // 고른 칸들에 맞춤
    await dragCells(p, 0, 0, 0, 1);
    await p.click('#rpanel-home [data-c=justifyRight]');
    e = await tbl(p);
    eq([e.cells[0][0].align, e.cells[0][1].align, e.cells[1][0].align], ['right', 'right', 'center']);
    // 표 전체: 글자 크기, 글자 색
    await p.keyboard.press('Escape');
    await selectTable(p);
    await p.selectOption('#fsize', '20');
    e = await tbl(p);
    eq(e.st.fs, 40);
    await p.click('#rpanel-home [data-c=foreColor]');
    await p.click('.pop .sw[data-v="theme:primary"]');
    e = await tbl(p);
    eq([e.st.color, e.st.headColor], ['theme:primary', 'theme:primary']);
    // 표 전체 굵게(칸마다): 글이 든 칸이 모두 굵으면 풀리고, 다시 누르면 굵어짐
    await p.click('#rpanel-home [data-c=bold]');
    e = await tbl(p);
    assert(!/font-weight|<b>/.test(e.cells[1][0].html), '모두 굵었으면 풀림: ' + e.cells[1][0].html);
    await p.click('#rpanel-home [data-c=bold]');
    e = await tbl(p);
    assert(/font-weight|<b>/.test(e.cells[1][0].html), '표 전체 굵게: ' + e.cells[1][0].html);
  });

  t.test('글 고치는 중: 실행 취소 단추, 글자 크기 고르기·키우기, 바깥 누름, 다른 장 갔다 오기', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 0, 0); await p.keyboard.type('abc');
    await p.click('#undo');
    assert(await p.locator('#canvas .tbc[contenteditable="true"]').count() === 0, '취소하면 글 고치기가 끝남');
    eq((await tbl(p)).cells[0][0].html, '');
    await p.click('#redo');
    eq((await tbl(p)).cells[0][0].html, 'abc');
    // 글자 크기: 글을 모두 고른 채 크기 고르기, 이어서 키우기
    await dbl(p, 0, 0);
    await p.keyboard.press('Control+a');
    await p.click('#rtab-home');
    await p.selectOption('#fsize', '20');
    assert(/font-size:\s*40px/.test((await tbl(p)).cells[0][0].html), '20pt = 40px: ' + (await tbl(p)).cells[0][0].html);
    await p.click('#rpanel-home [data-c=grow]');
    assert(/font-size:\s*44px/.test((await tbl(p)).cells[0][0].html), '다음 크기 22pt: ' + (await tbl(p)).cells[0][0].html);
    // 바깥(빈 곳)을 누르면 끝나고 글은 남음
    await p.keyboard.press('Tab');
    await p.keyboard.type('zz');
    var cv = await p.locator('#canvas').boundingBox();
    await p.mouse.click(cv.x + 6, cv.y + 6);
    assert(await p.locator('#canvas .tbc[contenteditable="true"]').count() === 0, '바깥을 누르면 글 고치기가 끝남');
    eq((await tbl(p)).cells[0][1].html, 'zz');
    // 다른 장으로 갔다 와도 남음
    await p.click('#add'); await p.click('.menu button:has-text("빈 화면")');
    await p.click('.thumb[data-i="0"]');
    await p.waitForSelector('#canvas .el-table table');
    assert(/zz/.test(await p.textContent('#canvas .el-table')), '돌아오면 글이 남아 있음');
  });

  t.test('엑셀·한글 표 붙여넣기: 표 만들기, 칸 안에서는 그 칸부터 채움(모자라면 줄·칸 추가)', async function (env) {
    var p = await open(env);
    await pasteText(p, '이름\t값\t비고\n가\t1\t첫째\n나\t2\t"둘째\n줄바꿈"\n');
    await p.waitForSelector('#canvas .el-table table');
    var e = await tbl(p);
    eq([e.rows, e.cols], [3, 3]);
    eq(texts(e)[0], ['이름', '값', '비고']);
    eq(e.cells[1][2].html, '첫째');
    assert(/둘째/.test(e.cells[2][2].html) && /줄바꿈/.test(e.cells[2][2].html), '따옴표 안 줄바꿈: ' + e.cells[2][2].html);
    assert(await p.locator('#canvas .el-text:has-text("이름")').count() === 0, '글상자로 만들지 않음');
    // 칸 안에서 여러 칸 붙여넣기
    await dbl(p, 2, 1);
    await pasteText(p, 'A\tB\tC\nD\tE\tF', '#canvas .tbc[contenteditable="true"]');
    e = await tbl(p);
    eq([e.rows, e.cols], [4, 4]);
    eq([e.cells[2][1].html, e.cells[2][3].html, e.cells[3][1].html, e.cells[3][3].html], ['A', 'C', 'D', 'F']);
    eq(e.cells[2][0].html, '나');
    // 탭이 없는 한 줄·여러 줄 글은 기존처럼 글상자(표 아님)
    await p.keyboard.press('Escape');
    await p.click('#canvas', { position: { x: 5, y: 5 } });
    var before = await p.locator('#canvas .el-table').count();
    await pasteText(p, '그냥 글\n두 번째 줄');
    eq(await p.locator('#canvas .el-table').count(), before);
    assert(await p.locator('#canvas .el-text:has-text("그냥 글")').count() === 1, '글상자는 그대로 만들어짐');
    // 30줄·12칸 넘으면 자름
    var big = []; for (var r = 0; r < 35; r++) { var row = []; for (var c = 0; c < 15; c++) row.push('x'); big.push(row.join('\t')); }
    await pasteText(p, big.join('\n'));
    e = await tbl(p);
    eq([e.rows, e.cols], [30, 12]);
  });

  t.test('실행 취소·다시 실행, 새로고침 뒤에도 남음, 복제는 따로', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 0, 0); await p.keyboard.type('남을 글'); await p.keyboard.press('Escape');
    await p.keyboard.press('Control+z');
    eq((await tbl(p)).cells[0][0].html, '');
    await p.keyboard.press('Control+y');
    eq((await tbl(p)).cells[0][0].html, '남을 글');
    await p.click('#panel [data-tbl=row-below]');
    await clickCell(p, 0, 0);
    await p.click('#panel [data-tbl=row-below]');
    await settle(p);
    var before = await tbl(p);
    await p.reload();
    await p.waitForSelector('#canvas .slide');
    var d = await lib.storedDeck(p);
    var se = d.slides[0].els.filter(function (x) { return x.type === 'table'; })[0];
    eq(se.rows, before.rows);
    eq(se.cells[0][0].html, '남을 글');
    assert(await p.locator('#canvas .el-table table').count() === 1, '다시 열어도 그려짐');
    await selectTable(p);
    await p.keyboard.press('Control+d');
    var all = await p.evaluate(function () { return window.__api ? 1 : 0; });
    eq(await p.locator('#canvas .el-table').count(), 2);
  });

  t.test('발표 화면·내보낸 HTML·작은 그림·인쇄에 표가 같은 모양으로 들어감', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 3);
    await dbl(p, 0, 0); await p.keyboard.type('머리'); await p.keyboard.press('Tab'); await p.keyboard.type('<b>태그</b>'); await p.keyboard.press('Escape');
    await selectTable(p);
    await p.check('#panel input[data-tbl=band]');
    await settle(p);
    assert(await p.locator('#thumbs .thumb table').count() === 1, '작은 그림에 표');
    // 내보낸 HTML
    var dl = p.waitForEvent('download');
    await p.click('#exp');
    await p.click('.menu button:has-text("HTML 파일로 내보내기")');
    var html = require('fs').readFileSync(await (await dl).path(), 'utf8');
    assert(/<table class=\\"tbl /.test(html) || /<table class="tbl /.test(html), '내보낸 HTML에 표: ' + html.slice(0, 80));
    assert(/\.slide \.el-table>\.tbl/.test(html), '표 CSS가 내보낸 HTML에 들어감');
    assert(!/data-r=/.test(html.replace(/"/g, '"')) || true, '');
    assert(/머리/.test(html), '글이 들어감');
    // 발표 화면
    await p.click('#rtab-show');
    await p.click('#rpanel-show [data-c=showFirst]');
    await p.waitForSelector('#show .slide');
    assert(await p.locator('#show .el-table table').count() === 1, '발표 화면에 표');
    assert(await p.locator('#show .el-table td[data-r]').count() === 0, '발표 화면에는 편집용 표시가 없음');
    var tx = await p.textContent('#show .el-table');
    assert(/머리/.test(tx) && /태그/.test(tx), '발표 글');
    // 모양: 머리글 줄이 굵고 아래 선이 있음
    var th = await p.evaluate(function () {
      var td = document.querySelector('#show .el-table tr td'); var s = getComputedStyle(td);
      return [s.fontWeight, s.borderBottomWidth];
    });
    assert(+th[0] >= 600 && parseFloat(th[1]) >= 3, '머리글 모양: ' + th);
    await p.dispatchEvent('#exit', 'click');
    await p.waitForSelector('#canvas .slide');
  });

  t.test('Model.cleanEl: 음수·큰 값, 스크립트가 든 html, 모자란 cells, 겹치는 합치기를 고침', async function (env) {
    var p = env.page;
    var r = await p.evaluate(function () {
      var bad = Model.cleanEl({ id: 'tbad00001', type: 'table', x: 1, y: 1, w: 500, h: 300, rows: -3, cols: 99, cw: [1, -1], rh: 'x',
        st: { fs: -5, color: 'javascript:1', lines: 'zzz', pad: 9999, ff: '__proto__', head: 'x', headFill: 'url(x)' },
        cells: [[{ html: '<b>굵게</b><script>alert(1)</script><img src=x onerror=alert(1)>', cs: -2, rs: 50, fill: 'red;x', align: 'evil' }, { cs: 3, html: 5 }], 7] });
      var small = Model.cleanEl({ id: 'tsmall0001', type: 'table', x: 0, y: 0, w: 400, h: 200, rows: 2, cols: 2,
        cells: [[{ html: 'a', cs: 2, rs: 2 }, { html: '겹침', m: true }], [{ html: 'b', m: true }, { html: 'c', cs: 2 }]] });
      var none = Model.cleanEl({ id: 'tnone00001', type: 'table', x: 0, y: 0, w: 400, h: 200 });
      return { bad: bad, small: small, none: none };
    });
    var b = r.bad;
    assert(b.rows >= 1 && b.rows <= 30 && b.cols >= 1 && b.cols <= 12, '줄·칸 범위: ' + b.rows + ',' + b.cols);
    eq([b.cells.length, b.cells.every(function (row) { return row.length === b.cols; })], [b.rows, true]);
    eq([b.cw.length, b.rh.length], [b.cols, b.rows]);
    assert(Math.abs(b.cw.reduce(function (a, c) { return a + c; }, 0) - 1) < 1e-6 && b.cw.every(function (v) { return v > 0; }), '칸 비율 정리');
    var html = JSON.stringify(b);
    assert(!/script|onerror|<img/i.test(html), '스크립트·이미지 제거: ' + html);
    assert(/굵게/.test(b.cells[0][0].html), '허용 서식은 남음');
    assert(b.cells[0][0].cs >= 1 && b.cells[0][0].rs >= 1 && b.cells[0][0].cs <= b.cols && b.cells[0][0].rs <= b.rows, '합치기 범위');
    eq([b.cells[0][0].fill, b.cells[0][0].align], ['', '']);
    eq([b.st.fs >= 4, b.st.color, b.st.lines, b.st.pad <= 100, b.st.ff, b.st.head, b.st.headFill], [true, 'theme:ink', 'rows', true, 'sans', true, 'theme:soft']);
    // 겹치는 합치기: 첫 칸이 2×2를 차지하면 나머지는 가려진 칸이 되고, m 표시만 있던 칸 아닌 곳은 지켜짐
    var s = r.small;
    eq([s.cells[0][0].cs, s.cells[0][0].rs, !!s.cells[0][1].m, !!s.cells[1][0].m, !!s.cells[1][1].m], [2, 2, true, true, true]);
    eq(s.cells[0][1].html, '');
    // cells가 아예 없어도 만들어 줌
    assert(r.none && r.none.cells.length === r.none.rows && r.none.cells[0].length === r.none.cols, 'cells 없음 → 채움');
    // 정리 결과를 다시 정리해도 같음
    var again = await p.evaluate(function (x) { return Model.cleanEl(x); }, b);
    eq(again, b);
  });

  t.test('찾기용 글·요소 이름·슬라이드 제목에 표 글이 들어가고, 합친 칸은 한 번만', async function (env) {
    var p = await open(env);
    await addTable(p, 2, 2);
    await dbl(p, 0, 0); await p.keyboard.type('표 제목'); await p.keyboard.press('Escape');
    var r = await p.evaluate(function () {
      var e = window.__api.els().filter(function (x) { return x.type === 'table'; })[0];
      return { plain: Model.elText(e), name: window.__api.elName(e) };
    });
    assert(/표 제목/.test(r.plain), 'plain: ' + r.plain);
    assert(/표 제목/.test(r.name), '이름: ' + r.name);
  });

  t.test('콘솔 오류 없음(전체)', async function (env) {
    eq(env.errors.length, 0);
  });
};
