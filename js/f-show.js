/* 발표·효과: 쇼 설정, 장별 자동 넘김, 문단별 나타나기 칸, 효과 추가, 발표 중 도구(레이저·펜·형광펜·검은/흰 화면·모든 장 보기).
   재생기 쪽(숨긴 장 건너뛰기, 자동 넘김, 문단별, 새 효과 그리기)은 js/player.js에 있다. 설명서: docs/f-show.md */
(function () {
  'use strict';

  /* ---------- 자료 ---------- */
  function secs(v, max) {
    v = +v;
    if (!isFinite(v) || v <= 0) return 0;
    return Math.round(Math.max(0.5, Math.min(max, v)) * 10) / 10;
  }
  // 발표 전체: { loop: true, auto: 초 } 둘 다 없으면 항목 자체를 지운다
  Model.defField('deck', 'show', function (v) {
    if (!v || typeof v !== 'object') return undefined;
    var o = {};
    if (v.loop === true) o.loop = true;
    var a = secs(v.auto, 600);
    if (a) o.auto = a;
    return o.loop || o.auto ? o : undefined;
  });
  // 장마다 자동 넘김 초(0.5~600). 없으면 발표 전체 설정을 따른다
  Model.defField('slide', 'auto', function (v) { var a = secs(v, 600); return a ? a : undefined; });

  // 조용한 효과만 더한다. 그리는 방법은 player.js
  Model.TRANS.push({ id: 'cover', name: '덮기', d: 450 }, { id: 'uncover', name: '걷어내기', d: 450 });
  Model.ANIMS.push({ id: 'down', name: '위에서 아래로' });
  Model.EMPHS.push({ id: 'pulse', name: '한 번 깜빡' });
  Model.EXITS.push({ id: 'up', name: '위로 사라지기' });

  /* ---------- 편집 화면 ---------- */
  Editor.use(function (api) {
    api.addIcon('showcfg', '<circle cx="10" cy="10" r="2.8"/><path d="M10 2.5v2.6M10 14.9v2.6M2.5 10h2.6M14.9 10h2.6M4.7 4.7l1.8 1.8M13.5 13.5l1.8 1.8M15.3 4.7l-1.8 1.8M6.5 13.5l-1.8 1.8"/>');

    api.ribbon.add('show',
      '<div class="rg"><button class="tb wide" data-c="show-config" title="반복 재생, 모든 장 자동 넘김" aria-label="쇼 설정">' + api.icon('showcfg') + '<span>쇼 설정</span></button></div>',
      { 'show-config': function () { openConfig(api); } });
    var b1 = api.rb.querySelector('[data-c=showFirst]'), b2 = api.rb.querySelector('[data-c=showCur]');
    if (b1) b1.title = '1번 장부터 발표 (F5)';
    if (b2) b2.title = '지금 보는 장부터 발표 (Shift+F5, Ctrl+Enter)';

    // F5는 처음부터, Shift+F5와 Ctrl+Enter는 현재 장부터. 누르는 단추를 그대로 눌러 같은 길로 간다
    api.keys.add(function (e, st) {
      var k = e.key, mod = e.ctrlKey || e.metaKey;
      var first = k === 'F5' && !e.shiftKey && !mod;
      var here = (k === 'F5' && e.shiftKey && !mod) || (mod && !e.shiftKey && k === 'Enter' && !st.editing && !st.busy);
      if (!first && !here) return false;
      e.preventDefault();
      var b = api.rb.querySelector('[data-c=' + (first ? 'showFirst' : 'showCur') + ']');
      if (b) b.click();
      return true;
    });

    // 아무것도 안 골랐을 때: 이 장 자동 넘김
    api.panel.add(function (list) {
      if (list.length) return '';
      var s = api.slide();
      return '<div class="pgroup"><h3>자동 넘김</h3><label class="num"><span>이 장 자동 넘김(초)</span>' +
        '<input class="input" type="number" min="0.5" max="600" step="0.5" data-show="auto" value="' + (s.auto || '') + '" placeholder="전체 설정을 따름"></label>' +
        '<p class="hint">빈 칸이면 「쇼 설정」의 시간을 따릅니다.</p></div>';
    }, 0);
    api.panel.on('change', function (ev, list) {
      var t = ev.target;
      if (t.dataset.show === 'auto') {
        var s = api.slide(), v = secs(t.value, 600);
        if ((s.auto || 0) === v) { api.drawPanel(); return true; }
        api.push('show-auto');
        if (v) s.auto = v; else delete s.auto;
        api.changed(true); api.drawPanel();
        return true;
      }
      if (t.dataset.k === 'abyp') {
        var on = t.checked;
        api.setProp(list.filter(function (x) { return x.anim; }), function (x) { if (on) x.anim.by = 'p'; else delete x.anim.by; }, 'show-bypara');
        api.drawPanel();
        return true;
      }
      return false;
    });
  });

  function openConfig(api) {
    var d = api.deck, sh = d.show || {};
    var dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    dlg.innerHTML = '<form method="dialog"><h2>쇼 설정</h2>' +
      '<label class="chk"><input type="checkbox" name="loop"' + (sh.loop ? ' checked' : '') + '> 반복 재생(마지막 장 다음에 처음으로)</label>' +
      '<label class="lbl">모든 장 자동 넘김(초)<input class="input" type="number" name="auto" min="0" max="600" step="0.5" value="' + (sh.auto || 0) + '"></label>' +
      '<p>0이면 자동으로 넘기지 않습니다. 장마다 따로 정한 시간이 있으면 그 시간을 먼저 따릅니다.</p>' +
      '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button><button class="btn primary" value="ok">확인</button></div></form>';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () {
      var ok = dlg.returnValue === 'ok';
      var loop = dlg.querySelector('[name=loop]').checked, auto = secs(dlg.querySelector('[name=auto]').value, 600);
      dlg.remove();
      if (!ok) return;
      var now = d.show || {};
      if (!!now.loop === loop && (now.auto || 0) === auto) return;
      api.push('show-config');
      var o = {};
      if (loop) o.loop = true;
      if (auto) o.auto = auto;
      if (o.loop || o.auto) d.show = o; else delete d.show;
      api.changed(true);
      api.h.toast('쇼 설정을 바꿨습니다');
    });
    dlg.showModal();
    dlg.querySelector('[name=loop]').focus();
  }

  /* ---------- 발표 중 도구 (app.js의 발표 화면이 부른다) ---------- */
  var COLORS = [['빨강', '#d92d20'], ['파랑', '#1d5fd0'], ['검정', '#111111']], HL = '#ffe600';
  var NAMES = { laser: '레이저 포인터', pen: '펜', hl: '형광펜' };

  // env = { root(#show), stage, deck, hidden[], go(i), menu(anchor, items), toast(msg), cur() }
  window.PtShowTools = function (env) {
    var root = env.root, stage = env.stage, deck = env.deck;
    var ink = {}, curI = -1, mode = null, colorI = 0, drawing = null, screen = null, grid = null, lastFocus = null;

    // 선 그리는 층: 슬라이드와 같은 크기·자리에 겹치고, 선은 슬라이드 좌표(1920×1080)로 저장한다
    var layer = document.createElement('div');
    layer.className = 'ink-layer';
    layer.innerHTML = '<svg class="ink-svg" viewBox="0 0 1920 1080" preserveAspectRatio="none" aria-hidden="true"></svg>';
    stage.appendChild(layer);
    var svg = layer.firstChild;
    var dot = document.createElement('div');
    dot.className = 'laser-dot'; dot.hidden = true;
    root.appendChild(dot);
    var hud = document.createElement('div');
    hud.className = 'tool-hud'; hud.hidden = true;
    root.appendChild(hud);

    function strokes() { return ink[curI] || (ink[curI] = []); }
    function pathD(pts) {
      if (pts.length === 1) return 'M' + pts[0][0] + ' ' + pts[0][1] + ' l0.01 0';
      return 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L');
    }
    function paint() {
      svg.innerHTML = (ink[curI] || []).map(function (s) {
        return '<path d="' + pathD(s.pts) + '" fill="none" stroke="' + s.c + '" stroke-width="' + s.w + '" stroke-linecap="round" stroke-linejoin="round"' + (s.hl ? ' stroke-opacity=".45"' : '') + '/>';
      }).join('');
    }
    function pt(e) {
      var r = layer.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) / r.width * 19200) / 10, Math.round((e.clientY - r.top) / r.height * 10800) / 10];
    }

    function drawHud() {
      if (!mode) { hud.hidden = true; hud.innerHTML = ''; return; }
      hud.hidden = false;
      var h = '<span class="th-name">' + NAMES[mode] + (mode === 'pen' ? ' · ' + COLORS[colorI][0] : '') + '</span>';
      if (mode === 'pen') h += COLORS.map(function (c, i) {
        return '<button type="button" class="th-sw" data-ci="' + i + '" aria-label="' + c[0] + '" aria-pressed="' + (i === colorI) + '" style="--c:' + c[1] + '"></button>';
      }).join('');
      h += '<button type="button" class="btn dark" data-off="1">끄기</button>';
      hud.innerHTML = h;
    }
    hud.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.off) setMode(null);
      else if (b.dataset.ci != null) { colorI = +b.dataset.ci; drawHud(); }
    });

    function setMode(m) {
      mode = m;
      layer.classList.toggle('on', !!m);
      layer.dataset.mode = m || '';
      dot.hidden = true;
      drawHud();
    }

    function laserAt(e) {
      var s = stage._s || 1, d = Math.max(14, Math.round(26 * s));
      var r = root.getBoundingClientRect();
      dot.style.width = dot.style.height = d + 'px';
      dot.style.left = (e.clientX - r.left) + 'px'; dot.style.top = (e.clientY - r.top) + 'px';
      dot.hidden = false;
    }
    // 장으로 가는 누름·밀기는 선 층에서 끊는다(켜진 동안에는 눌러도 넘어가지 않음)
    layer.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      if (!mode || (e.button != null && e.button > 0)) return;
      try { layer.setPointerCapture(e.pointerId); } catch (x) {}
      if (mode === 'laser') { laserAt(e); return; }
      drawing = { c: mode === 'hl' ? HL : COLORS[colorI][1], w: mode === 'hl' ? 34 : 6, hl: mode === 'hl', pts: [pt(e)] };
      strokes().push(drawing);
      paint();
    });
    layer.addEventListener('pointermove', function (e) {
      if (mode === 'laser' && (e.pointerType !== 'touch' || e.buttons)) laserAt(e);
      if (!drawing) return;
      var p = pt(e), l = drawing.pts[drawing.pts.length - 1];
      if (Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) < 1) return;
      drawing.pts.push(p);
      paint();
    });
    function up(e) {
      e.stopPropagation();
      drawing = null;
      if (mode === 'laser' && e.pointerType === 'touch') dot.hidden = true;
    }
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('pointerleave', function (e) { if (mode === 'laser' && e.pointerType !== 'touch') dot.hidden = true; });
    layer.addEventListener('click', function (e) { e.stopPropagation(); });

    function eraseAll() {
      if (ink[curI] && ink[curI].length) { ink[curI] = []; paint(); env.toast('이 장의 선을 모두 지웠습니다'); }
      else env.toast('이 장에는 지울 선이 없습니다');
    }
    function undoStroke() {
      var l = ink[curI];
      if (!l || !l.length) return false;
      l.pop(); paint();
      return true;
    }

    /* 검은 화면·흰 화면 */
    function setScreen(kind) {
      if (screen) { screen.remove(); screen = null; }
      if (!kind) return;
      screen = document.createElement('div');
      screen.className = 'scr-cover ' + kind;
      screen.setAttribute('role', 'img');
      screen.setAttribute('aria-label', kind === 'black' ? '검은 화면. 아무 키나 누르면 돌아갑니다' : '흰 화면. 아무 키나 누르면 돌아갑니다');
      screen.addEventListener('click', function () { setScreen(null); });
      root.appendChild(screen);
    }

    /* 모든 장 보기 */
    function openGrid() {
      if (grid) return;
      lastFocus = document.activeElement;
      grid = document.createElement('div');
      grid.className = 'grid-ov';
      grid.setAttribute('role', 'dialog'); grid.setAttribute('aria-label', '모든 장 보기');
      var cur = env.cur();
      grid.innerHTML = '<div class="grid-head"><strong>모든 장 보기</strong><span class="grow"></span><button type="button" class="btn dark" data-close="1">닫기 (Esc)</button></div>' +
        '<ul class="grid-list">' + deck.slides.map(function (s, i) {
          var t = Model.slideTitle(s), hid = env.hidden[i];
          return '<li><button type="button" class="grid-it' + (hid ? ' hid' : '') + (i === cur ? ' cur' : '') + '" data-i="' + i + '" aria-label="' + (i + 1) + '번 장' + (t ? ': ' + Render.esc(t) : '') + (hid ? ' (숨긴 장)' : '') + '">' +
            '<span class="grid-th">' + Render.slideHTML(s, deck.theme, { deck: deck, index: i }) + '</span>' +
            '<span class="grid-lb">' + (i + 1) + (hid ? ' · 숨김' : '') + '</span></button></li>';
        }).join('') + '</ul>';
      root.appendChild(grid);
      [].forEach.call(grid.querySelectorAll('.grid-th'), function (b) { Render.fit(b); });
      grid.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]')) return closeGrid();
        var b = e.target.closest('.grid-it');
        if (b) { var i = +b.dataset.i; closeGrid(true); env.go(i); }
      });
      var c = grid.querySelector('.grid-it.cur') || grid.querySelector('.grid-it');
      if (c) { c.focus(); if (c.scrollIntoView) c.scrollIntoView({ block: 'center' }); }
    }
    function closeGrid(moved) {
      if (!grid) return;
      grid.remove(); grid = null;
      if (!moved && lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (x) {} }
    }
    function gridKey(e) {
      var k = e.key;
      if (k === 'Escape' || k === 'g' || k === 'G') { e.preventDefault(); closeGrid(); return true; }
      var items = [].slice.call(grid.querySelectorAll('.grid-it')), i = items.indexOf(document.activeElement);
      if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); items[Math.min(items.length - 1, i + 1)].focus(); return true; }
      if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); items[Math.max(0, i - 1)].focus(); return true; }
      if (k === 'Tab' || k === 'Enter' || k === ' ') return false;
      return true; // 그 밖의 키가 뒤의 장을 넘기지 않게
    }

    function key(e) {
      var k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
      if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta') return false;
      if (screen) { e.preventDefault(); setScreen(null); return true; }
      if (grid) return gridKey(e);
      if (e.ctrlKey || e.metaKey) {
        if (lk === 'z' && !e.shiftKey && undoStroke()) { e.preventDefault(); return true; }
        return false;
      }
      if (e.altKey) return false;
      if (k === 'Escape') { if (mode) { setMode(null); return true; } return false; }
      if (lk === 'l') { setMode(mode === 'laser' ? null : 'laser'); return true; }
      if (lk === 'd') { if (mode === 'pen') { colorI = (colorI + 1) % COLORS.length; drawHud(); } else setMode('pen'); return true; }
      if (lk === 'h') { setMode(mode === 'hl' ? null : 'hl'); return true; }
      if (lk === 'e') { eraseAll(); return true; }
      if (lk === 'b') { setScreen('black'); return true; }
      if (lk === 'w') { setScreen('white'); return true; }
      if (lk === 'g') { openGrid(); return true; }
      return false;
    }

    function menu(anchor) {
      function on(m) { return mode === m ? ' · 켜짐' : ''; }
      env.menu(anchor, [
        { label: '레이저 포인터 (L)' + on('laser'), run: function () { setMode(mode === 'laser' ? null : 'laser'); } },
        { label: '펜 (D)' + on('pen'), run: function () { setMode(mode === 'pen' ? null : 'pen'); } },
        { label: '형광펜 (H)' + on('hl'), run: function () { setMode(mode === 'hl' ? null : 'hl'); } },
        { label: '이 장의 선 모두 지우기 (E)', run: eraseAll },
        '-',
        { label: '검은 화면 (B)', run: function () { setScreen('black'); } },
        { label: '흰 화면 (W)', run: function () { setScreen('white'); } },
        '-',
        { label: '모든 장 보기 (G)', run: openGrid }
      ]);
    }

    return {
      key: key, menu: menu,
      slide: function (i) { curI = i; paint(); },        // 장이 바뀔 때마다: 그 장의 선을 다시 보여 준다
      get mode() { return mode; }, get screen() { return screen ? (screen.classList.contains('black') ? 'black' : 'white') : ''; }, get grid() { return !!grid; },
      destroy: function () { setScreen(null); closeGrid(true); setMode(null); dot.remove(); hud.remove(); layer.remove(); }
    };
  };
})();
