/* HTML 발표를 앱 상자(글·도형·그림·표)로 바꾸기 */
'use strict';

var RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';

// 업무 내용을 넣지 않은 시험용 발표
var FIXTURE = [
  '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>바꿀 자료</title><style>',
  'html,body{margin:0;height:100%;overflow:hidden}*{box-sizing:border-box}h2,p,ul{margin:0}',
  ':root{--ink:#102030;--pedal:#cbd5e1}',
  '.stage{position:fixed;left:0;top:0;width:1920px;height:1080px;background:#f8fafc;color:var(--ink)}',
  '.slide{position:absolute;inset:0;opacity:0;visibility:hidden}.slide.on{opacity:1;visibility:visible}',
  '.slide [data-show]:not(.is-on),.slide [data-from]:not(.is-on){visibility:hidden}.note{display:none}',
  'h2{position:absolute;left:100px;top:80px;width:1700px;font-size:64px;line-height:1.25}',
  '.body{position:absolute;left:100px;top:300px;width:800px;font-size:44px;line-height:1.5}',
  '.body b{color:#c2410c}',
  '.box{position:absolute;left:1000px;top:300px;width:400px;height:200px;background:#0369a1;border-radius:16px}',
  '.rule{position:absolute;left:100px;top:900px;width:1720px;border-top:4px solid #64748b}',
  'svg.art{position:absolute;left:1000px;top:560px;width:300px;height:300px}',
  '.pedal{fill:var(--pedal)}.hot{--pedal:#ff0000}',
  'table{position:absolute;left:100px;top:600px;width:800px;border-collapse:collapse;font-size:32px}td,th{border:2px solid #64748b;padding:12px;text-align:left}',
  '</style></head><body><div class="stage">',
  '<svg width="0" height="0" style="position:absolute"><defs><symbol id="fig" viewBox="0 0 100 100"><rect class="pedal" width="50" height="100"/><image href="' + RED + '" x="50" width="50" height="100" preserveAspectRatio="none"/></symbol></defs></svg>',
  '<section class="slide" id="s1"><h2>바꿀 제목</h2><div class="body"><p>첫 줄 <b>굵게</b> 끝</p><ul><li>하나</li><li>둘</li></ul></div>',
  '<div class="box"></div><div class="rule"></div><svg class="art" viewBox="0 0 100 100"><use class="hot" href="#fig" width="100" height="100"/></svg>',
  '<aside class="note"><ul><li>메모 첫째<ul><li>아래 메모</li></ul></li></ul></aside></section>',
  '<section class="slide" id="s2" data-steps="3"><h2>단계 장</h2>',
  '<p data-show="1" style="position:absolute;left:100px;top:300px;font-size:44px">처음만</p>',
  '<p data-from="2" style="position:absolute;left:100px;top:400px;font-size:44px">둘째부터</p>',
  '<p data-show="2" style="position:absolute;left:100px;top:500px;font-size:44px">둘째만</p>',
  '<p style="position:absolute;left:100px;top:200px;font-size:44px">늘 보임</p></section>',
  '<section class="slide" id="s3"><h2>표 장</h2><table><thead><tr><th>항목</th><th>값</th></tr></thead><tbody><tr><td>가</td><td>1</td></tr><tr><td colspan="2">합친 칸</td></tr></tbody></table></section>',
  '</div></body></html>'
].join('');

module.exports = function (t, lib) {
  async function convert(env, html) {
    var p = env.page;
    await p.waitForSelector('#new');
    await p.evaluate(async function () {
      var all = await Store.all();
      for (var i = 0; i < all.length; i++) await Store.remove(all[i].id);
      localStorage.setItem('pt-seeded', '1');
    });
    await p.reload();
    await p.waitForSelector('#new');
    await p.setInputFiles('#imp', { name: '바꿀자료.html', mimeType: 'text/html', buffer: Buffer.from(html || FIXTURE, 'utf8') });
    await p.click('.deck-row a.deck-title');
    await p.waitForSelector('#hx-frame');
    await p.frameLocator('#hx-frame').locator('[data-pt-cur]').waitFor();
    await p.click('#hx-convert');
    await p.click('dialog button[value=ok]');
    await p.waitForSelector('#canvas .slide', { timeout: 60000 });
    await p.waitForTimeout(900);
    return lib.storedDeck(p);
  }
  function plain(e) { return (e.html || '').replace(/<[^>]+>/g, ''); }
  function textWith(slide, s) { return slide.els.filter(function (e) { return e.type === 'text' && plain(e).indexOf(s) > -1; })[0]; }
  function near(a, b, tol) { return Math.abs(a - b) <= (tol || 12); }

  t.test('새 발표가 생기고 원본 HTML 발표는 남는다', async function (env) {
    var d = await convert(env);
    lib.assert(!d.html, '보통 발표여야 함');
    lib.assert(d.title.indexOf('바꿀 자료') === 0);
    lib.eq(d.slides.length, 3);
    var all = await env.page.evaluate(function () { return Store.all(); });
    lib.eq(all.length, 2);
    lib.assert(all.some(function (x) { return x.html && x.html.src === x.html.src; }), '원본이 남아 있음');
  });

  t.test('글 상자: 자리, 크기, 굵게·색, 목록이 옮겨진다', async function (env) {
    var d = await convert(env), s = d.slides[0];
    var h = textWith(s, '바꿀 제목');
    lib.assert(h && near(h.x, 100) && near(h.y, 80) && h.s.fs === 64 && h.s.fw === 700, '제목: ' + JSON.stringify(h));
    lib.eq(h.s.color, '#102030');
    var body = textWith(s, '첫 줄');
    lib.assert(body && near(body.x, 100) && near(body.y, 300), '본문 자리: ' + JSON.stringify(body));
    lib.assert(/<span style="[^"]*(194, 65, 12|#c2410c)[^"]*">/i.test(body.html) && body.html.indexOf('굵게') > -1, '강조 색: ' + body.html);
    var list = textWith(s, '하나');
    lib.assert(list && /<li>/.test(list.html) && list.html.indexOf('둘') > -1, '목록: ' + (list && list.html));
    lib.eq(s.bg, '#f8fafc');
  });

  t.test('상자와 선은 도형, 그린 그림은 그림 한 장, 메모는 발표 메모', async function (env) {
    var d = await convert(env), s = d.slides[0];
    var box = s.els.filter(function (e) { return e.type === 'shape' && e.fill === '#0369a1'; })[0];
    lib.assert(box && near(box.x, 1000, 2) && near(box.w, 400, 2) && near(box.h, 200, 2) && box.kind === 'round', '상자: ' + JSON.stringify(box));
    lib.assert(s.els.some(function (e) { return e.type === 'shape' && e.fill === '#64748b' && near(e.y, 900, 2) && near(e.h, 4, 1); }), '선');
    var img = s.els.filter(function (e) { return e.type === 'image'; });
    lib.eq(img.length, 1);
    lib.assert(img[0].src.indexOf('data:image/png') === 0 && near(img[0].x, 1000, 2) && near(img[0].w, 300, 2));
    // 함께 쓰는 그림과 그 안의 색 변수까지 구워졌는지 점의 색으로 확인
    var px = await env.page.evaluate(function (src) {
      return new Promise(function (ok) {
        var im = new Image();
        im.onload = function () {
          var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          var x = c.getContext('2d'); x.drawImage(im, 0, 0);
          ok([x.getImageData(im.width * 0.25, im.height / 2, 1, 1).data, x.getImageData(im.width * 0.75, im.height / 2, 1, 1).data].map(function (a) { return Array.prototype.slice.call(a); }));
        };
        im.src = src;
      });
    }, img[0].src);
    lib.eq(px[0], [255, 0, 0, 255], '색 변수');
    lib.assert(px[1][3] === 255 && px[1][0] > 200, '그림 속 그림: ' + px[1]);
    lib.eq(s.notes, '메모 첫째\n- 아래 메모');
  });

  t.test('단계가 있는 장은 한 장에 누를 때 나타나고 사라지기로 옮긴다', async function (env) {
    var d = await convert(env), s = d.slides[1];
    var a = textWith(s, '처음만'), b = textWith(s, '둘째부터'), c = textWith(s, '둘째만'), e = textWith(s, '늘 보임');
    lib.assert(!a.anim && a.exit && a.exit.step === 1, '처음만: ' + JSON.stringify([a.anim, a.exit]));
    lib.assert(b.anim && b.anim.step === 1 && !b.exit, '둘째부터: ' + JSON.stringify([b.anim, b.exit]));
    lib.assert(c.anim && c.anim.step === 1 && c.exit && c.exit.step === 2, '둘째만: ' + JSON.stringify([c.anim, c.exit]));
    lib.assert(!e.anim && !e.exit, '늘 보임');
    lib.eq(s.els.filter(function (x) { return x.type === 'text'; }).length, 5);
  });

  t.test('표는 표 상자가 되고 합친 칸이 남는다', async function (env) {
    var d = await convert(env), tb = d.slides[2].els.filter(function (e) { return e.type === 'table'; })[0];
    lib.assert(tb, '표가 있어야 함');
    lib.eq([tb.rows, tb.cols], [3, 2]);
    lib.eq(tb.cells[2][0].cs, 2);
    lib.assert(tb.cells[0][0].html.indexOf('항목') > -1 && tb.cells[1][1].html.indexOf('1') > -1);
    lib.assert(near(tb.x, 100, 3) && near(tb.w, 800, 3) && near(tb.y, 600, 3), JSON.stringify([tb.x, tb.y, tb.w]));
  });

  /* ---------- 실제 자료에서 나온 것 ---------- */
  function page(body, css) {
    return '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>바꿀 자료</title><style>html,body{margin:0}*{box-sizing:border-box}h2,p{margin:0}' +
      '.slide{position:relative;width:1920px;height:1080px;background:#fff;font-size:40px;line-height:1.5;color:#111111}.a{position:absolute}' + (css || '') +
      '</style></head><body><section class="slide">' + body + '</section></body></html>';
  }
  var DOT = '<svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="12" fill="#c2410c"/></svg>';
  function texts(d) { return d.slides[0].els.filter(function (e) { return e.type === 'text'; }); }
  function overlap(a, b) { return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 20 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 20; }

  t.test('줄 나눔은 원본에서 보이던 자리를 지킨다', async function (env) {
    var d = await convert(env, page('<h2 class="a" style="left:100px;top:100px;width:700px;font-size:56px;text-wrap:balance">보관함을 열어 구성품과 로프 길이를 확인합니다</h2>' +
      '<p class="a" style="left:100px;top:500px;width:500px">창 크기와 앞에 <b>쌓인 물건</b> 위치 표지를 봅니다</p>'));
    var all = texts(d);
    lib.eq(all.length, 2);
    var lines = await env.page.evaluate(function () {
      var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:1920px;height:1080px'; document.body.appendChild(f);
      var doc = f.contentDocument;
      doc.write('<style>*{margin:0;box-sizing:border-box}h2{width:700px;font:700 56px/1.5 "Pretendard Variable";text-wrap:balance}</style><h2>보관함을 열어 구성품과 로프 길이를 확인합니다</h2>');
      var n = Math.round(doc.querySelector('h2').getBoundingClientRect().height / 84);
      f.remove(); return n;
    });
    lib.eq(all[0].html.split('<br>').length, lines, '제목 줄 수: ' + all[0].html);
    lib.assert(all[1].html.split('<br>').length > 1 && /<span|<b/.test(all[1].html), '본문: ' + all[1].html);
  });

  t.test('문장 안 낱말 사이에 둔 간격이 붙지 않는다', async function (env) {
    var d = await convert(env, page('<p class="a" style="left:100px;top:100px;width:1500px"><b style="margin-right:24px">설치</b>성인 3명</p>'));
    var t0 = texts(d)[0];
    lib.assert(/설치<\/(b|span)>(\u00a0|&nbsp;)+성인/.test(t0.html), t0.html);
  });

  t.test('크기가 다른 글이 한 줄에 있으면 큰 글자 자리에 맞춘다', async function (env) {
    var d = await convert(env, page('<p class="a" style="left:100px;top:300px;width:1500px;font-size:120px;font-weight:700;line-height:1.2"><span style="font-size:40px">이름</span> 큰 글자</p>'));
    var t0 = texts(d)[0];
    lib.assert(near(t0.y, 300, 6) && near(t0.h, 144, 6), JSON.stringify([t0.y, t0.h, t0.s.fs]));
  });

  t.test('문장 가운데 작은 그림이 있어도 글이 겹치지 않는다', async function (env) {
    var d = await convert(env, page('<p class="a" style="left:100px;top:100px;width:620px">점검표에서 번호 옆에 ' + DOT + ' 표시가 있는 항목은 두 점검에서 모두 봅니다</p>'));
    var all = texts(d);
    lib.assert(all.length >= 2, '줄마다 나눔');
    all.forEach(function (a, i) { all.slice(i + 1).forEach(function (b) { lib.assert(!overlap(a, b), '겹침: ' + plain(a) + ' / ' + plain(b)); }); });
    lib.eq(all.map(plain).join('').replace(/\s/g, ''), '점검표에서번호옆에표시가있는항목은두점검에서모두봅니다');
    lib.eq(d.slides[0].els.filter(function (e) { return e.type === 'image'; }).length, 1);
  });

  t.test('그림 둘레의 테두리와 바탕도 옮긴다', async function (env) {
    var d = await convert(env, page('<svg class="a" style="left:100px;top:100px;width:120px;height:120px;border:4px dashed #0369a1;padding:20px" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'));
    var s = d.slides[0];
    var box = s.els.filter(function (e) { return e.type === 'shape'; })[0], img = s.els.filter(function (e) { return e.type === 'image'; })[0];
    lib.assert(box && box.stroke === '#0369a1' && box.sw === 4 && box.dash, '테두리: ' + JSON.stringify(box));
    lib.assert(img && near(img.x, 124, 2) && near(img.w, 72, 2), '그림은 테두리 안: ' + JSON.stringify([img.x, img.w]));
  });

  t.test('그림이 든 표는 그림·선·글로 옮긴다', async function (env) {
    var d = await convert(env, page('<table class="a" style="left:100px;top:100px;width:900px;border-collapse:collapse"><tr><td style="border-bottom:2px solid #64748b;height:120px">' + DOT + '</td>' +
      '<td style="border-bottom:2px solid #64748b;color:#0369a1">파란 글</td></tr></table>'));
    var s = d.slides[0], types = s.els.map(function (e) { return e.type; });
    lib.assert(types.indexOf('table') < 0, types.join());
    lib.assert(types.indexOf('image') > -1, '그림');
    lib.assert(s.els.some(function (e) { return e.type === 'shape' && e.fill === '#64748b'; }), '선');
    lib.eq(texts(d)[0].s.color, '#0369a1');
  });

  t.test('글만 있는 표는 칸마다 다른 글자색과 선을 지킨다', async function (env) {
    var d = await convert(env, page('<table class="a" style="left:100px;top:100px;width:900px;border-collapse:collapse"><tr><td style="border-bottom:3px solid #64748b">검은 글</td>' +
      '<td style="border-bottom:3px solid #64748b;color:#0369a1">파란 글</td></tr><tr><td style="border-bottom:3px solid #64748b">셋</td><td style="border-bottom:3px solid #64748b">넷</td></tr></table>'));
    var tb = d.slides[0].els.filter(function (e) { return e.type === 'table'; })[0];
    lib.assert(tb, '표');
    lib.assert(/(#0369a1|3, 105, 161)/.test(tb.cells[0][1].html), '칸 글자색: ' + tb.cells[0][1].html);
    lib.eq([tb.st.lines, tb.st.line, tb.st.lw], ['rows', '#64748b', 3]);
  });

  /* ---------- 세 번째 검토에서 나온 것 ---------- */
  function doc(css, body) {
    return '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>시험 자료</title><style>html,body{margin:0}*{box-sizing:border-box}' +
      '.slide{position:relative;width:1920px;height:1080px;overflow:hidden;font-size:40px}p{margin:0}' + css + '</style></head><body>' + body + '</body></html>';
  }
  async function convertNo(env, html, noView) {
    var p = env.page;
    await p.waitForSelector('#new');
    await p.evaluate(async function () {
      var all = await Store.all();
      for (var i = 0; i < all.length; i++) await Store.remove(all[i].id);
      localStorage.setItem('pt-seeded', '1');
    });
    await p.reload(); await p.waitForSelector('#new');
    await p.setInputFiles('#imp', { name: '시험.html', mimeType: 'text/html', buffer: Buffer.from(html, 'utf8') });
    await p.click('.deck-row a.deck-title');
    await p.waitForSelector('#hx-frame');
    if (noView) { await p.waitForTimeout(800); return; }
    await p.frameLocator('#hx-frame').locator('[data-pt-cur]').waitFor();
  }
  function count(env) { return env.page.evaluate(async function () { return (await Store.all()).length; }); }
  function grid(rows, cols) {
    var h = '<table style="border-collapse:collapse;font-size:20px">';
    for (var r = 0; r < rows; r++) {
      h += '<tr>';
      for (var c = 0; c < cols; c++) h += '<td style="border:1px solid #000">' + r + '-' + c + '</td>';
      h += '</tr>';
    }
    return h + '</table>';
  }

  t.test('앱 표보다 큰 표는 잘리지 않고 글로 옮긴다', async function (env) {
    var d = await convert(env, doc('', '<section class="slide">' + grid(34, 3) + '</section><section class="slide">' + grid(3, 14) + '</section>'));
    var all = function (i) { return d.slides[i].els.map(plain).join('|'); };
    lib.assert(all(0).indexOf('33-2') > -1, '34번째 줄');
    lib.assert(all(1).indexOf('2-13') > -1, '14번째 칸');
  });

  t.test('그라데이션 바탕은 가까운 색으로 옮겨 흰 글씨가 보인다', async function (env) {
    var d = await convert(env, doc('.slide{background:linear-gradient(135deg,#0b1a2e,#16324f);color:#fff}' +
      '.btn{position:absolute;left:100px;top:600px;width:500px;height:120px;background:linear-gradient(#aa0000,#cc0000);color:#fff}' +
      '.lines{position:absolute;left:100px;top:800px;width:500px;height:100px;background-image:linear-gradient(#000 1px,transparent 1px);background-size:40px 40px}',
      '<section class="slide"><p>흰 글</p><div class="btn">누름</div><div class="lines"></div></section>'));
    var bg = d.slides[0].bg;
    lib.assert(/^#[0-3][0-9a-f][0-4][0-9a-f][0-6][0-9a-f]$/.test(bg), '바탕: ' + bg);
    var shapes = d.slides[0].els.filter(function (e) { return e.type === 'shape'; });
    lib.assert(shapes.some(function (e) { return /^#[ab]/.test(e.fill) && near(e.y, 600); }), '단추: ' + JSON.stringify(shapes));
    lib.assert(!shapes.some(function (e) { return near(e.y, 800); }), '반복 무늬는 칠하지 않음');
  });

  t.test('파일 안에 든 바탕 그림을 옮긴다', async function (env) {
    var d = await convert(env, doc('.slide{background:url(' + RED + ') center/cover}.pic{position:absolute;left:100px;top:600px;width:300px;height:200px;background:url(' + RED + ') center/contain no-repeat}',
      '<section class="slide"><p>글</p><div class="pic"></div></section>'));
    lib.eq(d.slides[0].bgImage, RED);
    lib.assert(d.slides[0].els.some(function (e) { return e.type === 'image' && e.src && near(e.y, 600) && e.fit === 'contain'; }), JSON.stringify(d.slides[0].els.map(function (e) { return e.type; })));
  });

  t.test('줄이 나뉜 base64 그림도 옮기고, 못 옮긴 빈 그림 상자는 남기지 않는다', async function (env) {
    var broken = RED.slice(0, 40) + '\n' + RED.slice(40);
    var d = await convert(env, doc('', '<section class="slide"><img src="' + broken + '" style="width:300px;height:200px"></section>'));
    var imgs = d.slides[0].els.filter(function (e) { return e.type === 'image'; });
    lib.eq(imgs.length, 1);
    lib.assert(imgs[0].src.indexOf('data:image/') === 0, '그림이 비어 있음');
  });

  t.test('한 장에 글이 지나치게 많으면 알리고 만들지 않는다', async function (env) {
    await convertNo(env, doc('', '<section class="slide"><p>' + new Array(5001).join('많은 글 ') + '</p></section>'));
    await env.page.click('#hx-convert');
    await env.page.click('dialog button[value=ok]');
    await env.page.waitForSelector('.toast.show:has-text("너무 많")', { timeout: 20000 });
    lib.eq(await count(env), 1);
  });

  t.test('바꾸는 중에 화면을 벗어나면 그만둔다', async function (env) {
    var body = '<section class="slide" data-steps="30">';
    for (var i = 0; i < 150; i++) body += '<p style="font-size:14px;line-height:1">' + new Array(12).join('바꾸는 중 시험 ') + '</p>';
    await convertNo(env, doc('', body + '</section>'));
    var p = env.page;
    await p.click('#hx-convert');
    await p.click('dialog button[value=ok]');
    await p.waitForTimeout(400);
    var t0 = Date.now();
    await p.evaluate(function () { location.hash = '#/'; });
    await p.waitForSelector('#new');
    lib.assert(Date.now() - t0 < 4000, '화면이 멈춰 있음: ' + (Date.now() - t0));
    await p.waitForTimeout(1500);
    lib.eq(await count(env), 1);
  });

  t.test('옮길 장이 없으면 빈 발표를 만들지 않는다', async function (env) {
    await convertNo(env, doc('', '<noscript><section class="slide"><p>글</p></section></noscript>'), true);
    await env.page.click('#hx-convert');
    await env.page.click('dialog button[value=ok]');
    await env.page.waitForSelector('.toast.show:has-text("바꾸지 못했습니다")', { timeout: 20000 });
    lib.eq(await count(env), 1);
  });

  t.test('바깥선(outline)으로 두른 강조 표시도 옮긴다', async function (env) {
    var d = await convert(env, doc('.hot{position:absolute;left:200px;top:300px;width:600px;height:100px;outline:5px solid #cc3300;outline-offset:-2px}',
      '<section class="slide"><div class="hot">강조</div></section>'));
    var box = d.slides[0].els.filter(function (e) { return e.type === 'shape' && e.stroke === '#cc3300'; })[0];
    lib.assert(box, '테두리 상자가 없음: ' + JSON.stringify(d.slides[0].els));
    // 앱 도형의 선은 상자 안쪽에 그려지므로, 선의 바깥 가장자리가 상자가 된다
    lib.assert(box.sw === 5 && near(box.x, 197, 1) && near(box.y, 297, 1) && near(box.w, 606, 1) && near(box.h, 106, 1), JSON.stringify(box));
  });

  t.test('단계가 지나치게 많으면 알리고 만들지 않는다', async function (env) {
    await convertNo(env, doc('', '<section class="slide" data-steps="31"><p>글</p></section>'));
    await env.page.click('#hx-convert');
    await env.page.click('dialog button[value=ok]');
    await env.page.waitForSelector('.toast.show:has-text("단계가 너무 많")', { timeout: 30000 });
    lib.eq(await count(env), 1);
  });
};
