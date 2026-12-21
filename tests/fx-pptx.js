/* PPT 내보내기·인쇄 시험용 발표 만들기. 화면 안(page.evaluate)에서 실행되므로 바깥 변수를 쓰지 않는다. */
'use strict';
exports.makeDeck = function () {
  var png = function (w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.fillStyle = '#d33'; g.fillRect(0, 0, w / 2, h);
    g.fillStyle = '#36c'; g.fillRect(w / 2, 0, w / 2, h);
    g.fillStyle = '#3a3'; g.fillRect(0, 0, w / 5, h / 3);
    return c.toDataURL('image/png');
  };
  var T = function (x, y, w, h, html, o) { var e = Model.textEl(x, y, w, h, o || {}); e.html = html; return e; };
  var slides = [];

  // 1장: 제목, 글 서식
  var s1 = Model.newSlide(Model.layout('title', { title: '발표 제목', body: '부제목입니다', caption: '2026. 12. 21.' }));
  slides.push(s1);

  // 2장: 목록, 글 서식, 메모, 링크
  var s2 = Model.newSlide([
    T(140, 80, 1640, 120, '제목 <b>굵게</b> 그리고 <i>기울임</i>', { fs: 64, fw: 700 }),
    T(140, 240, 900, 600, '<ul><li>첫째 항목 <b>굵게</b></li><li>둘째 <span style="color:#c2410c">주황색</span><ul><li>하위 항목 하나</li><li>하위 항목 둘</li></ul></li></ul><ol><li>번호 하나</li><li>번호 둘</li></ol>', { fs: 40 }),
    T(1100, 240, 700, 400, '<div>밑줄 <u>지움</u> <s>취소선</s> H<sub>2</sub>O x<sup>2</sup></div><div style="text-align:center">가운데 정렬</div><div style="text-align:right"><span style="font-size:60px">큰 글자</span></div><div><br></div><div>빈 줄 다음 줄</div>', { fs: 36, lh: 1.5 })
  ]);
  s2.notes = '발표 메모 첫 줄\n두 번째 줄';
  s2.tr = { t: 'push', d: 350 };
  slides.push(s2);

  // 3장: 도형 전부
  var shapes = Model.SHAPES.map(function (k, i) {
    var col = i % 8, row = Math.floor(i / 8), x = 80 + col * 225, y = 90 + row * 250;
    var e = Model.shapeEl(k.id, x, y, 190, 150, {});
    if (Model.strokeOnly(k.id)) { e.sw = 8; e.stroke = '#1f5fad'; }
    else if (i % 3 === 1) { e.stroke = 'theme:ink'; e.sw = 6; e.dash = i % 2 ? 'long' : true; }
    if (!Model.strokeOnly(k.id) && k.id !== 'bracketL' && k.id !== 'bracketR') e.html = '<div>' + (i + 1) + '</div>';
    return e;
  });
  var s3 = Model.newSlide(shapes);
  slides.push(s3);

  // 4장: 그림, 표, 차트
  var imgA = Model.imageEl(png(200, 100), 100, 100, 500, 300, { fit: 'cover', alt: '시험 그림' });
  var imgB = Model.imageEl(png(200, 100), 100, 440, 500, 300, { fit: 'contain' });
  imgB.r = 30; imgB.stroke = '#1f5fad'; imgB.sw = 6; imgB.flt = { b: 1.2, c: 1.1, s: 1, g: 0 };
  var imgC = Model.imageEl(png(200, 100), 700, 100, 400, 300, { fit: 'fill' });
  imgC.crop = { x: 0.25, y: 0, w: 0.5, h: 1 }; imgC.flipH = true;
  var tbl = Model.cleanEl({ type: 'table', x: 700, y: 440, w: 1100, h: 300, rows: 3, cols: 3, cw: [0.4, 0.3, 0.3], rh: [0.3, 0.35, 0.35],
    cells: [[{ html: '제목 칸', cs: 2 }, { m: true }, { html: '구분' }], [{ html: '가', rs: 2, fill: '#eef1f4' }, { html: '<b>나</b>' }, { html: '다', align: 'right' }], [{ m: true }, { html: '라' }, { html: '마', align: 'center' }]],
    st: { head: true, band: false, lines: 'grid' } });
  var chart = Model.cleanEl({ type: 'chart', x: 1150, y: 90, w: 700, h: 320, kind: 'bar', cats: ['가', '나', '다'], series: [{ name: '계열', vals: [40, 70, 55] }], opt: { title: '시험 차트', unit: '명' } });
  var s4 = Model.newSlide([imgA, imgB, imgC, tbl, chart].filter(Boolean));
  slides.push(s4);

  // 5장: 영상 상자, 묶음, 숨긴 요소, 배경, 나타나기
  var g1 = Model.shapeEl('rect', 200, 200, 300, 200, {}), g2 = Model.shapeEl('ellipse', 400, 300, 300, 200, { fill: 'theme:accent' });
  g1.gid = g2.gid = 'grp0001';
  var off = Model.shapeEl('rect', 900, 200, 200, 100, {}); off.off = true;
  var vid = Model.mediaEl('video', 900, 400, 500, 280, { url: 'https://www.youtube.com/watch?v=abcdefghijk', alt: '영상 설명' });
  var an = T(200, 700, 800, 100, '나타나는 글', { fs: 48 }); an.anim = { t: 'fade', step: 1, d: 300, delay: 0 };
  var s5 = Model.newSlide([g1, g2, off, vid, an]);
  s5.bg = '#eef1f4'; s5.noFooter = true; s5.tr = { t: 'fade', d: 300 };
  slides.push(s5);

  // 6장: 숨긴 장
  var s6 = Model.newSlide(Model.layout('titleOnly', { title: '숨긴 장' }));
  s6.hidden = true;
  slides.push(s6);

  slides = slides.map(function (s) {
    var keep = { hidden: s.hidden, noFooter: s.noFooter };
    var c = Model.cleanSlide(s);
    if (keep.hidden) c.hidden = true;
    if (keep.noFooter) c.noFooter = true;
    return c;
  });
  var deck = { id: 'xtest0001', title: '시험 발표 제목', theme: 'gov', slides: slides, version: 2,
    footer: { num: true, text: '바닥글', date: '2026. 12. 21.', skipFirst: true }, colors: { accent: '#aa3300' } };
  return deck;
};
