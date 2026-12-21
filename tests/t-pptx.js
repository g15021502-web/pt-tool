/* PowerPoint 파일 내보내기 시험: 내려받은 .pptx를 python3(zipfile·python-pptx)과 LibreOffice로 열어 본다 */
'use strict';
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var fx = require('./fx-pptx');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-pptx-'));
  var SHOTS = process.env.PT_SHOT_DIR || TMP;
  var CHECK = path.join(__dirname, 'check_pptx.py');

  function have(cmd, args) { try { return cp.spawnSync(cmd, args || ['--version'], { timeout: 20000 }).status === 0; } catch (x) { return false; } }
  var HAS_PY = have('python3');
  var HAS_SOFFICE = have('soffice');

  // 시험용 발표를 기기 저장소에 넣고 편집 화면을 연다
  async function openFixture(env, patch) {
    var p = env.page;
    var id = await p.evaluate('(async function(){ var d = (' + fx.makeDeck.toString() + ')(); ' + (patch || '') + ' d.createdAt = d.updatedAt = Date.now(); await Store.put(d); return d.id; })()');
    await env.goto('#/edit/' + id);
    await p.waitForSelector('#canvas .slide');
    return id;
  }
  async function download(env) {
    var p = env.page;
    await p.click('#exp');
    await p.waitForSelector('.menu');
    await p.waitForTimeout(100);
    await p.click('.menu button:has-text("PowerPoint")');
    await p.waitForSelector('dialog[open] #pptx-go');
    return p;
  }
  function check(file) {
    var r = cp.spawnSync('python3', ['-I', CHECK, file], { timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error('검사기 실패: ' + String(r.stderr).slice(0, 400));
    return JSON.parse(String(r.stdout));
  }
  async function buildB64(page, js) {
    return page.evaluate('(async function(){ var d = (' + fx.makeDeck.toString() + ')(); ' + (js || '') + ' var b = await PtPptx.build(d, window.__o || {}); var ab = new Uint8Array(await b.arrayBuffer()); var s = ""; for (var i = 0; i < ab.length; i += 8192) s += String.fromCharCode.apply(null, ab.subarray(i, i + 8192)); return { b64: btoa(s), warn: b.ptWarnings }; })()');
  }

  t.test('PtZip: 쓰기와 읽기 왕복, 한글 이름·글', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await p.evaluate(async function () {
      var big = ''; for (var i = 0; i < 400; i++) big += '가나다라 ' + i + '\n';
      var bin = new Uint8Array(3000); for (var k = 0; k < bin.length; k++) bin[k] = (k * 7 + 3) & 255;
      var blob = await PtZip.make({ '한글 이름/글.txt': '안녕하세요 시험입니다', 'big.txt': big, 'bin.dat': bin, 'empty.txt': '' });
      var files = await PtZip.read(blob);
      var dec = new TextDecoder();
      var buf = new Uint8Array(await blob.arrayBuffer()), s = ''; for (var j = 0; j < buf.length; j += 8192) s += String.fromCharCode.apply(null, buf.subarray(j, j + 8192));
      return { names: Object.keys(files), t1: dec.decode(files['한글 이름/글.txt']), big: dec.decode(files['big.txt']) === big, bin: Array.prototype.every.call(files['bin.dat'], function (v, i) { return v === bin[i]; }) && files['bin.dat'].length === 3000,
        empty: files['empty.txt'].length, small: blob.size < big.length, b64: btoa(s), crc: PtZip.crc32(new TextEncoder().encode('123456789')) };
    });
    eq(r.names, ['한글 이름/글.txt', 'big.txt', 'bin.dat', 'empty.txt']);
    eq(r.t1, '안녕하세요 시험입니다');
    assert(r.big && r.bin, '글·바이트가 같아야 함');
    eq(r.empty, 0);
    eq(r.crc, 0xCBF43926);   // CRC32("123456789") 표준 값
    assert(r.small, '압축되어 원래 글보다 작아야 함');
    if (HAS_PY) {
      var f = path.join(TMP, 'zip.zip'); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
      var o = cp.spawnSync('python3', ['-I', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(z.read("한글 이름/글.txt").decode("utf-8"));print(len(z.namelist()))', f], { encoding: 'utf8' });
      eq(o.stdout.trim().split('\n'), ['안녕하세요 시험입니다', '4']);
    }
  });

  t.test('내보내기 창: 안내와 진행, 내려받은 파일 이름이 발표 제목', async function (env) {
    var p = env.page;
    await openFixture(env);
    await download(env);
    var info = await p.locator('dialog[open] #pptx-info p').allTextContents();
    eq(info.length, 3);
    assert(/고칠 수 있는 개체/.test(info[0]) && /차트는 그림/.test(info[1]) && /글꼴/.test(info[2]), '안내 세 줄');
    assert(await p.locator('#pptx-anim').count() === 1 && !(await p.isChecked('#pptx-anim')), '나타나기 효과는 기본으로 끔');
    // 내려받기 이름은 눌리는 링크의 download 값으로 확인한다(헤드리스 브라우저는 한글 이름을 'download'로 줄이기도 함)
    await p.evaluate(function () { var o = HTMLAnchorElement.prototype.click; window.__dlName = ''; HTMLAnchorElement.prototype.click = function () { window.__dlName = this.download; return o.call(this); }; });
    var dl = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pptx-go')]);
    eq(await p.evaluate('window.__dlName'), '시험 발표 제목.pptx');
    var file = path.join(TMP, 'dl.pptx');
    await dl[0].saveAs(file);
    assert(fs.statSync(file).size > 10000, '파일 크기');
    await p.waitForFunction(function () { return !document.querySelector('dialog[open]'); });
    eq(await p.locator('.toast.show').count(), 1);
  });

  t.test('내보낸 파일: ZIP·XML·관계·내용 형식, python-pptx로 열어 장·도형·표·그림·메모 확인', async function (env) {
    if (!HAS_PY) { console.log('        (python3가 없어 건너뜀)'); return; }
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await buildB64(p, '');
    var file = path.join(TMP, 'a.pptx'); fs.writeFileSync(file, Buffer.from(r.b64, 'base64'));
    var c = check(file);
    assert(c.ok, '구조 문제: ' + c.problems.join(' / '));
    assert(c.names.indexOf('ppt/notesSlides/notesSlide2.xml') > -1, '메모 쪽');
    assert(c.xml.media.length >= 2, '그림 파일(같은 그림은 한 번만 담김)');
    assert(c.xml.timing === false, '기본으로는 나타나기 효과를 넣지 않음');
    assert(r.warn.some(function (w) { return /차트/.test(w); }) && r.warn.some(function (w) { return /영상/.test(w); }), '바뀐 점 목록');
    if (!c.pptx) { console.log('        (python-pptx가 없어 그 항목은 건너뜀)'); return; }
    eq(c.size, [12192000, 6858000]);
    eq(c.slides.length, 6);
    var s = c.slides;
    eq(s[0].shapes, 4);                                   // 첫 장은 바닥글 제외
    assert(/발표 제목/.test(s[0].text) && /부제목입니다/.test(s[0].text), '1장 글');
    eq(s[1].shapes, 6);                                   // 글 3 + 바닥글 3
    assert(/첫째 항목 굵게/.test(s[1].text) && /하위 항목 하나/.test(s[1].text) && /H2O x2/.test(s[1].text), '2장 글(목록·첨자): ' + s[1].text);
    assert(/바닥글/.test(s[1].text) && /2026\. 12\. 21\./.test(s[1].text), '바닥글');
    eq(s[1].notes, '발표 메모 첫 줄\n두 번째 줄');
    eq(s[2].shapes, 32);                                  // 도형 29종 + 바닥글 3
    eq(s[3].pics, 4);                                     // 그림 3 + 차트 그림 1
    eq(s[3].tables, 1);
    eq(s[3].tablecells[0][0], '제목 칸');
    eq(s[3].tablecells[1][1], '나');
    eq(s[3].merge.length, 2);                             // 가로 합침 1, 세로 합침 1
    eq(s[4].groups, 1);
    eq(s[4].shapes, 4);                                   // 묶음, 숨긴 요소, 영상 상자, 글 (바닥글 없음)
    assert(/hidden="1"/.test(c.slideXml['ppt/slides/slide5.xml']), '숨긴 요소는 hidden');
    assert(/영상/.test(s[4].text) && /youtube/.test(s[4].text), '영상 상자 글');
    eq(s[5].show, '0');                                   // 숨긴 장
    assert(s.slice(0, 5).every(function (x) { return x.show === null; }), '다른 장은 숨기지 않음');
    var x5 = c.slideXml['ppt/slides/slide5.xml'];
    assert(/<p:transition spd="fast"><p:fade\/>/.test(x5), '넘김 효과');
    assert(/AA3300/.test(x5), '바꾼 강조색(deck.colors)이 도형 색에 반영');
    assert(/<p:transition spd="med"><p:push/.test(c.slideXml['ppt/slides/slide2.xml']), '밀어내기');
    assert(/<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="EEF1F4"><\/a:srgbClr><\/a:solidFill>/.test(c.slideXml['ppt/slides/slide5.xml']), '장 배경색');
    var x3 = c.slideXml['ppt/slides/slide3.xml'];
    ['roundRect', 'ellipse', 'triangle', 'rtTriangle', 'diamond', 'hexagon', 'rightArrow', 'leftArrow', 'upArrow', 'downArrow', 'leftRightArrow', 'chevron', 'star5', 'wedgeRoundRectCallout',
      'pentagon', 'octagon', 'plus', 'parallelogram', 'trapezoid', 'donut', 'can', 'leftBracket', 'rightBracket', 'bentConnector3'].forEach(function (k) {
      assert(x3.indexOf('prst="' + k + '"') > -1, '도형 ' + k);
    });
    assert(/<a:custDash><a:ds d="600000"/.test(x3) && /<a:custDash><a:ds d="300000"/.test(x3), '선 모양(점선·긴 점선)');
    assert(/<a:tailEnd type="triangle"/.test(x3), '화살표 머리');
    var x4 = c.slideXml['ppt/slides/slide4.xml'];
    assert(/<a:srcRect l="25000" t="0" r="25000" b="0"\/>/.test(x4), '그림 자르기(crop)');
    assert(/flipH="1"/.test(x4), '좌우 뒤집기');
    assert(/<a:lum bright=/.test(x4), '밝기·대비');
    assert(/<a:gridSpan|gridSpan="2"/.test(x4) && /rowSpan="2"/.test(x4) && /hMerge="1"/.test(x4) && /vMerge="1"/.test(x4), '표 병합');
  });

  t.test('나타나기 효과 넣기(선택): p:timing이 들어가고 python-pptx·LibreOffice가 연다', async function (env) {
    if (!HAS_PY) return;
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await buildB64(p, 'window.__o = { anim: true };');
    var file = path.join(TMP, 'anim.pptx'); fs.writeFileSync(file, Buffer.from(r.b64, 'base64'));
    var c = check(file);
    assert(c.ok, '구조 문제: ' + c.problems.join(' / '));
    assert(c.xml.timing, 'p:timing');
    var x5 = c.slideXml['ppt/slides/slide5.xml'];
    assert(/presetID="10" presetClass="entr"/.test(x5) && /clickEffect/.test(x5) && /<p:bldP /.test(x5), '클릭 나타나기');
    if (HAS_SOFFICE) {
      var o = cp.spawnSync('soffice', ['--headless', '-env:UserInstallation=file://' + path.join(TMP, 'lo-anim'), '--convert-to', 'pdf', '--outdir', TMP, file], { timeout: 180000 });
      assert(o.status === 0 && fs.existsSync(path.join(TMP, 'anim.pdf')), 'LibreOffice 변환');
    }
  });

  t.test('공통 요소(deck.master)는 noMaster가 아닌 장마다 들어간다', async function (env) {
    if (!HAS_PY) return;
    var p = env.page;
    await p.waitForSelector('#new');
    var js = 'var me = Model.shapeEl("rect", 10, 10, 100, 40, {}); me.name = "마스터 상자"; d.master = { els: [me] }; d.slides[1].noMaster = true;';
    var r = await buildB64(p, js);
    var file = path.join(TMP, 'm.pptx'); fs.writeFileSync(file, Buffer.from(r.b64, 'base64'));
    var c = check(file);
    assert(c.ok, c.problems.join(' / '));
    var n = 0;
    Object.keys(c.slideXml).forEach(function (k) { if (c.slideXml[k].indexOf('마스터 상자') > -1) n++; });
    eq(n, 5);                                            // 6장 중 noMaster 한 장 빼고
    assert(c.slideXml['ppt/slides/slide2.xml'].indexOf('마스터 상자') < 0, 'noMaster 장');
  });

  t.test('진행 표시와 오류 처리: 장마다 알리고, 읽을 수 없는 그림은 빼고 만든다', async function (env) {
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await p.evaluate(async function () {
      var d = { title: 'x', theme: 'light', slides: [Model.newSlide(Model.layout('titleOnly', { title: '가' })), Model.newSlide([Model.imageEl('data:image/png;base64,AAAA', 0, 0, 100, 100, {})]), Model.newSlide([])] };
      var calls = [];
      var b = await PtPptx.build(d, { onProgress: function (i, n, txt) { calls.push([i, n, txt]); } });
      var files = await PtZip.read(b);
      return { calls: calls, warn: b.ptWarnings, n: Object.keys(files).filter(function (k) { return /^ppt\/slides\/slide\d+\.xml$/.test(k); }).length };
    });
    eq(r.n, 3);
    eq(r.calls.length, 4);
    eq(r.calls[3][2], '파일로 묶는 중');
    assert(r.warn.some(function (w) { return /읽을 수 없는 그림/.test(w); }), '그림 경고');
  });

  t.test('LibreOffice로 PDF 변환: 쪽 수가 보이는 장 수와 같고, 앱 화면과 크게 다르지 않다', async function (env) {
    if (!HAS_PY || !HAS_SOFFICE || !have('pdftoppm', ['-v'])) { console.log('        (python3·soffice·pdftoppm 중 없는 것이 있어 건너뜀)'); return; }
    var p = env.page;
    await p.waitForSelector('#new');
    var r = await buildB64(p, '');
    var file = path.join(TMP, 'lo.pptx'); fs.writeFileSync(file, Buffer.from(r.b64, 'base64'));
    var o = cp.spawnSync('soffice', ['--headless', '-env:UserInstallation=file://' + path.join(TMP, 'lo-prof'), '--convert-to', 'pdf', '--outdir', TMP, file], { timeout: 180000 });
    assert(o.status === 0 && fs.existsSync(path.join(TMP, 'lo.pdf')), 'LibreOffice 변환 실패');
    var info = String(cp.spawnSync('pdfinfo', [path.join(TMP, 'lo.pdf')]).stdout);
    eq(+/Pages:\s+(\d+)/.exec(info)[1], 5);              // 6장 중 숨긴 장은 PDF에 나오지 않는다
    // 장마다 앱 화면과 LibreOffice 그림을 나란히 저장하고, 평균 차이가 크지 않은지 본다
    await p.setViewportSize({ width: 1920, height: 1080 });
    var pairs = [];
    for (var i = 0; i < 5; i++) {
      await p.evaluate('(function(i){ var d = (' + fx.makeDeck.toString() + ')(); var old = document.getElementById("shot"); if (old) old.remove(); var box = document.createElement("div"); box.id = "shot"; box.style.cssText = "position:fixed;left:0;top:0;width:1920px;height:1080px;z-index:99999;background:#fff"; box.innerHTML = Render.slideHTML(d.slides[i], d.theme, { deck: d, index: i }); document.body.appendChild(box); })(' + i + ')');
      await p.waitForTimeout(200);
      var app = path.join(SHOTS, 'app-' + (i + 1) + '.png');
      await p.screenshot({ path: app });
      cp.spawnSync('pdftoppm', ['-r', '72', '-f', String(i + 1), '-l', String(i + 1), '-png', '-singlefile', path.join(TMP, 'lo.pdf'), path.join(SHOTS, 'lo-' + (i + 1))]);
      pairs.push([app, path.join(SHOTS, 'lo-' + (i + 1) + '.png')]);
    }
    var py = 'import sys\nfrom PIL import Image, ImageChops, ImageStat\nres=[]\nfor a,b in zip(sys.argv[1::2], sys.argv[2::2]):\n  x=Image.open(a).convert("L").resize((192,108));y=Image.open(b).convert("L").resize((192,108))\n  res.append(round(ImageStat.Stat(ImageChops.difference(x,y)).mean[0],1))\nprint(res)\n';
    var args = ['-I', '-c', py]; pairs.forEach(function (q) { args.push(q[0], q[1]); });
    var d = cp.spawnSync('python3', args, { encoding: 'utf8' });
    if (d.status === 0) {
      var diffs = JSON.parse(d.stdout.trim());
      diffs.forEach(function (v, k) { assert(v < 22, (k + 1) + '번째 장이 앱 화면과 너무 다름(평균 차이 ' + v + ')'); });
    } else console.log('        (PIL이 없어 그림 비교는 건너뜀)');
  });
};
