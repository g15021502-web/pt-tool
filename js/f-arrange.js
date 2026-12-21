/* 개체 다루기: 그룹, 잠금, 뒤집기, 비율 고정, 여러 개 크기·돌리기, 90도 돌리기, 같은 크기, 선택 창, 서식 복사
   자료 형식은 docs/f-arrange.md */
(function () {
  'use strict';

  /* ---------- 자료: 요소 공통 항목 ---------- */
  function bool(v) { return v === true ? true : undefined; }
  Model.defField('el', 'gid', function (v) { return typeof v === 'string' && /^[a-z0-9]{4,40}$/.test(v) ? v : undefined; });
  Model.defField('el', 'lock', bool);
  Model.defField('el', 'name', function (v) {
    if (typeof v !== 'string') return undefined;
    var s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    return s || undefined;
  });
  Model.defField('el', 'flipH', bool);
  Model.defField('el', 'flipV', bool);
  Model.defField('el', 'ar', bool);
  Model.defField('el', 'off', bool);

  /* ---------- 그리기: 뒤집기, 숨기기, 편집 화면 표시 ---------- */
  Render.hook('el', function (e, ctx) {
    if (e.off && !ctx.edit) return { skip: true };           // 발표·작은 그림·내보내기·인쇄에서는 그리지 않음
    var cls = '', at = '';
    if (e.off) cls += ' off';
    if (e.type === 'shape' || e.type === 'image') {
      if (e.flipH) cls += ' flip-h';
      if (e.flipV) cls += ' flip-v';
    }
    if (ctx.edit && e.lock) at = 'data-lock="1"';
    return cls || at ? { cls: cls, attrs: at } : null;
  });
  Render.addCSS(
    '.slide .el.flip-h>svg,.slide .el.flip-h>img{transform:scaleX(-1)}' +
    '.slide .el.flip-v>svg,.slide .el.flip-v>img{transform:scaleY(-1)}' +
    '.slide .el.flip-h.flip-v>svg,.slide .el.flip-h.flip-v>img{transform:scale(-1,-1)}' +
    // 자른 그림(f-picture)은 img가 .pc-fr 틀 안에 있어 틀째 뒤집는다
    '.slide .el.flip-h>.pc-fr{transform:scaleX(-1)}' +
    '.slide .el.flip-v>.pc-fr{transform:scaleY(-1)}' +
    '.slide .el.flip-h.flip-v>.pc-fr{transform:scale(-1,-1)}' +
    '.slide.editing .el.off{opacity:.3!important;outline:2px dashed var(--muted);outline-offset:2px}'
  );

  Editor.use(function (api) {
    var $ = api.$, h = api.h, esc = api.esc, round = api.round;
    var bypass = false;                                       // true면 그룹 전체 선택으로 넓히지 않음
    var paneOn = localStorage.getItem('pt-arr-pane') === '1';
    var renaming = null, lastPick = { id: '', t: 0 }, dragIds = null;
    var mem = null, painter = null;                           // 서식 복사: 기억한 서식, 입히는 중 상태
    var DROP = ['font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'color', 'font-size', 'text-align'];

    api.addIcon('arr-painter', '<path d="M4 3.5h10v5H4z"/><path d="M14 6h2.5v4.5H9.5V13"/><path d="M7.5 13h4v4h-4z"/>');
    api.addIcon('arr-pane', '<path d="M3 5h2M3 10h2M3 15h2M8 5h9M8 10h9M8 15h9"/>');
    api.addIcon('arr-eye', '<path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z"/><circle cx="10" cy="10" r="2.2"/>');
    api.addIcon('arr-eyeoff', '<path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z"/><path d="M3 17 17 3"/>');
    api.addIcon('arr-lock', '<rect x="4.5" y="9" width="11" height="8" rx="1"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9"/>');
    api.addIcon('arr-unlock', '<rect x="4.5" y="9" width="11" height="8" rx="1"/><path d="M7 9V6.5a3 3 0 0 1 5.8-1"/>');

    /* ---------- 도우미 ---------- */
    function unlocked(e) { return !e.lock; }
    function canFlip(e) { return e.type === 'shape' || e.type === 'image'; }
    function members(gid) { return api.els().filter(function (o) { return o.gid === gid; }); }
    function inGroup(e) { return !!(e && e.gid && members(e.gid).length > 1); }
    function selectOnly(ids) { bypass = true; try { api.setSel(ids); } finally { bypass = false; } }
    function toast(m) { h.toast(m); }
    function normRot(r) { r = Math.round(r * 10) / 10; r = ((r % 360) + 360) % 360; return r > 180 ? r - 360 : r; }
    // 돌린 모양까지 감싸는 상자
    function rotBBox(list) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      list.forEach(function (e) {
        var cx = e.x + e.w / 2, cy = e.y + e.h / 2, a = (e.rot || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
          var dx = c[0] * e.w / 2, dy = c[1] * e.h / 2, px = cx + dx * co - dy * si, py = cy + dx * si + dy * co;
          x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
        });
      });
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    function snapshotOf(list) {
      return list.map(function (e) { return { e: e, w: e.w, h: e.h, rot: e.rot || 0, cx: e.x + e.w / 2, cy: e.y + e.h / 2 }; });
    }
    function applyScale(snap, B, nb, sx, sy) {
      snap.forEach(function (o) {
        var r = ((o.rot % 180) + 180) % 180, kx = sx, ky = sy;
        if (Math.abs(r - 90) < 0.5) { kx = sy; ky = sx; } else if (r > 0.5 && r < 179.5) { kx = ky = Math.sqrt(sx * sy); }
        var w = Math.max(4, o.w * kx), hh = Math.max(4, o.h * ky);
        var cx = nb.x + (o.cx - B.x) * sx, cy = nb.y + (o.cy - B.y) * sy;
        o.e.w = round(w); o.e.h = round(hh); o.e.x = round(cx - w / 2); o.e.y = round(cy - hh / 2);
        if (o.e.type === 'text' && Math.abs(ky - 1) > 0.001) o.e.auto = false;
      });
    }
    function applyRot(snap, c, deg) {
      var a = deg * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
      snap.forEach(function (o) {
        var dx = o.cx - c.x, dy = o.cy - c.y, nx = c.x + dx * co - dy * si, ny = c.y + dx * si + dy * co;
        o.e.x = round(nx - o.w / 2); o.e.y = round(ny - o.h / 2); o.e.rot = normRot(o.rot + deg);
      });
    }
    function redraw(list) { list.forEach(function (e) { api.redrawEl(e); }); }

    /* ---------- 명령: 묶기·잠금·뒤집기·돌리기·같은 크기 ---------- */
    function groupSel() {
      var list = api.selEls();
      if (list.length < 2) { toast('둘 이상 골라야 묶을 수 있습니다'); return; }
      var g = Model.uid();
      api.setProp(list, function (e) { e.gid = g; });
      toast('묶었습니다');
    }
    function ungroupSel() {
      var list = api.selEls().filter(function (e) { return e.gid; });
      if (!list.length) { toast('묶인 요소가 없습니다'); return; }
      api.setProp(list, function (e) { delete e.gid; });
      toast('묶음을 풀었습니다');
    }
    function lockCmd() {
      var list = api.selEls(); if (!list.length) return;
      var on = !list.every(function (e) { return e.lock; });
      api.setProp(list, function (e) { if (on) e.lock = true; else delete e.lock; });
      toast(on ? '잠갔습니다. 옮기거나 지울 수 없습니다' : '잠금을 풀었습니다');
    }
    function flipCmd(axis) {
      var list = api.selEls().filter(canFlip);
      if (!list.length) { toast('도형이나 그림을 먼저 고르세요'); return; }
      var key = axis === 'h' ? 'flipH' : 'flipV', on = !list.every(function (e) { return e[key]; });
      api.setProp(list, function (e) { if (on) e[key] = true; else delete e[key]; });
    }
    function rotCmd(deg) {
      var list = api.selEls().filter(unlocked);
      if (!list.length) { toast(api.sel().length ? '잠긴 요소는 돌릴 수 없습니다' : '요소를 먼저 고르세요'); return; }
      api.push();
      if (list.length === 1) list[0].rot = normRot((list[0].rot || 0) + deg);
      else { var b = rotBBox(list); applyRot(snapshotOf(list), { x: b.x + b.w / 2, y: b.y + b.h / 2 }, deg); }
      redraw(list); api.changed(); api.drawOverlay(); api.drawPanel();
    }
    function sameCmd(w, hh) {
      var list = api.selEls();
      if (list.length < 2) { toast('둘 이상 골라야 크기를 맞출 수 있습니다. 처음 고른 요소에 맞춥니다'); return; }
      var ref = list[0];
      api.setProp(list.slice(1).filter(unlocked), function (e) {
        if (w) e.w = ref.w;
        if (hh) { e.h = ref.h; if (e.type === 'text') e.auto = false; }
      });
    }
    function panePut(on) {
      paneOn = on; localStorage.setItem('pt-arr-pane', on ? '1' : '0');
      renaming = null; api.drawPanel(); sync();
    }

    /* ---------- 선택 확장(그룹) ---------- */
    api.hook('sel', function (ids) {
      if (bypass) return ids;
      var out = ids.slice(), l = api.els();
      ids.forEach(function (id) {
        var e = api.byId(id);
        if (e && e.gid) l.forEach(function (o) { if (o.gid === e.gid && out.indexOf(o.id) < 0) out.push(o.id); });
      });
      return out;
    });

    /* ---------- 캔버스 누르기: 여러 개 손잡이, 서식 입히기, 잠금, 그룹 ---------- */
    function takeOver(ev) { api.closePop(); if (api.editingId()) api.endEdit(); ev.preventDefault(); }
    api.hook('pointerdown', function (ev) {
      if (ev.button > 0) return false;
      var gh = ev.target.closest('[data-gh]');
      if (gh) { takeOver(ev); startMulti(ev, gh.dataset.gh); return true; }
      var n = ev.target.closest('.el'); if (!n) return false;
      var ed = api.editingId();
      if (ed && n.dataset.id === ed && ev.target.closest('.tc')) return false;   // 글 안에서 커서 옮기기
      var id = n.dataset.id, e = api.byId(id); if (!e) return false;
      var mod = ev.shiftKey || ev.ctrlKey || ev.metaKey, sel = api.sel();
      if (painter) { takeOver(ev); paintOn(e); return true; }
      var g = inGroup(e) ? members(e.gid).map(function (o) { return o.id; }) : null;
      if (mod && g) {                                         // 여럿 고를 때는 묶음 전체를 한꺼번에 넣고 뺀다
        takeOver(ev);
        var all = g.every(function (x) { return sel.indexOf(x) > -1; });
        selectOnly(all ? sel.filter(function (x) { return g.indexOf(x) < 0; }) : sel.concat(g.filter(function (x) { return sel.indexOf(x) < 0; })));
        return true;
      }
      if (e.lock && !mod) {                                   // 잠긴 요소: 고르기만 되고 끌리지 않음
        if (sel.length > 1 && sel.indexOf(id) > -1) return false;   // 여럿 중 하나면 나머지는 끌린다(잠긴 것은 제외)
        takeOver(ev);
        if (sel.indexOf(id) < 0) api.setSel([id]);
        return true;
      }
      if (g && !mod && g.every(function (x) { return sel.indexOf(x) > -1; })) {
        // 이미 고른 묶음의 한 요소를 끌지 않고 누르면 그 요소만 고른다(안쪽 선택)
        var x0 = ev.clientX, y0 = ev.clientY, moved = false;
        api.track(function (m) { if (Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) > 4) moved = true; },
          function () { if (!moved && !api.editingId() && api.byId(id)) selectOnly([id]); });
      }
      return false;
    });

    /* ---------- 여러 개 한꺼번에 크기 바꾸기·돌리기 ---------- */
    function startMulti(ev, k) {
      var list = api.selEls().filter(unlocked); if (!list.length) return;
      api.push();
      var snap = snapshotOf(list), B = rotBBox(list), c = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
      var p0 = api.toSlide(ev.clientX, ev.clientY);
      function done() { api.changed(); api.drawOverlay(); api.drawPanel(); }
      if (k === 'rot') {
        var a0 = Math.atan2(p0.y - c.y, p0.x - c.x);
        api.track(function (m) {
          var p = api.toSlide(m.clientX, m.clientY), d = (Math.atan2(p.y - c.y, p.x - c.x) - a0) * 180 / Math.PI;
          d = m.shiftKey ? Math.round(d / 15) * 15 : Math.round(d * 10) / 10;
          applyRot(snap, c, d); redraw(list); api.drawOverlay();
        }, done);
        return;
      }
      var hx = k.indexOf('e') > -1 ? 1 : k.indexOf('w') > -1 ? -1 : 0, hy = k.indexOf('s') > -1 ? 1 : k.indexOf('n') > -1 ? -1 : 0;
      var F = { x: hx === 1 ? B.x : B.x + B.w, y: hy === 1 ? B.y : B.y + B.h };      // 움직이지 않는 맞은편
      api.track(function (m) {
        var p = api.toSlide(m.clientX, m.clientY);
        var nw = hx ? Math.max(20, hx * (p.x - F.x)) : B.w, nh = hy ? Math.max(20, hy * (p.y - F.y)) : B.h;
        if (m.shiftKey && hx && hy) { var s = Math.max(nw / B.w, nh / B.h); nw = B.w * s; nh = B.h * s; }
        var nb = { x: hx === 1 ? B.x : hx === -1 ? B.x + B.w - nw : B.x, y: hy === 1 ? B.y : hy === -1 ? B.y + B.h - nh : B.y };
        applyScale(snap, B, nb, nw / B.w, nh / B.h); redraw(list); api.drawOverlay();
      }, done);
    }

    /* ---------- 선택 표시 덧붙이기: 잠금 표시, 여러 개 손잡이 ---------- */
    api.hook('overlay', function (g) {
      var list = api.selEls(), out = '';
      list.forEach(function (e) {
        if (!e.lock) return;
        var r = api.rotPt(e.w / 2, -e.h / 2, e.rot || 0), px = e.x + e.w / 2 + r.x, py = e.y + e.h / 2 + r.y;
        out += '<span class="arr-lockb" style="left:' + (g.ox + px * g.s) + 'px;top:' + (g.oy + py * g.s) + 'px">' + api.icon('arr-lock') + '</span>';
      });
      if (list.length > 1 && !api.editingId()) {
        var mv = list.filter(unlocked);
        if (mv.length) {
          var b = rotBBox(mv);
          out += '<div class="selbox multi" style="left:' + (g.ox + b.x * g.s) + 'px;top:' + (g.oy + b.y * g.s) + 'px;width:' + (b.w * g.s) + 'px;height:' + (b.h * g.s) + 'px">' +
            ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (k) { return '<span class="hd h-' + k + '" data-gh="' + k + '"></span>'; }).join('') +
            '<span class="rot-stem"></span><span class="hd rot" data-gh="rot" title="돌리기"></span></div>';
        }
      }
      return out;
    });

    /* ---------- 서식 복사 ---------- */
    function copyFmt(e) {
      var f = { type: e.type, line: api.isLine(e) };
      ['fill', 'stroke', 'sw', 'dash', 'r', 'op', 'shadow'].forEach(function (k) { if (k in e) f[k] = e[k]; });
      if (e.s) f.s = Model.copy(e.s);
      return f;
    }
    function pasteFmt(f, targets) {
      if (!f || !targets.length) return;
      api.setProp(targets, function (t) {
        if (f.type === t.type && f.line === api.isLine(t)) ['fill', 'stroke', 'sw', 'dash', 'r'].forEach(function (k) { if (k in f && k in t) t[k] = f[k]; });
        ['op', 'shadow'].forEach(function (k) { if (k in f && k in t) t[k] = f[k]; });
        if (f.s && t.s) { t.s = Model.copy(f.s); t.html = Model.sanitize(t.html, DROP); }
      });
      var fit = targets.filter(function (t) { return t.auto && t.s; });
      if (fit.length) { fit.forEach(api.fitHeight); api.changed(); api.drawOverlay(); }
    }
    function paintStart() {
      var e = api.selEls()[0];
      if (!e) { toast('서식을 가져올 요소를 먼저 고르세요'); return; }
      mem = copyFmt(e); painter = { sticky: false }; sync();
      toast('서식을 기억했습니다. 입힐 요소를 누르세요(Esc로 끝내기)');
    }
    function paintStop() { painter = null; sync(); }
    function paintOn(e) {
      pasteFmt(mem, [e]);
      selectOnly([e.id]);
      if (!painter.sticky) paintStop();
    }
    var lastBtn = 0;
    function paintBtn() {
      var now = Date.now();
      if (painter) {
        if (now - lastBtn < 500) { painter.sticky = true; toast('계속 입히기: Esc를 누를 때까지 이어집니다'); sync(); } else paintStop();
      } else paintStart();
      lastBtn = now;
    }

    /* ---------- 도구 줄 ---------- */
    function sync() {
      var p = $('[data-c="arr-painter"]', api.rb), v = $('[data-c="arr-pane"]', api.rb);
      if (p) { p.setAttribute('aria-pressed', String(!!painter)); p.disabled = !painter && !api.sel().length; }
      if (v) v.setAttribute('aria-pressed', String(paneOn));
      api.canvas.classList.toggle('arr-painter', !!painter);
    }
    api.ribbon.add('home',
      '<div class="rg"><button class="tb wide" data-c="arr-painter" aria-pressed="false" title="서식 복사 (Ctrl+Shift+C로 기억, Ctrl+Shift+V로 입히기). 두 번 누르면 계속 입히기" aria-label="서식 복사">' +
      api.icon('arr-painter') + '<span>서식 복사</span></button></div>',
      { 'arr-painter': paintBtn }, sync);
    api.ribbon.add('view',
      '<div class="rg"><button class="tb wide opt" data-c="arr-pane" aria-pressed="false" title="이 장의 요소 목록을 서식 칸 맨 위에 보여 줍니다" aria-label="선택 창">' +
      api.icon('arr-pane') + '<span>선택 창</span></button></div>',
      { 'arr-pane': function () { panePut(!paneOn); } });

    /* ---------- 메뉴(정렬 메뉴, 오른쪽 누름 메뉴) ---------- */
    function cmdItems(list, withSize) {
      var out = [];
      if (list.length > 1) out.push({ label: '묶기', run: groupSel });
      if (list.some(inGroup)) out.push({ label: '묶음 풀기', run: ungroupSel });
      out.push({ label: list.every(function (e) { return e.lock; }) ? '잠금 풀기' : '잠그기', run: lockCmd });
      if (list.some(canFlip)) { out.push({ label: '좌우 뒤집기', run: function () { flipCmd('h'); } }); out.push({ label: '상하 뒤집기', run: function () { flipCmd('v'); } }); }
      out.push({ label: '오른쪽으로 90도 돌리기', run: function () { rotCmd(90); } });
      out.push({ label: '왼쪽으로 90도 돌리기', run: function () { rotCmd(-90); } });
      if (withSize && list.length > 1) {
        out.push('-');
        out.push({ label: '같은 너비로', run: function () { sameCmd(true, false); } });
        out.push({ label: '같은 높이로', run: function () { sameCmd(false, true); } });
        out.push({ label: '같은 크기로', run: function () { sameCmd(true, true); } });
      }
      return out;
    }
    api.ctx.add(function (list) { return list.length ? cmdItems(list, false) : []; });
    api.arrangeMenu.add(function (list) {
      if (!list.length) return [];
      return cmdItems(list, true).concat(['-', { label: paneOn ? '선택 창 끄기' : '선택 창 켜기', run: function () { panePut(!paneOn); } }]);
    });

    /* ---------- 서식 칸: 선택 창, 개체 다루기 ---------- */
    function btn(act, label, dis) { return '<button class="btn ghost small" data-arr-cmd="' + act + '"' + (dis ? ' disabled' : '') + '>' + label + '</button>'; }
    function tbtn(attr, id, label, icon, text) {
      return '<button class="tb" data-' + attr + '="' + esc(id) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (icon ? api.icon(icon) : text) + '</button>';
    }
    function rowHTML(e, inner, sel) {
      var nm = api.elName(e), isOn = sel.indexOf(e.id) > -1;
      var nameHTML = renaming === e.id
        ? '<input class="input arr-rename" data-arr-rename="' + esc(e.id) + '" value="' + esc(e.name || '') + '" placeholder="' + esc(nm) + '" maxlength="40" aria-label="이름 바꾸기">'
        : '<button class="arr-name" data-arr-pick="' + esc(e.id) + '" title="누르면 고르기, 두 번 누르거나 F2로 이름 바꾸기">' + esc(nm) + '</button>';
      return '<li class="arr-row' + (isOn ? ' on' : '') + (e.off ? ' off' : '') + (e.lock ? ' lock' : '') + (inner ? ' in' : '') + '" data-arr-row="' + esc(e.id) + '" draggable="true">' + nameHTML +
        tbtn('arr-eye', e.id, nm + (e.off ? ' 보이게 하기' : ' 숨기기'), e.off ? 'arr-eyeoff' : 'arr-eye') +
        tbtn('arr-lk', e.id, nm + (e.lock ? ' 잠금 풀기' : ' 잠그기'), e.lock ? 'arr-lock' : 'arr-unlock') +
        tbtn('arr-up', e.id, nm + ' 앞으로', '', '▲') + tbtn('arr-down', e.id, nm + ' 뒤로', '', '▼') + '</li>';
    }
    function groupRowHTML(gid, ms, sel) {
      var isOn = ms.every(function (m) { return sel.indexOf(m.id) > -1; }), off = ms.every(function (m) { return m.off; }), lk = ms.every(function (m) { return m.lock; });
      var key = 'g:' + gid, nm = '묶음 (' + ms.length + '개)';
      return '<li class="arr-row grp' + (isOn ? ' on' : '') + (off ? ' off' : '') + '" data-arr-row="' + esc(key) + '" draggable="true">' +
        '<button class="arr-name" data-arr-pick="' + esc(key) + '">' + nm + '</button>' +
        tbtn('arr-eye', key, nm + (off ? ' 보이게 하기' : ' 숨기기'), off ? 'arr-eyeoff' : 'arr-eye') +
        tbtn('arr-lk', key, nm + (lk ? ' 잠금 풀기' : ' 잠그기'), lk ? 'arr-lock' : 'arr-unlock') +
        tbtn('arr-up', key, nm + ' 앞으로', '', '▲') + tbtn('arr-down', key, nm + ' 뒤로', '', '▼') + '</li>';
    }
    function paneHTML() {
      var l = api.els(), sel = api.sel(), seen = Object.create(null), rows = '';
      for (var i = l.length - 1; i >= 0; i--) {
        var e = l[i];
        if (inGroup(e)) {
          if (seen[e.gid]) continue; seen[e.gid] = 1;
          var ms = members(e.gid).reverse();
          rows += groupRowHTML(e.gid, ms, sel) + ms.map(function (m) { return rowHTML(m, true, sel); }).join('');
        } else rows += rowHTML(e, false, sel);
      }
      return '<div class="pgroup arr-pane"><h3>선택 창</h3>' + (rows ? '<ul class="arr-list" aria-label="이 장의 요소(앞에 있는 것이 위)">' + rows + '</ul>' : '<p class="hint">이 장에는 요소가 없습니다.</p>') +
        '<p class="hint">앞에 있는 것이 위에 보입니다. 이름을 두 번 누르면 바꿀 수 있습니다.</p></div>';
    }
    api.panel.add(function () { return paneOn ? paneHTML() : ''; }, -1000);
    api.panel.add(function (list, e) {
      if (!list.length) return '';
      var one = list.length === 1;
      return '<div class="pgroup arr-grp"><h3>개체 다루기</h3>' +
        (one ? '<label class="lbl">이름(선택 창에 보임)<input class="input" data-arr-name maxlength="40" value="' + esc(e.name || '') + '" placeholder="' + esc(api.elName(e)) + '"></label>' : '') +
        '<div class="row wrap">' + btn('group', '묶기', list.length < 2) + btn('ungroup', '묶음 풀기', !list.some(inGroup)) +
        btn('lock', list.every(function (x) { return x.lock; }) ? '잠금 풀기' : '잠그기') + '</div>' +
        '<div class="row wrap">' + btn('flipH', '좌우 뒤집기', !list.some(canFlip)) + btn('flipV', '상하 뒤집기', !list.some(canFlip)) + '</div>' +
        '<div class="row wrap">' + btn('rotR', '오른쪽 90도', false) + btn('rotL', '왼쪽 90도', false) + '</div>' +
        (one ? '' : '<p class="sub-h">처음 고른 요소에 맞춰</p><div class="row wrap">' + btn('sameW', '같은 너비') + btn('sameH', '같은 높이') + btn('sameWH', '같은 크기') + '</div>') + '</div>';
    }, 0);

    /* ---------- 서식 칸: 누르기, 값 바꾸기 ---------- */
    function rowIds(key) { return key.indexOf('g:') === 0 ? members(key.slice(2)).map(function (o) { return o.id; }) : [key]; }
    function rowEls(key) { return rowIds(key).map(api.byId).filter(Boolean); }
    function startRename(id) {
      renaming = id; api.drawPanel();
      var inp = api.panel.querySelector('.arr-rename'); if (inp) { inp.focus(); inp.select(); }
    }
    function commitRename(v) {
      var id = renaming; if (!id) return;
      renaming = null;
      var e = api.byId(id); v = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!e || v === (e.name || '')) { api.drawPanel(); return; }
      api.setProp([e], function (x) { if (v) x.name = v; else delete x.name; });
    }
    function reorder(ids, targetId) {
      var l = api.els(), moving = l.filter(function (e) { return ids.indexOf(e.id) > -1; }), rest = l.filter(function (e) { return ids.indexOf(e.id) < 0; });
      var ti = -1; rest.forEach(function (e, i) { if (e.id === targetId) ti = i; });
      if (ti < 0 || !moving.length) return;
      api.push(); api.slide().els = rest.slice(0, ti + 1).concat(moving, rest.slice(ti + 1));
      api.changed(); api.drawCanvas(); api.drawPanel();
    }
    api.panel.on('click', function (ev) {
      var b = ev.target.closest('button'); if (!b || !api.panel.contains(b)) return false;
      var d = b.dataset;
      if (d.arrCmd) {
        ({ group: groupSel, ungroup: ungroupSel, lock: lockCmd, flipH: function () { flipCmd('h'); }, flipV: function () { flipCmd('v'); },
          rotR: function () { rotCmd(90); }, rotL: function () { rotCmd(-90); },
          sameW: function () { sameCmd(true, false); }, sameH: function () { sameCmd(false, true); }, sameWH: function () { sameCmd(true, true); } }[d.arrCmd] || function () {})();
        return true;
      }
      if (d.arrPick) {
        var key = d.arrPick, now = Date.now();
        if (key === lastPick.id && now - lastPick.t < 450 && key.indexOf('g:') !== 0) { lastPick = { id: '', t: 0 }; startRename(key); return true; }
        lastPick = { id: key, t: now };
        var ids = rowIds(key), sel = api.sel();
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) selectOnly(ids.every(function (x) { return sel.indexOf(x) > -1; }) ? sel.filter(function (x) { return ids.indexOf(x) < 0; }) : sel.concat(ids.filter(function (x) { return sel.indexOf(x) < 0; })));
        else selectOnly(ids);
        return true;
      }
      if (d.arrEye) {
        var ls = rowEls(d.arrEye), on = !ls.every(function (e) { return e.off; });
        api.setProp(ls, function (e) { if (on) e.off = true; else delete e.off; });
        return true;
      }
      if (d.arrLk) {
        var ls2 = rowEls(d.arrLk), on2 = !ls2.every(function (e) { return e.lock; });
        api.setProp(ls2, function (e) { if (on2) e.lock = true; else delete e.lock; });
        return true;
      }
      if (d.arrUp || d.arrDown) {
        var key2 = d.arrUp || d.arrDown;
        selectOnly(rowIds(key2)); api.arrange(d.arrUp ? 'forward' : 'backward'); api.drawPanel();
        var nb = api.panel.querySelector('[data-' + (d.arrUp ? 'arr-up' : 'arr-down') + '="' + key2 + '"]'); if (nb) nb.focus();
        return true;
      }
      return false;
    });
    api.panel.on('change', function (ev, list) {
      var t = ev.target, k = t.dataset;
      if (k.arrRename !== undefined) { commitRename(t.value); return true; }
      if (k.arrName !== undefined) {
        var v = t.value.replace(/\s+/g, ' ').trim().slice(0, 40);
        api.setProp(list, function (x) { if (v) x.name = v; else delete x.name; }, 'arr-name');
        return true;
      }
      if (k.k === 'ar') { var on = t.checked; api.setProp(list, function (x) { if (on) x.ar = true; else delete x.ar; }); return true; }
      if (/^(x|y|w|h|rot)$/.test(k.n || '') && list.some(function (e) { return e.lock; })) {
        toast('잠긴 요소입니다. 잠금을 풀고 고쳐 주세요'); api.drawPanel(); return true;
      }
      if ((k.n === 'w' || k.n === 'h') && list.some(function (e) { return e.ar; })) {   // 비율 고정: 다른 쪽도 같은 비율로
        var val = parseFloat(t.value); if (!isFinite(val)) return true;
        api.setProp(list, function (x) {
          var ratio = x.w / x.h;
          if (!x.ar) { x[k.n] = Math.max(4, val); if (x.type === 'text' && k.n === 'h') x.auto = false; return; }
          if (k.n === 'w') { x.w = Math.max(4, val); x.h = Math.max(4, round(x.w / ratio)); } else { x.h = Math.max(4, val); x.w = Math.max(4, round(x.h * ratio)); }
          if (x.type === 'text') x.auto = false;
        }, 'panel:' + k.n);
        return true;
      }
      return false;
    });
    // 이름 바꾸기 칸의 Enter·Esc·바깥 누름
    api.panel.addEventListener('keydown', function (ev) {
      var t = ev.target;
      if (t.classList && t.classList.contains('arr-rename')) {
        if (ev.key === 'Enter') { ev.preventDefault(); commitRename(t.value); }
        else if (ev.key === 'Escape') { ev.preventDefault(); renaming = null; api.drawPanel(); }
      }
    });
    api.panel.addEventListener('focusout', function (ev) {
      if (renaming && ev.target.classList && ev.target.classList.contains('arr-rename')) commitRename(ev.target.value);
    });
    // 끌어서 순서 바꾸기
    api.panel.addEventListener('dragstart', function (ev) {
      var li = ev.target.closest && ev.target.closest('[data-arr-row]'); if (!li || renaming) return;
      dragIds = rowIds(li.dataset.arrRow);
      ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', li.dataset.arrRow);
    });
    api.panel.addEventListener('dragover', function (ev) {
      var li = ev.target.closest && ev.target.closest('[data-arr-row]'); if (!li || !dragIds) return;
      ev.preventDefault();
      Array.prototype.forEach.call(api.panel.querySelectorAll('.arr-row.drop'), function (x) { x.classList.remove('drop'); });
      li.classList.add('drop');
    });
    api.panel.addEventListener('drop', function (ev) {
      var li = ev.target.closest && ev.target.closest('[data-arr-row]'); if (!li || !dragIds) return;
      ev.preventDefault();
      var tids = rowIds(li.dataset.arrRow), l = api.els(), top = null;
      l.forEach(function (e) { if (tids.indexOf(e.id) > -1) top = e.id; });      // 묶음이면 가장 앞에 있는 요소 위로
      var ids = dragIds; dragIds = null;
      if (top && ids.indexOf(top) < 0) reorder(ids, top); else api.drawPanel();
    });
    api.panel.addEventListener('dragend', function () { dragIds = null; Array.prototype.forEach.call(api.panel.querySelectorAll('.arr-row.drop'), function (x) { x.classList.remove('drop'); }); });

    /* ---------- 단축키 ---------- */
    api.keys.add(function (e, st) {
      var mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
      if (painter && e.key === 'Escape' && !st.editing) { e.preventDefault(); paintStop(); return true; }
      if (e.key === 'F2' && !st.editing && e.target.closest) {
        var li = e.target.closest('[data-arr-row]');
        if (li && li.dataset.arrRow.indexOf('g:') !== 0) { e.preventDefault(); startRename(li.dataset.arrRow); return true; }
      }
      if (!mod || st.editing || st.busy) return false;
      if (k === 'g') { e.preventDefault(); if (e.shiftKey) ungroupSel(); else groupSel(); return true; }
      if (e.shiftKey && k === 'c') {
        e.preventDefault();
        var s0 = api.selEls()[0]; if (!s0) { toast('서식을 가져올 요소를 먼저 고르세요'); return true; }
        mem = copyFmt(s0); toast('서식을 기억했습니다. Ctrl+Shift+V로 입힙니다'); return true;
      }
      if (e.shiftKey && k === 'v') {
        e.preventDefault();
        if (!mem) toast('먼저 Ctrl+Shift+C로 서식을 기억하세요'); else pasteFmt(mem, api.selEls());
        return true;
      }
      return false;
    });

    api.hook('draw', sync);
    api.hook('teardown', function () { painter = null; });
  });
})();
