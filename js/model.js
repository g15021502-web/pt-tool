/* 슬라이드 자료 형식(2판): 슬라이드마다 자유 배치 요소(글상자, 도형, 그림)를 담는다.
   - 좌표는 1920×1080 슬라이드 기준 px. 글자 크기는 px로 저장하고 화면에는 pt(=px/2)로 보여 준다.
   - 색은 "theme:primary" 같은 테마 색 또는 "#rrggbb", 채우기·선은 "none"도 된다.
   - 글은 정해진 태그·스타일만 남기고 나머지는 지운다(다른 기기·파일에서 온 글도 안전하게). */
var Model = (function () {
  'use strict';

  var W = 1920, H = 1080;
  // 파일에서 온 문자열로 객체를 조회할 때는 꼭 이것으로 확인한다("constructor" 같은 이름이 통과하지 않게)
  function own(o, k) { return o != null && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  var THEME_KEYS = ['ink', 'muted', 'primary', 'accent', 'bg', 'soft', 'line'];
  var THEME_NAMES = { ink: '글자', muted: '보조 글자', primary: '주색', accent: '강조', bg: '바탕', soft: '옅은 면', line: '선' };
  var FONTS = { sans: '고딕', serif: '명조', mono: '고정폭' };
  var SHAPES = [
    { id: 'rect', name: '사각형' }, { id: 'round', name: '둥근 사각형' }, { id: 'ellipse', name: '원' },
    { id: 'triangle', name: '삼각형' }, { id: 'rtriangle', name: '직각삼각형' }, { id: 'diamond', name: '마름모' },
    { id: 'hexagon', name: '육각형' }, { id: 'arrowR', name: '오른쪽 화살표' }, { id: 'arrowL', name: '왼쪽 화살표' },
    { id: 'chevron', name: '갈매기형' }, { id: 'star', name: '별' }, { id: 'callout', name: '말풍선' },
    { id: 'line', name: '선' }, { id: 'arrowLine', name: '화살표 선' },
    // 도형·선·색 묶음(f-shapes)이 더한 도형
    { id: 'pill', name: '알약' }, { id: 'pentagon', name: '오각형' }, { id: 'octagon', name: '팔각형' }, { id: 'plus', name: '더하기' },
    { id: 'parallelogram', name: '평행사변형' }, { id: 'trapezoid', name: '사다리꼴' }, { id: 'ring', name: '고리' }, { id: 'cylinder', name: '원통' },
    { id: 'arrowU', name: '위 화살표' }, { id: 'arrowD', name: '아래 화살표' }, { id: 'arrowLR', name: '양쪽 화살표' },
    { id: 'bracketL', name: '왼쪽 대괄호' }, { id: 'bracketR', name: '오른쪽 대괄호' },
    { id: 'elbow', name: '꺾인 선' }, { id: 'elbowArrow', name: '꺾인 화살표 선' }
  ];
  // 선으로만 그리는 도형(채우기가 없고 선 색·두께가 기본값을 가진다)
  var STROKE_ONLY = ['line', 'arrowLine', 'elbow', 'elbowArrow', 'bracketL', 'bracketR'];
  function strokeOnly(kind) { return STROKE_ONLY.indexOf(kind) > -1; }

  /* ---------- 확장 지점: 새 요소 종류(defType), 요소·장·발표에 붙는 새 항목(defField) ---------- */
  var BUILTIN = ['text', 'shape', 'image', 'media'];
  var TYPES = {};
  var FIELDS = { el: [], slide: [], deck: [] };
  // def.clean(e, base) → 정리된 객체(받아들일 수 없으면 null). def.plain(e)(선택) → 그 요소의 글. def.name(선택) → 요소 이름.
  function defType(name, def) {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(name) || BUILTIN.indexOf(name) > -1) throw new Error('요소 종류 이름을 쓸 수 없습니다: ' + name);
    if (!def || typeof def.clean !== 'function') throw new Error('요소 종류에는 clean 함수가 필요합니다: ' + name);
    TYPES[name] = def;
  }
  // scope: 'el' | 'slide' | 'deck'. cleanFn(value, owner)가 undefined가 아닌 값을 돌려주면 그 항목을 남긴다.
  function defField(scope, name, cleanFn) {
    if (!FIELDS[scope]) throw new Error('항목 범위는 el, slide, deck 중 하나입니다: ' + scope);
    if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(name) || typeof cleanFn !== 'function') throw new Error('항목 등록 값이 올바르지 않습니다: ' + name);
    var list = FIELDS[scope];
    for (var i = 0; i < list.length; i++) if (list[i].name === name) { list[i].fn = cleanFn; return; }
    list.push({ name: name, fn: cleanFn });
  }
  function moveFields(scope, src, dst) {
    FIELDS[scope].forEach(function (f) {
      var v;
      try { v = f.fn(src[f.name], src); } catch (x) { v = undefined; }   // 항목 하나가 잘못돼도 발표 전체는 읽는다
      if (v !== undefined) dst[f.name] = v;
    });
  }
  function cleanDeckFields(src, dst) { moveFields('deck', src || {}, dst); return dst; }
  function deckFields() { return FIELDS.deck.map(function (f) { return f.name; }); }
  // 요소 안의 글(찾기·제목·이름용). 기본 종류는 html, 등록된 종류는 def.plain
  function elText(e) {
    var d = e && own(TYPES, e.type) ? TYPES[e.type] : null;
    if (d) { try { return d.plain ? String(d.plain(e) || '') : ''; } catch (x) { return ''; } }
    return e && e.html ? plain(e.html) : '';
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  // 슬라이드 넘김 효과(전환)와 요소 나타나기 효과
  var TRANS = [
    { id: 'none', name: '없음', d: 0 }, { id: 'fade', name: '서서히', d: 300 }, { id: 'push', name: '밀어내기', d: 350 },
    { id: 'wipe', name: '닦아내기', d: 500 }, { id: 'zoom', name: '확대', d: 350 }, { id: 'cube', name: '입체 상자(3D)', d: 700 }, { id: 'flip', name: '뒤집기(3D)', d: 500 }
  ];
  var ANIMS = [
    { id: 'fade', name: '서서히' }, { id: 'up', name: '아래에서 위로' }, { id: 'left', name: '왼쪽에서' }, { id: 'right', name: '오른쪽에서' },
    { id: 'zoom', name: '커지며' }, { id: 'wipe', name: '닦아내기' }, { id: 'flip', name: '세우기(3D)' }
  ];
  var EXITS = [{ id: 'fade', name: '사라지기' }, { id: 'down', name: '아래로 사라지기' }, { id: 'dim', name: '흐리게' }];
  var EMPHS = [{ id: 'color', name: '강조색으로' }, { id: 'grow', name: '조금 크게' }];
  function trDur(t) { for (var i = 0; i < TRANS.length; i++) if (TRANS[i].id === t) return TRANS[i].d; return 300; }
  function num(v, d, a, b) { v = +v; if (!isFinite(v)) v = d; return Math.max(a, Math.min(b, v)); }

  /* ---------- 색 ---------- */
  function okColor(c, allowNone) {
    if (typeof c !== 'string') return false;
    if (allowNone && c === 'none') return true;
    if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)) return true;
    return /^theme:([a-z]+)$/.test(c) && THEME_KEYS.indexOf(c.slice(6)) > -1;
  }
  function css(c) {
    if (!c || c === 'none') return 'none';
    return c.indexOf('theme:') === 0 ? 'var(--' + c.slice(6) + ')' : c;
  }

  /* ---------- 글 정리(허용 목록) ---------- */
  var TAGS = { DIV: 'div', P: 'div', BR: 'br', SPAN: 'span', B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's',
    UL: 'ul', OL: 'ol', LI: 'li', SUB: 'sub', SUP: 'sup', FONT: 'span', A: 'a' };
  var PROPS = ['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'margin-left', 'padding-left', 'list-style-type'];
  // 목록 모양(글 도구 묶음): 허용한 값만 남긴다
  var LIST_TYPES = ['decimal', 'hangul', 'lower-alpha', 'disc', 'circle', 'square', '"– "'];
  var LINK_OK = /^https?:\/\/[^\s"'<>]+$/i;
  var badVal = /url\s*\(|expression|javascript:|[<>]|@import|\\/i;
  function cleanStyle(el, drop) {
    var out = [];
    PROPS.forEach(function (p) {
      if (drop && drop.indexOf(p) > -1) return;
      var v = el.style.getPropertyValue(p);
      if (!v || badVal.test(v) || v.length > 80) return;
      if (p === 'font-size' && !/^\d+(\.\d+)?px$/.test(v)) return;
      if (p === 'list-style-type' && LIST_TYPES.indexOf(v) < 0) return;
      out.push(p + ':' + v);
    });
    return out.join(';');
  }
  var FONT_SIZE = { 1: 20, 2: 26, 3: 32, 4: 36, 5: 48, 6: 64, 7: 96 };
  function sanitize(html, drop) {
    if (!html) return '';
    var doc = new DOMParser().parseFromString('<body>' + String(html) + '</body>', 'text/html');
    var inLink = false;
    function walk(node, out) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1) return;
        var tag = own(TAGS, n.tagName) ? TAGS[n.tagName] : '';
        if (!tag) {
          if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|SVG|MATH|IMG|VIDEO|AUDIO|LINK|META|INPUT|TEXTAREA|SELECT|BUTTON)$/.test(n.tagName)) return;
          walk(n, out); return;   // 모르는 태그는 벗기고 안의 글만 남긴다
        }
        if (drop && drop.indexOf('font-weight') > -1 && tag === 'b') { walk(n, out); return; }
        if (drop && drop.indexOf('font-style') > -1 && tag === 'i') { walk(n, out); return; }
        if (tag === 'a') {
          // 글 속 링크: http(s) 주소 하나만 남기고 다른 속성은 모두 지운다. 잘못된 주소·겹친 링크는 글만 남긴다
          var hr = String(n.getAttribute('href') || '').trim();
          if (inLink || hr.length > 500 || !LINK_OK.test(hr)) { walk(n, out); return; }
          var ae = document.createElement('a');
          ae.setAttribute('href', hr);
          inLink = true; walk(n, ae); inLink = false;
          if (ae.firstChild) out.appendChild(ae);
          return;
        }
        var e = document.createElement(tag);
        if (tag !== 'br') {
          var st = cleanStyle(n, drop);
          if (n.tagName === 'FONT') {
            var col = n.getAttribute('color'), sz = n.getAttribute('size');
            if (col && /^#[0-9a-f]{3,6}$/i.test(col) && !(drop && drop.indexOf('color') > -1)) st += (st ? ';' : '') + 'color:' + col;
            if (sz && own(FONT_SIZE, sz) && !(drop && drop.indexOf('font-size') > -1)) st += (st ? ';' : '') + 'font-size:' + FONT_SIZE[sz] + 'px';
          }
          if (st) e.setAttribute('style', st);
          walk(n, e);
          if (tag === 'span' && !st) { while (e.firstChild) out.appendChild(e.firstChild); return; }
        }
        out.appendChild(e);
      });
    }
    var box = document.createElement('div');
    walk(doc.body, box);
    return box.innerHTML;
  }
  function plain(html) {
    if (!html) return '';
    var d = new DOMParser().parseFromString('<body>' + html.replace(/<(br|\/div|\/li)>/gi, '$& ') + '</body>', 'text/html');
    return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function escText(s) { return String(s || '').replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function linesToHTML(text) {
    return String(text || '').split('\n').map(function (l) { return '<div>' + (escText(l) || '<br>') + '</div>'; }).join('');
  }
  // 옛 본문(한 줄에 한 항목, "- "로 시작하면 아래 단계)을 목록으로
  function listToHTML(text) {
    var lines = String(text || '').split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return '';
    var out = '<ul>', open = false;
    lines.forEach(function (l) {
      var sub = /^\s*-\s+/.test(l), t = escText(l.replace(/^\s*-\s+/, ''));
      if (sub) { out += (open ? '' : '<ul>') + '<li>' + t + '</li>'; open = true; }
      else { if (open) { out += '</ul>'; open = false; } out += '<li>' + t + '</li>'; }
    });
    if (open) out += '</ul>';
    return out + '</ul>';
  }

  /* ---------- 요소 만들기 ---------- */
  function textEl(x, y, w, h, o) {
    o = o || {};
    return { id: uid(), type: 'text', x: x, y: y, w: w, h: h, rot: 0, html: o.html || '', ph: o.ph || '', auto: !!o.auto,
      s: { fs: o.fs || 44, fw: o.fw || 400, color: o.color || 'theme:ink', align: o.align || 'left', valign: o.valign || 'top', lh: o.lh || 1.3, ff: 'sans', ls: o.ls || 0, pad: o.pad == null ? 8 : o.pad, fi: false, td: '' } };
  }
  function shapeEl(kind, x, y, w, h, o) {
    o = o || {};
    var line = strokeOnly(kind);
    return { id: uid(), type: 'shape', kind: kind, x: x, y: y, w: w, h: h, rot: 0, html: '',
      fill: o.fill || (line ? 'none' : 'theme:primary'), stroke: o.stroke || (line ? 'theme:ink' : 'none'), sw: o.sw == null ? (line ? 6 : 0) : o.sw,
      dash: false, r: o.r == null ? 24 : o.r, arrowS: false, arrowE: kind === 'arrowLine' || kind === 'elbowArrow', op: 1, shadow: false,
      s: { fs: 40, fw: 700, color: o.textColor || '#ffffff', align: 'center', valign: 'middle', lh: 1.25, ff: 'sans', ls: 0, pad: 16, fi: false, td: '' } };
  }
  function imageEl(src, x, y, w, h, o) {
    o = o || {};
    return { id: uid(), type: 'image', src: src || '', x: x, y: y, w: w, h: h, rot: 0, fit: o.fit || 'cover', r: 0, op: 1, shadow: false, alt: o.alt || '' };
  }
  /* 영상·소리. 파일은 src(data: 주소)에, 인터넷 영상은 url에 둔다.
     play: auto(장이 열리면) / step(클릭 순서에 맞춰, pstep번째 클릭) / manual(직접 누르기)
     bg: 소리를 다음 장에서도 이어 틂(소리만). icon: 발표 때 소리 아이콘 보이기 */
  var MEDIA_SRC = /^data:(video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|mp3|mp4|aac|ogg|wav|x-wav|wave|webm|x-m4a|m4a|flac));base64,[A-Za-z0-9+\/]*={0,2}$/i;   // 본문은 base64 글자만(뒤에 CSS·주소를 끼워 넣지 못하게)
  var IMG_SRC = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+\/]*={0,2}$/i;
  var MEDIA_MAX = 15 * 1024 * 1024; // 파일 하나 15 MB까지
  function ytId(u) {
    var m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(u || '');
    return m ? m[1] : '';
  }
  function mediaUrlKind(u) {
    if (typeof u !== 'string' || u.length > 500 || !/^https:\/\/[^\s"'<>]+$/i.test(u)) return '';
    if (ytId(u)) return 'video';
    var path = u.split(/[?#]/)[0];
    if (/\.(mp4|webm|ogv|mov)$/i.test(path)) return 'video';
    if (/\.(mp3|m4a|aac|ogg|oga|wav|flac)$/i.test(path)) return 'audio';
    return '';
  }
  function mediaEl(kind, x, y, w, h, o) {
    o = o || {};
    return { id: uid(), type: 'media', kind: kind, src: o.src || '', url: o.url || '', x: x, y: y, w: w, h: h, rot: 0, op: 1, shadow: false,
      play: o.play || (kind === 'audio' ? 'auto' : 'manual'), loop: false, muted: false, bg: false, icon: true, alt: o.alt || '' };
  }
  function newSlide(els) { return { id: uid(), bg: '', bgImage: '', notes: '', els: els || [] }; }

  /* ---------- 레이아웃(새 슬라이드 서식) ---------- */
  var LAYOUTS = [
    { id: 'title', name: '제목 슬라이드' }, { id: 'content', name: '제목 및 내용' }, { id: 'section', name: '구역 머리글' },
    { id: 'number', name: '큰 숫자' }, { id: 'image', name: '그림과 글' }, { id: 'full', name: '그림 전체' },
    { id: 'compare', name: '둘 비교' }, { id: 'titleOnly', name: '제목만' }, { id: 'blank', name: '빈 화면' }
  ];
  // c: 옛 슬라이드 내용(변환할 때) 또는 빈 객체
  function layout(id, c) {
    c = c || {};
    var T = function (x, y, w, h, o) { return textEl(x, y, w, h, o); };
    var m = { fs: 28, color: 'theme:muted' };
    switch (id) {
      case 'title': return [
        shapeEl('rect', 140, 128, 128, 12, { fill: 'theme:accent' }),
        T(140, 470, 1640, 300, { html: linesToHTML(c.title), ph: '발표 제목', fs: 88, fw: 700, valign: 'bottom', lh: 1.18 }),
        T(140, 790, 1500, 80, { html: linesToHTML(c.body), ph: '부제목', fs: 44, color: 'theme:muted' }),
        T(140, 900, 1500, 60, extend(m, { html: linesToHTML(c.caption), ph: '발표자, 날짜' }))];
      case 'section': return [
        shapeEl('rect', 0, 0, 48, 1080, { fill: 'theme:primary' }),
        T(200, 300, 1480, 300, { html: linesToHTML(c.title), ph: '구역 제목', fs: 72, fw: 700, valign: 'bottom', lh: 1.2 }),
        T(200, 628, 1480, 120, extend(m, { html: linesToHTML(c.caption), ph: '짧은 설명', fs: 32 }))];
      case 'number': return [
        T(140, 150, 1640, 320, { html: linesToHTML(c.number), ph: '0', fs: 280, fw: 800, color: 'theme:accent', valign: 'bottom', lh: 1, ls: -0.03 }),
        T(140, 500, 1400, 200, { html: linesToHTML(c.title), ph: '이 숫자가 말하는 것', fs: 64, fw: 700, lh: 1.25 }),
        T(140, 730, 1400, 60, extend(m, { html: linesToHTML(c.caption), ph: '출처와 기준일' }))];
      case 'image': return [
        imageEl(c.image, 0, 0, 960, 1080, { fit: c.fit, alt: c.alt }),
        T(1072, 112, 736, 180, { html: linesToHTML(c.title), ph: '제목', fs: 60, fw: 700, lh: 1.25 }),
        T(1072, 320, 736, 560, { html: listToHTML(c.body), ph: '내용', fs: 40 }),
        T(1072, 940, 736, 60, extend(m, { html: linesToHTML(c.caption), ph: '그림 출처' }))];
      case 'full': return [
        imageEl(c.image, 0, 0, 1920, 1080, { fit: c.fit, alt: c.alt }),
        shapeEl('rect', 0, 880, 1920, 200, { fill: 'theme:bg' }),
        T(140, 904, 1640, 90, { html: linesToHTML(c.title), ph: '그림 설명', fs: 56, fw: 700 }),
        T(140, 1000, 1640, 56, extend(m, { html: linesToHTML(c.caption), ph: '출처' }))];
      case 'compare': return [
        T(140, 100, 1640, 120, { html: linesToHTML(c.title), ph: '무엇과 무엇을 비교하나요', fs: 64, fw: 700, lh: 1.25 }),
        shapeEl('rect', 140, 260, 792, 8, { fill: 'theme:ink' }),
        T(140, 292, 792, 70, { html: linesToHTML(c.label), ph: '왼쪽 이름', fs: 40, fw: 700 }),
        T(140, 384, 792, 560, { html: listToHTML(c.body), ph: '내용', fs: 40 }),
        shapeEl('rect', 988, 260, 792, 8, { fill: 'theme:primary' }),
        T(988, 292, 792, 70, { html: linesToHTML(c.label2), ph: '오른쪽 이름', fs: 40, fw: 700 }),
        T(988, 384, 792, 560, { html: listToHTML(c.body2), ph: '내용', fs: 40 })];
      case 'titleOnly': return [
        T(140, 100, 1640, 120, { html: linesToHTML(c.title), ph: '제목', fs: 64, fw: 700, lh: 1.25 })];
      case 'blank': return [];
      default: return [ // content
        T(140, 100, 1640, 130, { html: linesToHTML(c.title), ph: '이 장의 주장을 한 문장으로', fs: 64, fw: 700, lh: 1.25 }),
        T(140, 268, 1640, 640, { html: listToHTML(c.body), ph: '내용을 입력하세요', fs: 44 }),
        T(140, 950, 1640, 60, extend(m, { html: linesToHTML(c.caption), ph: '출처' }))];
    }
  }
  function extend(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  var OLD = { cover: 'title', section: 'section', text: 'content', number: 'number', image: 'image', full: 'full', compare: 'compare' };

  /* ---------- 읽어 온 발표 정리(1판 변환 포함) ---------- */
  function cleanEl(e) {
    if (!e || typeof e !== 'object') return null;
    var base = { id: typeof e.id === 'string' && /^[a-z0-9]{4,40}$/.test(e.id) ? e.id : uid(),
      x: num(e.x, 0, -4000, 6000), y: num(e.y, 0, -4000, 6000), w: num(e.w, 100, 1, 8000), h: num(e.h, 100, 1, 8000), rot: num(e.rot, 0, -360, 360) };
    var s = e.s || {};
    var st = { fs: num(s.fs, 44, 4, 1000), fw: [300, 400, 500, 600, 700, 800].indexOf(+s.fw) > -1 ? +s.fw : 400,
      color: okColor(s.color) ? s.color : 'theme:ink', align: ['left', 'center', 'right', 'justify'].indexOf(s.align) > -1 ? s.align : 'left',
      valign: ['top', 'middle', 'bottom'].indexOf(s.valign) > -1 ? s.valign : 'top', lh: num(s.lh, 1.3, 0.8, 3), ff: own(FONTS, s.ff) ? s.ff : 'sans',
      ls: num(s.ls, 0, -0.2, 0.5), pad: num(s.pad, 8, 0, 200), fi: !!s.fi, td: ['', 'underline', 'line-through'].indexOf(s.td) > -1 ? s.td : '' };
    if (+s.ps > 0) st.ps = Math.round(num(s.ps, 0, 0, 3) * 100) / 100;   // 문단 사이 간격(em). 없으면 예전과 같다
    var out;
    if (e.type === 'text') {
      out = extend(base, { type: 'text', html: sanitize(e.html), ph: String(e.ph || '').slice(0, 80), auto: !!e.auto, s: st });
    } else if (e.type === 'shape') {
      out = extend(base, { type: 'shape', kind: SHAPES.some(function (k) { return k.id === e.kind; }) ? e.kind : 'rect', html: sanitize(e.html),
        fill: okColor(e.fill, true) ? e.fill : 'theme:primary', stroke: okColor(e.stroke, true) ? e.stroke : 'none', sw: num(e.sw, 0, 0, 80),
        dash: e.dash === 'dot' || e.dash === 'long' ? e.dash : !!e.dash, r: num(e.r, 24, 0, 2000), arrowS: !!e.arrowS, arrowE: !!e.arrowE, s: st });
    } else if (e.type === 'image') {
      out = extend(base, { type: 'image', src: typeof e.src === 'string' && IMG_SRC.test(e.src) ? e.src : '',
        fit: ['cover', 'contain', 'fill'].indexOf(e.fit) > -1 ? e.fit : 'cover', r: num(e.r, 0, 0, 2000), alt: String(e.alt || '').slice(0, 200) });
    } else if (e.type === 'media') {
      var kind = e.kind === 'audio' ? 'audio' : 'video';
      var src = typeof e.src === 'string' && MEDIA_SRC.test(e.src) && e.src.slice(5, 10).toLowerCase() === kind ? e.src : '';
      var url = !src && mediaUrlKind(e.url) === kind ? e.url : '';
      out = extend(base, { type: 'media', kind: kind, src: src, url: url,
        play: ['auto', 'step', 'manual'].indexOf(e.play) > -1 ? e.play : 'manual',
        loop: !!e.loop, muted: kind === 'video' && !!e.muted, bg: kind === 'audio' && !!e.bg, icon: e.icon !== false,
        alt: String(e.alt || '').slice(0, 200) });
      if (out.play === 'step') out.pstep = Math.round(num(e.pstep, 1, 1, 50));
    } else if (own(TYPES, e.type)) {
      var got = null;
      try { got = TYPES[e.type].clean(e, base); } catch (x) { got = null; }
      if (!got || typeof got !== 'object') return null;
      out = extend(base, got);
      out.type = e.type;
    } else return null;
    out.op = num(e.op, 1, 0, 1);
    out.shadow = !!e.shadow;
    // 나타나기 효과: 몇 번째 클릭에 어떤 모양으로
    if (e.anim && ANIMS.some(function (a) { return a.id === e.anim.t; })) {
      out.anim = { t: e.anim.t, step: Math.round(num(e.anim.step, 1, 1, 50)), d: Math.round(num(e.anim.d, 300, 100, 3000)), delay: Math.round(num(e.anim.delay, 0, 0, 5000)) };
      if (e.anim.by === 'p') out.anim.by = 'p'; // 문단별로 하나씩(발표 묶음)
    }
    // 사라지기·흐리게, 강조: 몇 번째 클릭에
    if (e.exit && EXITS.some(function (a) { return a.id === e.exit.t; })) {
      out.exit = { t: e.exit.t, step: Math.round(num(e.exit.step, 1, 1, 50)), d: Math.round(num(e.exit.d, 200, 100, 3000)) };
    }
    if (e.emph && EMPHS.some(function (a) { return a.id === e.emph.t; })) {
      out.emph = { t: e.emph.t, step: Math.round(num(e.emph.step, 1, 1, 50)), d: Math.round(num(e.emph.d, 200, 100, 3000)) };
    }
    // 3D 기울기
    if (e.t3d && (+e.t3d.rx || +e.t3d.ry)) {
      out.t3d = { rx: num(e.t3d.rx, 0, -70, 70), ry: num(e.t3d.ry, 0, -70, 70), p: Math.round(num(e.t3d.p, 1600, 300, 6000)) };
    }
    // 누르면 하는 일
    var a = e.act;
    if (a && typeof a === 'object') {
      if (a.t === 'go' && typeof a.to === 'string' && ID.test(a.to)) out.act = { t: 'go', to: a.to };
      else if (['next', 'prev', 'first', 'last', 'back'].indexOf(a.t) > -1) out.act = { t: a.t };
      else if (a.t === 'url' && typeof a.href === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(a.href) && a.href.length <= 500) out.act = { t: 'url', href: a.href };
      else if (a.t === 'toggle' && Array.isArray(a.ids)) {
        var ids = a.ids.filter(function (x) { return typeof x === 'string' && ID.test(x); }).slice(0, 30);
        if (ids.length) out.act = { t: 'toggle', ids: ids };
      }
    }
    if (e.hide) out.hide = true;
    moveFields('el', e, out);
    return out;
  }
  function cleanSlide(s) {
    if (!s || typeof s !== 'object') return newSlide();
    if (!Array.isArray(s.els)) {
      // 1판 슬라이드 → 레이아웃으로 바꿔 요소를 만든다
      var ns = newSlide(layout(own(OLD, s.layout) ? OLD[s.layout] : 'content', {
        title: str(s.title), body: str(s.body), caption: str(s.caption), number: str(s.number), label: str(s.label), label2: str(s.label2), body2: str(s.body2),
        image: typeof s.image === 'string' && IMG_SRC.test(s.image) ? s.image : '', fit: s.fit === 'contain' ? 'contain' : 'cover', alt: str(s.alt)
      }));
      if (typeof s.id === 'string') ns.id = s.id;
      ns.notes = str(s.notes);
      return cleanSlide(ns);
    }
    var ns2 = { id: typeof s.id === 'string' && /^[a-z0-9]{4,40}$/.test(s.id) ? s.id : uid(),
      bg: okColor(s.bg) ? s.bg : '', bgImage: typeof s.bgImage === 'string' && IMG_SRC.test(s.bgImage) ? s.bgImage : '',
      notes: str(s.notes).slice(0, 20000), els: s.els.map(cleanEl).filter(Boolean),
      tr: s.tr && TRANS.some(function (t) { return t.id === s.tr.t; }) ? { t: s.tr.t, d: Math.round(num(s.tr.d, trDur(s.tr.t), 0, 3000)) } : undefined };
    moveFields('slide', s, ns2);
    return ns2;
  }
  function str(v) { return typeof v === 'string' ? v : ''; }
  var ID = /^[a-z0-9]{4,40}$/;
  // 저장된 발표가 1판이면 2판으로 바꾼다(바뀌었으면 true)
  function upgrade(deck) {
    if (deck.version === 2) return false;
    deck.slides = (deck.slides || []).map(cleanSlide);
    if (!deck.slides.length) deck.slides.push(newSlide(layout('title')));
    deck.version = 2;
    return true;
  }
  function slideTitle(s) {
    for (var i = 0; i < (s.els || []).length; i++) {
      var e = s.els[i];
      if ((e.type === 'text' || e.type === 'shape') && e.html) { var t = plain(e.html); if (t) return t.slice(0, 80); }
      else if (own(TYPES, e.type)) { var t2 = elText(e).replace(/\s+/g, ' ').trim(); if (t2) return t2.slice(0, 80); }
    }
    return '';
  }

  // 문자열은 그대로 두고 객체·배열만 새로 만드는 복사(실행 취소용, 큰 그림 글자를 복사하지 않음)
  function copy(o) {
    if (Array.isArray(o)) return o.map(copy);
    if (o && typeof o === 'object') { var r = {}; for (var k in o) r[k] = copy(o[k]); return r; }
    return o;
  }

  return { W: W, H: H, THEME_KEYS: THEME_KEYS, THEME_NAMES: THEME_NAMES, FONTS: FONTS, SHAPES: SHAPES, LAYOUTS: LAYOUTS, TRANS: TRANS, ANIMS: ANIMS, EXITS: EXITS, EMPHS: EMPHS, trDur: trDur,
    uid: uid, okColor: okColor, css: css, sanitize: sanitize, plain: plain, linesToHTML: linesToHTML,
    textEl: textEl, shapeEl: shapeEl, imageEl: imageEl, mediaEl: mediaEl, ytId: ytId, mediaUrlKind: mediaUrlKind, MEDIA_SRC: MEDIA_SRC, IMG_SRC: IMG_SRC, MEDIA_MAX: MEDIA_MAX, newSlide: newSlide, layout: layout,
    cleanSlide: cleanSlide, cleanEl: cleanEl, upgrade: upgrade, slideTitle: slideTitle, copy: copy,
    defType: defType, defField: defField, cleanDeckFields: cleanDeckFields, deckFields: deckFields, elText: elText, typeDef: function (n) { return own(TYPES, n) ? TYPES[n] : null; }, own: own, strokeOnly: strokeOnly };
})();
