/* 차트: 세로·가로·누적 막대, 꺾은선, 도넛. 순수 SVG로 그리고, 값 입력 창에서 엑셀 범위를 붙여 넣을 수 있다. */
(function () {
  'use strict';

  var KINDS = ['bar', 'hbar', 'stack', 'line', 'donut'];
  var KIND_NAME = { bar: '세로 막대', hbar: '가로 막대', stack: '누적 막대', line: '꺾은선', donut: '도넛' };
  var MAX_CATS = 30, MAX_SER = 8, LIMIT = { bar: 15, hbar: 15, stack: 15, line: 6, donut: 5 };
  var VAR = { primary: 'var(--primary)', accent: 'var(--accent)', ink: 'var(--ink)', muted: 'var(--muted)', line: 'var(--line)', soft: 'var(--soft)', bg: 'var(--bg)' };

  /* ---------- 자료 정리(파일에서 읽은 값을 믿지 않는다) ---------- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function numOr(v, d, a, b) { v = typeof v === 'string' ? parseFloat(v) : v; return typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d; }
  function str(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n); }
  // 숫자 또는 "1,234" 같은 글자만 숫자로. 그 밖은 빈 값(null)
  function toNum(v) {
    if (typeof v === 'string') {
      var s = v.replace(/[,\s]/g, '');
      if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
      v = parseFloat(s);
    }
    return typeof v === 'number' && isFinite(v) ? clamp(v, -1e12, 1e12) : null;
  }
  function cleanData(e) {
    e = e || {};
    var cats = Array.isArray(e.cats) ? e.cats.slice(0, MAX_CATS).map(function (c) { return str(c, 40); }) : [];
    if (!cats.length) cats = ['항목 1'];
    var src = Array.isArray(e.series) ? e.series.slice(0, MAX_SER) : [];
    var series = src.map(function (s, i) {
      s = s && typeof s === 'object' ? s : {};
      var vals = Array.isArray(s.vals) ? s.vals : [], out = [];
      for (var k = 0; k < cats.length; k++) out.push(toNum(vals[k]));
      return { name: str(s.name, 40) || ('계열 ' + (i + 1)), vals: out };
    });
    if (!series.length) series = [{ name: '계열 1', vals: cats.map(function () { return null; }) }];
    var o = e.opt && typeof e.opt === 'object' ? e.opt : {};
    var hc = Math.round(numOr(o.hiCat, -1, -1, 1000)), hs = Math.round(numOr(o.hiSer, -1, -1, 1000));
    return {
      kind: KINDS.indexOf(e.kind) > -1 ? e.kind : 'bar', cats: cats, series: series,
      opt: {
        title: str(o.title, 80), unit: str(o.unit, 12), src: str(o.src, 120),
        labels: o.labels !== false, legend: ['auto', 'on', 'off'].indexOf(o.legend) > -1 ? o.legend : 'auto',
        hiCat: hc < cats.length ? hc : -1, hiSer: hs < series.length ? hs : -1,
        sort: o.sort === true, grid: o.grid === true,
        fs: Math.round(numOr(o.fs, 28, 24, 80)), digits: Math.round(numOr(o.digits, 0, 0, 3))
      }
    };
  }
  function defOpt() { return { title: '', unit: '', src: '', labels: true, legend: 'auto', hiCat: -1, hiSer: -1, sort: false, grid: false, fs: 28, digits: 0 }; }

  Model.defType('chart', {
    clean: function (e, base) { return cleanData(e); },
    plain: function (e) {
      var o = e.opt || {};
      return [o.title, (e.cats || []).join(' '), (e.series || []).map(function (s) { return s.name; }).join(' ')].filter(Boolean).join(' ');
    },
    name: '차트'
  });

  /* ---------- 그리기 도우미 ---------- */
  function esc(s) { return Render.esc(s); }
  function r1(v) { return isFinite(v) ? Math.round(v * 10) / 10 : 0; }
  // 글자 너비 어림(글꼴을 모르므로): 한글·한자는 1칸, 숫자·영문은 좁게
  function tw(s, fs) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      w += c > 0x2e7f ? 1 : c === 32 ? 0.3 : c >= 48 && c <= 57 ? 0.58 : c >= 65 && c <= 90 ? 0.66 : c === 44 || c === 46 ? 0.3 : 0.54;
    }
    return w * fs;
  }
  function fitText(s, maxW, fs) {
    if (tw(s, fs) <= maxW) return s;
    while (s.length > 1 && tw(s + '…', fs) > maxW) s = s.slice(0, -1);
    return s + '…';
  }
  // 너비에 맞춰 줄바꿈(공백 먼저, 안 되면 글자 단위). 줄 수를 넘으면 끝을 줄임표로
  function wrap(s, maxW, fs, maxLines) {
    if (tw(s, fs) <= maxW) return [s];
    var words = s.split(/\s+/), lines = [], cur = '';
    words.forEach(function (wd) {
      var t = cur ? cur + ' ' + wd : wd;
      if (tw(t, fs) <= maxW) { cur = t; return; }
      if (cur) lines.push(cur);
      cur = wd;
      while (tw(cur, fs) > maxW && cur.length > 1) {
        var k = cur.length; while (k > 1 && tw(cur.slice(0, k), fs) > maxW) k--;
        lines.push(cur.slice(0, k)); cur = cur.slice(k);
      }
    });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = fitText(lines[maxLines - 1] + '…', maxW, fs); }
    return lines;
  }
  function fnum(v, d) {
    var s = Math.abs(v).toFixed(d), p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 && +s !== 0 ? '-' : '') + p.join('.');
  }
  function nice(lo, hi, ticks) {
    if (hi <= lo) hi = lo + 1;
    var rough = (hi - lo) / ticks, mag = Math.pow(10, Math.floor(Math.log(rough) / Math.LN10)), step = mag, m = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < m.length; i++) { step = m[i] * mag; if (step >= rough * 0.999) break; }
    var a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step;
    if (b <= a) b = a + step;
    return { lo: a, hi: b, step: step, n: Math.min(40, Math.round((b - a) / step)) };
  }
  function stepDec(step) { if (step >= 1 && Math.abs(step - Math.round(step)) < 1e-9) return 0; return clamp(Math.ceil(-Math.log(step) / Math.LN10 - 1e-9), 0, 3) || 1; }
  function tx(s, x, y, size, fill, o) {
    o = o || {};
    return '<text x="' + r1(x) + '" y="' + r1(y) + '" font-size="' + r1(size) + '" fill="' + fill + '"' + (o.a ? ' text-anchor="' + o.a + '"' : '') +
      (o.w ? ' font-weight="' + o.w + '"' : '') + (o.cls ? ' class="' + o.cls + '"' : '') + '>' + esc(s) + '</text>';
  }
  function ln(x1, y1, x2, y2, stroke, sw, o) {
    o = o || {};
    return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' +
      (o.op != null ? ' stroke-opacity="' + o.op + '"' : '') + (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + (o.cls ? ' class="' + o.cls + '"' : '') + '/>';
  }
  /* 색 단계: 자료 그래픽(막대·조각·선·표식·범례 네모)은 바탕과 3:1 이상이어야 한다.
     불투명도 고정값 대신, 바탕색과 섞어서 "바탕과의 대비가 목표가 되는 색"을 계산한다.
     한 단계 = [테마 색 이름, 세기 f]. f=0은 3:1을 겨우 넘는 가장 옅은 색, f=1은 섞지 않은 원색. */
  var MIN_CR = 3.2;     // 3:1에 여유를 둔 값(글자 크기 반올림 등으로 떨어지지 않게)
  var LV = [['primary', 1], ['muted', 0], ['primary', 0.1], ['muted', 0.6], ['primary', 0.5], ['ink', 0.25], ['muted', 1], ['ink', 0.6]];
  var GR = [0.2, 0, 0.35, 0.1, 0.275, 0.45, 0.15];    // 강조가 있을 때 나머지의 무채색 단계(강조색보다 늘 옅다)
  var DIM = 0.3;        // 항목 강조 때 강조 아닌 항목: 세기를 이만큼으로 줄임
  function hexOf(c) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c == null ? '' : c).trim());
    if (!m) return null;
    var h = m[1].toLowerCase();
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return h;
  }
  function rgbOf(h) { return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function hexFrom(rgb) { return '#' + rgb.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function lumOf(rgb) {
    var v = rgb.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function ratio(a, b) { var x = lumOf(a), y = lumOf(b); if (x < y) { var t = x; x = y; y = t; } return (x + 0.05) / (y + 0.05); }
  function mixTo(a, b, t) { return [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)]; }   // t = a의 몫
  // 일곱 색이 모두 #rrggbb 로 정해져 있을 때만 계산할 수 있다(아니면 null → 섞지 않고 원색)
  function numColors(c) {
    var k = {}, ok = true;
    ['primary', 'accent', 'ink', 'muted', 'line', 'soft', 'bg'].forEach(function (n) { var h = hexOf(c && c[n]); if (h) k[n] = rgbOf(h); else ok = false; });
    return ok ? k : null;
  }
  var DASH = ['', '16 9', '3 9', '18 7 3 7', '30 9', '3 4', '10 6 3 6 3 6', '22 6'];
  var MARK = ['circle', 'square', 'triangle', 'diamond', 'cross', 'ring', 'tridown', 'plus'];
  function marker(m, x, y, r, fill, C, op) {
    var f = ' class="mk" fill="' + fill + '"' + (op < 1 ? ' fill-opacity="' + op + '"' : '');
    x = r1(x); y = r1(y);
    switch (m) {
      case 'square': return '<rect x="' + r1(x - r) + '" y="' + r1(y - r) + '" width="' + r1(2 * r) + '" height="' + r1(2 * r) + '"' + f + '/>';
      case 'triangle': return '<path d="M' + x + ' ' + r1(y - r * 1.15) + ' L' + r1(x + r * 1.1) + ' ' + r1(y + r * 0.9) + ' L' + r1(x - r * 1.1) + ' ' + r1(y + r * 0.9) + ' Z"' + f + '/>';
      case 'tridown': return '<path d="M' + x + ' ' + r1(y + r * 1.15) + ' L' + r1(x + r * 1.1) + ' ' + r1(y - r * 0.9) + ' L' + r1(x - r * 1.1) + ' ' + r1(y - r * 0.9) + ' Z"' + f + '/>';
      case 'diamond': return '<path d="M' + x + ' ' + r1(y - r * 1.3) + ' L' + r1(x + r * 1.3) + ' ' + y + ' L' + x + ' ' + r1(y + r * 1.3) + ' L' + r1(x - r * 1.3) + ' ' + y + ' Z"' + f + '/>';
      case 'cross': return '<path d="M' + r1(x - r) + ' ' + r1(y - r) + ' L' + r1(x + r) + ' ' + r1(y + r) + ' M' + r1(x + r) + ' ' + r1(y - r) + ' L' + r1(x - r) + ' ' + r1(y + r) + '" class="mk" stroke="' + fill + '" stroke-width="3.5" fill="none"/>';
      case 'plus': return '<path d="M' + x + ' ' + r1(y - r * 1.2) + ' L' + x + ' ' + r1(y + r * 1.2) + ' M' + r1(x - r * 1.2) + ' ' + y + ' L' + r1(x + r * 1.2) + ' ' + y + '" class="mk" stroke="' + fill + '" stroke-width="3.5" fill="none"/>';
      case 'ring': return '<circle class="mk" cx="' + x + '" cy="' + y + '" r="' + r1(r * 0.85) + '" fill="' + C.bg + '" stroke="' + fill + '" stroke-width="3.5"/>';
      default: return '<circle cx="' + x + '" cy="' + y + '" r="' + r1(r) + '"' + f + '/>';
    }
  }

  /* ---------- 차트 한 장을 SVG 문자열로 ---------- */
  // C: 실제 색 값 또는 var(--…) 문자열. 요소 크기(e.w × e.h)를 그대로 viewBox로 쓴다.
  // K: C의 실제 색(#rrggbb → 숫자). 없으면 색을 섞지 않고 원색을 쓴다.
  function build(raw, C, K) {
    var d = cleanData(raw), kind = d.kind, cats = d.cats, S = d.series, op = d.opt, n = cats.length, nS = S.length;
    var W = Math.round(numOr(raw && raw.w, 1280, 40, 8000)), H = Math.round(numOr(raw && raw.h, 680, 40, 8000));
    // 글자는 어떤 것도 28px보다 작게 그리지 않는다(자료의 opt.fs는 24까지 허용하지만 그리는 크기만 28 이상)
    var fs = Math.max(28, op.fs), small = Math.max(28, Math.round(fs * 0.82)), pad = Math.round(Math.max(8, fs * 0.3));
    var o = [], top = pad, bot = H - pad, left = pad, right = W - pad;

    function val(si, ci) { return S[si].vals[ci]; }
    // 채움색 위 글자색: 대비가 큰 쪽(바탕색 또는 글자색)
    function onOf(rgb) { return ratio(rgb, K.ink) >= ratio(rgb, K.bg) ? 'ink' : 'bg'; }
    // 한 단계의 색: 테마 색 key를 바탕과 섞어 "대비 = 3.2 + f × (원색 대비 − 3.2)"가 되게 한다.
    // inside: 막대 안에 글자가 들어가면, 그 글자가 4.5:1이 되는 색만 고른다.
    function shade(key, f, inside) {
      var full = { c: C[key], o: 1, on: key === 'ink' || key === 'muted' ? C.bg : C.ink };
      if (!K) return { c: C[key], o: 1, on: key === 'ink' || key === 'muted' ? C.bg : C.ink };
      var base = K[key], top = ratio(base, K.bg);
      if (top < MIN_CR) {                            // 장 바탕이 테마와 달라 이 색이 안 보이면, 바탕과 가장 대비가 큰 테마 색으로
        ['primary', 'accent', 'ink', 'muted', 'line', 'soft'].forEach(function (n) { if (ratio(K[n], K.bg) > top) { top = ratio(K[n], K.bg); base = K[n]; key = n; } });
        full = { c: C[key], o: 1, on: full.on };
      }
      full.on = C[onOf(base)];
      if (f >= 1 || top <= MIN_CR) return full;
      function at(target) {                          // 목표 대비를 처음 넘는 섞음 비율(#rrggbb 로 반올림한 색 기준)
        for (var t = 0; t <= 1.0001; t += 0.01) { var m = mixTo(base, K.bg, t).map(Math.round); if (ratio(m, K.bg) >= target) return m; }
        return base;
      }
      function good(m) { return !inside || ratio(m, K[onOf(m)]) >= 4.55; }
      var target = MIN_CR + Math.max(0, f) * (top - MIN_CR), m = at(target), tg;
      if (!good(m)) {                                // 글자가 안 읽히는 중간 색: 가까운 쪽(옅게 → 진하게)으로 옮긴다
        for (tg = target; tg >= MIN_CR - 0.001 && !good(m); tg -= 0.05) m = at(tg);
        for (tg = target; !good(m) && tg <= top; tg += 0.05) m = at(tg);
      }
      return { c: hexFrom(m), o: 1, on: C[onOf(m)] };
    }
    var inside = kind === 'stack' && op.labels;
    function rawSer(si, dim, up) {
      if (op.hiSer >= 0 && op.hiSer < nS) {
        if (si === op.hiSer) return shade('accent', dim ? DIM : 1, inside);
        return shade('muted', Math.min(1, GR[(si < op.hiSer ? si : si - 1) % GR.length] * (dim ? DIM : 1) + up), inside);
      }
      var l = LV[si % LV.length];
      return shade(l[0], Math.min(1, (dim ? l[1] * DIM : l[1]) + up), inside);
    }
    // 이웃한 계열이 같은 색이 되면(막대 안 글자 때문에 색을 옮긴 경우 등) 세기를 조금씩 올려 구분한다
    var serMemo = {};
    function serStyle(si, dim) {
      var key = si + (dim ? 'd' : ''), st;
      if (serMemo[key]) return serMemo[key];
      st = rawSer(si, dim, 0);
      if (si > 0) { var prev = serStyle(si - 1, dim); for (var k = 1; k <= 8 && st.c === prev.c; k++) st = rawSer(si, dim, k * 0.08); }
      return (serMemo[key] = st);
    }
    function sortKey(ci) {
      if (nS > 1) { var t = 0; S.forEach(function (s) { if (s.vals[ci] != null) t += s.vals[ci]; }); return t; }
      var v = val(0, ci); return v == null ? -Infinity : v;
    }
    function order() {
      var a = []; for (var i = 0; i < n; i++) a.push(i);
      if (op.sort && kind !== 'line') a.sort(function (p, q) { var x = sortKey(p), y = sortKey(q); return (y - x) || (p - q); });
      return a;
    }
    var ord = order();
    var legend = kind !== 'donut' && (op.legend === 'on' || (op.legend === 'auto' && kind !== 'line' && nS >= 2));
    var direct = kind === 'line' && nS >= 2 && op.legend !== 'off' && !legend;
    var has = false; S.forEach(function (s) { s.vals.forEach(function (v) { if (v != null) has = true; }); });

    /* 머리: 제목, 단위, 범례 / 꼬리: 출처 */
    if (op.title) { var ts = Math.round(fs * 1.15); o.push(tx(fitText(op.title, right - left, ts), left, top + ts * 0.95, ts, C.ink, { w: 700 })); top += Math.round(ts * 1.4); }
    if (op.unit) { o.push(tx('단위: ' + op.unit, left, top + small * 0.85, small, C.muted)); top += Math.round(small * 1.45); }
    if (legend) {
      var lx = left, ly = top, rh = Math.round(small * 1.5), sq = Math.round(small * 0.75);
      S.forEach(function (s, si) {
        var st = serStyle(si), w = (kind === 'line' ? 44 : sq) + 8 + tw(s.name, small) + 28;
        if (lx + w > right && lx > left) { lx = left; ly += rh; }
        var cy = ly + rh / 2 - 2;
        if (kind === 'line') {
          o.push(ln(lx, cy, lx + 36, cy, st.c, 4.5, { op: st.o, dash: DASH[si % DASH.length], cls: 'lg' }) + marker(MARK[si % MARK.length], lx + 18, cy, 6, st.c, C, st.o));
          o.push(tx(s.name, lx + 44, cy + small * 0.35, small, C.ink));
        } else {
          o.push('<rect class="lg" x="' + r1(lx) + '" y="' + r1(cy - sq / 2) + '" width="' + sq + '" height="' + sq + '" fill="' + st.c + '"/>');
          o.push(tx(s.name, lx + sq + 8, cy + small * 0.35, small, C.ink));
        }
        lx += w;
      });
      top = ly + rh + 6;
    }
    if (op.src) { o.push(tx(fitText('출처: ' + op.src, right - left, small), left, H - pad - 4, small, C.muted)); bot = H - pad - Math.round(small * 1.5); }

    function stdColor(ci, si) { // 막대 하나의 색
      if (nS === 1 && kind !== 'stack') {
        if (op.hiCat >= 0) return ci === op.hiCat ? shade('accent', 1) : shade('muted', 0.1);
        return shade('primary', 1);
      }
      return serStyle(si, op.hiCat >= 0 && ci !== op.hiCat);
    }
    function rect(x, y, w, h, st, ci, si) {
      return '<rect class="cb" data-i="' + ci + '" data-s="' + si + '" x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(Math.max(0, w)) + '" height="' + r1(Math.max(0, h)) + '" fill="' + st.c + '"' + (st.o < 1 ? ' fill-opacity="' + st.o + '"' : '') + '/>';
    }
    // 가로 눈금의 이름 줄 준비(너무 좁으면 건너뛰며 표시)
    function prepCat(slot) {
      var step = slot >= fs * 1.5 ? 1 : Math.ceil(fs * 1.5 / slot), maxW = slot * step - 8, lines = [], mx = 1;
      ord.forEach(function (ci, p) {
        var l = p % step === 0 ? wrap(cats[ci], Math.max(maxW, fs), fs, 2) : [];
        lines.push(l); if (l.length > mx) mx = l.length;
      });
      return { lines: lines, h: Math.round(mx * fs * 1.25 + 10) };
    }
    function drawCat(cl, x0, slot, yTop) {
      cl.lines.forEach(function (l, p) {
        l.forEach(function (t, k) { o.push(tx(t, x0 + slot * (p + 0.5), yTop + fs * 0.95 + k * fs * 1.25, fs, C.ink, { a: 'middle', cls: 'cn' })); });
      });
    }
    function range(zero) {
      var mn = Infinity, mx = -Infinity;
      if (kind === 'stack') {
        for (var c = 0; c < n; c++) {
          var pp = 0, nn = 0;
          S.forEach(function (s) { var v = s.vals[c]; if (v != null) { if (v >= 0) pp += v; else nn += v; } });
          mx = Math.max(mx, pp); mn = Math.min(mn, nn);
        }
      } else S.forEach(function (s) { s.vals.forEach(function (v) { if (v != null) { mx = Math.max(mx, v); mn = Math.min(mn, v); } }); });
      if (!isFinite(mn)) { mn = 0; mx = 1; }
      if (zero) { mn = Math.min(0, mn); mx = Math.max(0, mx); }
      return { mn: mn, mx: mx };
    }
    function ticksOf(sc) { var t = []; for (var i = 0; i <= sc.n; i++) t.push(sc.lo + i * sc.step); return t; }
    function tickText(v, sc) { return fnum(Math.abs(v) < sc.step * 1e-6 ? 0 : v, Math.max(op.digits, stepDec(sc.step))); }
    function empty(x0, x1, y0, y1) { o.push(tx('값을 넣어 주세요', (x0 + x1) / 2, (y0 + y1) / 2, fs, C.muted, { a: 'middle' })); }

    /* ----- 세로 막대 · 누적 막대 ----- */
    function vbar() {
      var stack = kind === 'stack', rg = range(true), sc = nice(rg.mn, rg.mx, 4), hasNeg = rg.mn < 0;
      var tk = ticksOf(sc), gw = 0;
      if (op.grid) { tk.forEach(function (t) { gw = Math.max(gw, tw(tickText(t, sc), small)); }); gw = Math.round(gw + 12); }
      var x0 = left + gw, x1 = right, slot = (x1 - x0) / n, cl = prepCat(slot);
      var labH = op.labels ? Math.round(fs * 1.3) : 6, yT = top + labH, yB = bot - cl.h - (hasNeg && op.labels ? labH : 0);
      if (yB - yT < 30) yB = yT + 30;
      function Y(v) { return yB - (v - sc.lo) / (sc.hi - sc.lo) * (yB - yT); }
      var tkStep = Math.max(1, Math.ceil(small * 1.25 / Math.max(1, (yB - yT) / sc.n)));   // 눈금 글자가 겹치면 하나씩 건너뜀
      if (op.grid) tk.forEach(function (t, i) {
        o.push(ln(x0, Y(t), x1, Y(t), C.line, 1.5, { cls: 'gl' }));
        if (i % tkStep === 0) o.push(tx(tickText(t, sc), x0 - 8, Y(t) + small * 0.35, small, C.muted, { a: 'end' }));
      });
      var bars = [];
      ord.forEach(function (ci, p) {
        var cx = x0 + slot * (p + 0.5);
        if (stack) {
          var bw = Math.min(slot * 0.62, 260), pos = 0, neg = 0, tot = 0, any = false;
          S.forEach(function (s, si) {
            var v = s.vals[ci]; if (v == null) return;
            any = true; tot += v;
            var a = v >= 0 ? pos : neg, b = a + v; if (v >= 0) pos = b; else neg = b;
            var st = stdColor(ci, si), yy = Math.min(Y(a), Y(b)), hh = Math.abs(Y(a) - Y(b));
            bars.push(rect(cx - bw / 2, yy, bw, hh, st, ci, si));
            var lab = fnum(v, op.digits);
            if (op.labels && hh >= fs * 1.15 && tw(lab, fs) <= bw - 8) bars.push(tx(lab, cx, yy + hh / 2 + fs * 0.35, fs, st.on, { a: 'middle', cls: 'cv' }));
          });
          if (op.labels && any) {
            var tl = fnum(tot, op.digits);
            if (pos > 0 || neg >= 0) bars.push(tx(tl, cx, Y(pos) - 8, fs, C.ink, { a: 'middle', w: 700, cls: 'cv' }));
            else bars.push(tx(tl, cx, Y(neg) + fs * 1.0, fs, C.ink, { a: 'middle', w: 700, cls: 'cv' }));
          }
        } else {
          var gwid = Math.min(slot * 0.74, nS * 240), bw2 = gwid / nS, gap = nS > 1 ? 4 : 0;
          S.forEach(function (s, si) {
            var v = s.vals[ci]; if (v == null) return;
            var bx = cx - gwid / 2 + si * bw2 + gap / 2, ww = bw2 - gap, st = stdColor(ci, si);
            var y1 = Y(v), y0 = Y(0), yy = Math.min(y0, y1), hh = Math.abs(y1 - y0);
            bars.push(rect(bx, yy, ww, hh, st, ci, si));
            var lab = fnum(v, op.digits);
            if (op.labels && (ci === op.hiCat || tw(lab, fs) <= (nS > 1 ? ww + 10 : slot))) {
              bars.push(tx(lab, bx + ww / 2, v >= 0 ? yy - 8 : yy + hh + fs * 0.95, fs, C.ink, { a: 'middle', w: 600, cls: 'cv' }));
            }
          });
        }
      });
      o.push(bars.join(''));
      o.push(ln(x0, Y(0), x1, Y(0), hasNeg ? C.ink : C.line, 2, { op: hasNeg ? 0.6 : null, cls: 'zero' }));
      drawCat(cl, x0, slot, bot - cl.h + 4);
    }

    /* ----- 가로 막대 ----- */
    function hbar() {
      var rg = range(true), sc = nice(rg.mn, rg.mx, 4), hasNeg = rg.mn < 0, hasPos = rg.mx > 0;
      var lw = 6; if (op.labels) S.forEach(function (s) { s.vals.forEach(function (v) { if (v != null) lw = Math.max(lw, tw(fnum(v, op.digits), fs) + 10); }); });
      var widest = 0; cats.forEach(function (c) { widest = Math.max(widest, tw(c, fs)); });
      var catW = Math.min(widest + 14, (right - left) * 0.34);
      var gh = op.grid ? Math.round(small * 1.5) : 0;
      var x0 = left + catW + (hasNeg ? lw : 0), x1 = right - (hasPos ? lw : 0);
      if (x1 - x0 < 40) x1 = x0 + 40;
      var yT = top, yB = bot - gh, rowH = (yB - yT) / n, step = rowH >= fs * 1.2 ? 1 : Math.ceil(fs * 1.25 / rowH);
      function X(v) { return x0 + (v - sc.lo) / (sc.hi - sc.lo) * (x1 - x0); }
      var tkW = 0; ticksOf(sc).forEach(function (t) { tkW = Math.max(tkW, tw(tickText(t, sc), small)); });
      var tkStep = Math.max(1, Math.ceil((tkW + 16) / Math.max(1, (x1 - x0) / sc.n)));
      if (op.grid) ticksOf(sc).forEach(function (t, i) {
        o.push(ln(X(t), yT, X(t), yB, C.line, 1.5, { cls: 'gl' }));
        if (i % tkStep === 0) o.push(tx(tickText(t, sc), X(t), yB + small * 1.15, small, C.muted, { a: 'middle' }));
      });
      var out = [];
      ord.forEach(function (ci, p) {
        var cy = yT + rowH * (p + 0.5), gH = Math.min(rowH * 0.74, nS * 90), bh = gH / nS, gap = nS > 1 ? 3 : 0;
        S.forEach(function (s, si) {
          var v = s.vals[ci]; if (v == null) return;
          var by = cy - gH / 2 + si * bh + gap / 2, hh = bh - gap, st = stdColor(ci, si);
          var xa = X(0), xb = X(v);
          out.push(rect(Math.min(xa, xb), by, Math.abs(xb - xa), hh, st, ci, si));
          if (op.labels && (bh >= fs * 0.85 || ci === op.hiCat)) {
            out.push(tx(fnum(v, op.digits), v >= 0 ? xb + 8 : xb - 8, by + hh / 2 + fs * 0.35, fs, C.ink, { a: v >= 0 ? 'start' : 'end', w: 600, cls: 'cv' }));
          }
        });
        if (p % step === 0) {
          var l = wrap(cats[ci], catW - 10, fs, 2);
          l.forEach(function (t, k) { out.push(tx(t, left + catW - 10, cy - (l.length - 1) * fs * 0.62 + k * fs * 1.25 + fs * 0.35, fs, C.ink, { a: 'end', cls: 'cn' })); });
        }
      });
      o.push(out.join(''));
      o.push(ln(X(0), yT, X(0), yB, hasNeg ? C.ink : C.line, 2, { op: hasNeg ? 0.6 : null, cls: 'zero' }));
    }

    /* ----- 꺾은선 ----- */
    function lineChart() {
      var rg = range(false), allPos = rg.mn >= 0;
      var sc = allPos && rg.mn >= rg.mx * 0.6 && rg.mx > 0 ? nice(rg.mn - (rg.mx - rg.mn) * 0.3, rg.mx, 4) : nice(Math.min(0, rg.mn), Math.max(0, rg.mx), 4);
      if (allPos && sc.lo < 0) sc = nice(0, rg.mx, 4);
      var tk = ticksOf(sc), gw = 0;
      if (op.grid) { tk.forEach(function (t) { gw = Math.max(gw, tw(tickText(t, sc), small)); }); gw = Math.round(gw + 12); }
      var rw = 0;
      if (direct) {
        S.forEach(function (s) { rw = Math.max(rw, tw(s.name, fs) + (op.labels ? tw('  ' + fnum(rg.mx, op.digits), fs) : 0)); });
        rw = Math.min(rw + 22, (right - left) * 0.36);
      }
      var x0 = left + gw + 8, x1 = right - rw - 8, slot = (x1 - x0) / n, cl = prepCat(slot);
      var labH = op.labels ? Math.round(fs * 1.4) : 12, yT = top + labH, yB = bot - cl.h - 4;
      if (yB - yT < 30) yB = yT + 30;
      function Y(v) { return yB - (v - sc.lo) / (sc.hi - sc.lo) * (yB - yT); }
      function PX(p) { return n === 1 ? (x0 + x1) / 2 : x0 + slot * (p + 0.5); }
      var tkStep = Math.max(1, Math.ceil(small * 1.25 / Math.max(1, (yB - yT) / sc.n)));
      if (op.grid) tk.forEach(function (t, i) {
        o.push(ln(x0, Y(t), x1, Y(t), C.line, 1.5, { cls: 'gl' }));
        if (i % tkStep === 0) o.push(tx(tickText(t, sc), x0 - 8, Y(t) + small * 0.35, small, C.muted, { a: 'end' }));
      });
      var zy = Y(Math.max(sc.lo, Math.min(0, sc.hi)));
      o.push(ln(x0, zy, x1, zy, C.line, 2, { cls: 'zero' }));
      var seq = []; S.forEach(function (s, si) { if (si !== op.hiSer) seq.push(si); }); if (op.hiSer >= 0) seq.push(op.hiSer);
      var ends = [];
      seq.forEach(function (si) {
        var s = S[si], st = serStyle(si), hiS = si === op.hiSer, dsh = nS > 1 ? DASH[si % DASH.length] : '';
        var sw = hiS ? 6.5 : op.hiSer >= 0 ? 3.5 : 4.5, path = '', pen = false, last = -1;
        ord.forEach(function (ci, p) {
          var v = s.vals[ci]; if (v == null) { pen = false; return; }
          path += (pen ? 'L' : 'M') + r1(PX(p)) + ' ' + r1(Y(v)); pen = true; last = p;
        });
        if (path) o.push('<path class="ln" data-s="' + si + '" d="' + path + '" fill="none" stroke="' + st.c + '"' + (st.o < 1 ? ' stroke-opacity="' + st.o + '"' : '') + ' stroke-width="' + sw + '"' + (dsh ? ' stroke-dasharray="' + dsh + '"' : '') + ' stroke-linejoin="round" stroke-linecap="' + (dsh ? 'butt' : 'round') + '"/>');
        var mk = nS > 1 ? MARK[si % MARK.length] : 'circle', mr = hiS ? 8 : 6.5, ext = [];
        ord.forEach(function (ci, p) {
          var v = s.vals[ci]; if (v == null) return;
          o.push(marker(mk, PX(p), Y(v), mr, st.c, C, st.o));
          ext.push({ p: p, v: v });
        });
        if (op.labels && ext.length) {
          var show = {};
          if (nS === 1 || hiS) {
            var fit = ext.every(function (q) { return tw(fnum(q.v, op.digits), fs) + 8 <= slot; });
            if (fit) ext.forEach(function (q) { show[q.p] = 1; });
            else { show[ext[ext.length - 1].p] = 1; var mx = ext[0]; ext.forEach(function (q) { if (q.v > mx.v) mx = q; }); show[mx.p] = 1; }
          } else if (!direct) show[ext[ext.length - 1].p] = 1;
          ext.forEach(function (q) { if (show[q.p] && !(direct && q.p === last)) o.push(tx(fnum(q.v, op.digits), PX(q.p), Y(q.v) - mr - 8, fs, C.ink, { a: 'middle', w: 600, cls: 'cv' })); });
        }
        if (direct && last >= 0) ends.push({ y: Y(s.vals[ord[last]]), p: last, si: si, v: s.vals[ord[last]] });
      });
      if (direct) {
        ends.sort(function (a, b) { return a.y - b.y; });
        var gap = fs * 1.2, i;
        for (i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < gap) ends[i].y = ends[i - 1].y + gap;
        var over = ends.length ? ends[ends.length - 1].y - (yB + fs * 0.3) : 0;
        if (over > 0) for (i = 0; i < ends.length; i++) ends[i].y -= over;
        for (i = ends.length - 2; i >= 0; i--) if (ends[i + 1].y - ends[i].y < gap) ends[i].y = ends[i + 1].y - gap;
        ends.forEach(function (q) {
          var vs = op.labels ? '  ' + fnum(q.v, op.digits) : '', room = Math.max(40, right - (PX(q.p) + 16));
          o.push(tx(fitText(S[q.si].name, Math.max(30, room - tw(vs, fs)), fs) + vs, PX(q.p) + 16, q.y + fs * 0.35, fs, C.ink, { w: q.si === op.hiSer ? 700 : 500, cls: 'en' }));
        });
      }
      drawCat(cl, x0, slot, bot - cl.h + 4);
    }

    /* ----- 도넛 ----- */
    function donut() {
      var vals = ord.map(function (ci) { var v = val(0, ci); return v != null && v > 0 ? v : 0; });
      var total = 0; vals.forEach(function (v) { total += v; });
      var maxLab = 0;
      ord.forEach(function (ci) { maxLab = Math.max(maxLab, tw(cats[ci] + ' 00%', fs)); });
      maxLab = Math.min(maxLab, (right - left) * 0.32);
      var cx = (left + right) / 2, cy = (top + bot) / 2;
      var R = Math.max(30, Math.min((bot - top) / 2 - fs * 0.9, (right - left) / 2 - maxLab - 34)), r0 = R * 0.58;
      function pt(r, a) { return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; }
      function arc(a0, a1) {
        if (a1 - a0 >= Math.PI * 2 - 1e-6) {
          return 'M' + r1(cx) + ' ' + r1(cy - R) + ' A' + r1(R) + ' ' + r1(R) + ' 0 1 1 ' + r1(cx) + ' ' + r1(cy + R) + ' A' + r1(R) + ' ' + r1(R) + ' 0 1 1 ' + r1(cx) + ' ' + r1(cy - R) +
            ' Z M' + r1(cx) + ' ' + r1(cy - r0) + ' A' + r1(r0) + ' ' + r1(r0) + ' 0 1 0 ' + r1(cx) + ' ' + r1(cy + r0) + ' A' + r1(r0) + ' ' + r1(r0) + ' 0 1 0 ' + r1(cx) + ' ' + r1(cy - r0) + ' Z';
        }
        var p1 = pt(R, a0), p2 = pt(R, a1), p3 = pt(r0, a1), p4 = pt(r0, a0), big = a1 - a0 > Math.PI ? 1 : 0;
        return 'M' + r1(p1[0]) + ' ' + r1(p1[1]) + ' A' + r1(R) + ' ' + r1(R) + ' 0 ' + big + ' 1 ' + r1(p2[0]) + ' ' + r1(p2[1]) +
          ' L' + r1(p3[0]) + ' ' + r1(p3[1]) + ' A' + r1(r0) + ' ' + r1(r0) + ' 0 ' + big + ' 0 ' + r1(p4[0]) + ' ' + r1(p4[1]) + ' Z';
      }
      if (!total) {
        o.push('<circle cx="' + r1(cx) + '" cy="' + r1(cy) + '" r="' + r1((R + r0) / 2) + '" fill="none" stroke="' + C.line + '" stroke-width="' + r1(R - r0) + '"/>');
        empty(cx - r0, cx + r0, cy - 8, cy + 8);
        return;
      }
      var a = 0, labs = [], k = 0;
      ord.forEach(function (ci, p) {
        var v = vals[p]; if (!v) return;
        var a1 = a + v / total * Math.PI * 2, st;
        if (op.hiCat >= 0) st = ci === op.hiCat ? shade('accent', 1) : shade('muted', GR[k % GR.length]);
        else { var q = LV[k % LV.length]; st = shade(q[0], q[1]); }
        o.push('<path class="cs" data-i="' + ci + '" d="' + arc(a, a1) + '" fill="' + st.c + '"' + (st.o < 1 ? ' fill-opacity="' + st.o + '"' : '') + ' fill-rule="evenodd" stroke="' + C.bg + '" stroke-width="4"/>');
        var am = (a + a1) / 2, pe = pt(R + 14, am);
        labs.push({ ci: ci, am: am, side: Math.sin(am) >= 0 ? 1 : -1, y: pe[1], pct: v / total });
        a = a1; k++;
      });
      [1, -1].forEach(function (sd) {
        var L = labs.filter(function (q) { return q.side === sd; }).sort(function (u, w) { return u.y - w.y; }), gap = fs * 1.2, i;
        for (i = 1; i < L.length; i++) if (L[i].y - L[i - 1].y < gap) L[i].y = L[i - 1].y + gap;
        var over = L.length ? L[L.length - 1].y - (bot - fs * 0.2) : 0;
        if (over > 0) L.forEach(function (q) { q.y -= over; });
        for (i = L.length - 2; i >= 0; i--) if (L[i + 1].y - L[i].y < gap) L[i].y = L[i + 1].y - gap;
        L.forEach(function (q) {
          var p1 = pt(R - 2, q.am), p2 = pt(R + 10, q.am), ex = cx + sd * (R + 26);
          o.push('<path d="M' + r1(p1[0]) + ' ' + r1(p1[1]) + ' L' + r1(p2[0]) + ' ' + r1(p2[1]) + ' L' + r1(ex - sd * 8) + ' ' + r1(q.y - fs * 0.35) + '" fill="none" stroke="' + C.muted + '" stroke-opacity=".7" stroke-width="1.5"/>');
          var pc = fnum(q.pct * 100, op.digits) + '%', room = Math.max(40, sd > 0 ? right - ex - 4 : ex - left - 4);
          var t = fitText(cats[q.ci], Math.max(30, room - tw(' ' + pc, fs)), fs);
          o.push('<text x="' + r1(ex) + '" y="' + r1(q.y) + '" font-size="' + fs + '" fill="' + C.ink + '" text-anchor="' + (sd > 0 ? 'start' : 'end') + '" class="cl">' + esc(t) + ' <tspan font-weight="700">' + esc(pc) + '</tspan></text>');
        });
      });
      // 가운데: 강조 조각이 있으면 그 값, 없으면 합계
      var sm = Math.max(28, Math.round(fs * 0.8)), big = Math.max(28, Math.min(Math.round(fs * 1.5), r0 * 0.5));
      if (r0 * 2 > sm * 4) {
        var hi = op.hiCat >= 0 && val(0, op.hiCat) > 0 ? op.hiCat : -1;
        var title = hi >= 0 ? cats[hi] : '합계', num = fnum(hi >= 0 ? val(0, hi) : total, op.digits);
        o.push(tx(fitText(title, r0 * 1.7, sm), cx, cy - big * 0.15, sm, C.muted, { a: 'middle', cls: 'dc' }));
        o.push(tx(fitText(num, r0 * 1.8, big), cx, cy + big * 0.95, big, C.ink, { a: 'middle', w: 700, cls: 'dc' }));
      }
    }

    if (!has) empty(left, right, top, bot);
    else if (kind === 'bar' || kind === 'stack') vbar();
    else if (kind === 'hbar') hbar();
    else if (kind === 'line') lineChart();
    else donut();

    var sum = [];
    for (var i = 0; i < Math.min(n, 8); i++) sum.push(cats[i] + (S[0].vals[i] != null ? ' ' + S[0].vals[i] : ''));
    var label = (op.title || KIND_NAME[kind] + ' 차트') + ': ' + sum.join(', ');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">' + o.join('') + '</svg>';
  }

  // 그리는 쪽이 넘겨 주는 theme·deck·bg(장 바탕색)로 실제 색을 알아내 대비를 계산한다. 모르면 null(섞지 않음).
  function liveColors(o) {
    var deck = o && o.deck, th = (o && o.theme) || (deck && deck.theme) || 'light', T = Render.themeColors;
    var base = T && Object.prototype.hasOwnProperty.call(T, th) ? T[th] : T && T.light;
    if (!base) return null;
    var c = {}, k;
    for (k in base) c[k] = base[k];
    if (deck && deck.colors && typeof deck.colors === 'object') for (k in deck.colors) if (hexOf(deck.colors[k])) c[k] = deck.colors[k];
    var bg = o && o.bg;
    if (typeof bg === 'string') {
      if (/^theme:[a-z]+$/.test(bg) && hexOf(c[bg.slice(6)])) c.bg = c[bg.slice(6)];
      else if (hexOf(bg)) c.bg = bg;
    }
    return numColors(c);
  }
  Render.defType('chart', { html: function (e, edit, play, opts) { return build(e, VAR, liveColors(opts)); } });
  // 요소 크기를 그대로 viewBox로 쓰는 독립 SVG. colors의 항목이 없으면 테마 변수(var(--primary) …)를 쓴다.
  Render.chartSVG = function (e, colors) {
    var C = {}; colors = colors || {};
    Object.keys(VAR).forEach(function (k) {
      var c = colors[k];
      C[k] = typeof c === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|[a-zA-Z]{3,20})$/.test(c) ? c : VAR[k];
    });
    return build(e, C, numColors(C));
  };

  /* ---------- 편집 화면 ---------- */
  function sampleData(kind) {
    var cats = ['항목 1', '항목 2', '항목 3', '항목 4'];
    if (kind === 'line') return { cats: ['1월', '2월', '3월', '4월', '5월'], series: [{ name: '계열 1', vals: [32, 45, 41, 60, 72] }, { name: '계열 2', vals: [20, 28, 35, 38, 50] }] };
    if (kind === 'stack') return { cats: cats, series: [{ name: '계열 1', vals: [30, 42, 35, 50] }, { name: '계열 2', vals: [20, 25, 30, 18] }] };
    if (kind === 'donut') return { cats: cats, series: [{ name: '계열 1', vals: [40, 30, 20, 10] }] };
    return { cats: cats, series: [{ name: '계열 1', vals: [40, 65, 52, 78] }] };
  }
  // 값 입력 창의 미리 보기용 실제 색(지금 장에 적용된 색을 그대로 읽음)
  function themeColors(api) {
    var sl = api.canvas.querySelector('.slide'), probe = null;
    if (!sl) {
      probe = document.createElement('div'); probe.className = 'slide'; probe.setAttribute('data-theme', api.deck.theme || 'light');
      probe.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden'; document.body.appendChild(probe); sl = probe;
    }
    var cs = getComputedStyle(sl), C = {};
    Object.keys(VAR).forEach(function (k) { C[k] = (cs.getPropertyValue('--' + k) || '').trim() || '#16202a'; });
    if (probe) probe.remove();
    return C;
  }

  Editor.use(function (api) {
    var h = api.h;
    api.addIcon('chart', '<path d="M3 17h14"/><rect x="4" y="9" width="3" height="8"/><rect x="8.5" y="4" width="3" height="13"/><rect x="13" y="11" width="3" height="6"/>');
    function isChart(e) { return e && e.type === 'chart'; }

    function insertChart(kind) {
      var d = sampleData(kind), e = { id: Model.uid(), type: 'chart', x: 320, y: 200, w: 1280, h: 680, rot: 0, kind: kind, cats: d.cats, series: d.series, opt: defOpt() };
      api.insert(e);
      openData(e);
    }
    api.ribbon.add('insert',
      '<div class="rg"><button class="tb wide" data-c="chart-insert" aria-haspopup="menu">' + api.icon('chart') + '<span>차트</span></button></div>',
      { 'chart-insert': function (b) {
          h.menu(b, KINDS.map(function (k) { return { label: KIND_NAME[k], run: function () { insertChart(k); } }; }));
        } });

    /* 값 입력 창: M[0]은 머리 줄(첫 칸은 안내 글, 나머지는 계열 이름), 나머지는 항목 이름과 값 */
    function openData(e) {
      var M = [['항목']];
      e.series.forEach(function (s) { M[0].push(s.name); });
      e.cats.forEach(function (c, i) { var row = [c]; e.series.forEach(function (s) { row.push(s.vals[i] == null ? '' : String(s.vals[i])); }); M.push(row); });
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg chart-dlg';
      dlg.innerHTML = '<form method="dialog"><h2>차트 값 고치기</h2>' +
        '<div class="cd-body"><div class="cd-tw"><table class="cd-t"></table></div><div class="cd-pv" role="img" aria-label="미리 보기"></div></div>' +
        '<div class="cd-tools"><button type="button" class="btn ghost small" data-cd="row">줄 넣기</button><button type="button" class="btn ghost small" data-cd="col">계열 넣기</button></div>' +
        '<p class="note" id="cd-note">엑셀에서 복사한 범위는 왼쪽 위 칸(항목)에 붙여 넣으면 이름까지 한 번에 들어갑니다. 숫자가 아닌 값은 빈 값이 됩니다.</p>' +
        '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button><button class="btn primary" value="ok">적용</button></div></form>';
      document.body.appendChild(dlg);
      var table = dlg.querySelector('.cd-t'), pv = dlg.querySelector('.cd-pv'), note = dlg.querySelector('#cd-note');
      pv.style.aspectRatio = e.w + ' / ' + e.h;

      function toData() {
        var cats = [], rows = [], series = [], r, c;
        for (r = 1; r < M.length; r++) {
          var blank = !String(M[r][0]).trim() && M[r].slice(1).every(function (v) { return !String(v).trim(); });
          if (blank && r > 1) continue;
          cats.push(String(M[r][0]).trim() || ('항목 ' + r)); rows.push(M[r]);
        }
        for (c = 1; c < M[0].length; c++) {
          var nm = String(M[0][c]).trim(), none = !nm && rows.every(function (row) { return !String(row[c]).trim(); });
          if (none && (series.length || c < M[0].length - 1)) continue;
          series.push({ name: nm || ('계열 ' + c), vals: rows.map(function (row) { return toNum(row[c]); }) });
        }
        return { cats: cats, series: series };
      }
      function preview() {
        var d = toData();
        var C = themeColors(api), sb = api.slide().bg;   // 장 바탕색을 바꾼 장이면 미리 보기도 그 바탕으로(대비 계산이 같아지게)
        if (typeof sb === 'string') { var sc = /^theme:([a-z]+)$/.exec(sb); sb = sc ? C[sc[1]] : sb; if (hexOf(sb)) C.bg = sb; }
        pv.style.background = C.bg;
        pv.innerHTML = Render.chartSVG({ kind: e.kind, w: e.w, h: e.h, cats: d.cats, series: d.series, opt: e.opt }, C);
      }
      function drawTable(focus) {
        var rows = M.length - 1, cols = M[0].length - 1, out = '<thead><tr><th scope="col" class="cd-c0"><input class="input cd-corner" data-r="0" data-c="0" value="항목" readonly aria-label="항목 이름 줄의 시작 칸. 엑셀 범위는 여기에 붙여 넣기"></th>', c, r;
        for (c = 1; c <= cols; c++) {
          out += '<th scope="col"><input class="input" data-r="0" data-c="' + c + '" value="' + esc(M[0][c]) + '" maxlength="40" aria-label="' + c + '번째 계열 이름">' +
            (cols > 1 ? '<button type="button" class="btn ghost small" data-del-col="' + c + '" aria-label="' + c + '번째 계열 지우기">지우기</button>' : '') + '</th>';
        }
        out += '<th></th></tr></thead><tbody>';
        for (r = 1; r <= rows; r++) {
          out += '<tr><th scope="row" class="cd-c0"><input class="input" data-r="' + r + '" data-c="0" value="' + esc(M[r][0]) + '" maxlength="40" aria-label="' + r + '번째 항목 이름"></th>';
          for (c = 1; c <= cols; c++) out += '<td><input class="input cd-num" data-r="' + r + '" data-c="' + c + '" value="' + esc(M[r][c]) + '" inputmode="decimal" aria-label="' + r + '번째 항목, ' + c + '번째 계열 값"></td>';
          out += '<td class="cd-x">' + (rows > 1 ? '<button type="button" class="btn ghost small" data-del-row="' + r + '" aria-label="' + r + '번째 줄 지우기">지우기</button>' : '') + '</td></tr>';
        }
        table.innerHTML = out + '</tbody>';
        dlg.querySelector('[data-cd=row]').disabled = rows >= MAX_CATS;
        dlg.querySelector('[data-cd=col]').disabled = cols >= MAX_SER;
        if (focus) { var f = table.querySelector('[data-r="' + focus[0] + '"][data-c="' + focus[1] + '"]'); if (f) { f.focus(); f.select(); } }
        preview();
      }
      table.addEventListener('input', function (ev) {
        var t = ev.target; if (t.dataset.r == null) return;
        M[+t.dataset.r][+t.dataset.c] = t.value; preview();
      });
      table.addEventListener('keydown', function (ev) { // 엔터는 아래 칸으로(창이 닫히지 않게)
        if (ev.key !== 'Enter' || ev.target.dataset.r == null) return;
        ev.preventDefault();
        var nx = table.querySelector('[data-r="' + (+ev.target.dataset.r + (ev.shiftKey ? -1 : 1)) + '"][data-c="' + ev.target.dataset.c + '"]');
        if (nx) { nx.focus(); nx.select(); }
      });
      table.addEventListener('paste', function (ev) {
        var t = ev.target; if (t.dataset.r == null) return;
        var text = ((ev.clipboardData && ev.clipboardData.getData('text/plain')) || '').replace(/\r/g, '').replace(/\n+$/, '');
        if (!/[\t\n]/.test(text)) return;                     // 한 칸 글은 보통 붙여넣기
        ev.preventDefault();
        var g = text.split('\n').map(function (l) { return l.split('\t'); }), r0 = +t.dataset.r, c0 = +t.dataset.c;
        var wantR = r0 + g.length - 1, wantC = c0 + Math.max.apply(null, g.map(function (l) { return l.length; })) - 1;
        var needR = Math.min(MAX_CATS, wantR), needC = Math.min(MAX_SER, wantC);
        while (M[0].length - 1 < needC) M[0].push('');
        while (M.length - 1 < needR) M.push(['']);
        M.forEach(function (row) { while (row.length < M[0].length) row.push(''); });
        g.forEach(function (line, i) {
          line.forEach(function (v, j) { var rr = r0 + i, cc = c0 + j; if (rr <= needR && cc <= needC && !(rr === 0 && cc === 0)) M[rr][cc] = v.trim(); });
        });
        note.textContent = wantR > MAX_CATS || wantC > MAX_SER ? '붙여 넣은 내용이 많아 항목 ' + MAX_CATS + '개, 계열 ' + MAX_SER + '개까지만 넣었습니다.' : '붙여 넣었습니다.';
        drawTable([r0, c0]);
      });
      dlg.addEventListener('click', function (ev) {
        var b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.cd === 'row' && M.length - 1 < MAX_CATS) { var row = ['']; for (var c = 1; c < M[0].length; c++) row.push(''); M.push(row); drawTable([M.length - 1, 0]); }
        else if (b.dataset.cd === 'col' && M[0].length - 1 < MAX_SER) { M.forEach(function (rw) { rw.push(''); }); drawTable([0, M[0].length - 1]); }
        else if (b.dataset.delRow) { M.splice(+b.dataset.delRow, 1); drawTable(); }
        else if (b.dataset.delCol) { M.forEach(function (rw) { rw.splice(+b.dataset.delCol, 1); }); drawTable(); }
      });
      dlg.addEventListener('close', function () {
        var ok = dlg.returnValue === 'ok', d = toData();
        dlg.remove();
        if (!ok || !api.byId(e.id)) return;
        api.setProp([e], function (x) { var cl = cleanData({ kind: x.kind, cats: d.cats, series: d.series, opt: x.opt }); x.cats = cl.cats; x.series = cl.series; x.opt = cl.opt; }, 'chart-data');
      });
      drawTable();
      dlg.showModal();
      var f0 = table.querySelector('.cd-num'); if (f0) { f0.focus(); f0.select(); }
    }

    api.hook('dblclick', function (e, ev) { if (!isChart(e)) return false; openData(e); return true; });

    /* 오른쪽 서식 칸 */
    function sel(attr, opts, v) {
      return '<select class="input" data-chart="' + attr + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    }
    function ck(attr, label, on) { return '<label class="chk"><input type="checkbox" data-chart="' + attr + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; }
    api.panel.add(function (list, e) {
      if (!isChart(e)) return '';
      var o = e.opt, many = LIMIT[e.kind], count = e.kind === 'line' ? e.series.length : e.cats.length, out = '<div class="pgroup"><h3>차트</h3>';
      out += '<label class="lbl">종류' + sel('kind', KINDS.map(function (k) { return [k, KIND_NAME[k]]; }), e.kind) + '</label>';
      out += '<div style="margin-top:10px"><button class="btn ghost small" data-chart-act="data">값 고치기</button></div>';
      out += '<label class="lbl">강조할 항목' + sel('hiCat', [[-1, '없음']].concat(e.cats.map(function (c, i) { return [i, (i + 1) + '. ' + c]; })), o.hiCat) + '</label>';
      if (e.series.length >= 2 && e.kind !== 'donut') out += '<label class="lbl">강조할 계열' + sel('hiSer', [[-1, '없음']].concat(e.series.map(function (s, i) { return [i, (i + 1) + '. ' + s.name]; })), o.hiSer) + '</label>';
      out += '<div class="chart-chks">' + ck('labels', '값 표시', o.labels) + (e.kind !== 'line' ? ck('sort', '큰 값부터', o.sort) : '') + (e.kind !== 'donut' ? ck('grid', '눈금선', o.grid) : '') + '</div>';
      if (e.kind !== 'donut') out += '<label class="lbl">범례' + sel('legend', [['auto', '알아서'], ['on', '보이기'], ['off', '숨기기']], o.legend) + '</label>';
      out += '<label class="lbl">제목<input class="input" data-chart="title" maxlength="80" value="' + esc(o.title) + '"></label>';
      out += '<div class="grid2"><label class="lbl">단위<input class="input" data-chart="unit" maxlength="12" value="' + esc(o.unit) + '" placeholder="예: 명"></label>' +
        '<label class="lbl">소수 자리' + sel('digits', [[0, '없음'], [1, '1자리'], [2, '2자리'], [3, '3자리']], o.digits) + '</label></div>';
      out += '<label class="lbl">출처<input class="input" data-chart="src" maxlength="120" value="' + esc(o.src) + '"></label>';
      out += '<label class="num" style="margin-top:10px"><span>글자 크기</span><input class="input" type="number" data-chart="fs" min="24" max="80" step="2" value="' + o.fs + '"><em>px</em></label>';
      if (o.fs < 28) out += '<p class="note">발표 화면에서 읽히도록 차트 글자는 28px보다 작게 그리지 않습니다.</p>';
      if (e.kind === 'donut' && e.series.length > 1) out += '<p class="note">도넛은 첫 번째 계열만 보여 줍니다.</p>';
      if (count > many) out += '<p class="note">' + (e.kind === 'line' ? '선이 ' : e.kind === 'donut' ? '조각이 ' : '막대가 ') + many + '개를 넘으면 읽기 어렵습니다. 줄이는 것을 권합니다.</p>';
      return out + '</div>';
    }, 4);
    api.panel.on('click', function (ev, list) {
      var b = ev.target.closest && ev.target.closest('[data-chart-act]');
      if (!b) return false;
      if (b.dataset.chartAct === 'data' && isChart(list[0])) openData(list[0]);
      return true;
    });
    api.panel.on('change', function (ev, list) {
      var t = ev.target, k = t.dataset && t.dataset.chart;
      if (!k) return false;
      var cs = list.filter(isChart), v = t.type === 'checkbox' ? t.checked : t.value;
      if (!cs.length) return true;
      api.setProp(cs, function (x) {
        if (k === 'kind') { if (KINDS.indexOf(v) > -1) x.kind = v; }
        else if (k === 'hiCat' || k === 'hiSer') x.opt[k] = Math.round(numOr(v, -1, -1, 1000));
        else if (k === 'legend') x.opt.legend = v;
        else if (k === 'labels' || k === 'sort' || k === 'grid') x.opt[k] = !!v;
        else if (k === 'title') x.opt.title = str(v, 80);
        else if (k === 'unit') x.opt.unit = str(v, 12);
        else if (k === 'src') x.opt.src = str(v, 120);
        else if (k === 'fs') x.opt.fs = Math.round(numOr(v, 28, 24, 80));
        else if (k === 'digits') x.opt.digits = Math.round(numOr(v, 0, 0, 3));
        var cl = cleanData(x); x.opt = cl.opt;   // 강조 번호 등 범위를 다시 맞춤
      }, 'chart-' + k);
      return true;
    });
  });
})();
