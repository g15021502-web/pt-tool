/* 그림 도구: 자르기, 보정(밝기·대비·채도·흑백), 테두리, 그림 원래대로 */
(function () {
  'use strict';

  /* ---------- 자료: 파일에서 읽은 값 정리 ---------- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fin(v, d) { v = +v; return isFinite(v) ? v : d; }
  function r4(v) { return Math.round(v * 10000) / 10000; }
  function isImg(o) { return !!o && o.type === 'image'; }

  Model.defField('el', 'crop', function (v, o) {
    if (!isImg(o) || !v || typeof v !== 'object') return undefined;
    var w = clamp(fin(v.w, 1), 0.02, 1), h = clamp(fin(v.h, 1), 0.02, 1);
    var x = clamp(fin(v.x, 0), 0, 1 - w), y = clamp(fin(v.y, 0), 0, 1 - h);
    if (x < 0.0005 && y < 0.0005 && w > 0.9995 && h > 0.9995) return undefined;
    return { x: r4(x), y: r4(y), w: r4(w), h: r4(h) };
  });
  Model.defField('el', 'flt', function (v, o) {
    if (!isImg(o) || !v || typeof v !== 'object') return undefined;
    var f = { b: r4(clamp(fin(v.b, 1), 0, 2)), c: r4(clamp(fin(v.c, 1), 0, 2)), s: r4(clamp(fin(v.s, 1), 0, 2)), g: fin(v.g, 0) >= 0.5 ? 1 : 0 };
    return f.b === 1 && f.c === 1 && f.s === 1 && !f.g ? undefined : f;
  });
  // 도형에도 stroke·sw가 있으므로 그림일 때만 다루고, 그 밖에는 undefined를 돌려 도형 값을 건드리지 않는다
  Model.defField('el', 'stroke', function (v, o) { return isImg(o) && Model.okColor(v, true) ? v : undefined; });
  Model.defField('el', 'sw', function (v, o) {
    if (!isImg(o)) return undefined;
    var n = Math.round(clamp(fin(v, 0), 0, 40) * 2) / 2;
    return n > 0 ? n : undefined;
  });

  /* ---------- 그리기 ---------- */
  function filterCSS(f) {
    if (!f) return '';
    var p = [];
    if (f.b !== 1) p.push('brightness(' + f.b + ')');
    if (f.c !== 1) p.push('contrast(' + f.c + ')');
    if (f.s !== 1) p.push('saturate(' + f.s + ')');
    if (f.g) p.push('grayscale(1)');
    return p.join(' ');
  }
  function pct(v) { return Math.round(v * 100000) / 1000; }
  function hasStroke(e) { return !!e.stroke && e.stroke !== 'none' && e.sw > 0; }

  // 보정·테두리·자르기가 없으면 null(원래 그리기를 그대로 쓴다)
  function imgInner(e) {
    var c = e.crop, fl = filterCSS(e.flt), st = hasStroke(e);
    if (!c && !fl && !st) return null;
    var rad = e.r ? 'border-radius:' + e.r + 'px' : '';
    var src = ' src="' + Render.esc(e.src) + '" alt="' + Render.esc(e.alt) + '" draggable="false"';
    var out;
    if (c) {
      out = '<div class="pc-fr"' + (rad ? ' style="' + rad + '"' : '') + '><img' + src + ' style="left:' + pct(-c.x / c.w) + '%;top:' + pct(-c.y / c.h) +
        '%;width:' + pct(1 / c.w) + '%;height:' + pct(1 / c.h) + '%;right:auto;bottom:auto' + (fl ? ';filter:' + fl : '') + '"></div>';
    } else {
      out = '<img' + src + ' style="object-fit:' + e.fit + (rad ? ';' + rad : '') + (fl ? ';filter:' + fl : '') + '">';
    }
    if (st) out += '<div class="pc-bd" style="border:' + e.sw + 'px solid ' + Render.esc(Model.css(e.stroke)) + (rad ? ';' + rad : '') + '"></div>';
    return out;
  }
  Render.hook('el', function (e) {
    if (e.type !== 'image' || !e.src) return null;
    var s = imgInner(e);
    return s === null ? null : { inner: s };
  });
  Render.addCSS('.slide .pc-fr{position:absolute;inset:0;overflow:hidden}' +
    '.slide .pc-fr img{max-width:none;object-fit:fill}' +
    '.slide .pc-bd{position:absolute;inset:0;pointer-events:none}');

  /* ---------- 자르기 계산(요소 가운데를 원점으로 하는, 돌리지 않은 좌표) ---------- */
  var RATIOS = [['free', '자유'], ['orig', '원본'], ['1:1', '1:1'], ['4:3', '4:3'], ['16:9', '16:9']];

  // 자르기를 지우면 그림 전체가 같은 크기로 보이도록 요소 상자를 넓힌다
  function uncrop(x, rotPt) {
    var c = x.crop; if (!c) return;
    var w = x.w / c.w, h = x.h / c.h, k = Math.min(1, 8000 / w, 8000 / h);
    w *= k; h *= k;
    var off = rotPt((0.5 - c.x - c.w / 2) * w, (0.5 - c.y - c.h / 2) * h, x.rot || 0);
    var cx = x.x + x.w / 2 + off.x, cy = x.y + x.h / 2 + off.y;
    x.w = Math.round(w * 10) / 10; x.h = Math.round(h * 10) / 10;
    x.x = Math.round((cx - x.w / 2) * 10) / 10; x.y = Math.round((cy - x.h / 2) * 10) / 10;
    delete x.crop;
  }
  function modified(e) { return !!(e.crop || e.flt || hasStroke(e) || e.sw || e.r || (e.op != null && e.op < 1)); }
  function resetOne(x, rotPt) { uncrop(x, rotPt); delete x.flt; delete x.stroke; delete x.sw; x.r = 0; x.op = 1; }

  Editor.use(function (api) {
    var st = null;              // 자르는 중인 상태
    var rotPt = api.rotPt;

    function oneImage() {
      var l = api.selEls();
      return l.length === 1 && l[0].type === 'image' && l[0].src ? l[0] : null;
    }
    function images(list) { return list.filter(function (x) { return x.type === 'image'; }); }
    // 잠근 그림은 자르기·원래대로(크기·위치가 바뀌는 일)를 막는다. 안내 문구는 개체 다루기와 같다
    function unlockedOf(list) {
      var ok = list.filter(function (x) { return !x.lock; });
      if (ok.length < list.length) api.h.toast('잠긴 요소입니다. 잠금을 풀고 고쳐 주세요');
      return ok;
    }

    /* ----- 자르기 상태 ----- */
    function ratioVal() {
      if (!st || st.ratio === 'free') return 0;
      if (st.ratio === 'orig') return st.nw / st.nh;
      var p = st.ratio.split(':');
      return +p[0] / +p[1];
    }
    function local(ev) {
      var p = api.toSlide(ev.clientX, ev.clientY), e = st.e;
      return rotPt(p.x - (e.x + e.w / 2), p.y - (e.y + e.h / 2), -(e.rot || 0));
    }
    function startCrop(e) {
      if (st || !e || e.type !== 'image' || !e.src) return;
      if (e.lock) { unlockedOf([e]); return; }
      if (api.editingId()) api.endEdit();
      var im = new Image();
      im.onload = function () {
        if (st || api.byId(e.id) !== e || api.sel().indexOf(e.id) < 0) return;
        var nw = im.naturalWidth || 1, nh = im.naturalHeight || 1, f, b = { x: -e.w / 2, y: -e.h / 2, w: e.w, h: e.h };
        if (e.crop) f = { x: -e.w / 2 - e.crop.x * e.w / e.crop.w, y: -e.h / 2 - e.crop.y * e.h / e.crop.h, w: e.w / e.crop.w, h: e.h / e.crop.h };
        else if (e.fit === 'contain') {
          var s1 = Math.min(e.w / nw, e.h / nh);
          f = { x: -nw * s1 / 2, y: -nh * s1 / 2, w: nw * s1, h: nh * s1 }; b = { x: f.x, y: f.y, w: f.w, h: f.h };
        } else if (e.fit === 'cover') {
          var s2 = Math.max(e.w / nw, e.h / nh);
          f = { x: -nw * s2 / 2, y: -nh * s2 / 2, w: nw * s2, h: nh * s2 };
        } else f = { x: b.x, y: b.y, w: b.w, h: b.h };
        st = { id: e.id, e: e, nw: nw, nh: nh, f: f, b: b, f0: { x: f.x, y: f.y, w: f.w, h: f.h }, b0: { x: b.x, y: b.y, w: b.w, h: b.h }, ratio: 'free', layer: null };
        var n = api.node(e.id); if (n) n.style.visibility = 'hidden';
        var ov = api.$('#ov', api.canvas); if (ov) ov.style.visibility = 'hidden';
        buildLayer(); layout(); api.drawPanel();
      };
      im.src = e.src;
    }
    function endUI() {
      if (!st) return null;
      var s = st; st = null;
      if (s.layer && s.layer.parentNode) s.layer.parentNode.removeChild(s.layer);
      var ov = api.$('#ov', api.canvas); if (ov) ov.style.visibility = '';
      var n = api.node(s.id); if (n) n.style.visibility = '';
      return s;
    }
    function cancelCrop() { if (endUI()) api.drawPanel(); }
    function same(a, b) { return Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05 && Math.abs(a.w - b.w) < 0.05 && Math.abs(a.h - b.h) < 0.05; }
    function confirmCrop() {
      var s = endUI(); if (!s) return;
      var e = s.e;
      if (api.byId(s.id) !== e) return;
      if (same(s.b, s.b0) && same(s.f, s.f0)) { api.drawPanel(); return; }
      var c = { x: (s.b.x - s.f.x) / s.f.w, y: (s.b.y - s.f.y) / s.f.h, w: s.b.w / s.f.w, h: s.b.h / s.f.h };
      api.push('picture-crop');
      var cn = Model.cleanEl({ id: e.id, type: 'image', src: e.src, crop: c });   // 범위 정리는 자료 정리와 같은 규칙으로
      if (cn && cn.crop) e.crop = cn.crop; else delete e.crop;
      var off = rotPt(s.b.x + s.b.w / 2, s.b.y + s.b.h / 2, e.rot || 0);
      var cx = e.x + e.w / 2 + off.x, cy = e.y + e.h / 2 + off.y;
      e.w = Math.max(4, api.round(s.b.w)); e.h = Math.max(4, api.round(s.b.h));
      e.x = api.round(cx - e.w / 2); e.y = api.round(cy - e.h / 2);
      api.redrawEl(e); api.changed(); api.drawOverlay(); api.drawPanel();
    }

    /* ----- 자르기 화면(캔버스 위에 얹는 층) ----- */
    function buildLayer() {
      var d = document.createElement('div');
      d.className = 'pc-layer';
      var src = api.esc(st.e.src), fl = filterCSS(st.e.flt);
      d.innerHTML = '<div class="pc-full" aria-hidden="true"><img src="' + src + '" alt="" draggable="false"></div>' +
        '<div class="pc-win" aria-hidden="true"><img src="' + src + '" alt="" draggable="false"' + (fl ? ' style="filter:' + fl + '"' : '') + '></div>' +
        '<div class="pc-box">' + ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function (k) {
          return '<span class="hd h-' + k + '" data-pc="' + k + '"></span>';
        }).join('') + '</div>';
      d.addEventListener('pointerdown', function (ev) {
        if (!st || ev.button > 0) return;
        ev.preventDefault();
        var hd = ev.target.closest('[data-pc]');
        if (hd) dragHandle(ev, hd.dataset.pc); else dragImage(ev);
      });
      d.addEventListener('contextmenu', function (ev) { ev.preventDefault(); ev.stopPropagation(); });
      st.layer = d;
      api.canvas.appendChild(d);
    }
    function layout() {
      if (!st || !st.layer) return;
      var g = api.G(), e = st.e, s = g.s, L = st.layer;
      L.style.left = (g.ox + (e.x + e.w / 2) * s) + 'px';
      L.style.top = (g.oy + (e.y + e.h / 2) * s) + 'px';
      L.style.transform = 'rotate(' + (e.rot || 0) + 'deg)';
      var f = st.f, b = st.b;
      function put(n, r) { n.style.left = r.x * s + 'px'; n.style.top = r.y * s + 'px'; n.style.width = r.w * s + 'px'; n.style.height = r.h * s + 'px'; }
      put(L.querySelector('.pc-full'), f);
      put(L.querySelector('.pc-win'), b);
      put(L.querySelector('.pc-box'), b);
      var wi = L.querySelector('.pc-win img');
      wi.style.left = (f.x - b.x) * s + 'px'; wi.style.top = (f.y - b.y) * s + 'px'; wi.style.width = f.w * s + 'px'; wi.style.height = f.h * s + 'px';
    }
    function dragImage(ev) {
      var p0 = local(ev), f0 = { x: st.f.x, y: st.f.y }, s = st;
      api.track(function (m) {
        if (st !== s) return;
        var p = local(m);
        s.f.x = clamp(f0.x + p.x - p0.x, s.b.x + s.b.w - s.f.w, s.b.x);
        s.f.y = clamp(f0.y + p.y - p0.y, s.b.y + s.b.h - s.f.h, s.b.y);
        layout();
      }, function () {});
    }
    // 손잡이를 끌었을 때의 새 상자. R이 있으면 그 가로세로 비율을 지킨다
    function calcBox(b0, f, k, dx, dy, R) {
      var hx = k.indexOf('e') > -1 ? 1 : k.indexOf('w') > -1 ? -1 : 0, hy = k.indexOf('s') > -1 ? 1 : k.indexOf('n') > -1 ? -1 : 0;
      var L = b0.x, T = b0.y, Rt = b0.x + b0.w, B = b0.y + b0.h;
      var fl = f.x, fr = f.x + f.w, ft = f.y, fb = f.y + f.h, minW = f.w * 0.02, minH = f.h * 0.02;
      if (!R) {
        if (hx < 0) L = clamp(L + dx, fl, Rt - minW);
        if (hx > 0) Rt = clamp(Rt + dx, L + minW, fr);
        if (hy < 0) T = clamp(T + dy, ft, B - minH);
        if (hy > 0) B = clamp(B + dy, T + minH, fb);
        return { x: L, y: T, w: Rt - L, h: B - T };
      }
      var w, h, ax, ay, maxW, maxH;
      if (hx && hy) {
        ax = hx > 0 ? L : Rt; ay = hy > 0 ? T : B;
        maxW = hx > 0 ? fr - ax : ax - fl; maxH = hy > 0 ? fb - ay : ay - ft;
        w = clamp(hx * ((hx > 0 ? Rt : L) + dx - ax), minW, maxW);
        h = w / R;
        if (h > maxH) { h = maxH; w = h * R; }
        return { x: hx > 0 ? ax : ax - w, y: hy > 0 ? ay : ay - h, w: w, h: h };
      }
      if (hx) {
        ax = hx > 0 ? L : Rt; maxW = hx > 0 ? fr - ax : ax - fl;
        w = clamp(hx * ((hx > 0 ? Rt : L) + dx - ax), minW, maxW);
        h = w / R;
        if (h > f.h) { h = f.h; w = h * R; }
        return { x: hx > 0 ? ax : ax - w, y: clamp(b0.y + b0.h / 2, ft + h / 2, fb - h / 2) - h / 2, w: w, h: h };
      }
      ay = hy > 0 ? T : B; maxH = hy > 0 ? fb - ay : ay - ft;
      h = clamp(hy * ((hy > 0 ? B : T) + dy - ay), minH, maxH);
      w = h * R;
      if (w > f.w) { w = f.w; h = w / R; }
      return { x: clamp(b0.x + b0.w / 2, fl + w / 2, fr - w / 2) - w / 2, y: hy > 0 ? ay : ay - h, w: w, h: h };
    }
    function dragHandle(ev, k) {
      var p0 = local(ev), b0 = { x: st.b.x, y: st.b.y, w: st.b.w, h: st.b.h }, s = st;
      api.track(function (m) {
        if (st !== s) return;
        var p = local(m);
        s.b = calcBox(b0, s.f, k, p.x - p0.x, p.y - p0.y, ratioVal());
        layout();
      }, function () {});
    }
    // 비율을 고르면 지금 상자를 그 비율로 줄인다(가운데는 그대로, 그림 밖으로는 안 나감)
    function setRatio(r) {
      if (!st) return;
      st.ratio = r;
      var R = ratioVal(); if (!R) { api.drawPanel(); return; }
      var b = st.b, f = st.f, w = b.w, h = b.h;
      if (w / h > R) w = h * R; else h = w / R;
      var cx = clamp(b.x + b.w / 2, f.x + w / 2, f.x + f.w - w / 2), cy = clamp(b.y + b.h / 2, f.y + h / 2, f.y + f.h - h / 2);
      st.b = { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
      layout(); api.drawPanel();
    }

    /* ----- 서식 칸 ----- */
    api.panel.add(function (list, e) {
      if (!st || !e || e.id !== st.id) return '';
      return '<div class="pgroup pc-crop"><h3>자르기</h3>' +
        '<p class="hint">모서리 손잡이를 끌어 남길 범위를 정하고, 상자 안을 끌어 그림을 옮깁니다. Enter로 끝내고 Esc로 취소합니다.</p>' +
        '<p class="sub-h">비율</p>' + api.ui.seg('picture-ratio', RATIOS, st.ratio) +
        '<div class="row wrap" style="margin-top:10px"><button class="btn primary small" data-pic-act="crop-end">자르기 끝내기</button>' +
        '<button class="btn ghost small" data-pic-act="crop-cancel">취소</button></div></div>';
    }, -1);
    api.panel.add(function (list, e) {
      if (!e || e.type !== 'image' || (st && st.id === e.id)) return '';
      var f = e.flt || { b: 1, c: 1, s: 1, g: 0 };
      function rng(k, label, v) {
        return '<label class="lbl"><span class="pc-lh"><span>' + label + '</span><span class="pc-v" data-pic-v="' + k + '">' + Math.round(v * 100) + '%</span></span>' +
          '<input type="range" min="0" max="200" step="5" data-pic="' + k + '" value="' + Math.round(v * 100) + '"></label>';
      }
      var one = list.length === 1 && e.src;
      return '<div class="pgroup"><h3>그림 서식</h3>' +
        (one ? '<div class="row wrap"><button class="btn ghost small" data-pic-act="crop">자르기</button>' +
          (e.crop ? '<button class="btn ghost small" data-pic-act="crop-clear">자르기 지우기</button>' : '') + '</div>' : '') +
        '<p class="sub-h">보정</p>' + rng('b', '밝기', f.b) + rng('c', '대비', f.c) + rng('s', '채도', f.s) +
        api.ui.chk('picture-g', '흑백', !!f.g).replace('data-k="picture-g"', 'data-pic="g"') +
        (e.flt ? '<div class="row wrap" style="margin-top:8px"><button class="btn ghost small" data-pic-act="flt-clear">보정 지우기</button></div>' : '') +
        '<p class="sub-h">테두리</p><div class="row wrap">' + api.ui.sw('stroke', e.stroke || 'none', '테두리 색') + '</div>' +
        '<div class="grid2"><label class="num"><span>두께</span><input class="input" type="number" min="0" max="40" step="1" data-pic="sw" value="' + (e.sw || 0) + '"><em>px</em></label></div>' +
        '<div class="row wrap" style="margin-top:12px"><button class="btn ghost small" data-pic-act="reset"' + (modified(e) ? '' : ' disabled') + '>그림 원래대로</button></div>' +
        '<p class="hint">원래대로는 자르기, 보정, 테두리, 모서리 둥글기, 투명도를 한 번에 지웁니다.</p></div>';
    }, 0);

    function fltOf(x) { return x.flt ? { b: x.flt.b, c: x.flt.c, s: x.flt.s, g: x.flt.g } : { b: 1, c: 1, s: 1, g: 0 }; }
    function setFlt(x, key, v) {
      var f = fltOf(x); f[key] = v;
      if (f.b === 1 && f.c === 1 && f.s === 1 && !f.g) delete x.flt; else x.flt = f;
    }
    function fltValue(t) { return t.dataset.pic === 'g' ? (t.checked ? 1 : 0) : clamp(Math.round(fin(t.value, 100) / 5) * 5, 0, 200) / 100; }
    function inCrop(t) { return !!(t.closest && t.closest('.pc-crop')); }

    api.panel.on('click', function (ev, list) {
      var t = ev.target;
      if (st && !inCrop(t)) confirmCrop();         // 다른 칸을 만지면 먼저 자르기를 확정한다
      var b = t.closest && t.closest('button'); if (!b) return false;
      var e = list[0];
      if (b.dataset.seg === 'picture-ratio') { setRatio(b.dataset.v); return true; }
      if (b.dataset.act === 'ratio' && e && e.crop) {     // 자른 그림의 원래 비율
        var c = e.crop, im = new Image();
        if (e.lock) { unlockedOf([e]); return true; }
        im.onload = function () { api.setProp([e], function (x) { x.h = api.round(x.w * (c.h * im.naturalHeight) / (c.w * im.naturalWidth)); }); };
        im.src = e.src; return true;
      }
      var a = b.dataset.picAct; if (!a) return false;
      if (a === 'crop') { startCrop(oneImage()); return true; }
      if (a === 'crop-end') { confirmCrop(); return true; }
      if (a === 'crop-cancel') { cancelCrop(); return true; }
      var imgs = images(list);
      if (a === 'crop-clear') { api.setProp(unlockedOf(imgs.filter(function (x) { return x.crop; })), function (x) { uncrop(x, rotPt); }, 'picture-uncrop'); return true; }
      if (a === 'flt-clear') { api.setProp(imgs, function (x) { delete x.flt; }, 'picture-flt'); return true; }
      if (a === 'reset') { api.setProp(unlockedOf(imgs), function (x) { resetOne(x, rotPt); }, 'picture-reset'); return true; }
      return false;
    });
    api.panel.on('input', function (ev, list) {
      var t = ev.target;
      if (st && !inCrop(t)) confirmCrop();
      var k = t.dataset && t.dataset.pic;
      if (k !== 'b' && k !== 'c' && k !== 's') return false;
      // 끄는 동안 바로 보이게(자료는 놓았을 때 한 번에 바꾼다)
      var v = fltValue(t), lab = api.$('[data-pic-v="' + k + '"]', api.panel); if (lab) lab.textContent = Math.round(v * 100) + '%';
      images(list).forEach(function (x) {
        var tmp = { flt: x.flt }; setFlt(tmp, k, v);
        var n = api.node(x.id), fl = filterCSS(tmp.flt);
        if (n) Array.prototype.forEach.call(n.querySelectorAll('img'), function (im) { im.style.filter = fl; });
      });
      return true;
    });
    api.panel.on('change', function (ev, list) {
      var t = ev.target;
      if (st && !inCrop(t)) confirmCrop();
      var k = t.dataset && t.dataset.pic; if (!k) return false;
      var imgs = images(list);
      if (k === 'sw') {
        var n = clamp(Math.round(fin(t.value, 0) * 2) / 2, 0, 40);
        api.setProp(imgs, function (x) { if (n > 0) { x.sw = n; if (!x.stroke || x.stroke === 'none') x.stroke = 'theme:ink'; } else delete x.sw; }, 'picture-sw');
        return true;
      }
      var v = fltValue(t);
      api.setProp(imgs, function (x) { setFlt(x, k, v); }, 'picture-flt');
      return true;
    });

    /* ----- 오른쪽 누름 메뉴, 단축키, 끼어들기 ----- */
    api.ctx.add(function (list) {
      var e = list.length === 1 && list[0].type === 'image' && list[0].src ? list[0] : null;
      if (!e) return [];
      var out = [{ label: '자르기', run: function () { startCrop(e); } }];
      if (e.crop) out.push({ label: '자르기 지우기', run: function () { api.setProp(unlockedOf([e]), function (x) { uncrop(x, rotPt); }, 'picture-uncrop'); } });
      if (modified(e)) out.push({ label: '그림 원래대로', run: function () { api.setProp(unlockedOf([e]), function (x) { resetOne(x, rotPt); }, 'picture-reset'); } });
      return out;
    });
    api.keys.add(function (ev, state) {
      if (!st) return false;
      if (ev.key === 'Enter' && !state.busy) { ev.preventDefault(); confirmCrop(); return true; }
      if (ev.key === 'Escape') { ev.preventDefault(); cancelCrop(); return true; }
      if (/^Arrow/.test(ev.key) && !state.busy) { ev.preventDefault(); return true; }   // 자르는 중에는 요소가 움직이지 않게
      return false;
    });
    api.hook('pointerdown', function (ev) {
      if (!st) return false;
      if (ev.target.closest && ev.target.closest('.pc-layer')) return true;
      confirmCrop();      // 바깥을 누르면 확정하고, 누른 일은 그대로 이어서 한다
      return false;
    });
    api.hook('overlay', function () { layout(); return ''; });
    api.hook('sel', function (ids) { if (st && (ids.length !== 1 || ids[0] !== st.id)) cancelCrop(); return ids; });
    api.hook('draw', function () { st = null; });
    api.hook('teardown', function () { st = null; });
  });
})();
