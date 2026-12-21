/* 공통 요소(슬라이드 마스터 간단판)·배치 다시 적용·화면 선 */
(function () {
  'use strict';

  var FX = ['anim', 'exit', 'emph', 'act', 'hide'];   // 공통 요소에서는 쓰지 않는 항목

  function strip(e) { FX.forEach(function (k) { delete e[k]; }); return e; }

  /* ---------- 자료: 파일에서 읽은 값 정리 ---------- */
  Model.defField('deck', 'master', function (v) {
    if (!v || typeof v !== 'object' || !Array.isArray(v.els)) return undefined;
    var els = [];
    v.els.slice(0, 60).forEach(function (e) {
      if (!e || typeof e !== 'object' || e.type === 'media') return;   // 영상·소리는 모든 장에 깔지 않는다
      var c = Model.cleanEl(e);
      if (c) els.push(strip(c));
    });
    return els.length ? { els: els } : undefined;
  });
  Model.defField('slide', 'noMaster', function (v) { return v === true ? true : undefined; });

  /* ---------- 그리기: 편집·작은 그림·발표·내보내기·인쇄가 모두 이 길을 지난다 ---------- */
  // 그리는 쪽 복사본은 id를 바꿔 편집 화면의 요소 찾기와 섞이지 않게 한다
  function drawList(list, prefix, deck, index) {
    return list.map(function (e) {
      if (e.type === 'media') return '';
      var c = Model.copy(e); strip(c); c.id = prefix + e.id;
      return Render.elHTML(c, false, false, { deck: deck, index: index });
    }).join('');
  }
  Render.hook('slide', function (s, ctx) {
    var d = ctx && ctx.deck;
    if (!d) return null;
    if (d.master && s === d.master) {                       // 공통 요소를 고치는 중인 화면: 지금 장을 흐린 바탕으로
      var cs = ctx.edit && d.slides[ctx.index];
      return cs && cs.els.length ? { before: '<div class="mst-back" aria-hidden="true">' + drawList(cs.els, 'bk-', d, ctx.index) + '</div>' } : null;
    }
    if (s.noMaster || !d.master || !d.master.els || !d.master.els.length) return null;
    var html = drawList(d.master.els, 'mst-', d, ctx.index);
    return html ? { before: '<div class="mst-layer" aria-hidden="true">' + html + '</div>' } : null;
  });
  Render.addCSS('.slide .mst-layer,.slide .mst-back{position:absolute;inset:0;pointer-events:none}' +
    '.slide .mst-layer *,.slide .mst-back *{pointer-events:none!important}' +
    '.slide .mst-back{opacity:.3}');

  /* ---------- 편집 화면 ---------- */
  Editor.use(function (api) {
    var deck = api.deck, on = false, bar = null, lines = loadLines();

    api.addIcon('master', '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><path d="M2.5 7h15"/><path d="M5 5.25h3" />');
    api.addIcon('layout', '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><path d="M5 6.5h10M5 10h4.5v4.5H5zM11 10h4M11 12.5h4"/>');
    api.addIcon('lines', '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><path d="M10 3.5v13M2.5 10h15" stroke-dasharray="2 1.6"/>');

    function realSlide() { return deck.slides[api.cur()]; }
    function toast(t) { api.h.toast(t); }

    /* ----- 화면 선: 안전 영역(가장자리 5%)·가운데 선·격자(120) ----- */
    function loadLines() {
      try { var o = JSON.parse(localStorage.getItem('pt-master-lines') || '{}'); return { safe: o.safe === true, center: o.center === true, grid: o.grid === true }; } catch (x) { return { safe: false, center: false, grid: false }; }
    }
    function saveLines() { try { localStorage.setItem('pt-master-lines', JSON.stringify(lines)); } catch (x) {} }
    function ln(cls, l, t, w, h) { return '<div class="mst-ln ' + cls + '" style="left:' + l + 'px;top:' + t + 'px;width:' + w + 'px;height:' + h + 'px"></div>'; }
    api.hook('overlay', function (g) {
      if (!lines.safe && !lines.center && !lines.grid) return '';
      var out = '', X = function (v) { return g.ox + v * g.s; }, Y = function (v) { return g.oy + v * g.s; }, i;
      if (lines.grid) {
        for (i = 1; i < 16; i++) out += ln('gr', X(i * 120), Y(0), 1, 1080 * g.s);
        for (i = 1; i < 9; i++) out += ln('gr', X(0), Y(i * 120), 1920 * g.s, 1);
      }
      if (lines.safe) out += '<div class="mst-ln sf" style="left:' + X(96) + 'px;top:' + Y(54) + 'px;width:' + 1728 * g.s + 'px;height:' + 972 * g.s + 'px"></div>';
      if (lines.center) out += ln('ce', X(960), Y(0), 1, 1080 * g.s) + ln('ce', X(0), Y(540), 1920 * g.s, 1);
      return out;
    });
    function linesMenu(b) {
      var p = api.pop(b, '<p class="pop-h">화면 선(발표·내보내기에는 나오지 않음)</p>' +
        [['safe', '안전 영역 표시(가장자리 5%)'], ['center', '가운데 선'], ['grid', '격자(120)']].map(function (o) {
          return '<label class="chk"><input type="checkbox" data-ml="' + o[0] + '"' + (lines[o[0]] ? ' checked' : '') + '> ' + o[1] + '</label>';
        }).join(''), function () {}, 'mst-lines');
      p.addEventListener('change', function (ev) {
        var k = ev.target.dataset.ml; if (!k) return;
        lines[k] = ev.target.checked; saveLines(); api.drawOverlay(); api.syncToolbar();
      });
      var f = p.querySelector('input'); if (f) f.focus();
    }

    /* ----- 공통 요소 편집 켜고 끄기 ----- */
    var alt = {
      get: function () { return deck.master || (deck.master = { els: [] }); },
      panel: function () {
        return '<div class="pgroup"><h3>공통 요소</h3><p class="hint">여기에 넣은 글·그림·도형이 모든 장에 똑같이 깔립니다. 지금 장은 흐리게 보입니다. 어떤 장에서만 빼려면 그 장에서 「이 장에는 공통 요소 숨기기」를 켜세요.</p>' +
          '<div class="row wrap"><button class="btn primary small" data-mst="done">마침</button></div></div>';
      }
    };
    function enter() {
      if (on) return;
      if (api.editingId()) api.endEdit();
      var sorter = document.querySelector('.editor2.sorting');
      if (sorter) { var sb = api.rb.querySelector('[data-c="slides-sorter"]'); if (sb) sb.click(); }
      on = true;
      api.setAlt(alt); api.setSel([]);
      var ed = api.canvas.closest('.editor2'), work = api.canvas.closest('.work');
      if (ed) ed.classList.add('master-mode');
      api.thumbs.inert = true;
      bar = document.createElement('div');
      bar.className = 'mst-bar'; bar.setAttribute('role', 'status');
      bar.innerHTML = '<span>모든 장에 들어가는 공통 요소를 고치는 중입니다</span><button type="button" class="btn small" data-mst="done">마침</button>';
      if (work) work.insertBefore(bar, work.firstChild);
      bar.querySelector('button').addEventListener('click', leave);
      api.redrawAll();
      var nt = document.getElementById('notes'); if (nt) nt.disabled = true;
      api.syncToolbar();
    }
    function leave() {
      if (!on) return;
      if (api.editingId()) api.endEdit();
      on = false;
      if (deck.master && !deck.master.els.length) { delete deck.master; api.changed(true); }
      api.setAlt(null); api.setSel([]);
      var ed = api.canvas.closest('.editor2'); if (ed) ed.classList.remove('master-mode');
      api.thumbs.inert = false;
      if (bar) { bar.remove(); bar = null; }
      var nt = document.getElementById('notes'); if (nt) nt.disabled = false;
      api.redrawAll();
    }
    function toggle() { if (on) leave(); else enter(); }

    // 장을 더하고 옮기고 발표하는 동작은 먼저 공통 요소 편집을 마친 뒤 한다
    api.rb.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-c]'); if (!b || !on) return;
      var c = b.dataset.c;
      if (/^(newSlide|showFirst|showCur|slides-sorter)$/.test(c)) leave();
      else if (c === 'addMedia') { ev.stopPropagation(); ev.preventDefault(); toast('공통 요소에는 영상·소리를 넣을 수 없습니다'); }
    }, true);
    var topbar = api.rb.parentNode && api.rb.parentNode.querySelector('.edit-bar');
    if (topbar) topbar.addEventListener('click', function (ev) { if (on && ev.target.closest('#play')) leave(); }, true);
    api.keys.add(function (e, st) {
      if (!on) return false;
      var mod = e.ctrlKey || e.metaKey, k = e.key;
      if (k === 'Escape' && !st.editing && !st.busy) { e.preventDefault(); leave(); return true; }
      if (k === 'F5' || (mod && (k === 'Enter' || k.toLowerCase() === 'm')) || k === 'PageUp' || k === 'PageDown') leave();
      return false;
    });
    api.hook('draw', function () { if (on) { var nt = document.getElementById('notes'); if (nt) { nt.disabled = true; nt.value = ''; } } });
    api.hook('teardown', function () { if (bar) bar.remove(); });

    /* ----- 도구 줄 ----- */
    var STATE = function () {
      var m = api.rb.querySelector('[data-c="master-edit"]'); if (m) m.setAttribute('aria-pressed', String(on));
      var l = api.rb.querySelector('[data-c="master-layout"]'); if (l) l.disabled = on;
      var s = api.rb.querySelector('[data-c="master-lines"]'); if (s) s.setAttribute('aria-pressed', String(lines.safe || lines.center || lines.grid));
    };
    api.ribbon.add('design',
      '<div class="rg"><button class="tb wide opt" data-c="master-edit" aria-pressed="false" title="모든 장에 똑같이 깔리는 글·그림·도형을 고칩니다">' + api.icon('master') + '<span>공통 요소 편집</span></button></div>',
      { 'master-edit': toggle }, STATE);
    api.ribbon.add('home',
      '<div class="rg"><button class="tb wide" data-c="master-layout" aria-haspopup="menu" title="이 장의 글상자를 고른 배치의 자리로 옮깁니다(글은 그대로)">' + api.icon('layout') + '<span>배치 바꾸기</span></button></div>',
      { 'master-layout': function (b) {
        if (api.editingId()) api.endEdit();
        api.h.menu(b, Model.LAYOUTS.map(function (l) { return { label: l.name, run: function () { applyLayout(l.id); } }; }));
      } }, STATE);
    api.ribbon.add('view',
      '<div class="rg"><button class="tb wide opt" data-c="master-lines" aria-haspopup="true" aria-pressed="false" title="안전 영역·가운데 선·격자를 편집 화면에만 보입니다">' + api.icon('lines') + '<span>화면 선</span></button></div>',
      { 'master-lines': linesMenu }, STATE);

    /* ----- 배치 다시 적용 ----- */
    function applyLayout(id) {
      if (on) return;
      var s = realSlide(), L = Model.layout(id);
      var slots = L.filter(function (e) { return e.type === 'text'; });
      var mine = s.els.filter(function (e) { return e.type === 'text' && !e.lock; });
      if (!slots.length) { toast('이 배치에는 글상자가 없습니다'); return; }
      api.push('master-layout');
      var n = Math.min(slots.length, mine.length), added = 0;
      for (var i = 0; i < n; i++) { mine[i].x = slots[i].x; mine[i].y = slots[i].y; mine[i].w = slots[i].w; mine[i].h = slots[i].h; mine[i].rot = 0; }
      for (var j = n; j < slots.length; j++) { s.els.push(slots[j]); added++; }
      api.changed(); api.setSel([]); api.drawCanvas(); api.drawPanel(); api.drawThumb(api.cur());
      toast('배치를 바꿨습니다(글상자 ' + n + '개 옮김' + (added ? ', 빈 글상자 ' + added + '개 더함' : '') + ')');
    }

    /* ----- 공통 요소로 / 이 장으로 옮기기 ----- */
    function move(list, toMaster) {
      if (!list.length) return;
      if (api.editingId()) api.endEdit();
      if (toMaster && list.some(function (e) { return e.type === 'media'; })) { toast('영상·소리는 공통 요소로 보낼 수 없습니다'); return; }
      var ids = list.map(function (e) { return e.id; });
      api.push('master-move');
      var from = toMaster ? realSlide() : alt.get(), moved = from.els.filter(function (e) { return ids.indexOf(e.id) > -1; });
      from.els = from.els.filter(function (e) { return ids.indexOf(e.id) < 0; });
      var to = toMaster ? alt.get() : realSlide();
      moved.forEach(function (e) { if (toMaster) strip(e); });
      to.els = to.els.concat(moved);
      api.changed(); api.setSel([]); api.drawThumbs(); api.drawCanvas(); api.drawPanel();
      toast(toMaster ? '모든 장에 넣었습니다(공통 요소 ' + moved.length + '개)' : '이 장에만 두었습니다');
    }
    api.ctx.add(function (list) {
      if (!list.length) return [];
      return [on ? { label: '이 장에만 두기', run: function () { move(api.selEls(), false); } }
        : { label: '모든 장에 넣기(공통 요소로)', run: function () { move(api.selEls(), true); } }];
    });

    /* ----- 서식 칸 ----- */
    api.panel.add(function (list) {
      if (on || list.length) return '';
      var n = deck.master && deck.master.els ? deck.master.els.length : 0, s = realSlide();
      return '<div class="pgroup"><h3>공통 요소</h3><p class="hint">모든 장에 똑같이 깔리는 글·그림·도형입니다. 지금 ' + n + '개.</p>' +
        '<label class="chk"><input type="checkbox" data-mst="nomaster"' + (s.noMaster ? ' checked' : '') + '> 이 장에는 공통 요소 숨기기</label>' +
        '<div class="row wrap"><button class="btn ghost small" data-mst="edit">공통 요소 편집</button></div></div>';
    }, 1);
    api.panel.on('click', function (ev) {
      var b = ev.target.closest('[data-mst]'); if (!b || b.tagName !== 'BUTTON') return false;
      if (b.dataset.mst === 'edit') enter(); else if (b.dataset.mst === 'done') leave();
      return true;
    });
    api.panel.on('change', function (ev) {
      if (ev.target.dataset.mst !== 'nomaster') return false;
      var s = realSlide(), v = ev.target.checked;
      api.push('master-hide');
      if (v) s.noMaster = true; else delete s.noMaster;
      api.changed(); api.drawCanvas(); api.drawPanel();
      return true;
    });
    STATE();
  });
})();
