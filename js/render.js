/* 슬라이드 그리기: 편집·목록·발표·내보내기가 모두 같이 쓴다.
   슬라이드는 1920×1080 기준으로 그리고, 감싸는 틀의 크기에 맞춰 --s 배율로 줄인다. */
var Render = (function () {
  'use strict';

  var THEMES = [
    { id: 'light', name: '밝게' },
    { id: 'dark',  name: '어둡게' },
    { id: 'paper', name: '종이' }
  ];
  var FF = {
    sans: '"Pretendard GOV","Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif',
    serif: '"Noto Serif KR","Nanum Myeongjo","AppleMyungjo","Batang",serif',
    mono: '"D2Coding","Consolas","Menlo",monospace'
  };

  var CSS = [
    '.slide{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;transform:translate(var(--ox,0px),var(--oy,0px)) scale(var(--s,1));overflow:hidden;',
    'background:var(--bg);color:var(--ink);font-family:' + FF.sans.replace(/"/g, "'") + ';',
    'line-height:1.3;word-break:keep-all;overflow-wrap:break-word;box-sizing:border-box;text-align:left;background-size:cover;background-position:center}',
    '.slide *{box-sizing:border-box;margin:0}',
    '.slide[data-theme=light]{--bg:#ffffff;--ink:#16202a;--muted:#55606b;--primary:#1f5fad;--accent:#c2410c;--line:#d5dbe1;--soft:#eef1f4}',
    '.slide[data-theme=dark]{--bg:#0f1a26;--ink:#f2f4f6;--muted:#a9b4bf;--primary:#7db3f0;--accent:#ff8a47;--line:#2b3a4a;--soft:#172433}',
    '.slide[data-theme=paper]{--bg:#f6f3ec;--ink:#1d1b17;--muted:#5f594f;--primary:#24548f;--accent:#b34100;--line:#d9d2c3;--soft:#ece7dc}',
    '.slide .el{position:absolute;transform-origin:50% 50%}',
    '.slide .el>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}',
    '.slide .tx{position:absolute;inset:0;display:flex;flex-direction:column}',
    '.slide .tc{outline:none;white-space:pre-wrap;min-height:1em}',
    '.slide .tc ul,.slide .tc ol{margin:0;padding-left:1.25em}',
    '.slide .tc li{margin:0}',
    '.slide .tc li+li{margin-top:.35em}',
    '.slide .tc ul ul,.slide .tc ol ol,.slide .tc ul ol,.slide .tc ol ul{margin-top:.35em;font-size:.84em}',
    '.slide .tc li::marker{color:var(--primary)}',
    '.slide .el-image img{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '.slide .img-ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:32px;color:var(--muted);background:var(--soft);border:4px dashed var(--line)}',
    /* 영상·소리 */
    '.slide .el-media .md{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:contain;background:#000;border:0}',
    '.slide .md-yp{background:#1b2530;text-decoration:none;overflow:hidden}',
    '.slide .md-yp img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}',
    '.slide .md-yb{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:12px;padding:16px 28px;border-radius:10px;font-size:30px;line-height:1.2;color:#fff;background:rgba(0,0,0,.72);white-space:nowrap}',
    '.slide .md-yb svg{width:40px;height:40px}',
    '.slide .md-yp:hover .md-yb,.slide .md-yp:focus-visible .md-yb{background:#c4302b}',
    '.slide .md-yt{position:absolute;right:12px;top:12px;padding:6px 12px;border-radius:6px;font-size:22px;line-height:1.2;color:#fff;background:rgba(0,0,0,.62);text-decoration:none;white-space:nowrap}',
    '.slide.editing .el-media video,.slide.editing .el-media iframe{pointer-events:none}',
    '.slide .md-ph{position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;text-align:center;font-size:30px;color:#e9edf1;background:#1b2530;overflow:hidden}',
    '.slide .md-ph svg,.slide .md-ic svg{width:min(96px,60%);height:min(96px,60%);flex:none}',
    '.slide .md-ic{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--ink);background:var(--soft);border-radius:50%;cursor:pointer}',
    '.slide .md-ic.on{color:#fff;background:var(--accent)}',
    '.slide .md-ic.off{visibility:hidden}',
    /* 편집할 때만 */
    '.slide.editing .tc.empty::before{content:attr(data-ph);color:var(--muted);opacity:.65;pointer-events:none}',
    '.slide.editing .el-text.blank{outline:2px dashed var(--line);outline-offset:-2px}',
    /* 처음에 숨긴 요소: 발표·미리보기에서는 감추고, 편집할 때는 흐리게 */
    '.slide .el.hid{visibility:hidden}',
    '.slide.editing .el.hid{visibility:visible;opacity:.4!important;outline:3px dashed var(--muted);outline-offset:4px}',
    '.slide [data-click]{cursor:pointer}',
    /* 흐리게·강조(발표 때 클릭 단계에 따라 붙음) */
    '.slide .el.fx-t{transition:opacity var(--ed,200ms) cubic-bezier(.2,0,0,1),scale var(--ed,200ms) cubic-bezier(.2,0,0,1)}',
    '.slide .el.fx-t .tc,.slide .el.fx-t .tc *{transition:color var(--ed,200ms)}',
    '.slide .el.fx-t>svg *{transition:fill var(--ed,200ms),stroke var(--ed,200ms)}',
    '.slide .el.dim{opacity:.3!important}',
    '.slide .el.emph-g{scale:1.08}',
    '.slide .el-text.emph-c .tc,.slide .el-text.emph-c .tc *{color:var(--accent)!important}',
    '.slide .el-shape.emph-c>svg [fill]:not([fill=none]){fill:var(--accent)}',
    '.slide .el-shape.emph-c>svg line{stroke:var(--accent)}',
    '.slide [data-click]:focus-visible{outline:6px solid var(--accent);outline-offset:6px}',
    '.slide .fx-b{position:absolute;left:-14px;top:-14px;min-width:40px;height:40px;padding:0 10px;border-radius:20px;background:#16202a;color:#fff;font:700 24px/40px system-ui,sans-serif;text-align:center;pointer-events:none;z-index:5}'
  ].join('\n');

  /* ---------- 확장 지점: 새 요소 종류, 덧붙이는 CSS, 그리기 끼어들기 ---------- */
  var TYPES = {};
  var HOOKS = { el: [], slide: [] };
  // def.html(e, edit, play) → 요소 안쪽 HTML(빈 문자열이면 그리지 않음)
  function defType(name, def) {
    if (typeof name !== 'string' || !def || typeof def.html !== 'function') throw new Error('Render.defType: html 함수가 필요합니다');
    TYPES[name] = def;
  }
  function hook(name, fn) {
    if (!HOOKS[name] || typeof fn !== 'function') throw new Error('Render.hook: el 또는 slide만 됩니다');
    HOOKS[name].push(fn);
  }
  // 슬라이드 그리기용 CSS를 덧붙인다. 내보낸 HTML에도 들어간다(Render.CSS를 읽으므로).
  function addCSS(css) {
    CSS += '\n' + css;
    R.CSS = CSS;
    var st = document.getElementById('slide-css');
    if (st) st.textContent = CSS;
  }
  // 끼어들기 함수들의 결과를 하나로 모은다. 한 개가 오류를 내도 나머지는 그린다.
  function runHooks(kind, a, ctx) {
    var r = { style: '', cls: '', attrs: '', skip: false, inner: null, before: '', after: '' };
    HOOKS[kind].forEach(function (fn) {
      var o;
      try { o = fn(a, ctx); } catch (x) { if (window.console) console.error(x); return; }
      if (!o) return;
      if (o.style) r.style += ';' + String(o.style).replace(/^;+|;+$/g, '');
      if (o.cls) r.cls += ' ' + String(o.cls).trim();
      if (o.attrs) r.attrs += ' ' + String(o.attrs).trim();
      if (o.skip) r.skip = true;
      if (typeof o.inner === 'string') r.inner = o.inner;
      if (o.before) r.before += o.before;
      if (o.after) r.after += o.after;
    });
    return r;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 도형 모양 ---------- */
  // 선 모양: true는 예전 점선 그대로, 'dot'은 둥근 점, 'long'은 긴 점선
  function dashAttr(d, w) {
    if (!d) return '';
    if (d === 'dot') return ' stroke-dasharray="0.1 ' + (w * 2) + '" stroke-linecap="round"';
    if (d === 'long') return ' stroke-dasharray="' + (w * 6) + ' ' + (w * 3) + '"';
    return ' stroke-dasharray="' + (w * 3) + ' ' + (w * 2) + '"';
  }
  function shapeSVG(e) {
    var w = e.w, h = e.h, sw = e.stroke !== 'none' ? e.sw : 0, i = sw / 2;
    var x0 = i, y0 = i, x1 = Math.max(i, w - i), y1 = Math.max(i, h - i), cx = w / 2, cy = h / 2;
    var fill = Model.css(e.fill), stroke = Model.css(e.stroke);
    var paint = ' fill="' + (fill === 'none' ? 'none' : esc(fill)) + '" stroke="' + (sw ? esc(stroke) : 'none') + '" stroke-width="' + sw + '"' +
      (e.dash && sw ? dashAttr(e.dash, sw) : '') + ' stroke-linejoin="round"';
    var P = function (pts) { return '<path d="M' + pts.map(function (p) { return (+p[0].toFixed(2)) + ' ' + (+p[1].toFixed(2)); }).join(' L') + ' Z"' + paint + '/>'; };
    var g;
    switch (e.kind) {
      case 'round': var r = Math.min(e.r, (x1 - x0) / 2, (y1 - y0) / 2);
        g = '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" rx="' + r + '"' + paint + '/>'; break;
      case 'ellipse': g = '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + Math.max(0, cx - i) + '" ry="' + Math.max(0, cy - i) + '"' + paint + '/>'; break;
      case 'triangle': g = P([[cx, y0], [x1, y1], [x0, y1]]); break;
      case 'rtriangle': g = P([[x0, y0], [x1, y1], [x0, y1]]); break;
      case 'diamond': g = P([[cx, y0], [x1, cy], [cx, y1], [x0, cy]]); break;
      case 'hexagon': var k = Math.min(w * 0.25, h * 0.5); g = P([[x0 + k, y0], [x1 - k, y0], [x1, cy], [x1 - k, y1], [x0 + k, y1], [x0, cy]]); break;
      case 'arrowR': var hw = Math.min(w * 0.45, h * 0.9), t = h * 0.25;
        g = P([[x0, y0 + t], [x1 - hw, y0 + t], [x1 - hw, y0], [x1, cy], [x1 - hw, y1], [x1 - hw, y1 - t], [x0, y1 - t]]); break;
      case 'arrowL': var hw2 = Math.min(w * 0.45, h * 0.9), t2 = h * 0.25;
        g = P([[x1, y0 + t2], [x0 + hw2, y0 + t2], [x0 + hw2, y0], [x0, cy], [x0 + hw2, y1], [x0 + hw2, y1 - t2], [x1, y1 - t2]]); break;
      case 'chevron': var c = Math.min(w * 0.4, h * 0.5); g = P([[x0, y0], [x1 - c, y0], [x1, cy], [x1 - c, y1], [x0, y1], [x0 + c, cy]]); break;
      case 'star':
        var pts = [];
        for (var n = 0; n < 10; n++) {
          var a = -Math.PI / 2 + n * Math.PI / 5, k2 = n % 2 ? 0.45 : 1;
          pts.push([cx + (cx - i) * k2 * Math.cos(a), cy + (cy - i) * k2 * Math.sin(a) + (cy - i) * 0.1]);
        }
        g = P(pts); break;
      case 'callout': var bh = y1 - h * 0.22, rc = Math.min(e.r, (x1 - x0) / 4, (bh - y0) / 3);
        g = '<path d="M' + (x0 + rc) + ' ' + y0 + ' H' + (x1 - rc) + ' Q' + x1 + ' ' + y0 + ' ' + x1 + ' ' + (y0 + rc) + ' V' + (bh - rc) + ' Q' + x1 + ' ' + bh + ' ' + (x1 - rc) + ' ' + bh +
          ' H' + (w * 0.36) + ' L' + (w * 0.2) + ' ' + y1 + ' L' + (w * 0.24) + ' ' + bh + ' H' + (x0 + rc) + ' Q' + x0 + ' ' + bh + ' ' + x0 + ' ' + (bh - rc) + ' V' + (y0 + rc) + ' Q' + x0 + ' ' + y0 + ' ' + (x0 + rc) + ' ' + y0 + ' Z"' + paint + '/>'; break;
      case 'pill': var rp = Math.min(x1 - x0, y1 - y0) / 2;
        g = '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" rx="' + rp + '"' + paint + '/>'; break;
      case 'pentagon': var pw = x1 - x0, ph = y1 - y0;
        g = P([[cx, y0], [x1, y0 + ph * 0.38], [x1 - pw * 0.19, y1], [x0 + pw * 0.19, y1], [x0, y0 + ph * 0.38]]); break;
      case 'octagon': var ok = Math.min(x1 - x0, y1 - y0) * 0.29;
        g = P([[x0 + ok, y0], [x1 - ok, y0], [x1, y0 + ok], [x1, y1 - ok], [x1 - ok, y1], [x0 + ok, y1], [x0, y1 - ok], [x0, y0 + ok]]); break;
      case 'plus': var ax = (x1 - x0) / 3, ay = (y1 - y0) / 3;
        g = P([[x0 + ax, y0], [x1 - ax, y0], [x1 - ax, y0 + ay], [x1, y0 + ay], [x1, y1 - ay], [x1 - ax, y1 - ay], [x1 - ax, y1], [x0 + ax, y1], [x0 + ax, y1 - ay], [x0, y1 - ay], [x0, y0 + ay], [x0 + ax, y0 + ay]]); break;
      case 'parallelogram': var pk = Math.min((x1 - x0) * 0.25, (x1 - x0) * 0.5);
        g = P([[x0 + pk, y0], [x1, y0], [x1 - pk, y1], [x0, y1]]); break;
      case 'trapezoid': var tk = (x1 - x0) * 0.2;
        g = P([[x0 + tk, y0], [x1 - tk, y0], [x1, y1], [x0, y1]]); break;
      case 'arrowU': var uh = Math.min(h * 0.45, w * 0.9), ut = w * 0.25;
        g = P([[x0 + ut, y1], [x0 + ut, y0 + uh], [x0, y0 + uh], [cx, y0], [x1, y0 + uh], [x1 - ut, y0 + uh], [x1 - ut, y1]]); break;
      case 'arrowD': var dh = Math.min(h * 0.45, w * 0.9), dt = w * 0.25;
        g = P([[x0 + dt, y0], [x0 + dt, y1 - dh], [x0, y1 - dh], [cx, y1], [x1, y1 - dh], [x1 - dt, y1 - dh], [x1 - dt, y0]]); break;
      case 'arrowLR': var lh = Math.min(w * 0.3, h * 0.9), lt = h * 0.25;
        g = P([[x0, cy], [x0 + lh, y0], [x0 + lh, y0 + lt], [x1 - lh, y0 + lt], [x1 - lh, y0], [x1, cy], [x1 - lh, y1], [x1 - lh, y1 - lt], [x0 + lh, y1 - lt], [x0 + lh, y1]]); break;
      case 'ring': var rx = Math.max(0, (x1 - x0) / 2), ry = Math.max(0, (y1 - y0) / 2), th = Math.min(rx, ry) * 0.45, ix = Math.max(0, rx - th), iy = Math.max(0, ry - th);
        g = '<path fill-rule="evenodd" d="M' + (cx - rx) + ' ' + cy + ' a' + rx + ' ' + ry + ' 0 1 0 ' + (rx * 2) + ' 0 a' + rx + ' ' + ry + ' 0 1 0 ' + (-rx * 2) + ' 0 Z M' + (cx - ix) + ' ' + cy +
          ' a' + ix + ' ' + iy + ' 0 1 0 ' + (ix * 2) + ' 0 a' + ix + ' ' + iy + ' 0 1 0 ' + (-ix * 2) + ' 0 Z"' + paint + '/>'; break;
      case 'cylinder': var cw = Math.max(0, (x1 - x0) / 2), ce = Math.min((y1 - y0) * 0.16, cw);
        g = '<path d="M' + x0 + ' ' + (y0 + ce) + ' V' + (y1 - ce) + ' A' + cw + ' ' + ce + ' 0 0 0 ' + x1 + ' ' + (y1 - ce) + ' V' + (y0 + ce) + ' Z"' + paint + '/>' +
          '<ellipse cx="' + cx + '" cy="' + (y0 + ce) + '" rx="' + cw + '" ry="' + ce + '"' + paint + '/>'; break;
      case 'bracketL': case 'bracketR':
        // 선만 그린다(채우기 없음). 팔 길이는 상자 너비 안에서 높이의 일부로 제한
        var bl = Math.min(x1 - x0, Math.max(8, (y1 - y0) * 0.12)), bp = paint.replace(/ fill="[^"]*"/, ' fill="none"');
        g = e.kind === 'bracketL' ? '<path d="M' + (x0 + bl) + ' ' + y0 + ' H' + x0 + ' V' + y1 + ' H' + (x0 + bl) + '"' + bp + '/>' :
          '<path d="M' + (x1 - bl) + ' ' + y0 + ' H' + x1 + ' V' + y1 + ' H' + (x1 - bl) + '"' + bp + '/>'; break;
      case 'line': case 'arrowLine': case 'elbow': case 'elbowArrow':
        var lw = Math.max(1, e.sw), hs = lw * 3.2, ah = e.ah === 'open' || e.ah === 'dot' ? e.ah : 'tri', ar = lw * 1.6, pad = ah === 'open' ? lw * 0.6 : ah === 'dot' ? ar * 2 : hs;
        var ax0 = e.arrowS ? pad : 0, ax1 = e.arrowE ? w - pad : w, elb = e.kind === 'elbow' || e.kind === 'elbowArrow';
        var col = esc(stroke === 'none' ? 'var(--ink)' : stroke);
        if (elb) {
          // 가로-세로-가로로 꺾인다. 위·아래는 선 굵기의 절반만큼 띄워 잘리지 않게 한다
          var ey0 = Math.min(lw / 2, h / 2), ey1 = Math.max(h - lw / 2, h / 2);
          g = '<path d="M' + ax0 + ' ' + ey0 + ' H' + (w / 2) + ' V' + ey1 + ' H' + ax1 + '" fill="none" stroke="' + col + '" stroke-width="' + lw + '"' + dashAttr(e.dash, lw) + ' stroke-linejoin="round"' +
            (e.dash === 'dot' ? '' : ' stroke-linecap="' + (e.arrowS || e.arrowE ? 'butt' : 'round') + '"') + '/>';
          var ya = ey0, yb = ey1;
        } else {
          g = '<line x1="' + ax0 + '" y1="' + cy + '" x2="' + ax1 + '" y2="' + cy + '" stroke="' + col + '" stroke-width="' + lw + '"' +
            (e.dash ? (e.dash === true ? ' stroke-dasharray="' + (lw * 3) + ' ' + (lw * 2) + '"' : dashAttr(e.dash, lw)) : '') + (e.dash === 'dot' ? '' : ' stroke-linecap="' + (e.arrowS || e.arrowE ? 'butt' : 'round') + '"') + '/>';
          ya = yb = cy;
        }
        // 화살표 머리: 끝은 오른쪽을 향하고(yb), 시작은 왼쪽을 향한다(ya)
        var head = function (tx, ty, dir) {
          if (ah === 'open') return '<path d="M' + (tx - dir * hs) + ' ' + (ty - hs * 0.6) + ' L' + tx + ' ' + ty + ' L' + (tx - dir * hs) + ' ' + (ty + hs * 0.6) + '" fill="none" stroke="' + col + '" stroke-width="' + lw + '" stroke-linecap="round" stroke-linejoin="round"/>';
          if (ah === 'dot') return '<circle cx="' + (tx - dir * ar) + '" cy="' + ty + '" r="' + ar + '" fill="' + col + '"/>';
          return '<path d="M' + tx + ' ' + ty + ' L' + (tx - dir * hs) + ' ' + (ty - hs * 0.6) + ' L' + (tx - dir * hs) + ' ' + (ty + hs * 0.6) + ' Z" fill="' + col + '"/>';
        };
        if (e.arrowE) g += head(ah === 'open' ? w - lw * 0.6 : w, yb, 1);
        if (e.arrowS) g += head(ah === 'open' ? lw * 0.6 : 0, ya, -1);
        break;
      default: g = '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '"' + paint + '/>';
    }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' + g + '</svg>';
  }

  function textStyle(s) {
    return 'font-size:' + s.fs + 'px;font-weight:' + s.fw + ';color:' + esc(Model.css(s.color)) + ';text-align:' + s.align + ';line-height:' + s.lh +
      ';font-family:' + FF[Model.own(FF, s.ff) ? s.ff : 'sans'].replace(/"/g, "'") + (s.ls ? ';letter-spacing:' + s.ls + 'em' : '') +
      (s.fi ? ';font-style:italic' : '') + (s.td ? ';text-decoration:' + s.td : '') + (s.ps ? ';--ps:' + s.ps + 'em' : '');
  }
  function isEmpty(html) { return !html || (!Model.plain(html) && !/<li/i.test(html)); }
  function textBox(e, edit) {
    var s = e.s, empty = isEmpty(e.html);
    var jc = s.valign === 'middle' ? 'center' : s.valign === 'bottom' ? 'flex-end' : 'flex-start';
    return '<div class="tx" style="justify-content:' + jc + ';padding:' + s.pad + 'px">' +
      '<div class="tc' + (edit && empty ? ' empty' : '') + '" style="' + textStyle(s) + '"' + (edit ? ' data-ph="' + esc(e.ph || (e.type === 'text' ? '텍스트를 입력하세요' : '')) + '"' : '') + '>' +
      (e.html || '') + '</div></div>';
  }

  function elTransform(e) {
    var t = '';
    if (e.t3d && (e.t3d.rx || e.t3d.ry)) t = 'perspective(' + (e.t3d.p || 1600) + 'px) rotateX(' + (e.t3d.rx || 0) + 'deg) rotateY(' + (e.t3d.ry || 0) + 'deg)';
    if (e.rot) t += (t ? ' ' : '') + 'rotate(' + e.rot + 'deg)';
    return t;
  }
  var ACT_LABEL = { go: '눌러서 다른 장으로', next: '눌러서 다음 장으로', prev: '눌러서 이전 장으로', first: '눌러서 처음으로', last: '눌러서 끝으로', back: '눌러서 돌아가기', url: '눌러서 웹 주소 열기', toggle: '눌러서 펼치기' };
  // opts = { deck, index }: 끼어들기 함수가 발표 전체와 장 번호를 볼 수 있게(없어도 된다)
  function elHTML(e, edit, play, opts) {
    var tf = elTransform(e);
    var st = 'left:' + e.x + 'px;top:' + e.y + 'px;width:' + e.w + 'px;height:' + e.h + 'px' +
      (tf ? ';transform:' + tf : '') + (e.op != null && e.op < 1 ? ';opacity:' + e.op : '') +
      (e.shadow ? ';filter:drop-shadow(0 10px 18px rgba(0,0,0,.28))' : '');
    var inner = '', cls = 'el el-' + e.type;
    if (Model.own(TYPES, e.type)) {
      inner = TYPES[e.type].html(e, edit, play, opts) || '';
      if (!inner) return '';
    } else if (e.type === 'text') {
      var empty = isEmpty(e.html);
      if (empty && !edit) return '';
      if (empty) cls += ' blank';
      inner = textBox(e, edit);
    } else if (e.type === 'shape') {
      var line = e.kind === 'line' || e.kind === 'arrowLine' || e.kind === 'elbow' || e.kind === 'elbowArrow';
      inner = shapeSVG(e) + (!line && (e.html || edit) ? textBox(e, edit) : '');
    } else if (e.type === 'image') {
      if (e.src) inner = '<img src="' + esc(e.src) + '" alt="' + esc(e.alt) + '" draggable="false" style="object-fit:' + e.fit + (e.r ? ';border-radius:' + e.r + 'px' : '') + '">';
      else if (edit) inner = '<div class="img-ph">그림 넣기<br>두 번 눌러 고르기</div>';
      else return '';
    } else if (e.type === 'media') {
      var r2 = mediaInner(e, edit, play);
      if (!r2) return '';
      inner = r2;
    }
    var at = '';
    if (e.anim) at += ' data-step="' + e.anim.step + '" data-anim="' + esc(JSON.stringify(e.anim)) + '"';
    if (e.exit) { at += ' data-exit="' + esc(JSON.stringify(e.exit)) + '"'; cls += ' fx-t'; }
    if (e.emph) { at += ' data-emph="' + esc(JSON.stringify(e.emph)) + '"'; cls += ' fx-t'; }
    if (e.hide) { at += ' data-hide=""'; cls += ' hid'; }
    if (e.act) {
      at += ' data-click="' + esc(JSON.stringify(e.act)) + '"';
      if (play) {
        var lab = Model.plain(e.html || '') || e.alt || '';
        at += ' tabindex="0" role="' + (e.act.t === 'url' ? 'link' : 'button') + '" aria-label="' + esc((lab ? lab.slice(0, 60) + ', ' : '') + (Model.own(ACT_LABEL, e.act.t) ? ACT_LABEL[e.act.t] : '')) + '"';
      }
    }
    if (e.type === 'media' && play) {
      var yt = e.url ? Model.ytId(e.url) : '';
      at += ' data-media="' + esc(JSON.stringify({ kind: e.kind, play: e.play, pstep: e.pstep || 0, bg: !!e.bg, loop: !!e.loop, yt: yt })) + '"';
    }
    var steps = [];
    if (e.type === 'media' && e.play === 'step') steps.push('▶' + e.pstep);
    if (e.anim && !e.hide) steps.push(e.anim.step);
    if (e.emph) steps.push(e.emph.step + '!');
    if (e.exit) steps.push(e.exit.step + (e.exit.t === 'dim' ? '-' : '×'));
    if (e.act) steps.push('↗');
    var badge = edit && steps.length ? '<span class="fx-b" aria-hidden="true">' + steps.join(' ') + '</span>' : '';
    if (HOOKS.el.length) {
      var hr = runHooks('el', e, { edit: !!edit, play: !!play, deck: opts && opts.deck, index: opts && opts.index });
      if (hr.skip) return '';
      st += hr.style; cls += hr.cls; at += hr.attrs;
      if (hr.inner !== null) inner = hr.inner;
    }
    return '<div class="' + cls + '" data-id="' + esc(e.id) + '"' + at + ' style="' + st + '">' + inner + badge + '</div>';
  }

  // 유튜브 미리보기 그림 + '유튜브에서 보기' (내보낸 HTML에도 그대로 넣으므로 바깥 변수를 쓰지 않는다)
  function ytPoster(yt, lab) {
    return '<a class="md md-yp" href="https://www.youtube.com/watch?v=' + yt + '" target="_blank" rel="noopener" aria-label="' + (lab || '유튜브 영상') + ' 유튜브 새 창에서 보기">' +
      '<img src="https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg" alt="" onerror="this.remove()">' +
      '<span class="md-yb"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>유튜브에서 보기</span></a>';
  }
  var ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';
  var ICON_SOUND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  // 영상·소리 요소 안쪽. 편집: 첫 장면 또는 이름표 / 발표: 실제 재생 요소 / 그 밖(작은 그림·인쇄): 이름표
  function mediaInner(e, edit, play) {
    var src = e.src || e.url, yt = e.url ? Model.ytId(e.url) : '', lab = esc(e.alt || '');
    if (!src) return edit ? '<div class="md-ph">' + (e.kind === 'audio' ? ICON_SOUND + '소리 넣기' : ICON_PLAY + '영상 넣기') + '<span style="font-size:24px;opacity:.7">두 번 눌러 고르기</span></div>' : '';
    if (e.kind === 'audio') {
      var ic = '<div class="md-ic' + (play && !e.icon ? ' off' : '') + '"' + (play ? ' role="button" tabindex="0" aria-label="' + (lab || '소리') + ' 재생·멈춤"' : ' aria-hidden="true"') + '>' + ICON_SOUND + '</div>';
      return ic + (play ? '<audio class="md" preload="auto" src="' + esc(src) + '"' + (e.loop ? ' loop' : '') + ' hidden></audio>' : '');
    }
    if (play) {
      if (yt) {
        // 파일로 연 HTML(file://)에서는 유튜브가 주소 정보를 받지 못해 '동영상 플레이어 구성 오류'를 낸다.
        // 이때는 미리보기 그림을 보여 주고 누르면 유튜브 새 창에서 재생한다.
        if (typeof location !== 'undefined' && location.protocol === 'file:') return ytPoster(yt, lab);
        var q = 'enablejsapi=1&rel=0&playsinline=1' + (e.play === 'auto' ? '&autoplay=1' : '') + (e.muted ? '&mute=1' : '') + (e.loop ? '&loop=1&playlist=' + yt : '');
        // 파일로 연 HTML 등에서 유튜브가 막힐 때를 위해 새 창으로 여는 링크를 함께 둔다
        return '<iframe class="md" src="https://www.youtube-nocookie.com/embed/' + yt + '?' + q + '" title="' + (lab || '유튜브 영상') + '" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>' +
          '<a class="md-yt" href="https://www.youtube.com/watch?v=' + yt + '" target="_blank" rel="noopener">유튜브에서 열기</a>';
      }
      return '<video class="md" preload="auto" playsinline src="' + esc(src) + '"' + (e.play === 'manual' ? ' controls' : '') + (e.loop ? ' loop' : '') + (e.muted ? ' muted' : '') +
        (lab ? ' aria-label="' + lab + '"' : '') + '></video>';
    }
    if (edit && !yt) return '<video class="md" preload="metadata" muted playsinline src="' + esc(src) + (e.src ? '' : '#t=0.5') + '"></video>';
    return '<div class="md-ph">' + ICON_PLAY + (yt ? '유튜브 영상' : '영상') + (lab ? '<span style="font-size:24px;opacity:.75">' + lab + '</span>' : '') + '</div>';
  }

  function slideHTML(s, theme, opts) {
    var edit = !!(opts && opts.edit), play = !!(opts && opts.play), eo = { deck: opts && opts.deck, index: opts && opts.index, theme: theme, bg: s.bg };
    var sh = HOOKS.slide.length ? runHooks('slide', s, { edit: edit, play: play, deck: eo.deck, index: eo.index }) : null;
    var bg = (s.bg ? 'background-color:' + esc(Model.css(s.bg)) + ';' : '') + (s.bgImage ? 'background-image:url(' + esc(s.bgImage) + ');' : '');
    var sst = bg + (sh && sh.style ? sh.style.replace(/^;/, '') + ';' : '');
    return '<div class="slide' + (edit ? ' editing' : '') + (sh ? sh.cls : '') + '" data-theme="' + esc(theme || 'light') + '"' + (sst ? ' style="' + sst + '"' : '') + (sh ? sh.attrs : '') +
      (s.tr ? ' data-tr="' + esc(JSON.stringify(s.tr)) + '"' : '') +
      (opts && opts.label ? (play ? ' role="group" aria-roledescription="슬라이드"' : ' role="img"') + ' aria-label="' + esc(opts.label) + '"' : '') + '>' +
      (sh ? sh.before : '') +
      (s.els || []).map(function (e) { return elHTML(e, edit, play, eo); }).join('') +
      (sh ? sh.after : '') + '</div>';
  }

  // 틀 크기에 맞춰 슬라이드 배율을 정한다
  var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { setScale(e.target); });
  }) : null;
  function setScale(box) {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w) return;
    var s = h ? Math.min(w / 1920, h / 1080) : w / 1920;
    box.style.setProperty('--s', s);
    box.style.setProperty('--ox', ((w - 1920 * s) / 2) + 'px');
    box.style.setProperty('--oy', (h ? (h - 1080 * s) / 2 : 0) + 'px');
    box._s = s; box._ox = (w - 1920 * s) / 2; box._oy = h ? (h - 1080 * s) / 2 : 0;
    if (box.onscale) box.onscale(s);
  }
  function fit(box) { setScale(box); if (ro) ro.observe(box); }
  if (!ro) window.addEventListener('resize', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.fit'), setScale);
  });

  function injectCSS() {
    if (document.getElementById('slide-css')) return;
    var st = document.createElement('style');
    st.id = 'slide-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  var R = { THEMES: THEMES, FF: FF, CSS: CSS, defType: defType, addCSS: addCSS, hook: hook, esc: esc, slideHTML: slideHTML, elHTML: elHTML, elTransform: elTransform, shapeSVG: shapeSVG, textStyle: textStyle, isEmpty: isEmpty, fit: fit, injectCSS: injectCSS, ytPoster: ytPoster };
  return R;
})();
