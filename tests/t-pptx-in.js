/* PowerPoint 가져오기 시험: python-pptx로 만든 파일을 읽어 요소·좌표·색을 확인하고,
   앱이 내보낸 파일을 다시 읽는 왕복, 깨진 파일, 목록 화면·편집 화면 가져오기까지 본다 */
'use strict';
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var fx = require('./fx-pptx');

module.exports = function (t, lib) {
  var assert = lib.assert, eq = lib.eq;
  var TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-pptxin-'));
  var SHOTS = process.env.PT_SHOT_DIR || path.join(TMP, 'shots');
  fs.mkdirSync(SHOTS, { recursive: true });
  function have(cmd, args) { try { return cp.spawnSync(cmd, args || ['--version'], { timeout: 20000 }).status === 0; } catch (x) { return false; } }
  var HAS_PY = have('python3') && cp.spawnSync('python3', ['-I', '-c', 'import pptx, PIL'], { timeout: 20000 }).status === 0;
  var HAS_SOFFICE = have('soffice') && have('pdftoppm', ['-v']);
  var FIX = path.join(TMP, 'fx');
  var made = false;
  function fixtures() {
    if (!made) {
      var r = cp.spawnSync('python3', ['-I', path.join(__dirname, 'fx-pptx-in.py'), FIX], { timeout: 120000 });
      if (r.status !== 0) throw new Error('시험 파일 만들기 실패: ' + String(r.stderr).slice(0, 400));
      made = true;
    }
    return FIX;
  }

  // 파일을 화면 안으로 넘겨 읽고, 큰 그림 주소는 줄여서 돌려준다
  async function readFile(page, file) {
    var b64 = fs.readFileSync(file).toString('base64');
    return page.evaluate(async function (b64) {
      var bin = atob(b64), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      var r = await PtPptxIn.read(new File([u], 'x.pptx'), {});
      r.deck.slides.forEach(function (s) { s.els.forEach(function (e) { if (e.src) e.srcLen = e.src.length; }); });
      return r;
    }, b64);
  }
  function near(a, b, tol, msg) { assert(Math.abs(a - b) <= tol, (msg || '') + ': 받은 값 ' + a + ', 기대한 값 ' + b + ' (±' + tol + ')'); }
  function byType(s, ty) { return s.els.filter(function (e) { return e.type === ty; }); }

  t.test('가져오기: 16:9 파일의 장·글·도형·선·그림·표·묶음·차트·숨김·메모', async function (env) {
    if (!HAS_PY) { console.log('        (python-pptx가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    var r = await readFile(p, path.join(fixtures(), 'wide.pptx'));
    var S = r.deck.slides;
    eq(S.length, 7);
    eq(r.deck.theme, 'light');
    // 1장: 제목 자리 표시자(위치는 배치에서, 글자 크기는 기본 88)
    eq(byType(S[0], 'text').length, 2);
    var t1 = byType(S[0], 'text')[0];
    assert(/발표 제목입니다/.test(t1.html), '제목 글');
    eq(t1.s.fs, 88); near(t1.x, 108, 4, '제목 x'); near(t1.w, 1224, 4, '제목 너비');
    // 2장: 글머리 목록 + 하위 단계 + 메모
    var body = byType(S[1], 'text')[1];
    assert(/<ul><li>첫째 항목<\/li><li>둘째 항목<ul><li>/.test(body.html), '중첩 목록: ' + body.html);
    eq(S[1].notes, '메모 첫 줄\n메모 둘째 줄');
    // 3장: 글상자·번호 목록·도형 6종+테마색·선
    var tx = byType(S[2], 'text');
    near(tx[0].x, 100, 4, '글상자 x'); near(tx[0].y, 60, 4, '글상자 y'); near(tx[0].w, 900, 4); near(tx[0].h, 120, 4);
    assert(/<b>굵게 <\/b>/.test(tx[0].html) && /color:\s*(#c02020|rgb\(192, 32, 32\))/i.test(tx[0].html), '굵게·색: ' + tx[0].html);
    eq(tx[0].s.fs, 56);
    assert(/text-align:center/.test(tx[0].html), '가운데 정렬');
    assert(/^<ol>/.test(tx[1].html), '번호 목록');
    var sh = byType(S[2], 'shape');
    var kinds = sh.map(function (e) { return e.kind; });
    eq(kinds.slice(0, 6), ['rect', 'round', 'ellipse', 'triangle', 'arrowR', 'diamond']);
    eq(sh[0].fill, '#1f5fad'); eq(sh[0].stroke, 'none');
    near(sh[0].x, 760, 4); near(sh[0].y, 60, 4); near(sh[0].w, 200, 4); near(sh[0].h, 150, 4);
    eq(sh[1].stroke, '#333333');                       // 선 있는 도형은 윤곽선 반만큼 키워 같은 크기로 보이게
    near(sh[1].x + sh[1].w / 2, 1100, 4); near(sh[1].w, 200 + sh[1].sw, 4);
    assert(sh[6].fill !== 'none' && sh[6].fill !== '#ffffff', '테마색(밝기 조정) 풀이: ' + sh[6].fill);
    var ln = sh[7];
    eq(ln.kind, 'arrowLine'); assert(ln.arrowE && !ln.arrowS, '화살표 머리 끝');
    near(ln.x, 100, 4); near(ln.w, 600, 4); eq(ln.stroke, '#222222');
    var dg = sh[8];
    eq(dg.kind, 'line'); near(Math.abs(dg.rot), 26.6, 1, '비스듬한 선 각도'); near(dg.w, 335.4, 4, '비스듬한 선 길이');
    // 4장: 그림 둘(자른 것), 표(병합), 묶음
    var im = byType(S[3], 'image');
    eq(im.length, 2);
    near(im[0].w, 500, 4); near(im[0].h, 250, 4);
    near(im[1].crop.x, 0.25, 0.01); near(im[1].crop.w, 0.5, 0.01);
    assert(/^data:image\//.test(String(im[0].src).slice(0, 20)) || im[0].srcLen > 100, '그림 데이터');
    var tb = byType(S[3], 'table')[0];
    eq([tb.rows, tb.cols], [3, 3]);
    eq(tb.cells[0][0].cs, 2); assert(tb.cells[0][1].m, '병합된 칸 표시');
    assert(/제목 칸/.test(tb.cells[0][0].html) && /바/.test(tb.cells[2][2].html), '표 글');
    eq(tb.cells[1][0].fill, '#eef1f4');
    near(tb.x, 700, 4); near(tb.w, 900, 4);
    var g = byType(S[3], 'shape');
    eq(g.length, 2); assert(g[0].gid && g[0].gid === g[1].gid, '묶음은 같은 gid');
    near(g[0].w, 200, 4, '묶음 안 크기(2배)'); near(g[1].x, 1200, 4, '묶음 안 위치(2배)');
    // 5장: 차트
    var ch = byType(S[4], 'chart');
    eq(ch.length, 2);
    eq(ch[0].kind, 'bar'); eq(ch[0].cats, ['가', '나', '다']); eq(ch[0].series[1].vals, [30, 20, 80]); eq(ch[0].series[0].name, '계열 1');
    eq(ch[1].kind, 'donut');
    // 6장: 숨김·넘김 효과
    eq(S[5].hidden, true); eq(S[5].tr.t, 'push');
    assert(!S[0].hidden, '다른 장은 숨기지 않음');
    // 7장: 줄바꿈 없는 글상자는 글이 한 줄에 들어갈 만큼 넓힘
    var nw = byType(S[6], 'text')[0];
    assert(nw.w > 400, '줄바꿈 없는 글상자 너비 ' + nw.w);
    // 요약
    eq(r.report.slides, 7); eq(r.report.hiddenSlides, 1);
    assert(r.report.items.some(function (i) { return i.kind === 'chartconv'; }), '차트 바꾼 것 알림');
    // 고정 필드가 모두 정리 함수를 거쳤는지(글꼴 이름이 남지 않음)
    S.forEach(function (s) { byType(s, 'text').forEach(function (e) { assert(!/font-family/.test(e.html), '글꼴 이름이 남음'); }); });
  });

  t.test('가져오기: 4:3 파일은 1920×1080 가운데에 비율 그대로', async function (env) {
    if (!HAS_PY) { console.log('        (python-pptx가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    var r = await readFile(p, path.join(fixtures(), 'four3.pptx'));
    var els = r.deck.slides[0].els;
    var tx = els.filter(function (e) { return e.type === 'text'; })[0];
    // 4:3(10in×7.5in)을 높이 1080에 맞추면 폭 1440, 왼쪽 여백 240, 1in = 144px
    near(tx.x, 240 + 144, 4, '글상자 x'); near(tx.y, 144, 4, '글상자 y'); near(tx.w, 576, 4, '글상자 너비');
    eq(tx.s.fs, 64);                                // 32pt × (1080/540)
    var rc = els.filter(function (e) { return e.type === 'shape'; })[0];
    near(rc.w, 1440 + rc.sw, 6, '전체 크기 상자 너비'); near(rc.h, 1080 + rc.sw, 6);
  });

  t.test('가져오기: 채우기·선을 적지 않은 도형은 도형 스타일의 색을 따름', async function (env) {
    if (!HAS_PY) { console.log('        (python-pptx가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    var r = await readFile(p, path.join(fixtures(), 'plain.pptx'));
    var e = r.deck.slides[0].els[0];
    eq(e.type, 'shape');
    assert(/^#[0-9a-f]{6}$/.test(e.fill) && e.fill !== '#000000', '채우기 풀이: ' + e.fill);
    assert(/^#[0-9a-f]{6}$/.test(e.stroke), '선 풀이: ' + e.stroke);
    assert(/스타일 기본/.test(e.html), '도형 안 글');
  });

  t.test('왕복: 앱에서 내보낸 PowerPoint를 다시 읽으면 장·요소·글·좌표가 같다', async function (env) {
    var p = env.page; await p.waitForSelector('#new');
    var r = await p.evaluate('(async function(){ var d = (' + fx.makeDeck.toString() + ')(); var b = await PtPptx.build(d, {}); var f = new File([b], "rt.pptx");' +
      ' var out = await PtPptxIn.read(f, {}); return { orig: d, back: out.deck, rep: out.report }; })()');
    var A = r.orig.slides, B = r.back.slides;
    eq(B.length, A.length);
    var checked = 0;
    A.forEach(function (sa, i) {
      var sb = B[i];
      // 바닥글·숨긴 요소·영상·차트(그림이 됨)처럼 모양이 바뀌는 것은 빼고, 글·도형·표를 짝지어 본다
      var ta = sa.els.filter(function (e) { return e.type === 'text' && !e.off && /\S/.test(String(e.html).replace(/<[^>]*>/g, '')) && !e.ph; });
      ta.forEach(function (ea) {
        var plain = String(ea.html).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 6);
        var hit = sb.els.filter(function (e) { return e.type === 'text' && String(e.html).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').indexOf(plain) > -1; })[0];
        if (!hit) return;
        near(hit.x, ea.x, 4, i + '장 글 x'); near(hit.y, ea.y, 4, i + '장 글 y'); near(hit.w, ea.w, 4, i + '장 글 너비'); near(hit.h, ea.h, 4, i + '장 글 높이');
        if (ea.s && ea.s.fs && !/font-size/.test(ea.html)) near(hit.s.fs, ea.s.fs, 2, i + '장 글자 크기');
        checked++;
      });
    });
    assert(checked >= 4, '짝지어 본 글 상자 수 ' + checked);
    // 3장 도형 29종: 개수·종류 대부분 같고 좌표도 같다
    var sa = A[2].els.filter(function (e) { return e.type === 'shape'; }), sb = B[2].els.filter(function (e) { return e.type === 'shape'; });
    assert(sb.length >= sa.length - 1, '도형 수 ' + sb.length + ' / ' + sa.length);
    var same = 0;
    sa.forEach(function (ea) {
      var m = sb.filter(function (e) { return e.kind === ea.kind && Math.abs(e.x - ea.x) <= 4 && Math.abs(e.y - ea.y) <= 4 && Math.abs(e.w - ea.w) <= 6; })[0];
      if (m) same++;
    });
    assert(same >= sa.length * 0.8, '같은 종류·자리의 도형 ' + same + ' / ' + sa.length);
    // 표
    var tba = A[3].els.filter(function (e) { return e.type === 'table'; })[0], tbb = B[3].els.filter(function (e) { return e.type === 'table'; })[0];
    assert(tba && tbb, '표가 둘 다 있음');
    eq([tbb.rows, tbb.cols], [tba.rows, tba.cols]);
    near(tbb.x, tba.x, 4); near(tbb.w, tba.w, 4);
    // 숨긴 장·메모
    eq(!!B[5].hidden, !!A[5].hidden); eq(B[1].notes, A[1].notes);
  });

  t.test('오류: 깨진 파일·압축 파일이 아닌 파일·옛 .ppt는 쉬운 말로 알리고 멈추지 않음', async function (env) {
    var p = env.page; await p.waitForSelector('#new');
    var r = await p.evaluate(async function () {
      function run(bytes) { return PtPptxIn.read(new File([bytes], 'x.pptx'), {}).then(function () { return { ok: true }; }, function (e) { return { ok: false, friendly: !!e.friendly, msg: String(e.message) }; }); }
      var out = {};
      out.text = await run(new TextEncoder().encode('이것은 압축 파일이 아닙니다'));
      var ole = new Uint8Array(2000); ole.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
      out.ole = await run(ole);
      var good = await PtZip.make({ 'a.txt': '가나다' });
      var u = new Uint8Array(await good.arrayBuffer()); u = u.slice(0, Math.floor(u.length * 0.6));
      out.cut = await run(u);
      out.noPres = await run(good);                          // 압축은 맞지만 발표 파일이 아님
      out.empty = await run(new Uint8Array(0));
      return out;
    });
    ['text', 'ole', 'cut', 'noPres', 'empty'].forEach(function (k) {
      assert(r[k].ok === false && r[k].friendly, k + ': 쉬운 말 오류여야 함 ' + JSON.stringify(r[k]));
      assert(/[가-힣]/.test(r[k].msg) && !/undefined|Error|\bnull\b/.test(r[k].msg), k + ' 메시지: ' + r[k].msg);
    });
    assert(/암호|옛|\.ppt/.test(r.ole.msg), '옛 형식 안내: ' + r.ole.msg);
  });

  t.test('보안: 압축 폭탄·상위 폴더 참조·바깥 주소·javascript 링크를 따르지 않음', async function (env) {
    var p = env.page; await p.waitForSelector('#new');
    var r = await p.evaluate(async function () {
      var out = {};
      var NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
      var CT = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>';
      var RELS = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>';
      var PRES = '<?xml version="1.0"?><p:presentation ' + NS + '><p:sldMasterIdLst/><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>';
      var PRELS = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>';
      var SL = '<?xml version="1.0"?><p:sld ' + NS + '><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
        '<p:sp><p:nvSpPr><p:cNvPr id="2" name="링크 글"><a:hlinkClick r:id="rId9"/></p:cNvPr><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="3657600" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
        '<p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="ko-KR"><a:hlinkClick r:id="rId9"/></a:rPr><a:t>링크 글자</a:t></a:r></a:p></p:txBody></p:sp>' +
        '<p:pic><p:nvPicPr><p:cNvPr id="3" name="바깥 그림"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>' +
        '<p:pic><p:nvPicPr><p:cNvPr id="4" name="상위 그림"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId8"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>' +
        '</p:spTree></p:cSld></p:sld>';
      var SRELS = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>' +
        '<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://example.invalid/x.png" TargetMode="External"/>' +
        '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../../secret.png"/></Relationships>';
      var reqs = [];
      var of = window.fetch; window.fetch = function (u) { reqs.push(String(u)); return of.apply(this, arguments); };
      var blob = await PtZip.make({ '[Content_Types].xml': CT, '_rels/.rels': RELS, 'ppt/presentation.xml': PRES, 'ppt/_rels/presentation.xml.rels': PRELS, 'ppt/slides/slide1.xml': SL, 'ppt/slides/_rels/slide1.xml.rels': SRELS, 'secret.png': new Uint8Array([1, 2, 3]) });
      var res = await PtPptxIn.read(new File([blob], 'sec.pptx'), {});
      out.els = res.deck.slides[0].els.map(function (e) { return { type: e.type, act: e.act || null, html: e.html || '' }; });
      out.json = JSON.stringify(res.deck);
      out.reqs = reqs; out.items = res.report.items.map(function (i) { return i.kind; });
      // 압축 폭탄: 한 파일이 50 MB를 넘게 풀리면 거절(실제로 큰 데이터를 만들지 않고 선언 크기만 고침도 막힘)
      var big = new Uint8Array(60 * 1024 * 1024);
      var zb = await PtZip.make({ 'ppt/presentation.xml': big });
      out.bomb = await PtPptxIn.read(new File([zb], 'bomb.pptx'), {}).then(function () { return 'ok'; }, function (e) { return e.friendly ? e.message : 'unfriendly ' + e.message; });
      // 파일 개수 제한
      var many = {}; for (var i = 0; i < 5100; i++) many['f/' + i + '.txt'] = 'x';
      var zm = await PtZip.make(many);
      out.many = await PtPptxIn.read(new File([zm], 'many.pptx'), {}).then(function () { return 'ok'; }, function (e) { return e.friendly ? e.message : 'unfriendly ' + e.message; });
      return out;
    });
    var link = r.els[0];
    assert(!link.act || /^https?:/i.test(link.act.href || ''), 'javascript 링크가 남음: ' + JSON.stringify(link.act));
    assert(!/javascript:/i.test(r.json), 'javascript: 문자열이 남음');
    assert(r.json.indexOf('example.invalid') < 0, '바깥 주소가 남음');
    eq(r.reqs.filter(function (u) { return /example\.invalid/.test(u); }).length, 0);
    eq(r.els.filter(function (e) { return e.type === 'image'; }).length, 0);   // 두 그림 모두 따라가지 않음
    assert(r.bomb !== 'ok' && /[가-힣]/.test(r.bomb) && r.bomb.indexOf('unfriendly') < 0, '압축 폭탄 거절: ' + r.bomb);
    assert(r.many !== 'ok' && r.many.indexOf('unfriendly') < 0, '파일 개수 제한: ' + r.many);
  });

  t.test('목록 화면: 파일에서 가져오기로 .pptx를 고르면 요약이 뜨고 발표가 생기며 새로 고쳐도 남고 발표 화면이 열림', async function (env) {
    if (!HAS_PY) { console.log('        (python-pptx가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    var before = await p.locator('.deck-row').count();
    await p.setInputFiles('#imp', path.join(fixtures(), 'wide.pptx'));
    await p.waitForSelector('dialog.pin-report[open]', { timeout: 60000 });
    var title = await p.textContent('dialog.pin-report .pin-title');
    assert(/7장을 가져왔습니다/.test(title), '요약 제목: ' + title);
    var txt = await p.textContent('dialog.pin-report');
    assert(/그대로 옮기지 못한 것|바꿔 가져온 것|옮기지 못/.test(txt), '요약 내용: ' + txt.slice(0, 200));
    assert(await p.locator('dialog.pin-report .pin-list summary').count() >= 1, '펼쳐 볼 항목');
    await p.locator('dialog.pin-report .pin-list summary').first().click();
    assert(/\d+번 장/.test(await p.textContent('dialog.pin-report .pin-list')), '장 번호');
    await p.click('dialog.pin-report button[value=ok]');
    await p.waitForFunction(function () { return !document.querySelector('dialog[open]'); });
    await p.waitForFunction(function (n) { return document.querySelectorAll('.deck-row').length === n + 1; }, before);
    await p.reload();
    await p.waitForSelector('.deck-row');
    eq(await p.locator('.deck-row').count(), before + 1);
    var id = await p.evaluate(async function () { var l = await Store.all(); l.sort(function (a, b) { return b.updatedAt - a.updatedAt; }); return l[0].id; });
    var d = await p.evaluate(function (id) { return Store.get(id); }, id);
    eq(d.slides.length, 7);
    await env.goto('#/present/' + id);
    await p.waitForSelector('.slide');
    assert(await p.locator('.slide').count() >= 1, '발표 화면이 열림');
  });

  t.test('목록 화면: .ppt와 깨진 파일은 안내 창이 뜨고 앱이 멈추지 않음', async function (env) {
    var p = env.page; await p.waitForSelector('#new');
    var before = await p.locator('.deck-row').count();
    var f1 = path.join(TMP, 'old.ppt'); var buf = Buffer.alloc(3000); Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]).copy(buf); fs.writeFileSync(f1, buf);
    await p.setInputFiles('#imp', f1);
    await p.waitForSelector('dialog.pin-err[open]', { timeout: 20000 });
    assert(/\.ppt|옛|암호/.test(await p.textContent('dialog.pin-err')), '안내 글');
    await p.click('dialog.pin-err button[value=ok]');
    var f2 = path.join(TMP, 'bad.pptx'); fs.writeFileSync(f2, 'PK\u0003\u0004 깨진 내용');
    await p.setInputFiles('#imp', f2);
    await p.waitForSelector('dialog.pin-err[open]', { timeout: 20000 });
    await p.click('dialog.pin-err button[value=ok]');
    await p.waitForFunction(function () { return !document.querySelector('dialog[open]'); });
    eq(await p.locator('.deck-row').count(), before);
    await p.click('#new');                                  // 아직 눌리는지
    await p.waitForSelector('dialog input[name=v]');
    await p.keyboard.press('Escape');
  });

  t.test('편집 화면: 삽입 탭 단추로 슬라이드를 뒤에 붙이고, 되돌리기로 없애고, 끌어 놓기로도 붙음', async function (env) {
    if (!HAS_PY) { console.log('        (python-pptx가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    await lib.newDeck(p, '붙이기 시험');
    var n0 = await p.evaluate(function () { return document.querySelectorAll('#thumbs .thumb').length; });
    await p.click('[data-tab=insert], .tab:has-text("삽입")').catch(function () {});
    await p.waitForSelector('[data-c="pptxin-add"]', { state: 'attached' });
    assert(await p.locator('[data-c="pptxin-add"]').isVisible(), '삽입 탭 단추가 보임');
    await p.setInputFiles('#pin-file', path.join(fixtures(), 'wide.pptx'));
    await p.waitForSelector('dialog.pin-report[open]', { timeout: 60000 });
    await p.click('dialog.pin-report button[value=ok]');
    await p.waitForFunction(function () { return !document.querySelector('dialog[open]'); });
    await p.waitForTimeout(600);
    var id = await p.evaluate(function () { return location.hash.split('/')[2].split('?')[0]; });
    var d = await lib.storedDeck(p, id);
    eq(d.slides.length, 1 + 7);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(800);
    d = await lib.storedDeck(p, id);
    eq(d.slides.length, 1);
    // 끌어 놓기
    var b64 = fs.readFileSync(path.join(fixtures(), 'four3.pptx')).toString('base64');
    await p.evaluate(function (b64) {
      var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      var dt = new DataTransfer(); dt.items.add(new File([u], 'drop.pptx'));
      var c = document.querySelector('#canvas');
      c.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      c.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, b64);
    await p.waitForSelector('dialog.pin-report[open]', { timeout: 60000 });
    await p.click('dialog.pin-report button[value=ok]');
    await p.waitForTimeout(800);
    d = await lib.storedDeck(p, id);
    eq(d.slides.length, 2);
  });

  t.test('화면 비교: 원본(LibreOffice)과 가져온 화면을 나란히 저장', async function (env) {
    if (!HAS_PY || !HAS_SOFFICE) { console.log('        (python-pptx 또는 LibreOffice가 없어 건너뜀)'); return; }
    var p = env.page; await p.waitForSelector('#new');
    var files = ['wide', 'four3', 'plain'];
    for (var fi = 0; fi < files.length; fi++) {
      var name = files[fi], src = path.join(fixtures(), name + '.pptx');
      var work = path.join(TMP, 'lo-' + name); fs.mkdirSync(work, { recursive: true });
      var r = cp.spawnSync('soffice', ['--headless', '-env:UserInstallation=file://' + path.join(TMP, 'lo-prof'), '--convert-to', 'pdf', '--outdir', work, src], { timeout: 180000 });
      assert(r.status === 0, 'LibreOffice 변환 실패');
      var pdf = path.join(work, name + '.pdf');
      var res = await p.evaluate(async function (b64) {
        var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        var out = await PtPptxIn.read(new File([u], 'x.pptx'), {});
        out.deck.id = 'cmp-' + Date.now(); out.deck.createdAt = out.deck.updatedAt = Date.now();
        await Store.put(out.deck); return { id: out.deck.id, n: out.deck.slides.length };
      }, fs.readFileSync(src).toString('base64'));
      var pages = Math.min(res.n, name === 'wide' ? 7 : 1);   // 숨긴 6장은 LibreOffice 쪽 PDF에 없음
      for (var pg = 1; pg <= pages; pg++) {
        if (name === 'wide' && pg === 6) continue;
        var pdfPg = (name === 'wide' && pg > 6) ? pg - 1 : pg;
        var orig = path.join(work, 'o' + pg);
        cp.spawnSync('pdftoppm', ['-r', '72', '-f', String(pdfPg), '-l', String(pdfPg), '-png', '-singlefile', pdf, orig], { timeout: 60000 });
        await env.goto('#/edit/' + res.id);
        await p.waitForSelector('#canvas .slide');
        if (pg > 1) { await p.evaluate(function (n) { var th = document.querySelector('#thumbs .thumb[data-i="' + (n - 1) + '"]'); if (th) th.click(); }, pg); await p.waitForTimeout(400); }
        var imp = path.join(work, 'i' + pg + '.png');
        await p.locator('#canvas .slide').first().screenshot({ path: imp });
        // 두 그림을 나란히 한 장으로
        var o64 = fs.readFileSync(orig + '.png').toString('base64'), i64 = fs.readFileSync(imp).toString('base64');
        await p.evaluate(function (a) {
          var h = document.createElement('div'); h.id = 'cmp'; h.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99999;display:flex;gap:8px;padding:8px;align-items:flex-start';
          h.innerHTML = '<div style="flex:1"><div style="font:14px sans-serif">원본(LibreOffice)</div><img style="width:100%;border:1px solid #999" src="data:image/png;base64,' + a.o + '"></div><div style="flex:1"><div style="font:14px sans-serif">가져온 화면</div><img style="width:100%;border:1px solid #999" src="data:image/png;base64,' + a.i + '"></div>';
          document.body.appendChild(h);
        }, { o: o64, i: i64 });
        await p.waitForTimeout(150);
        await p.screenshot({ path: path.join(SHOTS, name + '-' + pg + '.png') });
        await p.evaluate(function () { var h = document.getElementById('cmp'); if (h) h.remove(); });
      }
    }
    assert(fs.readdirSync(SHOTS).length >= 3, '비교 그림이 저장됨');
  });
};
