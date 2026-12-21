/* 인쇄 옵션 시험: 방식마다 인쇄용 화면(print 미디어)을 PDF로 바꿔 쪽 수를 센다 */
'use strict';
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var fx = require('./fx-pptx');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-print-'));
  var HAS_PDFINFO = (function () { try { return cp.spawnSync('pdfinfo', ['-v']).status === 0; } catch (x) { return false; } })();

  // PDF 쪽 수: pdfinfo가 있으면 그것으로, 없으면 파일 안의 /Type /Page를 센다
  function pages(buf, name) {
    var f = path.join(TMP, name + '.pdf'); fs.writeFileSync(f, buf);
    if (process.env.PT_SHOT_DIR) fs.writeFileSync(path.join(process.env.PT_SHOT_DIR, 'print-' + name + '.pdf'), buf);
    if (HAS_PDFINFO) return +/Pages:\s+(\d+)/.exec(String(cp.spawnSync('pdfinfo', [f]).stdout))[1];
    return (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  }
  function size(name) {
    if (!HAS_PDFINFO) return null;
    var m = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(String(cp.spawnSync('pdfinfo', [path.join(TMP, name + '.pdf')]).stdout));
    return m ? [Math.round(+m[1]), Math.round(+m[2])] : null;
  }
  async function setup(env) {
    var p = env.page;
    await lib.newDeck(p, '인쇄 시험');
    await p.evaluate('window.__d = (' + fx.makeDeck.toString() + ')();');   // 6장(1장은 숨김), 메모가 있는 장 1개
    return p;
  }
  async function pdf(p, opts, name) {
    var r = await p.evaluate(function (o) { var b = PtPrint.build(window.__d, o); return { count: b.count, mode: b.options.mode }; }, opts);
    await p.emulateMedia({ media: 'print' });
    var buf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
    await p.emulateMedia({ media: 'screen' });
    await p.evaluate(function () { document.getElementById('print-root').remove(); document.getElementById('print-style').remove(); document.body.classList.remove('printing', 'pr-gray'); });
    return { n: pages(buf, name), build: r };
  }

  t.test('슬라이드만: 보이는 장마다 한 쪽, 숨긴 장 포함 옵션', async function (env) {
    var p = await setup(env);
    var a = await pdf(p, { mode: 'slides' }, 's1');
    eq(a.n, 5);
    eq(a.build.count, 5);
    var b = await pdf(p, { mode: 'slides', hidden: true, num: true }, 's2');
    eq(b.n, 6);
    var sz = size('s1');
    if (sz) { eq(sz, [1152, 648]); }          // 16in×9in = 1152×648pt
  });

  t.test('유인물: 한 쪽에 2·3·4·6장', async function (env) {
    var p = await setup(env);
    eq((await pdf(p, { mode: 'handout', per: 2 }, 'h2')).n, 3);   // 5장 → 3쪽
    eq((await pdf(p, { mode: 'handout', per: 3 }, 'h3')).n, 2);
    eq((await pdf(p, { mode: 'handout', per: 4, num: true }, 'h4')).n, 2);
    var sz4 = size('h4');
    if (sz4) assert(sz4[0] > sz4[1], 'A4 가로: ' + sz4);
    eq((await pdf(p, { mode: 'handout', per: 6 }, 'h6')).n, 1);
    var sz6 = size('h6');
    if (sz6) assert(sz6[0] < sz6[1], 'A4 세로: ' + sz6);
    eq((await pdf(p, { mode: 'handout', per: 6, hidden: true }, 'h6b')).n, 1);
    eq((await pdf(p, { mode: 'handout', per: 2, hidden: true }, 'h2b')).n, 3);
  });

  t.test('발표 메모 쪽과 개요', async function (env) {
    var p = await setup(env);
    eq((await pdf(p, { mode: 'notes', num: true }, 'n1')).n, 5);
    eq((await pdf(p, { mode: 'notes', hidden: true }, 'n2')).n, 6);
    var o = await pdf(p, { mode: 'outline', num: true }, 'o1');
    assert(o.n >= 1 && o.n <= 2, '개요는 글만이라 짧아야 함: ' + o.n);
    // 개요 내용: 장 번호와 제목, 숨긴 장은 빠짐
    var txt = await p.evaluate(function () {
      var b = PtPrint.build(window.__d, { mode: 'outline' }); var t = b.root.textContent; b.cleanup(); return t;
    });
    assert(/1\. 발표 제목/.test(txt) && /첫째 항목 굵게/.test(txt) && !/숨긴 장/.test(txt), '개요 글: ' + txt.slice(0, 200));
    var notesTxt = await p.evaluate(function () { var b = PtPrint.build(window.__d, { mode: 'notes' }); var t = b.root.textContent; b.cleanup(); return t; });
    assert(/발표 메모 첫 줄/.test(notesTxt) && /\(메모 없음\)/.test(notesTxt), '메모 쪽 글');
  });

  t.test('흑백과 쪽 번호: 화면에 표시가 붙는다', async function (env) {
    var p = await setup(env);
    var r = await p.evaluate(function () {
      var b = PtPrint.build(window.__d, { mode: 'handout', per: 4, gray: true, num: true });
      var out = { gray: document.body.classList.contains('pr-gray'), printing: document.body.classList.contains('printing'), pn: b.root.querySelectorAll('.pr-pn').length, last: (b.root.querySelector('.pr-pn:last-of-type') || {}).textContent };
      b.cleanup();
      out.after = [document.body.classList.contains('printing'), !!document.getElementById('print-root'), !!document.getElementById('print-style')];
      return out;
    });
    eq(r.gray, true); eq(r.printing, true); eq(r.pn, 2);
    eq(r.after, [false, false, false]);
    await p.emulateMedia({ media: 'print' });
    await p.evaluate(function () { PtPrint.build(window.__d, { mode: 'slides', gray: true }); });
    var f = await p.evaluate(function () { return getComputedStyle(document.getElementById('print-root')).filter; });
    assert(/grayscale/.test(f), '흑백 필터: ' + f);
    await p.emulateMedia({ media: 'screen' });
  });

  t.test('고르기 창: 4가지 방식, 더하기 옵션, 고른 값 기억, 인쇄 호출', async function (env) {
    var p = env.page;
    await lib.newDeck(p, '인쇄 창 시험');
    await p.evaluate(function () { window.__printed = 0; window.print = function () { window.__printed++; }; });
    await p.click('#exp');
    await p.waitForSelector('.menu');
    await p.waitForTimeout(100);
    await p.click('.menu button:has-text("PDF로 저장")');
    await p.waitForSelector('dialog[open] input[name=mode]');
    eq(await p.locator('dialog[open] input[name=mode]').count(), 4);
    eq(await p.locator('dialog[open] input[type=checkbox]').count(), 3);
    eq(await p.isChecked('input[name=mode][value=slides]'), true);       // 처음에는 지금과 같은 방식
    await p.check('input[name=mode][value=handout]');
    await p.selectOption('select[name=per]', '3');
    await p.check('input[name=num]');
    assert(/A4 세로/.test(await p.textContent('#pr-hint')), '쪽 방향 안내');
    await p.click('dialog[open] button[value=ok]');
    await p.waitForSelector('#print-root', { state: 'attached' });
    eq(await p.evaluate(function () { return document.getElementById('print-root').className; }), 'pr-mode-handout');
    eq(await p.locator('#print-root .pr-page').count(), 1);
    await p.waitForFunction(function () { return window.__printed === 1; });
    eq(JSON.parse(await p.evaluate(function () { return localStorage.getItem('pt-print-opt'); })), { mode: 'handout', per: 3, hidden: false, num: true, gray: false });
    await p.waitForFunction(function () { return !document.getElementById('print-root'); }, null, { timeout: 5000 });   // 끝나면 걷힘
    // 다시 열면 지난번 고른 값이 켜져 있다
    await p.click('#exp'); await p.waitForSelector('.menu'); await p.waitForTimeout(100);
    await p.click('.menu button:has-text("PDF로 저장")');
    await p.waitForSelector('dialog[open] input[name=mode]');
    eq(await p.isChecked('input[name=mode][value=handout]'), true);
    eq(await p.inputValue('select[name=per]'), '3');
    await p.keyboard.press('Escape');
    eq(await p.locator('dialog[open]').count(), 0);
    eq(await p.evaluate(function () { return window.__printed; }), 1);   // 취소하면 인쇄하지 않음
  });

  t.test('기본 방식(슬라이드만)은 예전과 같은 쪽 모양', async function (env) {
    var p = await setup(env);
    var r = await p.evaluate(function () {
      var b = PtPrint.build(window.__d, { mode: 'slides' });
      var o = { pages: b.root.querySelectorAll('.print-page').length, slides: b.root.querySelectorAll('.print-page > .slide').length, style: document.getElementById('print-style').textContent };
      b.cleanup(); return o;
    });
    eq(r.pages, 5); eq(r.slides, 5);
    assert(/size:16in 9in/.test(r.style), '쪽 크기');
  });
};
