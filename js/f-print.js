/* 인쇄 옵션: 슬라이드만 / 유인물(한 쪽에 2·3·4·6장) / 발표 메모 쪽 / 개요(글만),
   숨긴 장 포함, 쪽 번호, 흑백. app.js의 printDeck가 첫 줄에서 PtPrint.open(deck)을 부른다.
   브라우저의 인쇄 미리 보기를 그대로 쓴다. 쪽 크기는 인쇄할 때만 끼워 넣는 <style>의 @page로 정한다. */
(function () {
  'use strict';

  var KEY = 'pt-print-opt';
  var MM = 96 / 25.4;                       // 1mm = 96/25.4 px (슬라이드 배율 계산용)
  var DEFAULT = { mode: 'slides', per: 4, hidden: false, num: false, gray: false };
  var MODES = ['slides', 'handout', 'notes', 'outline'];

  function clean(o) {
    o = o && typeof o === 'object' ? o : {};
    return { mode: MODES.indexOf(o.mode) > -1 ? o.mode : DEFAULT.mode, per: [2, 3, 4, 6].indexOf(+o.per) > -1 ? +o.per : DEFAULT.per,
      hidden: o.hidden === true, num: o.num === true, gray: o.gray === true };
  }
  function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (x) { return clean(null); } }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (x) { /* 저장 공간이 없어도 인쇄는 한다 */ } }
  function esc(s) { return Render.esc(s); }

  // 인쇄할 장 목록: 숨긴 장(hidden)은 옵션이 켜졌을 때만
  function pick(deck, o) {
    var out = [];
    deck.slides.forEach(function (s, i) { if (!s.hidden || o.hidden) out.push({ s: s, i: i }); });
    return out;
  }
  function slideHTML(deck, it) { return Render.slideHTML(it.s, deck.theme, { deck: deck, index: it.i }); }
  // 좌표는 px, 슬라이드 상자는 너비로 배율을 정한다(1920px 슬라이드 → wPx)
  function thumb(deck, it, x, y, wPx) {
    var hPx = wPx * 9 / 16;
    return '<div class="pr-th" style="left:' + x.toFixed(2) + 'px;top:' + y.toFixed(2) + 'px;width:' + wPx.toFixed(2) + 'px;height:' + hPx.toFixed(2) + 'px;--s:' + (wPx / 1920).toFixed(5) + '">' + slideHTML(deck, it) + '</div>';
  }
  function pageNum(n, total) { return '<div class="pr-pn">' + n + ' / ' + total + '</div>'; }

  // 줄 단위 글(개요용): 블록 끝과 줄바꿈을 줄로
  function htmlLines(html) {
    if (!html) return [];
    var d = new DOMParser().parseFromString('<body>' + String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|li|p)>/gi, '$&\n') + '</body>', 'text/html');
    return (d.body.textContent || '').split(/\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  }
  function slideLines(s) {
    var out = [];
    (s.els || []).forEach(function (e) {
      if (e.off) return;
      if (e.type === 'text' || e.type === 'shape') htmlLines(e.html).forEach(function (l) { out.push(l); });
      else { var t = Model.elText(e); if (t) out.push(t); }
    });
    return out;
  }

  /* ---------- 방식별 쪽 만들기 ---------- */
  function pagesSlides(deck, list, o) {
    return list.map(function (it, k) {
      return '<div class="print-page pr-page">' + slideHTML(deck, it) + (o.num ? '<div class="pr-pn pr-pn-s">' + (k + 1) + ' / ' + list.length + '</div>' : '') + '</div>';
    });
  }
  function cap(it, x, y, sw, sh) {
    return '<div class="pr-cap" style="left:' + (x * MM).toFixed(2) + 'px;top:' + ((y + sh + 1.5) * MM).toFixed(2) + 'px">' + (it.i + 1) + '</div>';
  }
  // cols×rows 칸에 슬라이드를 놓는다(칸 안에서 가운데). W×H는 mm, 여백 12mm
  function pagesGrid(deck, list, o, cols, rows, W, H) {
    var per = cols * rows, pages = [], total = Math.ceil(list.length / per), m = 12;
    var cw = (W - 2 * m) / cols, ch = (H - 2 * m) / rows, k, p;
    for (p = 0; p < total; p++) {
      var inner = '';
      for (k = 0; k < per; k++) {
        var it = list[p * per + k];
        if (!it) break;
        var sw = Math.min(cw - 6, (ch - 10) * 16 / 9), sh = sw * 9 / 16;
        var cx = m + (k % cols) * cw + (cw - sw) / 2, cy = m + Math.floor(k / cols) * ch + (ch - sh - 7) / 2;
        inner += thumb(deck, it, cx * MM, cy * MM, sw * MM) + cap(it, cx, cy, sw, sh);
      }
      pages.push('<div class="pr-page" style="width:' + W + 'mm;height:' + (H - 0.5) + 'mm">' + inner + (o.num ? pageNum(p + 1, total) : '') + '</div>');
    }
    return pages;
  }
  // 한 쪽에 3장: 왼쪽에 슬라이드, 오른쪽에 메모할 줄
  function pagesThree(deck, list, o) {
    var pages = [], total = Math.ceil(list.length / 3), m = 14, rowH = (297 - 2 * m) / 3, sw = 100, sh = sw * 9 / 16, p, k, n;
    for (p = 0; p < total; p++) {
      var inner = '';
      for (k = 0; k < 3; k++) {
        var it = list[p * 3 + k];
        if (!it) break;
        var y = m + k * rowH + (rowH - sh) / 2, x = m, lx = x + sw + 12, lw = 210 - m - lx;
        inner += thumb(deck, it, x * MM, y * MM, sw * MM) + cap(it, x, y, sw, sh);
        for (n = 0; n < 5; n++) inner += '<div class="pr-line" style="left:' + (lx * MM).toFixed(2) + 'px;width:' + (lw * MM).toFixed(2) + 'px;top:' + ((y + sh * (n + 1) / 5) * MM).toFixed(2) + 'px"></div>';
      }
      pages.push('<div class="pr-page" style="width:210mm;height:296.5mm">' + inner + (o.num ? pageNum(p + 1, total) : '') + '</div>');
    }
    return pages;
  }
  function pagesNotes(deck, list, o) {
    return list.map(function (it, k) {
      var sw = 160, x = (210 - sw) / 2, y = 16, txt = (it.s.notes || '').trim(), n = txt.length, sh = sw * 9 / 16;
      var fs = n > 2400 ? 8 : n > 1500 ? 10 : 12;      // 긴 메모는 글자를 줄여 한 쪽에 담는다
      return '<div class="pr-page" style="width:210mm;height:296.5mm">' + thumb(deck, it, x * MM, y * MM, sw * MM) +
        '<div class="pr-notes" style="left:' + (x * MM).toFixed(2) + 'px;top:' + ((y + sh + 10) * MM).toFixed(2) + 'px;width:' + (sw * MM).toFixed(2) + 'px;height:' + ((296.5 - y - sh - 10 - 16) * MM).toFixed(2) + 'px;font-size:' + fs + 'pt">' +
        (txt ? esc(txt) : '<span class="pr-none">(메모 없음)</span>') + '</div>' + (o.num ? pageNum(k + 1, list.length) : '') + '</div>';
    });
  }
  // 개요는 쪽 나눔을 브라우저에 맡긴다(@page 여백 14mm)
  function outlineHTML(deck, list) {
    var out = '<div class="pr-outline"><h2>' + esc(deck.title || '') + '</h2>';
    list.forEach(function (it) {
      var title = Model.slideTitle(it.s), lines = slideLines(it.s).filter(function (l) { return l !== title; });
      out += '<section><h3>' + (it.i + 1) + '. ' + esc(title || '(제목 없음)') + '</h3>' + (lines.length ? '<ul>' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + '</section>';
    });
    return out + '</div>';
  }

  function pageStyle(o) {
    var size = o.mode === 'slides' ? '16in 9in' : o.mode === 'handout' && o.per === 4 ? 'A4 landscape' : 'A4 portrait';
    var margin = o.mode === 'outline' ? '14mm' : '0';
    return '@media print{@page{size:' + size + ';margin:' + margin + '}' +
      (o.mode === 'outline' && o.num ? '@page{@bottom-center{content:counter(page);font:10pt sans-serif;color:#555}}' : '') + '}';
  }

  // 인쇄용 화면을 문서 끝에 만든다. cleanup()으로 걷어 낸다. 시험은 이것을 부른 뒤 page.pdf로 쪽 수를 본다.
  function build(deck, opts) {
    var o = clean(opts), list = pick(deck, o), pages;
    if (!list.length) throw new Error('인쇄할 장이 없습니다');
    if (o.mode === 'slides') pages = pagesSlides(deck, list, o);
    else if (o.mode === 'notes') pages = pagesNotes(deck, list, o);
    else if (o.mode === 'outline') pages = [outlineHTML(deck, list)];
    else if (o.per === 2) pages = pagesGrid(deck, list, o, 1, 2, 210, 297);
    else if (o.per === 3) pages = pagesThree(deck, list, o);
    else if (o.per === 4) pages = pagesGrid(deck, list, o, 2, 2, 297, 210);
    else pages = pagesGrid(deck, list, o, 2, 3, 210, 297);
    var old = document.getElementById('print-root'); if (old) old.remove();
    var oldSt = document.getElementById('print-style'); if (oldSt) oldSt.remove();
    var root = document.createElement('div');
    root.id = 'print-root'; root.className = 'pr-mode-' + o.mode;
    root.innerHTML = pages.join('');
    var st = document.createElement('style');
    st.id = 'print-style'; st.textContent = pageStyle(o);
    document.head.appendChild(st);
    document.body.appendChild(root);
    document.body.classList.add('printing');
    if (o.gray) document.body.classList.add('pr-gray');
    return {
      root: root, count: o.mode === 'outline' ? 0 : pages.length, options: o,
      cleanup: function () { root.remove(); st.remove(); document.body.classList.remove('printing', 'pr-gray'); }
    };
  }

  function print(deck, opts) {
    var b = build(deck, opts);
    var done = function () { b.cleanup(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); setTimeout(function () { if (document.getElementById('print-root') === b.root) done(); }, 1000); }, 100);
  }

  /* ---------- 고르기 창 ---------- */
  function open(deck) {
    var o = load(), dlg = document.createElement('dialog');
    dlg.className = 'dlg wide'; dlg.setAttribute('aria-labelledby', 'pr-t');
    var radio = function (v, label, extra) {
      return '<label class="pr-opt"><input type="radio" name="mode" value="' + v + '"' + (o.mode === v ? ' checked' : '') + '><span>' + label + (extra || '') + '</span></label>';
    };
    var per = '<select name="per" class="input pr-per" aria-label="한 쪽에 넣을 장 수">' + [2, 3, 4, 6].map(function (n) { return '<option value="' + n + '"' + (o.per === n ? ' selected' : '') + '>' + n + '장</option>'; }).join('') + '</select>';
    var chk = function (n, label, on) { return '<label class="pr-opt"><input type="checkbox" name="' + n + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label>'; };
    dlg.innerHTML = '<form method="dialog"><h2 id="pr-t">인쇄·PDF</h2>' +
      '<fieldset class="pr-set"><legend>인쇄 방식</legend>' +
      radio('slides', '슬라이드만(한 쪽에 1장)') +
      radio('handout', '유인물(한 쪽에 여러 장)', ' ' + per) +
      radio('notes', '발표 메모 쪽(위에 슬라이드, 아래에 메모)') +
      radio('outline', '개요(글만)') + '</fieldset>' +
      '<fieldset class="pr-set"><legend>더하기</legend>' + chk('hidden', '숨긴 장도 인쇄', o.hidden) + chk('num', '쪽 번호 넣기', o.num) + chk('gray', '흑백(회색조)으로', o.gray) + '</fieldset>' +
      '<p class="hint" id="pr-hint"></p>' +
      '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button><button class="btn primary" value="ok" id="pr-ok">인쇄</button></div></form>';
    document.body.appendChild(dlg);
    var $ = function (s) { return dlg.querySelector(s); };
    function read() {
      return clean({ mode: ($('input[name=mode]:checked') || {}).value, per: $('select[name=per]').value,
        hidden: $('input[name=hidden]').checked, num: $('input[name=num]').checked, gray: $('input[name=gray]').checked });
    }
    function hint() {
      var v = read(), n = pick(deck, v).length, h = '인쇄할 장: ' + n + '장. ';
      h += v.mode === 'slides' ? '쪽 크기는 슬라이드와 같은 16:9입니다.' : v.mode === 'handout' ? (v.per === 4 ? 'A4 가로로 인쇄합니다.' : 'A4 세로로 인쇄합니다.') : v.mode === 'notes' ? 'A4 세로, 장마다 한 쪽입니다.' : 'A4 세로, 장의 글만 이어서 나옵니다.';
      if (!n) h = '인쇄할 장이 없습니다. 숨긴 장도 인쇄를 켜 보세요.';
      $('#pr-hint').textContent = h;
      $('#pr-ok').disabled = !n;
    }
    dlg.addEventListener('change', hint); hint();
    dlg.addEventListener('close', function () {
      var ok = dlg.returnValue === 'ok', v = read();
      dlg.remove();
      if (!ok) return;
      save(v);
      try { print(deck, v); } catch (x) { if (window.console) console.warn(x); }
    });
    dlg.showModal();
    var first = $('input[name=mode]:checked'); if (first) first.focus();
  }

  window.PtPrint = { open: open, build: build, print: print, options: clean, DEFAULT: DEFAULT };
})();
