/* 표: 삽입·칸 글 고치기·줄/칸 넣고 지우기·합치기·칸 크기·엑셀 붙여넣기.
   자료 형식은 docs/f-table.md. 칸 구조를 바꾸는 일은 모두 아래 「구조 바꾸기」 함수(addRow, delCols 등)로만 한다. */
(function () {
  'use strict';

  var MAXR = 30, MAXC = 12;
  var ALIGNS = ['', 'left', 'center', 'right'], VALIGNS = ['', 'top', 'middle', 'bottom'], LINES = ['rows', 'grid', 'none'];

  function ival(v, d, a, b) { v = Math.round(+v); if (!isFinite(v)) v = d; return Math.max(a, Math.min(b, v)); }
  function fnum(v, d, a, b) { v = +v; if (!isFinite(v)) v = d; return Math.max(a, Math.min(b, v)); }
  function emptyCell() { return { html: '', fill: '', align: '', valign: '', cs: 1, rs: 1 }; }
  function coveredCell() { var c = emptyCell(); c.m = true; return c; }
  function defSt() {
    return { fs: 32, color: 'theme:ink', ff: 'sans', lh: 1.3, pad: 12, head: true, band: false, lines: 'rows', line: 'theme:line', lw: 2, headFill: 'theme:soft', headColor: 'theme:ink' };
  }
  function cleanSt(s) {
    s = s && typeof s === 'object' ? s : {};
    var d = defSt();
    return { fs: fnum(s.fs, d.fs, 4, 400), color: Model.okColor(s.color) ? s.color : d.color,
      ff: typeof s.ff === 'string' && Object.prototype.hasOwnProperty.call(Model.FONTS, s.ff) ? s.ff : 'sans',
      lh: fnum(s.lh, d.lh, 0.8, 3), pad: fnum(s.pad, d.pad, 0, 100), head: s.head !== false, band: s.band === true,
      lines: LINES.indexOf(s.lines) > -1 ? s.lines : 'rows', line: Model.okColor(s.line) ? s.line : d.line, lw: fnum(s.lw, d.lw, 0, 20),
      headFill: Model.okColor(s.headFill, true) ? s.headFill : d.headFill, headColor: Model.okColor(s.headColor) ? s.headColor : d.headColor };
  }
  // 너비·높이 비율: 개수가 맞고 모두 양수일 때만 쓰고, 합이 1이 되게 한다
  function ratios(arr, n) {
    var out = [], sum = 0, i, v, ok = Array.isArray(arr) && arr.length === n;
    for (i = 0; ok && i < n; i++) { v = +arr[i]; if (!isFinite(v) || v <= 0) ok = false; else { out.push(v); sum += v; } }
    if (!ok) { out = []; for (i = 0; i < n; i++) out.push(1 / n); return out; }
    return out.map(function (x) { return x / sum; });
  }
  function cleanCells(raw, rows, cols) {
    var cells = [], cov = [], r, c, k, j;
    for (r = 0; r < rows; r++) {
      cells.push([]); cov.push([]);
      for (c = 0; c < cols; c++) {
        var s = Array.isArray(raw) && Array.isArray(raw[r]) && raw[r][c] && typeof raw[r][c] === 'object' ? raw[r][c] : {};
        cells[r].push({ html: typeof s.html === 'string' ? Model.sanitize(s.html.slice(0, 5000)) : '', fill: Model.okColor(s.fill) ? s.fill : '',
          align: ALIGNS.indexOf(s.align) > -1 ? s.align : '', valign: VALIGNS.indexOf(s.valign) > -1 ? s.valign : '',
          cs: ival(s.cs, 1, 1, cols), rs: ival(s.rs, 1, 1, rows) });
        cov[r].push(false);
      }
    }
    // 합친 칸을 다시 맞춘다: 앞선 칸이 먼저, 겹치면 줄이고, 가려진 칸은 비운다
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        if (cov[r][c]) { cells[r][c] = coveredCell(); continue; }
        var cell = cells[r][c], cs = Math.min(cell.cs, cols - c), rs = Math.min(cell.rs, rows - r);
        for (k = 1; k < cs; k++) if (cov[r][c + k]) { cs = k; break; }
        for (k = 1; k < rs; k++) {
          var bad = false;
          for (j = 0; j < cs; j++) if (cov[r + k][c + j]) bad = true;
          if (bad) { rs = k; break; }
        }
        cell.cs = cs; cell.rs = rs;
        for (k = 0; k < rs; k++) for (j = 0; j < cs; j++) if (k || j) cov[r + k][c + j] = true;
      }
    }
    return cells;
  }

  Model.defType('table', {
    clean: function (e, base) {
      var raw = e.cells, rows = +e.rows, cols = +e.cols;
      if (!(rows >= 1)) rows = Array.isArray(raw) ? raw.length : 0;
      if (!(cols >= 1)) cols = Array.isArray(raw) && Array.isArray(raw[0]) ? raw[0].length : 0;
      rows = ival(rows, 1, 1, MAXR); cols = ival(cols, 1, 1, MAXC);
      return { rows: rows, cols: cols, cw: ratios(e.cw, cols), rh: ratios(e.rh, rows), cells: cleanCells(raw, rows, cols), st: cleanSt(e.st) };
    },
    plain: function (e) {
      var out = [];
      (e.cells || []).forEach(function (row) { row.forEach(function (c) { if (!c.m) { var t = Model.plain(c.html); if (t) out.push(t); } }); });
      return out.join(' ');
    },
    name: '표'
  });

  /* ---------- 그리기 ---------- */
  function px2(v) { return Math.round(v * 100) / 100; }
  function tableHTML(e, edit) {
    if (!e.cells || !e.cells.length) return '';
    var st = e.st, css = Model.css, esc = Render.esc, r, c, out;
    out = '<table class="tbl ln-' + st.lines + (st.head ? ' hd' : '') + '" style="font-size:' + st.fs + 'px;color:' + esc(css(st.color)) + ';font-family:' + esc(Render.FF[Model.own(Render.FF, st.ff) ? st.ff : 'sans'].replace(/"/g, "'")) +
      ';line-height:' + st.lh + ';--tp:' + st.pad + 'px;--tl:' + esc(css(st.line)) + ';--tw:' + st.lw + 'px;--hf:' + esc(css(st.headFill)) + ';--hc:' + esc(css(st.headColor)) + ';--hl:' + esc(css(st.color)) + '">';
    out += '<colgroup>' + e.cw.map(function (f) { return '<col style="width:' + (f * 100).toFixed(4) + '%">'; }).join('') + '</colgroup><tbody>';
    for (r = 0; r < e.rows; r++) {
      var band = st.band && (st.head ? r > 0 && r % 2 === 0 : r % 2 === 1);
      out += '<tr' + (band ? ' class="bn"' : '') + ' style="height:' + px2(e.rh[r] * e.h) + 'px">';
      for (c = 0; c < e.cols; c++) {
        var cell = e.cells[r][c];
        if (cell.m) continue;
        var sty = (cell.align ? 'text-align:' + cell.align + ';' : '') + (cell.valign ? 'vertical-align:' + cell.valign + ';' : '') + (cell.fill ? 'background:' + esc(css(cell.fill)) + ';' : '');
        out += '<td' + (cell.cs > 1 ? ' colspan="' + cell.cs + '"' : '') + (cell.rs > 1 ? ' rowspan="' + cell.rs + '"' : '') + (edit ? ' data-r="' + r + '" data-c="' + c + '"' : '') +
          (sty ? ' style="' + sty + '"' : '') + '><div class="tc tbc">' + (cell.html || '') + '</div></td>';
      }
      out += '</tr>';
    }
    return out + '</tbody></table>';
  }
  Render.defType('table', { html: function (e, edit) { return tableHTML(e, edit); } });
  Render.addCSS([
    '.slide .el-table>.tbl{position:absolute;left:0;top:0;width:100%;table-layout:fixed;border-collapse:collapse;border-spacing:0}',
    '.slide .tbl td{padding:var(--tp,12px);vertical-align:middle;text-align:left;border:0 solid var(--tl,#d5dbe1);overflow-wrap:break-word}',
    '.slide .tbl.ln-rows td{border-bottom-width:var(--tw,2px)}',
    '.slide .tbl.ln-grid td{border-width:var(--tw,2px)}',
    '.slide .tbl.hd tr:first-child td{font-weight:700;color:var(--hc);background:var(--hf)}',
    '.slide .tbl.hd:not(.ln-none) tr:first-child td{border-bottom:calc(var(--tw,2px)*2) solid var(--hl)}',
    '.slide .tbl tr.bn td{background:var(--soft)}',
    '.slide .tbl td>.tc{min-height:1em}'
  ].join('\n'));

  /* ---------- 구조 바꾸기(자료만 만진다) ---------- */
  function masters(x) {
    var out = [], r, c;
    for (r = 0; r < x.rows; r++) for (c = 0; c < x.cols; c++) if (!x.cells[r][c].m) out.push({ r: r, c: c, cell: x.cells[r][c] });
    return out;
  }
  function ownerAt(x, r, c) {
    var ms = masters(x), i, o;
    for (i = 0; i < ms.length; i++) { o = ms[i]; if (o.r <= r && r < o.r + o.cell.rs && o.c <= c && c < o.c + o.cell.cs) return o; }
    return null;
  }
  // 칸마다 그 칸을 차지하는 (왼쪽 위) 칸의 이름. 합친 칸 안의 칸들은 같은 이름
  function ownerGrid(x) {
    var g = [], r, c;
    for (r = 0; r < x.rows; r++) { g.push([]); for (c = 0; c < x.cols; c++) g[r].push(''); }
    masters(x).forEach(function (o) { for (var rr = o.r; rr < o.r + o.cell.rs; rr++) for (var cc = o.c; cc < o.c + o.cell.cs; cc++) g[rr][cc] = o.r + ',' + o.c; });
    return g;
  }
  // 0..n-1 중 조건이 참인 곳을 이어진 토막 [시작, 끝]으로 묶는다
  function runs(n, ok) {
    var out = [], i, st = -1;
    for (i = 0; i <= n; i++) {
      if (i < n && ok(i)) { if (st < 0) st = i; }
      else if (st >= 0) { out.push([st, i - 1]); st = -1; }
    }
    return out;
  }
  // 고른 범위가 합친 칸을 반쯤 걸치지 않게 넓힌다
  function expandRect(x, a) {
    var rc = { r0: Math.max(0, Math.min(a.r0, a.r1)), c0: Math.max(0, Math.min(a.c0, a.c1)), r1: Math.min(x.rows - 1, Math.max(a.r0, a.r1)), c1: Math.min(x.cols - 1, Math.max(a.c0, a.c1)) };
    var ms = masters(x), ch = true;
    while (ch) {
      ch = false;
      ms.forEach(function (o) {
        var or1 = o.r + o.cell.rs - 1, oc1 = o.c + o.cell.cs - 1;
        if (o.r <= rc.r1 && or1 >= rc.r0 && o.c <= rc.c1 && oc1 >= rc.c0) {
          if (o.r < rc.r0) { rc.r0 = o.r; ch = true; } if (or1 > rc.r1) { rc.r1 = or1; ch = true; }
          if (o.c < rc.c0) { rc.c0 = o.c; ch = true; } if (oc1 > rc.c1) { rc.c1 = oc1; ch = true; }
        }
      });
    }
    return rc;
  }
  function inRect(x, rc) {
    return masters(x).filter(function (o) { return o.r >= rc.r0 && o.r <= rc.r1 && o.c >= rc.c0 && o.c <= rc.c1; });
  }
  // 칸 목록(왼쪽 위 자리와 합친 크기가 정해진 것)으로 칸 그물을 다시 짠다. 비는 자리는 빈 칸으로 채운다
  function rebuild(x, ms, rows, cols) {
    var cells = [], r, c;
    for (r = 0; r < rows; r++) { cells.push([]); for (c = 0; c < cols; c++) cells[r].push(null); }
    ms.forEach(function (o) {
      var cell = o.cell; delete cell.m;
      cell.cs = Math.max(1, Math.min(cell.cs, cols - o.c)); cell.rs = Math.max(1, Math.min(cell.rs, rows - o.r));
      cells[o.r][o.c] = cell;
      for (var rr = o.r; rr < o.r + cell.rs; rr++) for (var cc = o.c; cc < o.c + cell.cs; cc++) if (rr !== o.r || cc !== o.c) cells[rr][cc] = coveredCell();
    });
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) if (!cells[r][c]) cells[r][c] = emptyCell();
    x.cells = cells; x.rows = rows; x.cols = cols;
  }
  function pxW(x) { return x.cw.map(function (f) { return f * x.w; }); }
  function pxH(x) { return x.rh.map(function (f) { return f * x.h; }); }
  function setPx(x, wp, hp) {
    var s;
    if (wp) { s = wp.reduce(function (a, b) { return a + b; }, 0); x.w = Math.round(s * 10) / 10; x.cw = wp.map(function (v) { return v / s; }); }
    if (hp) { s = hp.reduce(function (a, b) { return a + b; }, 0); x.h = Math.round(s * 10) / 10; x.rh = hp.map(function (v) { return v / s; }); }
  }
  function addRow(x, at) {
    var ms = masters(x), hp = pxH(x), ref = hp[Math.min(Math.max(at - 1, 0), hp.length - 1)];
    ms.forEach(function (o) { if (o.r >= at) o.r++; else if (o.r + o.cell.rs > at) o.cell.rs++; });
    hp.splice(at, 0, ref);
    rebuild(x, ms, x.rows + 1, x.cols);
    // 새 줄은 옆 줄의 맞춤을 따른다
    var rr = at > 0 ? at - 1 : at + 1;
    for (var c = 0; c < x.cols; c++) {
      var nc = x.cells[at][c], sc = x.cells[rr] && x.cells[rr][c];
      if (!nc.m && sc && !sc.m) { nc.align = sc.align; nc.valign = sc.valign; }
    }
    setPx(x, null, hp);
  }
  function addCol(x, at) {
    var ms = masters(x), wp = pxW(x), ref = wp[Math.min(Math.max(at - 1, 0), wp.length - 1)], r;
    ms.forEach(function (o) { if (o.c >= at) o.c++; else if (o.c + o.cell.cs > at) o.cell.cs++; });
    wp.splice(at, 0, ref);
    var tot = wp.reduce(function (a, b) { return a + b; }, 0);
    if (x.x + tot > 1880) { var f = x.w / tot; wp = wp.map(function (v) { return v * f; }); }   // 화면을 넘으면 너비는 그대로 두고 칸을 좁힌다
    rebuild(x, ms, x.rows, x.cols + 1);
    var cc = at > 0 ? at - 1 : at + 1;
    for (r = 0; r < x.rows; r++) {
      var nc = x.cells[r][at], sc = x.cells[r][cc];
      if (!nc.m && sc && !sc.m) { nc.align = sc.align; nc.valign = sc.valign; }
    }
    setPx(x, wp, null);
  }
  function delRows(x, from, to) {
    var n = to - from + 1, ms = [], hp = pxH(x);
    masters(x).forEach(function (o) {
      var r1 = o.r + o.cell.rs - 1, cut = Math.max(0, Math.min(r1, to) - Math.max(o.r, from) + 1), nrs = o.cell.rs - cut;
      if (nrs <= 0) return;
      o.r = o.r < from ? o.r : (o.r > to ? o.r - n : from);
      o.cell.rs = nrs; ms.push(o);
    });
    hp.splice(from, n);
    rebuild(x, ms, x.rows - n, x.cols);
    setPx(x, null, hp);
  }
  function delCols(x, from, to) {
    var n = to - from + 1, ms = [], wp = pxW(x);
    masters(x).forEach(function (o) {
      var c1 = o.c + o.cell.cs - 1, cut = Math.max(0, Math.min(c1, to) - Math.max(o.c, from) + 1), ncs = o.cell.cs - cut;
      if (ncs <= 0) return;
      o.c = o.c < from ? o.c : (o.c > to ? o.c - n : from);
      o.cell.cs = ncs; ms.push(o);
    });
    wp.splice(from, n);
    rebuild(x, ms, x.rows, x.cols - n);
    setPx(x, wp, null);
  }
  function mergeRect(x, rc) {
    var ms = masters(x), inside = ms.filter(function (o) { return o.r >= rc.r0 && o.r + o.cell.rs - 1 <= rc.r1 && o.c >= rc.c0 && o.c + o.cell.cs - 1 <= rc.c1; });
    var top = inside.filter(function (o) { return o.r === rc.r0 && o.c === rc.c0; })[0];
    if (!top || inside.length < 2) return false;
    var parts = inside.map(function (o) { return o.cell.html; }).filter(function (h) { return Model.plain(h) || /<li/i.test(h); });
    if (parts.length > 1) top.cell.html = Model.sanitize(parts.map(function (h) { return /^<div[ >]/i.test(h) ? h : '<div>' + h + '</div>'; }).join(''));
    else if (parts.length === 1) top.cell.html = parts[0];
    top.cell.cs = rc.c1 - rc.c0 + 1; top.cell.rs = rc.r1 - rc.r0 + 1;
    rebuild(x, ms.filter(function (o) { return inside.indexOf(o) < 0 || o === top; }), x.rows, x.cols);
    return true;
  }
  function splitRect(x, rc) {
    var ms = masters(x), hit = false;
    ms.forEach(function (o) {
      if (o.r >= rc.r0 && o.r <= rc.r1 && o.c >= rc.c0 && o.c <= rc.c1 && (o.cell.cs > 1 || o.cell.rs > 1)) { o.cell.cs = 1; o.cell.rs = 1; hit = true; }
    });
    if (hit) rebuild(x, ms, x.rows, x.cols);
    return hit;
  }

  /* ---------- 붙여넣을 글(탭으로 나뉜 줄) 풀기 ---------- */
  function parseTSV(text) {
    text = String(text).replace(/\r\n?/g, '\n');
    if (text.charAt(text.length - 1) === '\n') text = text.slice(0, -1);
    var rows = [], row = [], cur = '', q = false, i, ch;
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      if (q) { if (ch === '"') { if (text.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"' && cur === '') q = true;
      else if (ch === '\t') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    row.push(cur); rows.push(row);
    return rows;
  }
  function textToHtml(s) { return /\n/.test(s) ? Model.linesToHTML(s) : Render.esc(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"'); }
  function isGridText(t) { return typeof t === 'string' && t.indexOf('\t') > -1; }

  function makeTable(rows, cols, grid) {
    var w = 1200, rowH = Math.max(36, Math.min(76, Math.floor(900 / rows))), h = rowH * rows, cells = [], r, c, cw = [], rh = [];
    for (r = 0; r < rows; r++) {
      cells.push([]); rh.push(1 / rows);
      for (c = 0; c < cols; c++) {
        var cell = emptyCell();
        if (grid && grid[r] && typeof grid[r][c] === 'string' && grid[r][c]) cell.html = Model.sanitize(textToHtml(grid[r][c]));
        cells[r].push(cell);
      }
    }
    for (c = 0; c < cols; c++) cw.push(1 / cols);
    var st = defSt();
    if (rows > 10 || cols > 8) { st.fs = 24; st.pad = 6; }
    return { id: Model.uid(), type: 'table', x: Math.round((1920 - w) / 2), y: Math.max(40, Math.round((1080 - h) / 2)), w: w, h: h, rot: 0, rows: rows, cols: cols, cw: cw, rh: rh, cells: cells, st: st };
  }

  /* ---------- 편집 화면 ---------- */
  var THEME_SENT = {};
  Model.THEME_KEYS.forEach(function (k, i) { THEME_SENT[k] = 'rgb(1, 2, ' + (i + 3) + ')'; });
  function sentHex(k) { var v = Model.THEME_KEYS.indexOf(k) + 3; return '#0102' + (v < 16 ? '0' : '') + v.toString(16); }
  function fixSentinels(tc) {
    Array.prototype.forEach.call(tc.querySelectorAll('[style]'), function (x) {
      Model.THEME_KEYS.forEach(function (k) {
        if (x.style.color === THEME_SENT[k]) x.style.color = 'var(--' + k + ')';
        if (x.style.backgroundColor === THEME_SENT[k]) x.style.backgroundColor = 'var(--' + k + ')';
      });
    });
  }

  Editor.use(function (api) {
    var ed = null;        // 글 고치는 칸 { id, r, c, pushed }
    var csel = null;      // 고른 칸 범위 { id, r0, c0, r1, c1 }
    var anchor = null;    // 마지막으로 누른 칸 { id, r, c }
    var saved = null, pendingPx = 0;

    api.addIcon('table', '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><path d="M2.5 8h15M2.5 12h15M8 3.5v13"/>');

    function toast(m) { api.h.toast(m); }
    function tblEl() { var l = api.selEls(); return l.length === 1 && l[0].type === 'table' ? l[0] : null; }
    function tdAt(e, r, c) { var n = api.node(e.id); return n ? n.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]') : null; }
    function tcAt(e, r, c) { var t = tdAt(e, r, c); return t ? t.querySelector('.tbc') : null; }
    // 글 고치는 칸이 화면에 실제로 남아 있는지(다른 곳에서 표가 다시 그려지면 사라진다)
    function curEd() {
      if (!ed) return null;
      var e = api.byId(ed.id), tc = e && tcAt(e, ed.r, ed.c);
      if (!tc || tc.contentEditable !== 'true') { ed = null; return null; }
      return ed;
    }
    function targetRect(e) {
      if (csel && csel.id === e.id) return { r0: csel.r0, c0: csel.c0, r1: csel.r1, c1: csel.c1 };
      var c = ed && ed.id === e.id ? ed : anchor && anchor.id === e.id ? anchor : null;
      if (!c) return null;
      var o = ownerAt(e, c.r, c.c);
      return o ? { r0: o.r, c0: o.c, r1: o.r + o.cell.rs - 1, c1: o.c + o.cell.cs - 1 } : null;
    }
    function targetsIn(x, rc) { return rc ? inRect(x, rc) : masters(x); }
    function touch() {
      if (ed && !ed.pushed) { api.push('tbl-cell:' + ed.id + ':' + ed.r + ',' + ed.c + ':' + Date.now()); ed.pushed = true; }
    }

    /* 실제 높이에 맞추기: 글이 늘어 줄이 커졌으면 요소 높이와 줄 비율을 따라 늘린다(줄어들지는 않는다) */
    function fitTable(e) {
      var n = api.node(e.id), t = n && n.querySelector('table.tbl'); if (!t) return;
      var s = api.G().s || 1, i, acts = [], sum = 0, grew = false;
      for (i = 0; i < e.rows; i++) {
        var tr = t.rows[i]; if (!tr) return;
        var hh = e.rot ? tr.offsetHeight : tr.getBoundingClientRect().height / s, decl = e.rh[i] * e.h;
        if (hh > decl + 1) grew = true; else hh = decl;
        acts.push(hh); sum += hh;
      }
      if (!grew) return false;
      e.h = Math.round(sum * 10) / 10;
      e.rh = acts.map(function (v) { return v / sum; });
      n.style.height = e.h + 'px';
      return true;
    }
    // 구조·서식을 바꾸는 모든 일의 공통 길: 실행 취소 저장 → 바꾸기 → 다시 그리기 → 높이 맞추기
    function change(e, label, fn) {
      commitEdit();
      api.push(label);
      fn(e);
      api.redrawEl(e); fitTable(e);
      api.changed(); api.drawOverlay(); api.drawPanel(); api.syncToolbar();
    }

    /* ---------- 칸 글 고치기 ---------- */
    // 칸의 글을 읽어 자료에 넣는다. 크기 바꾸기용 임시 표시(font size=7)는 실제 크기로 바꾸고, 바꾼 span 목록을 돌려준다
    function readCell(e, r, c, tc) {
      var made = [];
      Array.prototype.forEach.call(tc.querySelectorAll('font[size="7"]'), function (f) {
        var sp = document.createElement('span'); sp.style.fontSize = (pendingPx || e.st.fs) + 'px';
        while (f.firstChild) sp.appendChild(f.firstChild);
        f.replaceWith(sp); made.push(sp);
        Array.prototype.forEach.call(sp.querySelectorAll('[style]'), function (x) { x.style.fontSize = ''; });
      });
      var html = Model.sanitize(tc.innerHTML);
      if (!Model.plain(html) && !/<li/i.test(html)) html = '';
      e.cells[r][c].html = html;
      return made;
    }
    // 크기를 바꾼 글이 계속 골라져 있게 한다(이어서 크기를 또 바꿀 수 있도록)
    function reselect(made) {
      if (!made.length) return;
      var rg = document.createRange(); rg.setStartBefore(made[0]); rg.setEndAfter(made[made.length - 1]);
      var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(rg); saved = rg.cloneRange();
    }
    function beginCell(e, r, c, pt, all) {
      var o = ownerAt(e, r, c); if (!o) return;
      r = o.r; c = o.c;
      if (curEd() && ed.id === e.id && ed.r === r && ed.c === c) return;
      commitEdit();
      api.endEdit();
      if (api.sel().length !== 1 || api.sel()[0] !== e.id) api.setSel([e.id]);
      csel = null; anchor = { id: e.id, r: r, c: c };
      var tc = tcAt(e, r, c); if (!tc) return;
      ed = { id: e.id, r: r, c: c, pushed: false };
      tc.contentEditable = 'true';
      tc.focus({ preventScroll: true });
      var rg = null;
      if (pt && !all) {
        if (document.caretRangeFromPoint) rg = document.caretRangeFromPoint(pt.x, pt.y);
        else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(pt.x, pt.y); if (cp) { rg = document.createRange(); rg.setStart(cp.offsetNode, cp.offset); } }
        if (rg && !tc.contains(rg.startContainer)) rg = null;
      }
      if (!rg) { rg = document.createRange(); rg.selectNodeContents(tc); if (!all) rg.collapse(false); }
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(rg);
      document.execCommand('styleWithCSS', false, true);
      api.drawOverlay(); api.drawPanel(); api.syncToolbar();
    }
    function commitEdit() {
      if (!ed) return;
      var cur = ed, e = api.byId(cur.id); ed = null;
      if (!e) return;
      var tc = tcAt(e, cur.r, cur.c);
      if (tc) { tc.contentEditable = 'false'; window.getSelection().removeAllRanges(); }
      if (cur.pushed) { api.redrawEl(e); fitTable(e); }
      api.drawOverlay(); api.drawPanel(); api.syncToolbar();
    }
    function moveEdit(e, dir) {
      var ms = masters(e), i, idx = -1;
      for (i = 0; i < ms.length; i++) if (ms[i].r === ed.r && ms[i].c === ed.c) idx = i;
      var ni = idx + dir;
      if (ni < 0) return;
      if (ni >= ms.length) {                       // 마지막 칸에서 Tab: 줄을 더하고 그 줄 첫 칸으로
        if (e.rows >= MAXR) { toast('줄은 ' + MAXR + '개까지 넣을 수 있습니다'); return; }
        change(e, undefined, function (x) { addRow(x, x.rows); });
        beginCell(e, e.rows - 1, 0, null, true); return;
      }
      var o = ms[ni]; commitEdit(); beginCell(e, o.r, o.c, null, true);
    }
    function onSelChange() {
      if (!curEd()) return;
      var e = api.byId(ed.id), tc = e && tcAt(e, ed.r, ed.c), s = window.getSelection();
      if (tc && s.rangeCount && tc.contains(s.getRangeAt(0).commonAncestorContainer)) { saved = s.getRangeAt(0).cloneRange(); api.syncToolbar(); }
    }
    document.addEventListener('selectionchange', onSelChange);

    api.canvas.addEventListener('input', function (ev) {
      if (!curEd()) return;
      var tc = ev.target.closest && ev.target.closest('.tbc'), e = api.byId(ed.id);
      if (!tc || !e) return;
      touch(); reselect(readCell(e, ed.r, ed.c, tc)); fitTable(e); api.changed(); api.drawOverlay();
    });
    api.canvas.addEventListener('keydown', function (ev) {
      if (!curEd()) return;
      var e = api.byId(ed.id); if (!e) return;
      if (ev.key === 'Escape') { ev.preventDefault(); commitEdit(); return; }
      if (ev.key === 'Tab') { ev.preventDefault(); moveEdit(e, ev.shiftKey ? -1 : 1); }
    });
    // 칸 안에서 붙여넣기: 글만 넣고, 탭으로 나뉜 여러 칸이면 그 칸부터 채운다
    api.canvas.addEventListener('paste', function (ev) {
      if (!curEd()) return;
      ev.preventDefault(); ev.stopPropagation();
      var cd = ev.clipboardData, t = cd ? cd.getData('text/plain') : '', e = api.byId(ed.id);
      if (!t || !e) return;
      if (isGridText(t)) { var at = { r: ed.r, c: ed.c }; commitEdit(); fillGrid(e, at.r, at.c, parseTSV(t)); }
      else { touch(); document.execCommand('insertText', false, t.replace(/\r/g, '')); }
    });
    function fillGrid(e, r0, c0, grid) {
      var gr = grid.length, gc = grid.reduce(function (m, row) { return Math.max(m, row.length); }, 0);
      var needR = Math.min(MAXR, r0 + gr), needC = Math.min(MAXC, c0 + gc);
      if (r0 + gr > MAXR || c0 + gc > MAXC) toast('표는 ' + MAXR + '줄, ' + MAXC + '칸까지라서 넘치는 부분은 넣지 못했습니다');
      change(e, undefined, function (x) {
        while (x.rows < needR) addRow(x, x.rows);
        while (x.cols < needC) addCol(x, x.cols);
        grid.forEach(function (row, i) {
          row.forEach(function (v, j) {
            var r = r0 + i, c = c0 + j;
            if (r >= x.rows || c >= x.cols) return;
            var cell = x.cells[r][c]; if (cell.m) return;
            cell.html = v ? Model.sanitize(textToHtml(v)) : '';
          });
        });
      });
    }

    /* ---------- 글자 서식 단추(홈 탭)를 표가 받는 길 ---------- */
    function qs(c) { var v = false; try { v = document.queryCommandState(c); } catch (x) {} return v; }
    function curPt(e) {
      var s = window.getSelection();
      if (s.rangeCount) {
        var rg = s.getRangeAt(0), n = rg.startContainer;
        if (n.nodeType === 1 && n.childNodes[rg.startOffset]) n = n.childNodes[rg.startOffset];   // 고른 범위가 요소 경계에서 시작하면 그 안쪽 글을 본다
        while (n && n.nodeType === 1 && n.firstChild) n = n.firstChild;
        if (n && n.nodeType === 3) n = n.parentNode;
        if (n && n.closest && n.closest('.tbc')) return Math.round(parseFloat(getComputedStyle(n).fontSize)) / 2;
      }
      return e.st.fs / 2;
    }
    function hostState() {
      if (curEd()) {
        var e = api.byId(ed.id);
        return e ? { editing: true, pt: curPt(e), bold: qs('bold'), italic: qs('italic'), underline: qs('underline'), strikeThrough: qs('strikeThrough'), color: e.st.color } : null;
      }
      var t = tblEl();
      return t ? { editing: false, pt: t.st.fs / 2, bold: false, italic: false, underline: false, strikeThrough: false, color: t.st.color } : null;
    }
    var ALIGN_CMD = { justifyLeft: 'left', justifyCenter: 'center', justifyRight: 'right' };
    function restoreRange(tc) {
      tc.focus({ preventScroll: true });
      if (saved && tc.contains(saved.commonAncestorContainer)) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(saved); }
    }
    // 고른 글에 서식 명령을 실제로 적용한다(크기·색은 임시 표시를 거친다)
    function runExec(c, val) {
      if (c === 'fontSize') {
        pendingPx = val;
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');
        document.execCommand('styleWithCSS', false, true);
      } else if (c === 'foreColor' || c === 'hiliteColor') {
        var v = val.indexOf('theme:') === 0 ? sentHex(val.slice(6)) : val;
        if (c === 'hiliteColor' && val === 'none') v = 'transparent';
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(c, false, v);
      } else document.execCommand(c, false, val || null);
    }
    function cellCmd(e, c, val) {
      var tc = tcAt(e, ed.r, ed.c); if (!tc) return;
      if (c === 'justifyFull') { toast('표 칸에는 양쪽 맞춤을 쓰지 않습니다'); return; }
      if (ALIGN_CMD[c]) {
        touch(); e.cells[ed.r][ed.c].align = ALIGN_CMD[c];
        var td = tdAt(e, ed.r, ed.c); if (td) td.style.textAlign = ALIGN_CMD[c];
        api.changed(); api.syncToolbar(); return;
      }
      restoreRange(tc); touch();
      runExec(c, val);
      fixSentinels(tc);
      reselect(readCell(e, ed.r, ed.c, tc));
      fitTable(e); api.changed(); api.drawOverlay(); api.syncToolbar();
    }
    // 글을 고치지 않을 때: 고른 칸들(없으면 표 전체)의 글 전체에 적용
    function execOnCells(e, list, c, val) {
      commitEdit();
      var items = list.map(function (o) { return { o: o, tc: tcAt(e, o.r, o.c) }; }).filter(function (q) { return q.tc; });
      if (!items.length) return;
      var toggle = /^(bold|italic|underline|strikeThrough)$/.test(c), want = true, sel = window.getSelection();
      function pick(tc) {
        tc.contentEditable = 'true'; tc.focus({ preventScroll: true });
        var rg = document.createRange(); rg.selectNodeContents(tc); sel.removeAllRanges(); sel.addRange(rg);
      }
      if (toggle) {
        var filled = items.filter(function (q) { return Model.plain(q.o.cell.html); });
        if (!filled.length) return;
        want = !filled.every(function (q) { pick(q.tc); return qs(c); });
        filled.forEach(function (q) { q.tc.contentEditable = 'false'; });
      }
      api.push('tbl-fmt');
      items.forEach(function (q) {
        pick(q.tc);
        document.execCommand('styleWithCSS', false, true);
        if (toggle) { if (qs(c) !== want && Model.plain(q.o.cell.html)) document.execCommand(c, false, null); }
        else runExec(c, val);
        fixSentinels(q.tc);
        readCell(e, q.o.r, q.o.c, q.tc);
        q.tc.contentEditable = 'false';
      });
      sel.removeAllRanges();
      api.redrawEl(e); fitTable(e); api.changed(); api.drawOverlay(); api.drawPanel(); api.syncToolbar();
    }
    function tableCmd(e, c, val) {
      var whole = !(csel && csel.id === e.id), list = whole ? masters(e) : inRect(e, csel);
      if (c === 'justifyFull') { toast('표 칸에는 양쪽 맞춤을 쓰지 않습니다'); return; }
      if (ALIGN_CMD[c]) {
        change(e, 'tbl-align', function (x) {
          (whole ? masters(x) : inRect(x, csel)).forEach(function (o) { o.cell.align = ALIGN_CMD[c]; o.cell.html = Model.sanitize(o.cell.html, ['text-align']); });
        });
        return;
      }
      if (whole && c === 'fontSize') {
        change(e, 'tbl-fs', function (x) { x.st.fs = fnum(val, 32, 4, 400); masters(x).forEach(function (o) { o.cell.html = Model.sanitize(o.cell.html, ['font-size']); }); });
        return;
      }
      if (whole && c === 'foreColor' && Model.okColor(val)) {
        change(e, 'tbl-color', function (x) { x.st.color = val; x.st.headColor = val; masters(x).forEach(function (o) { o.cell.html = Model.sanitize(o.cell.html, ['color']); }); });
        return;
      }
      execOnCells(e, list, c, val);
    }
    function hostCmd(c, val) {
      if (curEd()) { var e = api.byId(ed.id); if (!e) return false; cellCmd(e, c, val); return true; }
      var t = tblEl(); if (!t) return false;
      tableCmd(t, c, val); return true;
    }
    api.textHost = { cmd: hostCmd, state: hostState };

    /* ---------- 삽입: 줄×칸 고르기 ---------- */
    function insertTable(rows, cols, grid) {
      api.endEdit(); commitEdit();
      var e = makeTable(rows, cols, grid);
      api.insert(e); fitTable(e); csel = null; anchor = null;
      api.drawOverlay();
    }
    function openPicker(b) {
      var R = 6, C = 8, html = '<p class="pop-h tbl-lab" aria-live="polite">줄 × 칸을 고르세요</p><div class="tbl-grid" role="group" aria-label="표 크기 고르기">', r, c;
      for (r = 1; r <= R; r++) for (c = 1; c <= C; c++) {
        html += '<button type="button" class="tbl-gc" data-v="' + r + ',' + c + '" data-r="' + r + '" data-c="' + c + '" tabindex="' + (r === 1 && c === 1 ? 0 : -1) + '" aria-label="' + r + '줄 ' + c + '칸 표"></button>';
      }
      html += '</div>';
      var p = api.pop(b, html, function (v) { var a = v.split(','); insertTable(+a[0], +a[1]); }, 'tbl-picker');
      function show(rr, cc) {
        Array.prototype.forEach.call(p.querySelectorAll('.tbl-gc'), function (g) { g.classList.toggle('on', +g.dataset.r <= rr && +g.dataset.c <= cc); });
        p.querySelector('.tbl-lab').textContent = rr + ' × ' + cc + ' 표 (' + rr + '줄, ' + cc + '칸)';
      }
      p.addEventListener('mouseover', function (ev) { var g = ev.target.closest('.tbl-gc'); if (g) show(+g.dataset.r, +g.dataset.c); });
      p.addEventListener('focusin', function (ev) { var g = ev.target.closest('.tbl-gc'); if (g) show(+g.dataset.r, +g.dataset.c); });
      p.addEventListener('keydown', function (ev) {
        var g = ev.target.closest('.tbl-gc'); if (!g) return;
        var rr = +g.dataset.r, cc = +g.dataset.c;
        if (ev.key === 'ArrowRight') cc = Math.min(C, cc + 1); else if (ev.key === 'ArrowLeft') cc = Math.max(1, cc - 1);
        else if (ev.key === 'ArrowDown') rr = Math.min(R, rr + 1); else if (ev.key === 'ArrowUp') rr = Math.max(1, rr - 1); else return;
        ev.preventDefault();
        var nx = p.querySelector('.tbl-gc[data-r="' + rr + '"][data-c="' + cc + '"]'); if (nx) { g.tabIndex = -1; nx.tabIndex = 0; nx.focus(); }
      });
      show(1, 1);
    }
    api.ribbon.add('insert',
      '<div class="rg"><button class="tb wide" data-c="table-insert" aria-haspopup="true" aria-label="표" title="표">' + api.icon('table') + '<span>표</span></button></div>',
      { 'table-insert': function (b) { api.endEdit(); commitEdit(); openPicker(b); } });

    /* ---------- 줄·칸·합치기 같은 일 ---------- */
    function after() { csel = null; anchor = null; api.drawOverlay(); api.drawPanel(); }
    function doAddRow(e, at) {
      if (e.rows >= MAXR) return toast('줄은 ' + MAXR + '개까지 넣을 수 있습니다');
      change(e, undefined, function (x) { addRow(x, at); }); after();
    }
    function doAddCol(e, at) {
      if (e.cols >= MAXC) return toast('칸은 ' + MAXC + '개까지 넣을 수 있습니다');
      change(e, undefined, function (x) { addCol(x, at); }); after();
    }
    function doDelRows(e, rc) {
      if (rc.r1 - rc.r0 + 1 >= e.rows) return toast('표에는 줄이 한 개 이상 있어야 합니다');
      change(e, undefined, function (x) { delRows(x, rc.r0, rc.r1); }); after();
    }
    function doDelCols(e, rc) {
      if (rc.c1 - rc.c0 + 1 >= e.cols) return toast('표에는 칸이 한 개 이상 있어야 합니다');
      change(e, undefined, function (x) { delCols(x, rc.c0, rc.c1); }); after();
    }
    function doMerge(e, rc) {
      if (rc.r0 === rc.r1 && rc.c0 === rc.c1) return toast('합칠 칸을 끌어서 두 개 이상 고르세요');
      change(e, undefined, function (x) { mergeRect(x, rc); });
      csel = { id: e.id, r0: rc.r0, c0: rc.c0, r1: rc.r1, c1: rc.c1 }; anchor = null; api.drawOverlay(); api.drawPanel();
    }
    function doSplit(e, rc) {
      change(e, undefined, function (x) { splitRect(x, rc); });
      api.drawOverlay(); api.drawPanel();
    }
    function act(name, b) {
      var e = tblEl(); if (!e) return;
      commitEdit();
      var rc = targetRect(e);
      switch (name) {
        case 'row-above': return doAddRow(e, rc ? rc.r0 : 0);
        case 'row-below': return doAddRow(e, rc ? rc.r1 + 1 : e.rows);
        case 'col-left': return doAddCol(e, rc ? rc.c0 : 0);
        case 'col-right': return doAddCol(e, rc ? rc.c1 + 1 : e.cols);
        case 'row-del': return rc ? doDelRows(e, rc) : toast('지울 줄의 칸을 먼저 누르세요');
        case 'col-del': return rc ? doDelCols(e, rc) : toast('지울 칸을 먼저 누르세요');
        case 'merge': return rc ? doMerge(e, rc) : toast('합칠 칸을 끌어서 고르세요');
        case 'split': return rc ? doSplit(e, rc) : toast('나눌 칸을 먼저 누르세요');
        case 'fill':
          return api.colorPop(b, { none: '채우기 없음' }, function (v) {
            change(e, undefined, function (x) { targetsIn(x, rc).forEach(function (o) { o.cell.fill = v === 'none' ? '' : v; }); });
          });
        case 'eq-cols': if (lockedTbl(e)) return; return change(e, undefined, function (x) { x.cw = x.cw.map(function () { return 1 / x.cols; }); });
        case 'eq-rows': if (lockedTbl(e)) return; return change(e, undefined, function (x) { x.rh = x.rh.map(function () { return 1 / x.rows; }); });
      }
    }

    /* ---------- 오른쪽 서식 칸 ---------- */
    function panelHTML(e) {
      var st = e.st, rc = targetRect(e), multi = !!(rc && (rc.r1 > rc.r0 || rc.c1 > rc.c0));
      var spans = !!(rc && inRect(e, rc).some(function (q) { return q.cell.cs > 1 || q.cell.rs > 1; }));
      function bt(a, label, dis) { return '<button class="btn ghost small" data-tbl="' + a + '"' + (dis ? ' disabled' : '') + '>' + label + '</button>'; }
      var c0 = rc ? rc.c0 : 0, r0 = rc ? rc.r0 : 0, vals = targetsIn(e, rc), va = vals.length ? vals[0].cell.valign : '', fill = vals.length ? vals[0].cell.fill : '';
      var wpx = Math.round(e.cw[c0] * e.w), hpx = Math.round(e.rh[r0] * e.h);
      return '<div class="pgroup tbl-pg"><h3>표</h3>' +
        '<p class="hint">' + (rc ? (multi ? '고른 칸: ' + (rc.r1 - rc.r0 + 1) + '줄 ' + (rc.c1 - rc.c0 + 1) + '칸. ' : '고른 칸: ' + (rc.r0 + 1) + '번째 줄, ' + (rc.c0 + 1) + '번째 칸. ') : '') +
          '칸을 두 번 누르면 글을 고치고, 칸 위를 끌면 여러 칸을 고릅니다.</p>' +
        '<p class="sub-h">줄과 칸</p>' +
        '<div class="row wrap">' + bt('row-above', '줄 위에 넣기') + bt('row-below', '줄 아래에 넣기') + '</div>' +
        '<div class="row wrap">' + bt('col-left', '칸 왼쪽에 넣기') + bt('col-right', '칸 오른쪽에 넣기') + '</div>' +
        '<div class="row wrap">' + bt('row-del', '줄 지우기', !rc) + bt('col-del', '칸 지우기', !rc) + '</div>' +
        '<div class="row wrap">' + bt('merge', '칸 합치기', !multi) + bt('split', '칸 나누기', !spans) + '</div>' +
        '<p class="sub-h">칸 꾸미기' + (rc ? '(고른 칸)' : '(모든 칸)') + '</p>' +
        '<div class="row wrap"><button class="swb" data-tbl="fill"><span' + (fill ? ' style="background:' + api.esc(Model.css(fill)) + '"' : ' class="none"') + '></span>채우기 색</button></div>' +
        '<p class="sub-h">세로 맞춤</p>' + api.ui.seg('tbl-valign', [['top', '위'], ['middle', '가운데'], ['bottom', '아래']], va || 'middle') +
        '<p class="sub-h">표 전체</p>' +
        '<label class="chk"><input type="checkbox" data-tbl="head"' + (st.head ? ' checked' : '') + '> 첫 줄을 머리글로</label>' +
        '<label class="chk"><input type="checkbox" data-tbl="band"' + (st.band ? ' checked' : '') + '> 줄무늬</label>' +
        '<p class="sub-h">선 모양</p>' + api.ui.seg('tbl-lines', [['rows', '가로선'], ['grid', '격자'], ['none', '없음']], st.lines) +
        '<div class="grid2" style="margin-top:8px">' + api.ui.numIn('tbl-fs', '글자 크기', Math.round(st.fs) / 2, 1, 'pt') + api.ui.numIn('tbl-pad', '안쪽 여백', st.pad, 2, 'px') + '</div>' +
        '<div class="grid2" style="margin-top:8px">' + api.ui.numIn('tbl-cw', (c0 + 1) + '번째 칸 너비', wpx, 10, 'px') + api.ui.numIn('tbl-rh', (r0 + 1) + '번째 줄 높이', hpx, 10, 'px') + '</div>' +
        '<div class="row wrap" style="margin-top:8px">' + bt('eq-cols', '칸 너비 같게') + bt('eq-rows', '줄 높이 같게') + '</div></div>';
    }
    api.panel.add(function (list, e) { return e && e.type === 'table' && list.length === 1 ? panelHTML(e) : ''; }, -5);
    api.panel.on('click', function (ev, list) {
      var b = ev.target.closest('button'); if (!b) return false;
      var e = tblEl(); if (!e) return false;
      if (b.dataset.seg && b.dataset.seg.indexOf('tbl-') === 0) {
        var v = b.dataset.v;
        if (b.dataset.seg === 'tbl-lines') change(e, undefined, function (x) { x.st.lines = LINES.indexOf(v) > -1 ? v : 'rows'; });
        else if (b.dataset.seg === 'tbl-valign') { var rc = targetRect(e); change(e, undefined, function (x) { targetsIn(x, rc).forEach(function (o) { o.cell.valign = v; }); }); }
        return true;
      }
      if (b.dataset.tbl) { act(b.dataset.tbl, b); return true; }
      return false;
    });
    api.panel.on('change', function (ev, list) {
      var t = ev.target, e = tblEl();
      if (t.dataset.tbl === 'head' || t.dataset.tbl === 'band') {
        if (!e) return true;
        var on = t.checked, k = t.dataset.tbl;
        change(e, undefined, function (x) { x.st[k] = on; });
        return true;
      }
      var n = t.dataset.n;
      if (!n || n.indexOf('tbl-') !== 0) return false;
      var v = parseFloat(t.value);
      if (!e || !isFinite(v)) return true;
      if ((n === 'tbl-cw' || n === 'tbl-rh') && lockedTbl(e)) return true;
      var rc = targetRect(e), c0 = rc ? rc.c0 : 0, r0 = rc ? rc.r0 : 0;
      change(e, 'panel:' + n, function (x) {
        if (n === 'tbl-fs') x.st.fs = fnum(v * 2, 32, 4, 400);
        else if (n === 'tbl-pad') x.st.pad = fnum(v, 12, 0, 100);
        else if (n === 'tbl-cw') { var wp = pxW(x); wp[c0] = Math.max(20, Math.min(v, 1880 - x.x - (x.w - wp[c0]))); setPx(x, wp, null); }
        else if (n === 'tbl-rh') { var hp = pxH(x); hp[r0] = Math.max(20, v); setPx(x, null, hp); }
      });
      return true;
    });

    /* ---------- 오른쪽 누름 메뉴 ---------- */
    api.ctx.add(function (list, ev) {
      if (list.length !== 1 || list[0].type !== 'table') return [];
      var e = list[0], td = ev.target && ev.target.closest ? ev.target.closest('td[data-r]') : null;
      if (!td) return [];
      var o = ownerAt(e, +td.dataset.r, +td.dataset.c); if (!o) return [];
      var inSel = csel && csel.id === e.id && o.r >= csel.r0 && o.r <= csel.r1 && o.c >= csel.c0 && o.c <= csel.c1;
      var rc = inSel ? { r0: csel.r0, c0: csel.c0, r1: csel.r1, c1: csel.c1 } : { r0: o.r, c0: o.c, r1: o.r + o.cell.rs - 1, c1: o.c + o.cell.cs - 1 };
      function at() { if (!inSel) { csel = null; anchor = { id: e.id, r: o.r, c: o.c }; } }
      var items = [
        { label: '위에 줄 넣기', run: function () { at(); doAddRow(e, rc.r0); } },
        { label: '아래에 줄 넣기', run: function () { at(); doAddRow(e, rc.r1 + 1); } },
        { label: '왼쪽에 칸 넣기', run: function () { at(); doAddCol(e, rc.c0); } },
        { label: '오른쪽에 칸 넣기', run: function () { at(); doAddCol(e, rc.c1 + 1); } },
        { label: '줄 지우기', danger: true, run: function () { at(); doDelRows(e, rc); } },
        { label: '칸 지우기', danger: true, run: function () { at(); doDelCols(e, rc); } }
      ];
      if (rc.r1 > rc.r0 || rc.c1 > rc.c0) items.push({ label: '칸 합치기', run: function () { doMerge(e, rc); } });
      if (inRect(e, rc).some(function (q) { return q.cell.cs > 1 || q.cell.rs > 1; })) items.push({ label: '칸 나누기', run: function () { doSplit(e, rc); } });
      return items;
    });

    /* ---------- 키 ---------- */
    api.keys.add(function (ev, st) {
      if (st.editing || st.busy || curEd()) return false;
      if (ev.target && ev.target.closest && ev.target.closest('.ribbon, .bar, .menu, .pop, .thumbs, .panel')) return false;
      var t = tblEl(); if (!t || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      if (ev.key === 'Enter' || ev.key === 'F2') {
        ev.preventDefault();
        var rc = targetRect(t); beginCell(t, rc ? rc.r0 : 0, rc ? rc.c0 : 0, null, true); return true;
      }
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && csel && csel.id === t.id) {
        ev.preventDefault();
        var rc2 = { r0: csel.r0, c0: csel.c0, r1: csel.r1, c1: csel.c1 };
        change(t, undefined, function (x) { inRect(x, rc2).forEach(function (o) { o.cell.html = ''; }); });
        return true;
      }
      return false;
    });

    /* ---------- 선택 표시와 크기 손잡이 ---------- */
    api.hook('sel', function (ids) {
      if (ed && ids.indexOf(ed.id) < 0) commitEdit();
      if (csel && ids.indexOf(csel.id) < 0) csel = null;
      if (anchor && ids.indexOf(anchor.id) < 0) anchor = null;
      return ids;
    });
    api.hook('draw', function () {
      ed = null;
      [csel, anchor].forEach(function (s, i) {
        if (!s) return;
        var e = api.byId(s.id);
        if (!e || e.type !== 'table' || (i === 0 ? s.r1 >= e.rows || s.c1 >= e.cols : s.r >= e.rows || s.c >= e.cols)) { if (i === 0) csel = null; else anchor = null; }
      });
      // 찾아 바꾸기·불러오기로 칸 글이 길어진 표도 장이 그려질 때 높이를 맞춘다(고른 표만 맞추면 다른 표가 넘친다)
      var grew = false;
      api.els().forEach(function (e) { if (e.type === 'table' && fitTable(e)) grew = true; });
      if (grew) api.changed();
      api.drawOverlay();
    });
    api.hook('overlay', function (g) {
      var e = tblEl(), n = e && api.node(e.id);
      if (!e || !n) return '';
      curEd(); fitTable(e);
      var base = api.canvas.getBoundingClientRect(), out = '', k;
      function rectOf(tds) {
        var l = 1e9, t = 1e9, r = -1e9, b = -1e9;
        tds.forEach(function (td) { var q = td.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
        return tds.length ? { l: l - base.left, t: t - base.top, w: r - l, h: b - t } : null;
      }
      function box(q, cls) { return q ? '<div class="' + cls + '" style="left:' + q.l + 'px;top:' + q.t + 'px;width:' + q.w + 'px;height:' + q.h + 'px"></div>' : ''; }
      if (csel && csel.id === e.id) out += box(rectOf(inRect(e, csel).map(function (o) { return tdAt(e, o.r, o.c); }).filter(Boolean)), 'tbl-sel');
      else if (anchor && anchor.id === e.id && !ed) { var ow = ownerAt(e, anchor.r, anchor.c); if (ow) out += box(rectOf([tdAt(e, ow.r, ow.c)].filter(Boolean)), 'tbl-anc'); }
      if (ed && ed.id === e.id) out += box(rectOf([tdAt(e, ed.r, ed.c)].filter(Boolean)), 'tbl-edbox');
      if (!ed && !e.rot && !e.lock) {
        var L = g.ox + e.x * g.s, T = g.oy + e.y * g.s, W = e.w * g.s, H = e.h * g.s;
        var own = ownerGrid(e), cx = [0], cy = [0];
        e.cw.forEach(function (f) { cx.push(cx[cx.length - 1] + f * W); });
        e.rh.forEach(function (f) { cy.push(cy[cy.length - 1] + f * H); });
        // 합친 칸 한가운데를 지나는 경계에는 손잡이를 두지 않는다(끊어서 그린다)
        for (k = 1; k < e.cols; k++) runs(e.rows, function (r) { return own[r][k - 1] !== own[r][k]; }).forEach(function (u) {
          var y0 = cy[u[0]] + (u[0] === 0 ? 16 : 0), y1 = cy[u[1] + 1] - (u[1] === e.rows - 1 ? 16 : 0);
          if (y1 - y0 >= 8) out += '<div class="tbl-hd c" data-tbh="col" data-k="' + k + '" title="끌어서 칸 너비 바꾸기" style="left:' + (L + cx[k]) + 'px;top:' + (T + y0) + 'px;height:' + (y1 - y0) + 'px"></div>';
        });
        for (k = 1; k < e.rows; k++) runs(e.cols, function (c) { return own[k - 1][c] !== own[k][c]; }).forEach(function (u) {
          var x0 = cx[u[0]] + (u[0] === 0 ? 16 : 0), x1 = cx[u[1] + 1] - (u[1] === e.cols - 1 ? 16 : 0);
          if (x1 - x0 >= 8) out += '<div class="tbl-hd r" data-tbh="row" data-k="' + k + '" title="끌어서 줄 높이 바꾸기" style="top:' + (T + cy[k]) + 'px;left:' + (L + x0) + 'px;width:' + (x1 - x0) + 'px"></div>';
        });
        out += '<div class="tbl-grip" data-tbh="move" title="끌어서 표 옮기기" style="left:' + Math.max(2, L - 32) + 'px;top:' + Math.max(2, T - 32) + 'px">' +
          '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2v16M2 10h16M10 2 7.5 4.5M10 2l2.5 2.5M10 18l-2.5-2.5M10 18l2.5-2.5M2 10l2.5-2.5M2 10l2.5 2.5M18 10l-2.5-2.5M18 10l-2.5 2.5"/></svg></div>';
      }
      return out;
    });

    // 잠근 표는 위치·크기를 못 바꾼다(글 고치기·줄 칸 넣기는 된다). 안내 문구는 개체 다루기와 같다
    function lockedTbl(e) {
      if (!e || !e.lock) return false;
      toast('잠긴 요소입니다. 잠금을 풀고 고쳐 주세요'); api.drawPanel();
      return true;
    }
    function startHandle(ev, hd) {
      var e = tblEl(); if (!e) return;
      ev.preventDefault();
      if (lockedTbl(e)) return;
      var kind = hd.dataset.tbh, k = +hd.dataset.k, p0 = api.toSlide(ev.clientX, ev.clientY), started = false;
      var wp = pxW(e), hp = pxH(e), x0 = e.x, y0 = e.y, s = api.G().s || 1;
      var box = api.bbox([e]), others = api.els().filter(function (o) { return o.id !== e.id; });
      api.track(function (m) {
        var p = api.toSlide(m.clientX, m.clientY), dx = p.x - p0.x, dy = p.y - p0.y;
        if (!started) { if (Math.abs(dx) * s < 3 && Math.abs(dy) * s < 3) return; started = true; api.push(); }
        if (kind === 'col') {
          var d = Math.max(-(wp[k - 1] - 20), Math.min(wp[k] - 20, dx)), nw = wp.slice();
          nw[k - 1] += d; nw[k] -= d;
          e.cw = nw.map(function (v) { return v / e.w; });
          api.redrawEl(e); api.drawOverlay();
        } else if (kind === 'row') {
          var d2 = Math.max(20 - hp[k - 1], dy), nh = hp.slice();
          nh[k - 1] += d2; setPx(e, null, nh);
          api.redrawEl(e); api.drawOverlay();
        } else {
          var sn = m.altKey ? { dx: dx, dy: dy } : api.snap(box, dx, dy, others);
          e.x = api.round(x0 + sn.dx); e.y = api.round(y0 + sn.dy);
          var nd = api.node(e.id); if (nd) { nd.style.left = e.x + 'px'; nd.style.top = e.y + 'px'; }
          api.drawOverlay(sn);
        }
      }, function () {
        if (started) { fitTable(e); api.changed(); api.drawPanel(); }
        api.drawOverlay();
      });
    }
    // 표 안에서 칸을 끌어 여러 칸 고르기
    function startRange(e, r0, c0) {
      var nd = api.node(e.id);
      api.track(function (m) {
        var t = document.elementFromPoint(m.clientX, m.clientY), td = t && t.closest ? t.closest('td[data-r]') : null;
        if (!td || td.closest('.el-table') !== nd) return;
        var r1 = +td.dataset.r, c1 = +td.dataset.c;
        if (!csel && r1 === r0 && c1 === c0) return;
        var rc = expandRect(e, { r0: r0, c0: c0, r1: r1, c1: c1 });
        csel = { id: e.id, r0: rc.r0, c0: rc.c0, r1: rc.r1, c1: rc.c1 };
        api.drawOverlay();
      }, function () { api.drawPanel(); });
    }
    api.hook('pointerdown', function (ev) {
      if (ev.button > 0) return false;
      var hd = ev.target.closest && ev.target.closest('[data-tbh]');
      if (hd) { startHandle(ev, hd); return true; }
      var td = ev.target.closest && ev.target.closest('td[data-r]'), nd = td && td.closest('.el-table');
      if (!nd) return false;
      var e = api.byId(nd.dataset.id); if (!e || e.type !== 'table') return false;
      var r = +td.dataset.r, c = +td.dataset.c;
      if (curEd() && ed.id === e.id) {
        if (td.querySelector('.tbc[contenteditable="true"]')) return true;      // 글 고치는 칸 안: 커서만 옮긴다
        commitEdit();
      } else {
        var s = api.sel();
        if (!(s.length === 1 && s[0] === e.id)) return false;                    // 아직 안 골랐으면 핵심이 고르고 옮긴다
        // 가장자리를 누르면 표를 옮기는 끌기로 넘긴다
        var q = nd.getBoundingClientRect();
        if (Math.min(ev.clientX - q.left, q.right - ev.clientX, ev.clientY - q.top, q.bottom - ev.clientY) < 7) return false;
      }
      ev.preventDefault();
      var o = ownerAt(e, r, c); if (!o) return true;
      if (ev.shiftKey && anchor && anchor.id === e.id) {
        var a = ownerAt(e, anchor.r, anchor.c) || o, rc = expandRect(e, { r0: a.r, c0: a.c, r1: o.r, c1: o.c });
        csel = { id: e.id, r0: rc.r0, c0: rc.c0, r1: rc.r1, c1: rc.c1 };
        api.drawOverlay(); api.drawPanel(); return true;
      }
      anchor = { id: e.id, r: o.r, c: o.c }; csel = null;
      api.drawOverlay(); api.drawPanel();
      startRange(e, o.r, o.c);
      return true;
    });
    api.hook('dblclick', function (e, ev) {
      if (e.type !== 'table') return false;
      var td = ev.target && ev.target.closest ? ev.target.closest('td[data-r]') : null;
      if (td) beginCell(e, +td.dataset.r, +td.dataset.c, { x: ev.clientX, y: ev.clientY });
      return true;
    });

    /* ---------- 엑셀·한글 표 붙여넣기(글을 고치지 않을 때) ---------- */
    function onPasteCapture(ev) {
      if (api.editingId() || curEd()) return;
      var tg = ev.target;
      if (tg && tg.closest && tg.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
      if (api.canvas.closest('.editor2.sorting')) return;      // 여러 슬라이드 보기에서는 f-slides가 막는다
      var cd = ev.clipboardData, t = cd ? cd.getData('text/plain') : '';
      if (!isGridText(t)) return;
      if (t === api.clipText()) return;                          // 앱 안에서 방금 복사한 요소의 글이면 핵심의 요소 붙여넣기가 맡는다
      var grid = parseTSV(t);
      if (!grid.length || (grid.length === 1 && grid[0].length < 2)) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      var rows = Math.min(MAXR, grid.length), cols = Math.min(MAXC, grid.reduce(function (m, row) { return Math.max(m, row.length); }, 1));
      if (grid.length > MAXR || grid.some(function (row) { return row.length > MAXC; })) toast('표는 ' + MAXR + '줄, ' + MAXC + '칸까지라서 넘치는 부분은 넣지 못했습니다');
      insertTable(rows, cols, grid);
    }
    document.addEventListener('paste', onPasteCapture, true);
    api.hook('teardown', function () {
      document.removeEventListener('paste', onPasteCapture, true);
      document.removeEventListener('selectionchange', onSelChange);
      ed = null;
    });
  });
})();
