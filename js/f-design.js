/* 디자인: 색 조합 8종, 색 직접 바꾸기, 배경 모든 장에 적용, 바닥글(쪽 번호·날짜·글) */
(function () {
  'use strict';

  var KEYS = Model.THEME_KEYS;                      // ink muted primary accent bg soft line
  var TEXT_KEYS = ['ink', 'muted', 'primary', 'accent'];   // 바탕과 4.5:1 이상이어야 하는 글자·강조 색
  var HEX6 = /^#[0-9a-f]{6}$/i;

  /* ---------- 색 조합 표 (앞의 세 가지는 render.js의 값과 같다. 시험이 맞춰 본다) ---------- */
  var NAMES = { light: '밝게', dark: '어둡게', paper: '종이', 'public': '공공 기본', navy: '짙은 남색', gov: '정책 보고', data: '데이터', calm: '차분한 업무' };
  var T = {
    light:  { bg: '#ffffff', ink: '#16202a', muted: '#55606b', primary: '#1f5fad', accent: '#c2410c', line: '#d5dbe1', soft: '#eef1f4' },
    dark:   { bg: '#0f1a26', ink: '#f2f4f6', muted: '#a9b4bf', primary: '#7db3f0', accent: '#ff8a47', line: '#2b3a4a', soft: '#172433' },
    paper:  { bg: '#f6f3ec', ink: '#1d1b17', muted: '#5f594f', primary: '#24548f', accent: '#b34100', line: '#d9d2c3', soft: '#ece7dc' },
    'public': { bg: '#f8fafc', ink: '#020617', muted: '#334155', primary: '#0369a1', accent: '#c2410c', line: '#cbd5e1', soft: '#eef2f7' },
    navy:   { bg: '#f2f3f4', ink: '#041e42', muted: '#4a5565', primary: '#0b2c5e', accent: '#c2410c', line: '#cfd4da', soft: '#e4e7eb' },
    gov:    { bg: '#ffffff', ink: '#0b2239', muted: '#5c6869', primary: '#1b4f72', accent: '#c2410c', line: '#d6dce0', soft: '#eef2f5' },
    data:   { bg: '#1a237e', ink: '#ffffff', muted: '#c5cae9', primary: '#81d4fa', accent: '#ff9800', line: '#3949ab', soft: '#243090' },
    calm:   { bg: '#ffffff', ink: '#0f2c59', muted: '#4b5563', primary: '#0f2c59', accent: '#c2410c', line: '#e0e3e8', soft: '#f5f5f5' }
  };
  var NEW_IDS = ['public', 'navy', 'gov', 'data', 'calm'];

  NEW_IDS.forEach(function (id) {
    Render.THEMES.push({ id: id, name: NAMES[id] });
    var t = T[id];
    Render.addCSS('.slide[data-theme=' + id + ']{' + KEYS.map(function (k) { return '--' + k + ':' + t[k]; }).join(';') + '}');
  });
  Render.themeColors = T;

  /* ---------- 대비 계산 (WCAG 상대 휘도) ---------- */
  function lum(h) {
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var x = lum(a), y = lum(b);
    if (x < y) { var t = x; x = y; y = t; }
    return (x + 0.05) / (y + 0.05);
  }
  Render.contrast = contrast;

  /* ---------- 자료: 파일에서 읽은 값 정리 ---------- */
  function plainStr(v, n) { return String(typeof v === 'string' || typeof v === 'number' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n); }

  Model.defField('deck', 'colors', function (v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    var o = {}, n = 0;
    KEYS.forEach(function (k) {
      if (typeof v[k] === 'string' && HEX6.test(v[k])) { o[k] = v[k].toLowerCase(); n++; }
    });
    return n ? o : undefined;
  });
  Model.defField('deck', 'footer', function (v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    var f = { num: v.num === true, text: plainStr(v.text, 120), date: plainStr(v.date, 40), skipFirst: v.skipFirst === true };
    return f.num || f.text.trim() || f.date.trim() ? f : undefined;
  });
  Model.defField('slide', 'noFooter', function (v) { return v === true ? true : undefined; });

  /* ---------- 그리기: 바꾼 색과 바닥글 (편집·작은 그림·발표·내보내기·인쇄가 모두 이 길을 지난다) ---------- */
  Render.hook('slide', function (s, ctx) {
    var d = ctx && ctx.deck;
    if (!d) return null;
    var out = {}, any = false;
    if (d.colors && typeof d.colors === 'object') {
      var st = [];
      KEYS.forEach(function (k) { var c = d.colors[k]; if (typeof c === 'string' && HEX6.test(c)) st.push('--' + k + ':' + c); });
      if (st.length) { out.style = st.join(';'); any = true; }
    }
    var f = d.footer;
    if (f && typeof f === 'object' && !s.noFooter) {
      var first = ctx.index === 0 || (ctx.index == null && d.slides && d.slides[0] === s);
      if (!(f.skipFirst && first)) {
        var txt = typeof f.text === 'string' ? f.text : '', dt = typeof f.date === 'string' ? f.date : '';
        var num = f.num === true && typeof ctx.index === 'number' ? String(ctx.index + 1) : '';
        if (txt || dt || num) {
          out.after = '<div class="ft-bar" data-ft="1"><span class="ft-l">' + Render.esc(txt) + '</span><span class="ft-c">' + Render.esc(dt) +
            '</span><span class="ft-r">' + num + '</span></div>';
          any = true;
        }
      }
    }
    return any ? out : null;
  });
  Render.addCSS('.slide .ft-bar{position:absolute;left:96px;right:96px;bottom:54px;display:grid;grid-template-columns:1fr auto 1fr;align-items:end;gap:24px;' +
    'font-size:28px;line-height:1.3;color:var(--muted);white-space:nowrap;pointer-events:none;user-select:none;font-variant-numeric:tabular-nums}' +
    '.slide .ft-bar span{overflow:hidden;text-overflow:ellipsis}' +
    '.slide .ft-c{text-align:center}.slide .ft-r{text-align:right}');

  /* ---------- 작은 도우미 ---------- */
  function esc(s) { return Render.esc(s); }
  function baseColors(id) { return Model.own(T, id) ? T[id] : T.light; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
  }
  function ratioText(r) { return (Math.round(r * 10) / 10).toFixed(1) + ' : 1'; }
  function preview(c) {
    return '<span class="dz-pv" style="background:' + c.bg + ';border-color:' + c.line + '">' +
      '<span class="dz-pt" style="background:' + c.ink + '"></span><span class="dz-pm" style="background:' + c.muted + '"></span>' +
      '<span class="dz-pb" style="background:' + c.primary + '"></span><span class="dz-pd" style="background:' + c.accent + '"></span></span>';
  }

  Editor.use(function (api) {
    var deck = api.deck;

    api.addIcon('dz-colors', '<circle cx="10" cy="10" r="7"/><circle cx="7" cy="8" r="1" fill="currentColor"/><circle cx="12" cy="7" r="1" fill="currentColor"/><circle cx="13" cy="11.5" r="1" fill="currentColor"/>');
    api.addIcon('dz-bgall', '<rect x="3" y="5" width="11" height="9" rx="1"/><path d="M6 17h11V8"/>');
    api.addIcon('dz-footer', '<rect x="3" y="3" width="14" height="14" rx="1"/><path d="M3 13.5h14"/><path d="M6 15.7h3M13 15.7h1"/>');

    function ensureNotEditing() { if (api.editingId()) api.endEdit(); }

    /* ----- 대화상자 ----- */
    function openDialog(title, body, extra, onOk, onOpen) {
      ensureNotEditing();
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg wide dz-dlg';
      // 취소는 type=button으로 둬서, 입력 칸에서 Enter를 누르면 확인이 되게 한다
      dlg.innerHTML = '<form method="dialog"><h2>' + esc(title) + '</h2>' + body +
        '<div class="dlg-act">' + (extra || '') + '<button class="btn ghost" type="button" data-dz="cancel">취소</button><button class="btn primary" value="ok">확인</button></div></form>';
      document.body.appendChild(dlg);
      dlg.querySelector('[data-dz=cancel]').addEventListener('click', function () { dlg.close('cancel'); });
      dlg.addEventListener('close', function () {
        var ok = dlg.returnValue === 'ok';
        if (ok) { try { onOk(dlg); } catch (x) { if (window.console) console.error(x); } }
        dlg.remove();
      });
      if (onOpen) onOpen(dlg);
      dlg.showModal();
      return dlg;
    }

    /* ----- 색 조합 고르기 ----- */
    function pickTheme(anchor) {
      ensureNotEditing();
      var html = '<p class="pop-h">발표 전체 색 조합</p><div class="dz-grid">' + Render.THEMES.map(function (t) {
        var on = deck.theme === t.id;
        return '<button class="dz-th' + (on ? ' on' : '') + '" data-v="' + esc(t.id) + '"' + (on ? ' aria-current="true"' : '') + '>' +
          preview(baseColors(t.id)) + '<span class="dz-nm">' + esc(t.name) + (on ? ' (지금)' : '') + '</span></button>';
      }).join('') + '</div>';
      api.pop(anchor, html, function (id) {
        if (id === deck.theme || !Model.own(NAMES, id)) return;
        api.push(); deck.theme = id; api.changed(true); api.redrawAll();
      }, 'dz-themes');
    }

    /* ----- 색 직접 바꾸기 ----- */
    var ORDER = ['bg', 'ink', 'muted', 'primary', 'accent', 'soft', 'line'];
    function colorsDialog() {
      var base = baseColors(deck.theme), cur = {};
      ORDER.forEach(function (k) { cur[k] = deck.colors && deck.colors[k] ? deck.colors[k] : base[k]; });
      var rows = ORDER.map(function (k) {
        return '<div class="dz-row"><label for="dz-c-' + k + '">' + esc(Model.THEME_NAMES[k]) + '</label>' +
          '<input type="color" id="dz-c-' + k + '" data-k="' + k + '" value="' + cur[k] + '"><code data-hex="' + k + '">' + cur[k] + '</code>' +
          '<span class="dz-ratio" data-ratio="' + k + '"></span></div>';
      }).join('');
      var body = '<div class="dz-mini" data-mini><span class="dz-mt">제목 글자</span><span class="dz-mx">보조 글자와 <b>강조 글자</b>, 주색 <u>밑줄</u></span>' +
        '<span class="dz-mbox"><span class="dz-mbar"></span>옅은 면</span></div>' + rows +
        '<p class="dz-note" data-note role="status" aria-live="polite"></p>';
      var extra = '<button class="btn ghost" type="button" data-dz="reset">테마 색으로 되돌리기</button><span class="grow"></span>';
      function refresh(dlg) {
        var mini = dlg.querySelector('[data-mini]'), low = [];
        KEYS.forEach(function (k) { mini.style.setProperty('--' + k, cur[k]); });
        ORDER.forEach(function (k) {
          dlg.querySelector('[data-hex="' + k + '"]').textContent = cur[k];
          var el = dlg.querySelector('[data-ratio="' + k + '"]');
          if (TEXT_KEYS.indexOf(k) < 0) { el.textContent = ''; return; }
          var r = contrast(cur[k], cur.bg), bad = r < 4.5;
          el.textContent = '바탕과 ' + ratioText(r);
          el.classList.toggle('low', bad);
          if (bad) low.push(Model.THEME_NAMES[k]);
        });
        dlg.querySelector('[data-note]').textContent = low.length ? low.join(', ') + ' 색이 바탕과 4.5 : 1보다 낮아 읽기 어려울 수 있습니다.' : '';
      }
      openDialog('색 바꾸기', body, extra, function () {
        var diff = {}, n = 0;
        ORDER.forEach(function (k) { if (cur[k].toLowerCase() !== base[k]) { diff[k] = cur[k].toLowerCase(); n++; } });
        if (JSON.stringify(n ? diff : null) === JSON.stringify(deck.colors || null)) return;
        api.push();
        if (n) deck.colors = diff; else delete deck.colors;
        api.changed(true); api.redrawAll();
      }, function (dlg) {
        dlg.addEventListener('input', function (ev) {
          var k = ev.target.dataset && ev.target.dataset.k;
          if (!k || !HEX6.test(ev.target.value)) return;
          cur[k] = ev.target.value.toLowerCase(); refresh(dlg);
        });
        dlg.querySelector('[data-dz=reset]').addEventListener('click', function () {
          ORDER.forEach(function (k) { cur[k] = base[k]; dlg.querySelector('#dz-c-' + k).value = base[k]; });
          refresh(dlg);
        });
        refresh(dlg);
      });
    }
    function resetColors() {
      if (!deck.colors) return;
      api.push(); delete deck.colors; api.changed(true); api.redrawAll();
      api.h.toast('테마 색으로 되돌렸습니다');
    }

    /* ----- 배경을 모든 장에 ----- */
    // 공통 요소 편집 중에는 장 배경을 바꿀 수 없다(그때의 「이 장」은 공통 요소 목록이라 모든 장 배경이 지워진다)
    var BG_CMDS = ['bgColor', 'bgImage', 'design-bgall'];
    function bgLocked() {
      if (!api.inAlt()) return false;
      api.h.toast('공통 요소 편집을 마친 뒤에 바꿀 수 있습니다');
      return true;
    }
    api.rb.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-c]');
      if (!b || BG_CMDS.indexOf(b.dataset.c) < 0 || !bgLocked()) return;
      ev.stopPropagation(); ev.preventDefault();
    }, true);
    function syncBgLock() {
      var off = api.inAlt();
      BG_CMDS.forEach(function (c) {
        var b = api.rb.querySelector('[data-c=' + c + ']'); if (!b) return;
        if (off) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
      });
    }
    function bgAll() {
      if (bgLocked()) return;
      ensureNotEditing();
      var s = api.slide(), bg = s.bg || '', img = s.bgImage || '';
      api.push();
      deck.slides.forEach(function (q) { q.bg = bg; q.bgImage = img; });
      api.changed(true); api.redrawAll();
      api.h.toast('이 장의 배경을 모든 장에 적용했습니다', { label: '되돌리기', run: api.undo });
    }

    /* ----- 바닥글 ----- */
    function footerDialog() {
      var f = deck.footer || { num: false, text: '', date: '', skipFirst: false };
      var body = '<label class="chk"><input type="checkbox" data-f="num"' + (f.num ? ' checked' : '') + '> 쪽 번호 보이기 (오른쪽)</label>' +
        '<label class="lbl">바닥글 글 (왼쪽)<input class="input" data-f="text" maxlength="120" value="' + esc(f.text) + '"></label>' +
        '<label class="lbl">날짜 글 (가운데)<span class="dz-inl"><input class="input" data-f="date" maxlength="40" value="' + esc(f.date) + '" placeholder="예: 2026. 12. 21.">' +
        '<button class="btn ghost small" type="button" data-dz="today">오늘 날짜 넣기</button></span></label>' +
        '<label class="chk"><input type="checkbox" data-f="skipFirst"' + (f.skipFirst ? ' checked' : '') + '> 첫 장에는 표시 안 함</label>' +
        '<p class="hint">날짜는 적은 글 그대로 나옵니다. 자동으로 바뀌지 않습니다.</p>';
      var extra = '<button class="btn ghost" type="button" data-dz="clear">모두 지우기</button><span class="grow"></span>';
      openDialog('바닥글', body, extra, function (dlg) {
        function q(n) { return dlg.querySelector('[data-f=' + n + ']'); }
        var nf = { num: q('num').checked, text: plainStr(q('text').value, 120).trim(), date: plainStr(q('date').value, 40).trim(), skipFirst: q('skipFirst').checked };
        var empty = !nf.num && !nf.text && !nf.date;
        if (empty && !deck.footer) return;
        if (!empty && JSON.stringify(nf) === JSON.stringify(deck.footer)) return;
        api.push();
        if (empty) delete deck.footer; else deck.footer = nf;
        api.changed(true); api.redrawAll();
      }, function (dlg) {
        dlg.querySelector('[data-dz=today]').addEventListener('click', function () { dlg.querySelector('[data-f=date]').value = today(); });
        dlg.querySelector('[data-dz=clear]').addEventListener('click', function () {
          dlg.querySelector('[data-f=num]').checked = false; dlg.querySelector('[data-f=skipFirst]').checked = false;
          dlg.querySelector('[data-f=text]').value = ''; dlg.querySelector('[data-f=date]').value = '';
        });
      });
    }

    /* ----- 도구 줄 ----- */
    function btn(c, icon, label, tip) {
      return '<button class="tb wide" data-c="' + c + '" title="' + tip + '" aria-label="' + label + '">' + api.icon(icon) + '<span>' + label + '</span></button>';
    }
    // 핵심의 「발표 전체 색」 단추(themeMenu)는 같은 명령 이름으로 덮어써서 고르기 창을 연다
    api.ribbon.add('design',
      '<div class="rg">' + btn('design-colors', 'dz-colors', '색 바꾸기', '일곱 가지 색을 직접 바꾸기') +
      btn('design-bgall', 'dz-bgall', '배경 모든 장에', '이 장의 배경색·배경 그림을 모든 장에 적용') +
      btn('design-footer', 'dz-footer', '바닥글', '쪽 번호·날짜·바닥글 글') + '</div>',
      { themeMenu: pickTheme, 'design-colors': colorsDialog, 'design-bgall': bgAll, 'design-footer': footerDialog },
      function () {
        var b = api.rb.querySelector('[data-c=themeMenu]');
        if (b) { b.title = '발표 전체 색 조합 고르기'; b.setAttribute('aria-haspopup', 'true'); }
        syncBgLock();
      });
    api.ribbon.add('insert',
      '<div class="rg">' + btn('design-footer-ins', 'dz-footer', '바닥글', '쪽 번호·날짜·바닥글 글') + '</div>',
      { 'design-footer-ins': footerDialog });

    /* ----- 오른쪽 서식 칸 ----- */
    // 핵심의 「발표 전체 색」 묶음 안쪽을 8종에 맞게 바꾼다(editor.js의 themeBox 자리)
    api.panel.themeBox(function () {
      var n = deck.colors ? Object.keys(deck.colors).length : 0;
      return '<button class="dz-cur" data-design="themes" aria-haspopup="true">' + preview(baseColors(deck.theme)) +
        '<span class="dz-nm">' + esc(Model.own(NAMES, deck.theme) ? NAMES[deck.theme] : '') + '</span><span class="dz-go">고르기</span></button>' +
        '<div class="row wrap"><button class="btn ghost small" data-design="colors">색 바꾸기</button>' +
        (n ? '<button class="btn ghost small" data-design="colors-reset">테마 색으로 되돌리기</button>' : '') + '</div>' +
        (n ? '<p class="hint">직접 바꾼 색 ' + n + '가지가 쓰이고 있습니다.</p>' : '');
    });
    api.panel.add(function (list) {
      if (list.length) return '';
      return '<div class="pgroup"><h3>배경과 바닥글</h3><div class="row wrap">' +
        '<button class="btn ghost small" data-design="bgall"' + (api.inAlt() ? ' aria-disabled="true"' : '') + '>배경을 모든 장에 적용</button>' +
        '<button class="btn ghost small" data-design="footer">바닥글 설정</button></div>' +
        '<label class="chk"><input type="checkbox" data-design="nofooter"' + (api.slide().noFooter ? ' checked' : '') + '> 이 장에는 바닥글 숨기기</label>' +
        (deck.footer ? '' : '<p class="hint">바닥글을 먼저 설정하면 이 장에서 숨길 수 있습니다.</p>') + '</div>';
    }, 0);
    api.panel.on('click', function (ev) {
      var b = ev.target.closest('button[data-design]');
      if (!b) return false;
      var k = b.dataset.design;
      if (k === 'themes') pickTheme(b);
      else if (k === 'colors') colorsDialog();
      else if (k === 'colors-reset') resetColors();
      else if (k === 'bgall') bgAll();
      else if (k === 'footer') footerDialog();
      else return false;
      return true;
    });
    api.panel.on('change', function (ev) {
      var t = ev.target;
      if (!t.dataset || t.dataset.design !== 'nofooter') return false;
      api.push();
      if (t.checked) api.slide().noFooter = true; else delete api.slide().noFooter;
      api.changed(true); api.drawCanvas(); api.drawThumb(api.cur()); api.drawPanel();
      return true;
    });
  });
})();
