/* 편집 화면(2판): 글상자·도형·그림을 슬라이드 위에 자유롭게 놓고 고친다.
   app.js가 Editor.open(ctx)로 연다. ctx에는 발표(deck)와 화면 공용 도구(h)가 들어 있다. */
var Editor = (function () {
  'use strict';

  var clip = null;            // 복사한 요소(발표 사이에서도 유지)
  var PALETTE = ['#000000', '#404040', '#7f7f7f', '#bfbfbf', '#ffffff', '#c00000', '#e53935', '#f26a1b', '#ffc000', '#ffeb3b',
    '#92d050', '#00b050', '#00b0f0', '#0070c0', '#1f5fad', '#002060', '#7030a0', '#e91e63', '#795548', '#607d8b'];
  var SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96, 120, 140, 160]; // pt
  var isLine = function (e) { return e.type === 'shape' && (e.kind === 'line' || e.kind === 'arrowLine'); };
  var hasText = function (e) { return e && (e.type === 'text' || (e.type === 'shape' && !isLine(e) && e.kind !== 'elbow' && e.kind !== 'elbowArrow')); };

  var TABS = [['home', '홈'], ['insert', '삽입'], ['design', '디자인'], ['show', '슬라이드 쇼'], ['view', '보기']];
  var uses = [];              // Editor.use로 등록된 기능 파일들(편집 화면이 열릴 때마다 불림)
  var ICONS = {
      undo: '<path d="M7 7H3V3"/><path d="M3.5 7A7 7 0 1 1 5 15"/>',
      redo: '<path d="M13 7h4V3"/><path d="M16.5 7A7 7 0 1 0 15 15"/>',
      text: '<path d="M4 4h12M10 4v12M7 16h6"/>',
      image: '<rect x="2.5" y="4" width="15" height="12" rx="1"/><path d="m4 14 4-4 3 3 2-2 3 3"/><circle cx="13" cy="8" r="1.2"/>',
      media: '<rect x="2.5" y="4" width="15" height="12" rx="1"/><path d="M8.5 7.5v5l4-2.5z"/>',
      shape: '<rect x="2.5" y="8" width="8" height="8"/><circle cx="13" cy="7" r="4.5"/>',
      aL: '<path d="M3 5h14M3 9h9M3 13h14M3 17h9"/>', aC: '<path d="M3 5h14M5.5 9h9M3 13h14M5.5 17h9"/>',
      aR: '<path d="M3 5h14M8 9h9M3 13h14M8 17h9"/>', aJ: '<path d="M3 5h14M3 9h14M3 13h14M3 17h14"/>',
      ul: '<circle cx="4" cy="6" r="1.2"/><circle cx="4" cy="14" r="1.2"/><path d="M8 6h9M8 14h9"/>',
      ol: '<path d="M3 4h1.5v4M3 8h3M3 12.5c0-1 2.6-1 2.6.2 0 1-2.6 1.6-2.6 3.3h2.8M9 6h8M9 14h8"/>',
      indent: '<path d="M3 4h14M9 8h8M9 12h8M3 16h14M3 8l3 2-3 2"/>', outdent: '<path d="M3 4h14M9 8h8M9 12h8M3 16h14M6 8l-3 2 3 2"/>',
      fill: '<path d="M4 11 10 5l6 6-6 6z"/><path d="M16.5 13.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3"/>',
      stroke: '<path d="M3 17 15 5l2 2L5 19H3z"/>',
      arrange: '<rect x="3" y="3" width="9" height="9"/><rect x="8" y="8" width="9" height="9" fill="currentColor" fill-opacity=".25"/>',
      slide: '<rect x="2.5" y="4" width="15" height="11" rx="1"/><path d="M10 7v5M7.5 9.5h5"/>',
      grid: '<rect x="2.5" y="3.5" width="15" height="13" rx="1"/><path d="M5 6h10v8H5z" stroke-dasharray="2 1.6"/><path d="M8.3 6v8M11.7 6v8"/>',
      order: '<path d="M8 5h9M8 10h9M8 15h9"/><path d="M3 4.5h1.5V8M3.5 12.5c0-1 2.4-1 2.4.2 0 .9-2.4 1.4-2.4 3h2.6"/>',
      grow: '<path d="M3 16 7.5 4h1L13 16M5 12h6M15 7l2-2 2 2M17 5v6"/>', shrink: '<path d="M3 16 7.5 4h1L13 16M5 12h6M15 9l2 2 2-2M17 5v6"/>',
      theme: '<circle cx="10" cy="10" r="7"/><path d="M10 3v14" /><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" fill-opacity=".25"/>',
      bgcolor: '<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M3 12h14" /><path d="M3 12h14v4H3z" fill="currentColor" fill-opacity=".25"/>',
      play: '<path d="M6 4.5v11l9-5.5z"/>', playcur: '<path d="M4 4.5v11M8 4.5v11l8-5.5z"/>'
  };
  function I(name) { // 작은 그림 단추(장식 없이 선만). 모르는 이름이면 빈 그림
    var p = ICONS[name] || '';
    return '<svg viewBox="0 0 20 20" width="20" height="20" style="fill:none" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }

  function open(ctx) {
    var h = ctx.h, deck = ctx.deck, $ = h.$, $$ = h.$$, esc = h.esc, app = h.app;
    var cur = h.clamp(+ctx.q.i || 0, 0, deck.slides.length - 1);
    var sel = [], editingId = null, savedRange = null, pendingPx = 0, lastTap = {}, hist = { u: [], r: [], last: '', t: 0 };
    var dragFrom = null;
    var alt = null;             // 공통 요소 편집처럼 장 대신 다른 목록을 고치는 상태 { get(), panel() } (api.setAlt)
    // 기능 파일(Editor.use)이 등록하는 것들. 편집 화면이 열릴 때마다 새로 만든다.
    var X = { cmds: {}, syncs: [], panels: [], on: { click: [], change: [], input: [] }, ctx: [], keys: [], exp: [],
      hooks: { sel: [], overlay: [], pointerdown: [], dblclick: [], draw: [], teardown: [] } };
    function safe(fn, args, dflt) { try { return fn.apply(null, args); } catch (x) { if (window.console) console.error(x); return dflt; } }
    var XA = { arr: [] };       // 정렬 메뉴에 기능 파일이 덧붙이는 항목(api.arrangeMenu.add)

    document.title = deck.title + ' 편집 · 발표 도구';
    app.innerHTML =
      '<header class="bar edit-bar">' +
      '<a class="btn ghost" href="#/" aria-label="목록으로">' + h.back() + '<span class="hide-s">목록</span></a>' +
      '<input class="title-input" id="dtitle" value="' + esc(deck.title) + '" aria-label="발표 제목" maxlength="120">' +
      '<span class="save" id="save" aria-live="polite">저장됨</span><div class="grow"></div>' +
      '<button class="btn ghost icon" id="undo" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소">' + I('undo') + '</button>' +
      '<button class="btn ghost icon" id="redo" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행">' + I('redo') + '</button>' +
      '<button class="btn ghost" id="exp" aria-haspopup="menu">내보내기</button>' +
      '<button class="btn accent" id="play">발표</button></header>' +
      '<div class="ribwrap" id="rb">' +
      '<div class="rtabs" role="tablist" aria-label="도구 탭">' +
      TABS.map(function (t, i) {
        return '<button type="button" class="rtab" role="tab" id="rtab-' + t[0] + '" data-tab="' + t[0] + '" aria-controls="rpanel-' + t[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      // 홈
      '<div class="ribbon" role="tabpanel" id="rpanel-home" data-panel="home" aria-labelledby="rtab-home">' +
      '<div class="rg"><button class="tb wide" data-c="newSlide" aria-haspopup="menu">' + I('slide') + '<span>새 슬라이드</span></button></div>' +
      '<div class="rg"><button class="tb wide" data-c="addText" title="텍스트 상자" aria-label="텍스트 상자">' + I('text') + '<span>텍스트 상자</span></button>' +
      '<button class="tb wide" data-c="addShape" aria-haspopup="true" aria-label="도형" title="도형">' + I('shape') + '<span>도형</span></button>' +
      '<button class="tb wide" data-c="addImage" aria-label="그림" title="그림">' + I('image') + '<span>그림</span></button></div>' +
      '<div class="rg"><select class="tsel" id="fsize" aria-label="글자 크기(pt)" title="글자 크기(pt)">' +
      SIZES.map(function (p) { return '<option value="' + p + '">' + p + '</option>'; }).join('') + '<option value="" hidden></option></select>' +
      '<button class="tb" data-c="grow" title="글자 크게" aria-label="글자 크게">' + I('grow') + '</button>' +
      '<button class="tb" data-c="shrink" title="글자 작게" aria-label="글자 작게">' + I('shrink') + '</button>' +
      '<button class="tb t" data-c="bold" title="굵게 (Ctrl+B)" aria-label="굵게" aria-pressed="false"><b>가</b></button>' +
      '<button class="tb t" data-c="italic" title="기울임 (Ctrl+I)" aria-label="기울임" aria-pressed="false"><i>가</i></button>' +
      '<button class="tb t" data-c="underline" title="밑줄 (Ctrl+U)" aria-label="밑줄" aria-pressed="false"><u>가</u></button>' +
      '<button class="tb t" data-c="strikeThrough" title="취소선" aria-label="취소선" aria-pressed="false"><s>가</s></button>' +
      '<button class="tb t col" data-c="foreColor" title="글자 색" aria-label="글자 색" aria-haspopup="true">가<span class="bar-c" id="fc"></span></button>' +
      '<button class="tb t col" data-c="hiliteColor" title="형광펜" aria-label="형광펜" aria-haspopup="true"><span class="hl">가</span><span class="bar-c" style="background:#ffeb3b"></span></button></div>' +
      '<div class="rg"><button class="tb" data-c="justifyLeft" title="왼쪽 맞춤" aria-label="왼쪽 맞춤">' + I('aL') + '</button>' +
      '<button class="tb" data-c="justifyCenter" title="가운데 맞춤" aria-label="가운데 맞춤">' + I('aC') + '</button>' +
      '<button class="tb" data-c="justifyRight" title="오른쪽 맞춤" aria-label="오른쪽 맞춤">' + I('aR') + '</button>' +
      '<button class="tb" data-c="justifyFull" title="양쪽 맞춤" aria-label="양쪽 맞춤">' + I('aJ') + '</button>' +
      '<button class="tb" data-c="insertUnorderedList" title="글머리 기호" aria-label="글머리 기호">' + I('ul') + '</button>' +
      '<button class="tb" data-c="insertOrderedList" title="번호 매기기" aria-label="번호 매기기">' + I('ol') + '</button>' +
      '<button class="tb" data-c="outdent" title="내어쓰기 (Shift+Tab)" aria-label="내어쓰기">' + I('outdent') + '</button>' +
      '<button class="tb" data-c="indent" title="들여쓰기 (Tab)" aria-label="들여쓰기">' + I('indent') + '</button></div>' +
      '<div class="rg"><button class="tb col" data-c="fill" title="도형 채우기" aria-label="도형 채우기" aria-haspopup="true">' + I('fill') + '<span class="bar-c" id="fillc"></span></button>' +
      '<button class="tb col" data-c="stroke" title="도형 윤곽선" aria-label="도형 윤곽선" aria-haspopup="true">' + I('stroke') + '<span class="bar-c" id="strokec"></span></button>' +
      '<button class="tb wide" data-c="arrange" aria-haspopup="menu" aria-label="정렬" title="정렬">' + I('arrange') + '<span>정렬</span></button></div>' +
      '</div>' +
      // 삽입
      '<div class="ribbon" role="tabpanel" id="rpanel-insert" data-panel="insert" aria-labelledby="rtab-insert" hidden>' +
      '<div class="rg"><button class="tb wide" data-c="addText" title="텍스트 상자" aria-label="텍스트 상자">' + I('text') + '<span>텍스트 상자</span></button>' +
      '<button class="tb wide" data-c="addShape" aria-haspopup="true" aria-label="도형" title="도형">' + I('shape') + '<span>도형</span></button>' +
      '<button class="tb wide" data-c="addImage" aria-label="그림" title="그림">' + I('image') + '<span>그림</span></button>' +
      '<button class="tb wide" data-c="addMedia" aria-haspopup="menu" aria-label="영상·소리" title="영상·소리">' + I('media') + '<span>영상·소리</span></button></div>' +
      '</div>' +
      // 디자인
      '<div class="ribbon" role="tabpanel" id="rpanel-design" data-panel="design" aria-labelledby="rtab-design" hidden>' +
      '<div class="rg"><button class="tb wide" data-c="themeMenu" aria-haspopup="menu" title="발표 전체 색(밝게·어둡게·종이)" aria-label="발표 전체 색">' + I('theme') + '<span>발표 전체 색</span></button>' +
      '<button class="tb wide" data-c="bgColor" aria-haspopup="true" title="이 장의 배경색" aria-label="배경색">' + I('bgcolor') + '<span>배경색</span></button>' +
      '<button class="tb wide" data-c="bgImage" title="이 장의 배경 그림" aria-label="배경 그림">' + I('image') + '<span>배경 그림</span></button></div>' +
      '</div>' +
      // 슬라이드 쇼
      '<div class="ribbon" role="tabpanel" id="rpanel-show" data-panel="show" aria-labelledby="rtab-show" hidden>' +
      '<div class="rg"><button class="tb wide" data-c="showFirst" title="1번 장부터 발표 (F5)" aria-label="처음부터">' + I('play') + '<span>처음부터</span></button>' +
      '<button class="tb wide" data-c="showCur" title="지금 보는 장부터 발표" aria-label="현재 장부터">' + I('playcur') + '<span>현재 장부터</span></button></div>' +
      '</div>' +
      // 보기
      '<div class="ribbon" role="tabpanel" id="rpanel-view" data-panel="view" aria-labelledby="rtab-view" hidden>' +
      '<div class="rg"><button class="tb wide opt" data-c="guides" aria-label="안내선" aria-pressed="false" title="안전 영역(가장자리 5%)과 12단 격자">' + I('grid') + '<span>안내선</span></button>' +
      '<button class="tb wide opt" data-c="fxorder" aria-label="효과 순서" title="이 장의 클릭 효과 순서 보기">' + I('order') + '<span>효과 순서</span></button></div>' +
      '</div>' +
      '</div>' +
      '<div class="editor2">' +
      '<nav class="thumbs" id="thumbs" aria-label="슬라이드 목록"></nav>' +
      '<section class="work"><div class="canvas fit" id="canvas"></div>' +
      '<textarea class="input notes-in" id="notes" rows="2" placeholder="발표 메모(발표자에게만 보임)" aria-label="발표 메모"></textarea></section>' +
      '<aside class="panel" id="panel" aria-label="서식"></aside></div>' +
      '<input type="file" id="imgfile" accept="image/*" hidden><input type="file" id="mdfile" accept="video/mp4,video/webm,video/quicktime,audio/*" hidden>';

    var canvas = $('#canvas'), thumbs = $('#thumbs'), panel = $('#panel'), saveEl = $('#save'), rb = $('#rb');
    Render.fit(canvas);
    canvas.onscale = function () { drawOverlay(); };

    /* ---------- 저장 ---------- */
    var touched = false, pending = !deck.gh || deck.updatedAt > deck.gh.at, lastSave = Promise.resolve();
    var save = h.debounce(function () {
      deck.updatedAt = Date.now();
      lastSave = h.Store.get(deck.id).then(function (old) {
        if (old && old.gh && (!deck.gh || old.gh.at >= deck.gh.at)) deck.gh = old.gh;
        return h.Store.put(deck);
      }).then(function () { saveEl.textContent = '저장됨'; saveEl.classList.remove('dirty'); })
        .catch(function () { saveEl.textContent = '저장 실패'; h.toast('저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.'); });
    }, 500);
    function upload(quiet) {
      if (!h.GH.ready() || !pending || navigator.onLine === false) return;
      pending = false;
      var id = deck.id;
      return lastSave.catch(function () {}).then(function () { return h.ghSync(id); }).then(function () {
        return h.Store.get(id).then(function (d) { if (d && d.gh && (!deck.gh || d.gh.at >= deck.gh.at)) deck.gh = d.gh; });
      }).catch(function (e) { pending = true; if (!quiet) h.toast('GitHub에 올리지 못했습니다: ' + e.message); });
    }
    var autoUp = h.debounce(function () { upload(true); }, 15000);
    var refreshThumb = h.debounce(function () { drawThumb(cur); }, 300);
    function changed(noThumb) {
      touched = true; pending = true; autoUp();
      saveEl.textContent = '저장 중'; saveEl.classList.add('dirty'); save();
      if (!noThumb) refreshThumb();
    }

    /* ---------- 실행 취소 ---------- */
    function snapshot() {
      var f = {};
      Model.deckFields().forEach(function (k) { if (deck[k] !== undefined) f[k] = Model.copy(deck[k]); });
      return { slides: Model.copy(deck.slides), theme: deck.theme, deckf: f, cur: cur, sel: sel.slice() };
    }
    function push(label) {
      var now = Date.now();
      if (label && label === hist.last && now - hist.t < 1000) { hist.t = now; return; } // 연속 이동은 한 번으로
      hist.u.push(snapshot()); if (hist.u.length > 100) hist.u.shift();
      hist.r = []; hist.last = label || ''; hist.t = now; histUI();
    }
    function restore(st) {
      deck.slides = st.slides; deck.theme = st.theme;
      Model.deckFields().forEach(function (k) { if (st.deckf && k in st.deckf) deck[k] = st.deckf[k]; else delete deck[k]; });
      cur = h.clamp(st.cur, 0, deck.slides.length - 1);
      sel = st.sel.filter(function (id) { return byId(id); }); editingId = null;
      changed(true); redrawAll(); histUI();
    }
    function undo() { if (editingId) endEdit(); if (!hist.u.length) return; hist.r.push(snapshot()); restore(hist.u.pop()); hist.last = ''; }
    function redo() { if (editingId) endEdit(); if (!hist.r.length) return; hist.u.push(snapshot()); restore(hist.r.pop()); hist.last = ''; }
    function histUI() { $('#undo').disabled = !hist.u.length; $('#redo').disabled = !hist.r.length; }

    /* ---------- 자료 도우미 ---------- */
    function slide() { return alt ? alt.get() : deck.slides[cur]; }
    function els() { return slide().els; }
    function byId(id) { var l = deck.slides[cur] ? els() : []; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
    function selEls() { return sel.map(byId).filter(Boolean); }
    function node(id) { return canvas.querySelector('.el[data-id="' + id + '"]'); }
    function G() { return { s: canvas._s || 1, ox: canvas._ox || 0, oy: canvas._oy || 0 }; }
    function toSlide(cx, cy) { var r = canvas.getBoundingClientRect(), g = G(); return { x: (cx - r.left - g.ox) / g.s, y: (cy - r.top - g.oy) / g.s }; }
    function rotPt(x, y, deg) { var a = deg * Math.PI / 180; return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) }; }
    function round(v) { return Math.round(v * 10) / 10; }
    function themeColor(key) {
      var sl = $('.slide', canvas);
      return sl ? getComputedStyle(sl).getPropertyValue('--' + key).trim() : '#000';
    }

    /* ---------- 그리기 ---------- */
    function drawThumbs() {
      thumbs.innerHTML = deck.slides.map(function (s, i) {
        return '<div class="thumb-item' + (i === cur ? ' on' : '') + '" data-i="' + i + '" draggable="true">' +
          '<span class="thumb-n">' + (i + 1) + '</span>' +
          '<button class="thumb fit" data-i="' + i + '" aria-label="' + (i + 1) + '번 슬라이드' + (Model.slideTitle(s) ? ': ' + esc(Model.slideTitle(s)) : '') + '"' + (i === cur ? ' aria-current="true"' : '') + '>' +
          Render.slideHTML(s, deck.theme, { deck: deck, index: i }) + '</button></div>';
      }).join('') + '<button class="btn ghost add-slide" id="add">슬라이드 추가</button>';
      $$('.thumb.fit', thumbs).forEach(Render.fit);
      $('#add').onclick = function (e) { layoutMenu(e.currentTarget); };
      var on = $('.thumb-item.on', thumbs);
      if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function drawThumb(i) {
      var b = $('.thumb[data-i="' + i + '"]', thumbs);
      if (b && deck.slides[i]) b.innerHTML = Render.slideHTML(deck.slides[i], deck.theme, { deck: deck, index: i });
    }
    function drawCanvas() {
      editingId = null;
      canvas.innerHTML = Render.slideHTML(slide(), deck.theme, { edit: true, deck: deck, index: cur }) + '<div class="ov" id="ov"></div>';
      $('#notes').value = slide().notes || '';
      history.replaceState(null, '', '#/edit/' + deck.id + (cur ? '?i=' + cur : ''));
      drawOverlay();
      X.hooks.draw.forEach(function (f) { safe(f, []); });
    }
    function redrawEl(e) {
      var n = node(e.id); if (!n) return;
      var t = document.createElement('div'); t.innerHTML = Render.elHTML(e, true, false, { deck: deck, index: cur, theme: deck.theme, bg: slide().bg });
      if (t.firstChild) n.replaceWith(t.firstChild); else n.remove();
    }
    function drawOverlay(guides, marq) {
      var ov = $('#ov', canvas); if (!ov) return;
      var g = G(), out = '';
      var list = selEls();
      list.forEach(function (e) {
        var w = e.w * g.s, hh = e.h * g.s, cx = g.ox + (e.x + e.w / 2) * g.s, cy = g.oy + (e.y + e.h / 2) * g.s;
        var one = list.length === 1 && e.id !== editingId && !e.lock;
        out += '<div class="selbox' + (e.id === editingId ? ' editing' : '') + (isLine(e) ? ' line' : '') + (e.lock ? ' lock' : '') + '" style="left:' + (cx - w / 2) + 'px;top:' + (cy - hh / 2) + 'px;width:' + w + 'px;height:' + hh + 'px;transform:rotate(' + (e.rot || 0) + 'deg)">';
        if (one) {
          (isLine(e) ? ['w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).forEach(function (k) { out += '<span class="hd h-' + k + '" data-h="' + k + '"></span>'; });
          out += '<span class="rot-stem"></span><span class="hd rot" data-h="rot" title="돌리기"></span>';
        }
        out += '</div>';
      });
      if (guides) {
        if (guides.x != null) out += '<div class="guide gv" style="left:' + (g.ox + guides.x * g.s) + 'px"></div>';
        if (guides.y != null) out += '<div class="guide gh" style="top:' + (g.oy + guides.y * g.s) + 'px"></div>';
      }
      X.hooks.overlay.forEach(function (f) { out += safe(f, [g], '') || ''; });
      if (guidesOn) out = guideHTML(g) + out;
      if (marq) out += '<div class="marq" style="left:' + (g.ox + marq.x * g.s) + 'px;top:' + (g.oy + marq.y * g.s) + 'px;width:' + marq.w * g.s + 'px;height:' + marq.h * g.s + 'px"></div>';
      ov.innerHTML = out;
    }
    /* ---------- 안내선: 안전 영역(각 변 5%)과 12단 격자, 경고 ---------- */
    var guidesOn = localStorage.getItem('pt-guides') === '1';
    var SAFE = { x: 96, y: 54, w: 1728, h: 972 }, GUT = 24, COLW = (1728 - 11 * GUT) / 12;
    function colEdges() { var a = []; for (var i = 0; i < 12; i++) { var x0 = SAFE.x + i * (COLW + GUT); a.push(x0, x0 + COLW); } return a; }
    function minFont(e) {
      var m = e.s ? e.s.fs : 99, re = /font-size:\s*(\d+(?:\.\d+)?)px/g, k;
      while ((k = re.exec(e.html || ''))) m = Math.min(m, +k[1]);
      return m;
    }
    function guideHTML(g) {
      var out = '<div class="gsafe" style="left:' + (g.ox + SAFE.x * g.s) + 'px;top:' + (g.oy + SAFE.y * g.s) + 'px;width:' + SAFE.w * g.s + 'px;height:' + SAFE.h * g.s + 'px"></div>';
      for (var i = 0; i < 12; i++) out += '<div class="gcol" style="left:' + (g.ox + (SAFE.x + i * (COLW + GUT)) * g.s) + 'px;top:' + (g.oy + SAFE.y * g.s) + 'px;width:' + COLW * g.s + 'px;height:' + SAFE.h * g.s + 'px"></div>';
      var outN = 0, smallN = 0;
      els().forEach(function (e) {
        if (!hasText(e) || !Model.plain(e.html || '')) return;
        var full = e.type === 'shape' && (e.w >= 1728 || e.h >= 972);
        var outside = !full && (e.x < SAFE.x - 1 || e.y < SAFE.y - 1 || e.x + e.w > SAFE.x + SAFE.w + 1 || e.y + e.h > SAFE.y + SAFE.h + 1);
        var small = minFont(e) < 36;
        if (!outside && !small) return;
        if (outside) outN++; if (small) smallN++;
        out += '<div class="gwarn-box' + (outside ? ' out' : '') + '" style="left:' + (g.ox + e.x * g.s) + 'px;top:' + (g.oy + e.y * g.s) + 'px;width:' + e.w * g.s + 'px;height:' + e.h * g.s + 'px" title="' +
          (outside ? '안전 영역 밖 ' : '') + (small ? '글자 ' + (minFont(e) / 2) + 'pt(18pt보다 작음)' : '') + '"></div>';
      });
      if (outN || smallN) out += '<div class="gwarn">' + [outN ? '안전 영역 밖 ' + outN + '개' : '', smallN ? '18pt보다 작은 글 ' + smallN + '개' : ''].filter(Boolean).join(' · ') + '</div>';
      return out;
    }
    function redrawAll() { drawThumbs(); drawCanvas(); drawPanel(); syncToolbar(); }
    // 선택 목록이 정해질 때마다 기능 파일이 바꿀 수 있다(그룹 선택 등)
    function filterSel(ids) {
      X.hooks.sel.forEach(function (f) { var r = safe(f, [ids.slice()]); if (Array.isArray(r)) ids = r; });
      return ids;
    }
    function setSel(ids) {
      ids = filterSel(ids);
      if (editingId && ids.indexOf(editingId) < 0) endEdit();
      sel = ids; drawOverlay(); drawPanel(); syncToolbar();
    }
    function selectSlide(i) {
      if (editingId) endEdit();
      if (saveEl.classList.contains('dirty')) save.flush();
      cur = h.clamp(i, 0, deck.slides.length - 1); sel = [];
      $$('.thumb-item', thumbs).forEach(function (el) {
        var on = +el.dataset.i === cur; el.classList.toggle('on', on);
        var b = $('.thumb', el); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        if (on) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      drawCanvas(); drawPanel(); syncToolbar();
    }

    /* ---------- 요소 넣기 ---------- */
    function placeFree(e) {
      // 같은 자리에 겹치면 조금씩 비켜 놓는다
      for (var k = 0; k < 20; k++) {
        if (!els().some(function (o) { return Math.abs(o.x - e.x) < 2 && Math.abs(o.y - e.y) < 2; })) break;
        e.x += 40; e.y += 40;
      }
    }
    function insert(e, edit) {
      if (editingId) endEdit();
      push(); placeFree(e); els().push(e); sel = [e.id];
      var t = document.createElement('div'); t.innerHTML = Render.elHTML(e, true, false, { deck: deck, index: cur, theme: deck.theme, bg: slide().bg });
      if (t.firstChild) $('.slide', canvas).appendChild(t.firstChild);
      changed(); drawOverlay(); drawPanel(); syncToolbar();
      if (edit) beginEdit(e.id);
    }
    function addText(html) {
      var e = Model.textEl(560, 460, 800, 100, { fs: 44, auto: true, html: html || '' });
      insert(e, !html);
      if (html) fitHeight(e);
    }
    function addShape(kind) {
      var line = kind === 'line' || kind === 'arrowLine';
      if (kind === 'elbow' || kind === 'elbowArrow') return insert(Model.shapeEl(kind, 710, 420, 500, 240));
      if (kind === 'bracketL' || kind === 'bracketR') return insert(Model.shapeEl(kind, 880, 340, 160, 400));
      insert(line ? Model.shapeEl(kind, 660, 520, 600, 40) : Model.shapeEl(kind, 760, 390, 400, 300));
    }
    function addImageFile(file, target) {
      h.loadImage(file).then(function (url) {
        var img = new Image();
        img.onload = function () {
          if (target && byId(target.id)) { push(); target.src = url; delete target.crop; redrawEl(target); changed(); drawPanel(); return; }
          var k = Math.min(1200 / img.naturalWidth, 800 / img.naturalHeight, 1920 / img.naturalWidth);
          var w = Math.round(img.naturalWidth * k), hh = Math.round(img.naturalHeight * k);
          insert(Model.imageEl(url, Math.round((1920 - w) / 2), Math.round((1080 - hh) / 2), w, hh, { fit: 'contain' }));
        };
        img.src = url;
      }).catch(function (e) { h.toast(e.message); });
    }
    var imgTarget = null;
    function pickImage(target) { imgTarget = target || null; $('#imgfile').click(); }

    /* ---------- 영상·소리 ---------- */
    var mdTarget = null;
    function pickMedia(kind, target) {
      mdTarget = target || null;
      $('#mdfile').accept = kind === 'audio' ? 'audio/*' : kind === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'video/mp4,video/webm,video/quicktime,audio/*';
      $('#mdfile').click();
    }
    $('#mdfile').onchange = function () { var f = this.files[0]; this.value = ''; if (f) addMediaFile(f, mdTarget); mdTarget = null; };
    function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }
    function addMediaFile(file, target) {
      var kind = /^video\//.test(file.type) ? 'video' : /^audio\//.test(file.type) ? 'audio' : '';
      if (!kind) return h.toast('영상(mp4·webm)이나 소리(mp3·m4a·wav 등) 파일만 넣을 수 있습니다');
      if (file.size > Model.MEDIA_MAX) return h.toast('파일이 너무 큽니다(' + mb(file.size) + '). ' + mb(Model.MEDIA_MAX) + ' 이하로 줄이거나, 긴 영상은 유튜브 주소로 넣어 주세요');
      h.toast('영상·소리를 넣는 중입니다…');
      var fr = new FileReader();
      fr.onerror = function () { h.toast('파일을 읽지 못했습니다'); };
      fr.onload = function () {
        var url = String(fr.result).replace(/^data:([^;,]*)/, function (m0, t) {
          t = (t || file.type || '').toLowerCase();
          if (t === 'audio/mp3') t = 'audio/mpeg';
          if (t === 'video/quicktime') t = 'video/mp4';
          return 'data:' + t;
        });
        if (!Model.MEDIA_SRC.test(url)) return h.toast('이 형식은 넣을 수 없습니다. 영상은 mp4, 소리는 mp3를 권장합니다');
        placeMedia(kind, { src: url, alt: file.name.replace(/\.[^.]+$/, '').slice(0, 60) }, target);
      };
      fr.readAsDataURL(file);
    }
    function addMediaUrl(target) {
      h.ask('인터넷 영상·소리 주소', { input: target && target.url || '', max: 500, ok: '넣기',
        text: '유튜브 주소, 또는 .mp4·.mp3 등으로 끝나는 주소를 붙여 넣으세요. 발표할 때 인터넷이 필요합니다.' }).then(function (u) {
        if (!u) return;
        var kind = Model.mediaUrlKind(u);
        if (!kind) return h.toast('넣을 수 없는 주소입니다. https로 시작하는 유튜브 주소나 영상·소리 파일 주소를 넣어 주세요');
        placeMedia(kind, { url: u }, target);
      });
    }
    function placeMedia(kind, o, target) {
      if (target && byId(target.id)) {
        push(); target.kind = kind; target.src = o.src || ''; target.url = o.url || '';
        if (o.alt && !target.alt) target.alt = o.alt;
        if (kind === 'video') target.bg = false; else target.muted = false;
        redrawEl(target); changed(); drawPanel(); return;
      }
      if (kind === 'audio') return insert(Model.mediaEl('audio', 1664, 866, 160, 160, o));
      var done = function (vw, vh) {
        var k = Math.min(1200 / vw, 675 / vh), w = Math.round(vw * k), hh = Math.round(vh * k);
        insert(Model.mediaEl('video', Math.round((1920 - w) / 2), Math.round((1080 - hh) / 2), w, hh, o));
      };
      if (!o.src) return done(16, 9);
      var v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () { done(v.videoWidth || 16, v.videoHeight || 9); v.removeAttribute('src'); v.load(); };
      v.onerror = function () { h.toast('이 영상은 브라우저에서 재생할 수 없는 형식입니다. mp4(H.264)로 바꿔 넣어 주세요'); };
      v.src = o.src;
    }
    function mediaMenu(anchor) {
      h.menu(anchor, [
        { label: '영상 파일 넣기 (' + mb(Model.MEDIA_MAX) + '까지)', run: function () { pickMedia('video'); } },
        { label: '소리·노래 파일 넣기', run: function () { pickMedia('audio'); } },
        { label: '유튜브·인터넷 주소로 넣기', run: function () { addMediaUrl(); } },
        { label: '화면 녹화해서 넣기', run: function () { recordScreen(); } }
      ]);
    }
    function recordScreen(target) {
      if (editingId) endEdit();
      Recorder.run(h).then(function (f) { if (f) addMediaFile(f, target); });
    }
    $('#imgfile').onchange = function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      if (imgTarget === 'bg') {
        h.loadImage(f).then(function (url) { push(); slide().bgImage = url; changed(); drawCanvas(); drawPanel(); });
      } else addImageFile(f, imgTarget);
      imgTarget = null;
    };

    /* ---------- 글 고치기 ---------- */
    function tcOf(id) { var n = node(id); return n && $('.tc', n); }
    function beginEdit(id, pt) {
      var e = byId(id); if (!hasText(e)) return;
      if (editingId && editingId !== id) endEdit();
      if (sel.length !== 1 || sel[0] !== id) { sel = [id]; drawPanel(); }
      push('edit:' + id);
      editingId = id;
      var tc = tcOf(id); if (!tc) return;
      tc.classList.remove('empty');
      var n = node(id); n.classList.add('editing-el'); n.classList.remove('blank');
      tc.contentEditable = 'true';
      tc.focus({ preventScroll: true });
      var r = null;
      if (pt) {
        if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(pt.x, pt.y);
        else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(pt.x, pt.y); if (cp) { r = document.createRange(); r.setStart(cp.offsetNode, cp.offset); } }
        if (r && !tc.contains(r.startContainer)) r = null;
      }
      if (!r) { r = document.createRange(); r.selectNodeContents(tc); r.collapse(false); }
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      document.execCommand('styleWithCSS', false, true);
      drawOverlay(); syncToolbar();
    }
    function readEdit() {
      var e = byId(editingId), tc = tcOf(editingId); if (!e || !tc) return;
      // 크기만 바꾸는 임시 표시(<font size=7>)를 실제 크기로
      $$('font[size="7"]', tc).forEach(function (f) {
        var sp = document.createElement('span'); sp.style.fontSize = (pendingPx || e.s.fs) + 'px';
        while (f.firstChild) sp.appendChild(f.firstChild);
        f.replaceWith(sp);
        $$('[style]', sp).forEach(function (x) { x.style.fontSize = ''; });
      });
      var html = Model.sanitize(tc.innerHTML);
      if (!Model.plain(html) && !/<li/i.test(html)) html = '';
      e.html = html;
      if (e.auto) fitHeight(e);
    }
    function fitHeight(e) {
      var tc = tcOf(e.id); if (!tc) return;
      var nh = Math.ceil(tc.offsetHeight + e.s.pad * 2);
      if (Math.abs(nh - e.h) > 1) { e.h = nh; var n = node(e.id); if (n) n.style.height = nh + 'px'; drawOverlay(); }
    }
    function endEdit() {
      if (!editingId) return;
      var id = editingId, e = byId(id), tc = tcOf(id);
      if (tc) { readEdit(); tc.contentEditable = 'false'; }
      editingId = null;
      var n = node(id); if (n) n.classList.remove('editing-el');
      window.getSelection().removeAllRanges();
      if (e && e.type === 'text' && !e.html && !e.ph) {
        // 비어 있는 새 글상자는 지운다(파워포인트와 같이)
        slide().els = els().filter(function (x) { return x.id !== id; });
        sel = sel.filter(function (x) { return x !== id; });
        if (n) n.remove();
      } else if (e) redrawEl(e);
      changed(); drawOverlay(); drawPanel(); syncToolbar();
    }
    document.addEventListener('selectionchange', onSelChange);
    function onSelChange() {
      if (!editingId) return;
      var s = window.getSelection(), tc = tcOf(editingId);
      if (s.rangeCount && tc && tc.contains(s.getRangeAt(0).commonAncestorContainer)) { savedRange = s.getRangeAt(0).cloneRange(); syncToolbar(); }
    }
    function restoreRange() {
      var tc = tcOf(editingId); if (!tc) return;
      tc.focus({ preventScroll: true });
      if (savedRange && tc.contains(savedRange.commonAncestorContainer)) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
    }
    canvas.addEventListener('input', function (ev) {
      if (!editingId || !ev.target.closest('.tc')) return;
      readEdit(); changed();
    });
    canvas.addEventListener('paste', function (ev) {
      if (!editingId) return;
      ev.preventDefault(); ev.stopPropagation();
      var cd = ev.clipboardData;
      var img = cd && Array.prototype.filter.call(cd.files || [], function (x) { return /^image\//.test(x.type); })[0];
      if (img) { endEdit(); addImageFile(img); return; }
      document.execCommand('insertText', false, cd.getData('text/plain'));
    });
    canvas.addEventListener('keydown', function (ev) {
      if (!editingId) return;
      if (ev.key === 'Escape') { ev.preventDefault(); endEdit(); return; }
      if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand(ev.shiftKey ? 'outdent' : 'indent'); readEdit(); changed(); }
    });

    /* ---------- 서식 명령 ---------- */
    var THEME_SENT = {}; Model.THEME_KEYS.forEach(function (k, i) { THEME_SENT[k] = 'rgb(1, 2, ' + (i + 3) + ')'; });
    function sentHex(k) { var v = Model.THEME_KEYS.indexOf(k) + 3; return '#0102' + (v < 16 ? '0' : '') + v.toString(16); }
    function fixSentinels(tc) {
      $$('[style]', tc).forEach(function (x) {
        Model.THEME_KEYS.forEach(function (k) {
          if (x.style.color === THEME_SENT[k]) x.style.color = 'var(--' + k + ')';
          if (x.style.backgroundColor === THEME_SENT[k]) x.style.backgroundColor = 'var(--' + k + ')';
        });
      });
    }
    // 기능 파일(표 등)이 api.textHost = { cmd, state }로 글자 서식 단추를 대신 받을 수 있다(없으면 null)
    function tHost() { return api && api.textHost || null; }
    // 고치는 중이면 고른 글자에, 아니면 고른 요소 전체에
    function textCmd(c, val) {
      var th = tHost(); if (th && th.cmd && safe(th.cmd, [c, val], false)) return;
      if (editingId) {
        restoreRange();
        var tc = tcOf(editingId);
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
          fixSentinels(tc);
        } else document.execCommand(c, false, val || null);
        readEdit(); changed(); syncToolbar();
        return;
      }
      var ts = selEls().filter(hasText);
      if (!ts.length) { h.toast('글상자나 도형을 먼저 고르세요'); return; }
      push();
      ts.forEach(function (e) {
        var s = e.s;
        switch (c) {
          case 'bold': s.fw = s.fw >= 600 ? 400 : 700; e.html = Model.sanitize(e.html, ['font-weight']); break;
          case 'italic': s.fi = !s.fi; e.html = Model.sanitize(e.html, ['font-style']); break;
          case 'underline': s.td = s.td === 'underline' ? '' : 'underline'; e.html = Model.sanitize(e.html, ['text-decoration', 'text-decoration-line']); break;
          case 'strikeThrough': s.td = s.td === 'line-through' ? '' : 'line-through'; e.html = Model.sanitize(e.html, ['text-decoration', 'text-decoration-line']); break;
          case 'foreColor': s.color = val; e.html = Model.sanitize(e.html, ['color']); break;
          case 'fontSize': s.fs = val; e.html = Model.sanitize(e.html, ['font-size']); break;
          case 'justifyLeft': s.align = 'left'; e.html = Model.sanitize(e.html, ['text-align']); break;
          case 'justifyCenter': s.align = 'center'; e.html = Model.sanitize(e.html, ['text-align']); break;
          case 'justifyRight': s.align = 'right'; e.html = Model.sanitize(e.html, ['text-align']); break;
          case 'justifyFull': s.align = 'justify'; e.html = Model.sanitize(e.html, ['text-align']); break;
          default: execWhole(e, c, val);   // 형광펜, 목록, 들여쓰기
        }
        redrawEl(e);
        if (e.auto) fitHeight(e);
      });
      changed(); drawOverlay(); drawPanel(); syncToolbar();
    }
    function execWhole(e, c, val) {
      var tc = tcOf(e.id); if (!tc) return;
      if (!e.html && /List/.test(c)) tc.innerHTML = '<div><br></div>';
      tc.contentEditable = 'true'; tc.focus({ preventScroll: true });
      var r = document.createRange(); r.selectNodeContents(tc);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      document.execCommand('styleWithCSS', false, true);
      var v = val && val.indexOf && val.indexOf('theme:') === 0 ? sentHex(val.slice(6)) : (c === 'hiliteColor' && val === 'none' ? 'transparent' : val);
      document.execCommand(c, false, v || null);
      fixSentinels(tc);
      e.html = Model.sanitize(tc.innerHTML);
      if (!Model.plain(e.html) && !/<li/i.test(e.html)) e.html = '';
      tc.contentEditable = 'false'; s.removeAllRanges();
    }
    function stepSize(dir) {
      var cur0 = currentPt() || 22, i;
      if (dir > 0) { for (i = 0; i < SIZES.length && SIZES[i] <= cur0; i++); textCmd('fontSize', (SIZES[Math.min(i, SIZES.length - 1)]) * 2); }
      else { for (i = SIZES.length - 1; i >= 0 && SIZES[i] >= cur0; i--); textCmd('fontSize', (SIZES[Math.max(i, 0)]) * 2); }
    }
    function currentPt() {
      var th0 = tHost(), ts0 = th0 && th0.state ? safe(th0.state, [], null) : null;
      if (ts0 && ts0.pt) return ts0.pt;
      if (editingId) {
        var s = window.getSelection();
        if (s.rangeCount) { var n = s.getRangeAt(0).startContainer; if (n.nodeType === 3) n = n.parentNode; if (n && n.closest && n.closest('.tc')) return Math.round(parseFloat(getComputedStyle(n).fontSize) / 2 * 2) / 2; }
      }
      var t = selEls().filter(hasText)[0];
      return t ? t.s.fs / 2 : 0;
    }
    function syncToolbar() {
      var ts = selEls().filter(hasText), shapes = selEls().filter(function (e) { return e.type === 'shape'; });
      var th = tHost(), ths = th && th.state ? safe(th.state, [], null) : null;
      var textOn = !!(editingId || ts.length || ths);
      // 기능 파일이 더한 묶음(data-ext)은 글 서식 규칙을 받지 않는다. 자기 sync가 단추를 맞춘다.
      $$('.rg:not([data-ext]) button, .rg:not([data-ext]) select', rb).forEach(function (b) {
        var c = b.dataset.c || b.id;
        if (c === 'guides') { b.setAttribute('aria-pressed', String(guidesOn)); return; }
        if (c === 'fxorder') return;
        if (/^(newSlide|addText|addShape|addImage|addMedia|arrange|themeMenu|bgColor|bgImage|showFirst|showCur)$/.test(c)) { if (c === 'arrange') b.disabled = !sel.length; return; }
        if (c === 'fill' || c === 'stroke') { b.disabled = !shapes.length; return; }
        b.disabled = !textOn;
      });
      var pt = currentPt();
      var fs = $('#fsize');
      if (pt && SIZES.indexOf(pt) < 0) { var o = $('option[data-x]', fs) || fs.appendChild(document.createElement('option')); o.setAttribute('data-x', '1'); o.value = pt; o.textContent = pt; }
      fs.value = pt ? String(pt) : '';
      var st = function (c, on) { var b = $('[data-c="' + c + '"]', rb); if (b) b.setAttribute('aria-pressed', String(!!on)); };
      if (ths) {
        ['bold', 'italic', 'underline', 'strikeThrough'].forEach(function (c) { st(c, ths[c]); });
      } else if (editingId) {
        ['bold', 'italic', 'underline', 'strikeThrough'].forEach(function (c) { var v = false; try { v = document.queryCommandState(c); } catch (x) {} st(c, v); });
      } else if (ts.length) {
        var s = ts[0].s; st('bold', s.fw >= 600); st('italic', s.fi); st('underline', s.td === 'underline'); st('strikeThrough', s.td === 'line-through');
      } else ['bold', 'italic', 'underline', 'strikeThrough'].forEach(function (c) { st(c, false); });
      var t0 = ts[0];
      $('#fc').style.background = t0 ? Model.css(t0.s.color) : ths && ths.color ? Model.css(ths.color) : '';
      var sh = shapes[0];
      $('#fillc').style.background = sh && sh.fill !== 'none' ? Model.css(sh.fill) : 'transparent';
      $('#strokec').style.background = sh && sh.stroke !== 'none' ? Model.css(sh.stroke) : 'transparent';
      X.syncs.forEach(function (f) { safe(f, []); });
    }

    /* ---------- 색 고르기 ---------- */
    function pop(anchor, html, onClick, cls) {
      closePop();
      var p = document.createElement('div');
      p.className = 'pop ' + (cls || ''); p.innerHTML = html;
      document.body.appendChild(p);
      var r = anchor.getBoundingClientRect();
      p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px';
      var top = r.bottom + 6; if (top + p.offsetHeight > innerHeight - 8) top = Math.max(8, r.top - p.offsetHeight - 6);
      p.style.top = top + 'px';
      p.addEventListener('pointerdown', function (e) { if (!e.target.closest('input')) e.preventDefault(); });
      p.addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) { closePop(); onClick(b.dataset.v); } });
      p.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closePop(); anchor.focus(); } });
      setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
      function outside(e) { if (!p.contains(e.target)) closePop(); }
      closePop.cur = { el: p, off: function () { document.removeEventListener('pointerdown', outside, true); } };
      var f = $('[data-v]', p); if (f && !editingId) f.focus();
      return p;
    }
    function closePop() { if (closePop.cur) { closePop.cur.off(); closePop.cur.el.remove(); closePop.cur = null; } }
    // 최근 쓴 색: 기기에 기억(테마 색·없음 제외). 저장소를 못 쓰면 조용히 건너뛴다
    var RECENT_KEY = 'pt-recent-colors';
    function recentColors() {
      try { var a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c); }).slice(0, 8) : []; } catch (x) { return []; }
    }
    function rememberColor(c) {
      if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return;
      c = c.toLowerCase();
      try { localStorage.setItem(RECENT_KEY, JSON.stringify([c].concat(recentColors().filter(function (q) { return q !== c; })).slice(0, 8))); } catch (x) {}
    }
    function hexOf(v) {
      var m = /^\s*#?([0-9a-fA-F]{6})\s*$/.exec(String(v || ''));
      return m ? '#' + m[1].toLowerCase() : '';
    }
    // opts: { none: '문구', sw: function (두께) } sw가 있으면 아래에 두께 고르기(없음·2·4·8)를 붙인다
    function colorPop(anchor, opts, onPick0) {
      var onPick = function (v) {
        if (/^sw:\d+$/.test(v)) { if (opts.sw) opts.sw(+v.slice(3)); return; }
        rememberColor(v); onPick0(v);
      };
      var rc = recentColors();
      var html = '<p class="pop-h">테마 색</p><div class="sw-row">' + Model.THEME_KEYS.map(function (k) {
        return '<button class="sw" data-v="theme:' + k + '" style="background:' + themeColor(k) + '" title="' + Model.THEME_NAMES[k] + '" aria-label="' + Model.THEME_NAMES[k] + '"></button>';
      }).join('') + '</div><p class="pop-h">표준 색</p><div class="sw-grid">' + PALETTE.map(function (c) {
        return '<button class="sw" data-v="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="' + c + '"></button>';
      }).join('') + '</div>' + (rc.length ? '<p class="pop-h">최근 쓴 색</p><div class="sw-grid sw-recent">' + rc.map(function (c) {
        return '<button class="sw" data-v="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="최근 ' + c + '"></button>';
      }).join('') + '</div>' : '') + '<div class="pop-row">' + (opts.none ? '<button class="btn small ghost" data-v="none">' + esc(opts.none) + '</button>' : '') +
        '<label class="btn small ghost">직접 고르기<input type="color" hidden></label>' +
        (window.EyeDropper ? '<button class="btn small ghost" data-eye="1">화면에서 색 뽑기</button>' : '') + '</div>' +
        '<label class="hex-row"><span>색 번호</span><input class="input" data-hex="1" maxlength="8" placeholder="#1f5fad" spellcheck="false" autocomplete="off" aria-label="색 번호 입력"></label>' +
        (opts.sw ? '<p class="pop-h">두께</p><div class="pop-row sw-w">' + [['0', '없음'], ['2', '2'], ['4', '4'], ['8', '8']].map(function (w) {
          return '<button class="btn small ghost" data-v="sw:' + w[0] + '">' + w[1] + '</button>';
        }).join('') + '</div>' : '');
      var p = pop(anchor, html, onPick, 'colors');
      $('input[type=color]', p).addEventListener('change', function () { var v = this.value; closePop(); onPick(v); });
      var hx = $('[data-hex]', p);
      // 잘못된 값은 조용히 무시한다
      hx.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault(); var v = hexOf(hx.value);
        if (v) { closePop(); onPick(v); }
      });
      var eb = $('[data-eye]', p);
      if (eb) eb.addEventListener('click', function (ev) {
        ev.stopPropagation();
        try { new window.EyeDropper().open().then(function (r) { var v = hexOf(r && r.sRGBHex); if (v) { closePop(); onPick(v); } }, function () {}); } catch (x) {}
      });
    }

    /* ---------- 도형·서식·정렬 명령 ---------- */
    function setProp(list, fn, label) {
      if (!list.length) return;
      push(label); list.forEach(function (e) { fn(e); redrawEl(e); });
      changed(); drawOverlay(); drawPanel(); syncToolbar();
    }
    function arrange(how) {
      var l = els(), ids = sel.slice(), pick = l.filter(function (e) { return ids.indexOf(e.id) > -1; }), rest = l.filter(function (e) { return ids.indexOf(e.id) < 0; });
      push();
      if (how === 'front') slide().els = rest.concat(pick);
      else if (how === 'back') slide().els = pick.concat(rest);
      else {
        var arr = l.slice();
        if (how === 'forward') for (var i = arr.length - 2; i >= 0; i--) { if (ids.indexOf(arr[i].id) > -1 && ids.indexOf(arr[i + 1].id) < 0) { var t = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = t; } }
        if (how === 'backward') for (var j = 1; j < arr.length; j++) { if (ids.indexOf(arr[j].id) > -1 && ids.indexOf(arr[j - 1].id) < 0) { var u = arr[j]; arr[j] = arr[j - 1]; arr[j - 1] = u; } }
        slide().els = arr;
      }
      changed(); drawCanvas();
    }
    function bbox(list) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      list.forEach(function (e) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.w); y1 = Math.max(y1, e.y + e.h); });
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    function align(how) {
      var list = selEls().filter(function (e) { return !e.lock; }); if (!list.length) return;
      var b = list.length > 1 ? bbox(list) : { x: 0, y: 0, w: 1920, h: 1080 };
      setProp(list, function (e) {
        if (how === 'left') e.x = b.x; if (how === 'center') e.x = round(b.x + (b.w - e.w) / 2); if (how === 'right') e.x = b.x + b.w - e.w;
        if (how === 'top') e.y = b.y; if (how === 'middle') e.y = round(b.y + (b.h - e.h) / 2); if (how === 'bottom') e.y = b.y + b.h - e.h;
      });
    }
    function distribute(axis) {
      var list = selEls().filter(function (e) { return !e.lock; }); if (list.length < 3) { h.toast('셋 이상 골라야 간격을 맞출 수 있습니다'); return; }
      var k = axis === 'h' ? 'x' : 'y', d = axis === 'h' ? 'w' : 'h';
      list.sort(function (a, b) { return a[k] - b[k]; });
      var b = bbox(list), total = list.reduce(function (s, e) { return s + e[d]; }, 0);
      var gap = ((axis === 'h' ? b.w : b.h) - total) / (list.length - 1), pos = b[k];
      setProp(list, function (e) { e[k] = round(pos); pos += e[d] + gap; });
    }
    function arrExtra() { var o = []; XA.arr.forEach(function (f) { o = o.concat(safe(f, [selEls()], []) || []); }); return o.length ? ['-'].concat(o) : []; }
    function arrangeMenu(anchor) {
      h.menu(anchor, [
        { label: '맨 앞으로 가져오기', run: function () { arrange('front'); } },
        { label: '앞으로 가져오기', run: function () { arrange('forward'); } },
        { label: '뒤로 보내기', run: function () { arrange('backward'); } },
        { label: '맨 뒤로 보내기', run: function () { arrange('back'); } }, '-',
        { label: '왼쪽 맞춤', run: function () { align('left'); } },
        { label: '가운데 맞춤', run: function () { align('center'); } },
        { label: '오른쪽 맞춤', run: function () { align('right'); } },
        { label: '위쪽 맞춤', run: function () { align('top'); } },
        { label: '중간 맞춤', run: function () { align('middle'); } },
        { label: '아래쪽 맞춤', run: function () { align('bottom'); } }, '-',
        { label: '가로 간격 동일하게', run: function () { distribute('h'); } },
        { label: '세로 간격 동일하게', run: function () { distribute('v'); } }
      ].concat(arrExtra()));
    }
    var SHAPE_GROUPS = [
      ['기본 도형', ['rect', 'round', 'pill', 'ellipse', 'triangle', 'rtriangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'plus', 'parallelogram', 'trapezoid', 'ring', 'cylinder', 'star', 'callout']],
      ['화살표', ['arrowR', 'arrowL', 'arrowU', 'arrowD', 'arrowLR', 'chevron']],
      ['선·괄호', ['line', 'arrowLine', 'elbow', 'elbowArrow', 'bracketL', 'bracketR']]
    ];
    function shapeMenu(anchor) {
      var used = {};
      var btn = function (s) {
        var so = Model.strokeOnly(s.id);
        var br = s.id.indexOf('racket') > 0, demo = Model.shapeEl(s.id, 0, 0, br ? 22 : 64, so && !br ? 40 : 44, { sw: so ? 3 : 2.5, r: 10 });
        demo.fill = 'none'; demo.stroke = 'currentColor';
        return '<button class="shape-b" data-v="' + s.id + '" title="' + s.name + '" aria-label="' + s.name + '"><span class="sh-ico"' + (br ? ' style="width:22px;margin:0 auto"' : '') + '>' + Render.shapeSVG(demo).replace(/var\(--ink\)/g, 'currentColor') + '</span></button>';
      };
      var html = SHAPE_GROUPS.map(function (gr, gi) {
        var items = gr[1].map(function (id) { used[id] = 1; return Model.SHAPES.filter(function (q) { return q.id === id; })[0]; }).filter(Boolean);
        // 다른 파일이 더한 도형은 기본 도형 끝에 붙인다
        if (gi === 0) Model.SHAPES.forEach(function (q) { if (!used[q.id] && !SHAPE_GROUPS[1][1].concat(SHAPE_GROUPS[2][1]).some(function (x) { return x === q.id; })) { used[q.id] = 1; items.push(q); } });
        return '<p class="pop-h">' + gr[0] + '</p><div class="shape-grid">' + items.map(btn).join('') + '</div>';
      }).join('');
      var p = pop(anchor, html, function (k) { addShape(k); }, 'shapes');
      // 방향키로 옮겨 가며 고른다
      p.addEventListener('keydown', function (ev) {
        var d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[ev.key];
        if (!d) return;
        var bs = [].slice.call(p.querySelectorAll('.shape-b')), i = bs.indexOf(document.activeElement);
        if (i < 0) return;
        ev.preventDefault(); var n = i + d;
        if (n >= 0 && n < bs.length) bs[n].focus();
      });
    }
    function layoutMenu(anchor) {
      h.menu(anchor, Model.LAYOUTS.map(function (l) { return { label: l.name, run: function () { addSlide(l.id); } }; }));
    }

    /* ---------- 슬라이드 명령 ---------- */
    function addSlide(lid) {
      if (editingId) endEdit();
      push(); deck.slides.splice(cur + 1, 0, Model.newSlide(Model.layout(lid))); cur++; sel = [];
      changed(true); redrawAll();
    }
    // 새 id를 주고, 같이 복사한 요소끼리의 펼치기 연결을 새 id로 바꾼다
    function reId(list) {
      var map = Object.create(null);
      list.forEach(function (e) { var n = Model.uid(); map[e.id] = n; e.id = n; });
      list.forEach(function (e) { if (e.act && e.act.t === 'toggle') e.act.ids = e.act.ids.map(function (x) { return map[x] || x; }); });
      var gm = Object.create(null); list.forEach(function (e) { if (e.gid) e.gid = gm[e.gid] || (gm[e.gid] = Model.uid()); }); // 묶음도 새 번호로
      return list;
    }
    function dupSlide() {
      push(); var c = Model.copy(slide()), oldId = c.id; c.id = Model.uid(); reId(c.els);
      c.els.forEach(function (e) { if (e.act && e.act.t === 'go' && e.act.to === oldId) e.act.to = c.id; });   // 자기 자신으로 가는 연결은 복사본을 가리킨다
      deck.slides.splice(cur + 1, 0, c); cur++; sel = []; changed(true); redrawAll();
    }
    function delSlide() {
      if (deck.slides.length === 1) { h.toast('슬라이드가 하나뿐이라 지울 수 없습니다'); return; }
      push(); deck.slides.splice(cur, 1); cur = h.clamp(cur, 0, deck.slides.length - 1); sel = []; changed(true); redrawAll();
      h.toast('슬라이드를 지웠습니다', { label: '되돌리기', run: undo });
    }
    function moveSlide(d) {
      var j = cur + d; if (j < 0 || j >= deck.slides.length) return;
      push(); var s = deck.slides.splice(cur, 1)[0]; deck.slides.splice(j, 0, s); cur = j; changed(true); redrawAll();
    }
    function slideMenu(anchor) {
      h.menu(anchor, [
        { label: '새 슬라이드', run: function () { layoutMenu(anchor); } },
        { label: '슬라이드 복제', run: dupSlide },
        { label: '앞으로 옮기기', run: function () { moveSlide(-1); } },
        { label: '뒤로 옮기기', run: function () { moveSlide(1); } }, '-',
        { label: '슬라이드 삭제', danger: true, run: delSlide }
      ]);
    }

    /* ---------- 복사·붙여넣기·지우기 ---------- */
    function delSel() {
      var ids = sel.filter(function (id) { return !(byId(id) || {}).lock; });
      if (!ids.length) { if (sel.length) h.toast('잠긴 요소는 지울 수 없습니다. 잠금을 먼저 풀어 주세요'); return; }
      push(); slide().els = els().filter(function (e) { return ids.indexOf(e.id) < 0; });
      ids.forEach(function (id) { var n = node(id); if (n) n.remove(); });
      sel = sel.filter(function (x) { return ids.indexOf(x) < 0; }); changed(); drawOverlay(); drawPanel(); syncToolbar();
    }
    function copySel() {
      var list = selEls(); if (!list.length) return false;
      clip = { els: Model.copy(list), text: list.map(function (e) { return Model.elText(e); }).filter(Boolean).join('\n') || '[슬라이드 요소]', n: 0 };
      return true;
    }
    function pasteClip() {
      if (!clip) return;
      clip.n++;
      push();
      var ids = reId(Model.copy(clip.els)).map(function (e) {
        e.x += 40 * clip.n; e.y += 40 * clip.n; els().push(e); return e.id;
      });
      sel = ids; changed(); drawCanvas(); drawPanel(); syncToolbar();
    }
    function duplicate() { if (copySel()) { clip.n = 0; pasteClip(); } }
    function busyInput(t) { return t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], dialog'); }
    function onCopy(ev) { if (editingId || busyInput(ev.target)) return; if (copySel()) { ev.preventDefault(); ev.clipboardData.setData('text/plain', clip.text); } }
    function onCut(ev) { if (editingId || busyInput(ev.target)) return; if (copySel()) { ev.preventDefault(); ev.clipboardData.setData('text/plain', clip.text); delSel(); } }
    function onPaste(ev) {
      if (editingId || busyInput(ev.target)) return;
      var cd = ev.clipboardData; if (!cd) return;
      var img = Array.prototype.filter.call(cd.files || [], function (x) { return /^image\//.test(x.type); })[0];
      ev.preventDefault();
      if (img) return addImageFile(img);
      var t = cd.getData('text/plain');
      if (clip && t === clip.text) return pasteClip();
      if (t && t.trim()) addText(Model.linesToHTML(t.replace(/\r/g, '').trim()));
    }
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);

    /* ---------- 마우스·손가락 ---------- */
    canvas.addEventListener('pointerdown', function (ev) {
      for (var xi = 0; xi < X.hooks.pointerdown.length; xi++) if (safe(X.hooks.pointerdown[xi], [ev])) return;
      if (ev.button > 0) return;
      closePop();
      var hd = ev.target.closest('[data-h]');
      if (hd) { ev.preventDefault(); return startHandle(ev, hd.dataset.h); }
      var n = ev.target.closest('.el');
      if (editingId) {
        if (n && n.dataset.id === editingId && ev.target.closest('.tc')) return; // 글 안에서 커서 옮기기
        endEdit();
      }
      ev.preventDefault();
      if (document.activeElement && document.activeElement !== document.body && !canvas.contains(document.activeElement)) document.activeElement.blur();
      if (n) {
        var id = n.dataset.id;
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
          setSel(sel.indexOf(id) > -1 ? sel.filter(function (x) { return x !== id; }) : sel.concat(id)); return;
        }
        var now = Date.now();
        if (lastTap.id === id && now - lastTap.t < 380) { lastTap = {}; return dbl(id, ev); }
        lastTap = { id: id, t: now };
        if (sel.indexOf(id) < 0) setSel([id]);
        startMove(ev);
      } else {
        lastTap = {};
        if (!ev.shiftKey) setSel([]);
        startMarquee(ev);
      }
    });
    canvas.addEventListener('dblclick', function (ev) {
      var n = ev.target.closest('.el'); if (!n || editingId === n.dataset.id) return;
      dbl(n.dataset.id, ev);
    });
    function dbl(id, ev) {
      var e = byId(id); if (!e) return;
      for (var xi = 0; xi < X.hooks.dblclick.length; xi++) if (safe(X.hooks.dblclick[xi], [e, ev])) return;
      if (e.type === 'image') return pickImage(e);
      if (e.type === 'media') return e.url ? addMediaUrl(e) : pickMedia(e.kind, e);
      if (hasText(e)) beginEdit(id, { x: ev.clientX, y: ev.clientY });
    }
    function track(onMove, onUp) {
      var mv = function (e) { onMove(e); }, up = function (e) { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); onUp(e); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    }
    function startMove(ev) {
      var list = selEls().filter(function (e) { return !e.lock; }); if (!list.length) return;
      var p0 = toSlide(ev.clientX, ev.clientY), start = list.map(function (e) { return { e: e, x: e.x, y: e.y }; }), box = bbox(list), moved = false;
      var others = els().filter(function (e) { return sel.indexOf(e.id) < 0; });
      track(function (e) {
        var p = toSlide(e.clientX, e.clientY), dx = p.x - p0.x, dy = p.y - p0.y;
        if (!moved && Math.abs(dx) * G().s < 3 && Math.abs(dy) * G().s < 3) return;
        if (!moved) { moved = true; push(); }
        var sn = e.altKey ? { dx: dx, dy: dy } : snap(box, dx, dy, others);
        start.forEach(function (o) {
          o.e.x = round(o.x + sn.dx); o.e.y = round(o.y + sn.dy);
          var n = node(o.e.id); if (n) { n.style.left = o.e.x + 'px'; n.style.top = o.e.y + 'px'; }
        });
        drawOverlay(sn);
      }, function () { if (moved) { changed(); drawPanel(); } drawOverlay(); });
    }
    function snap(box, dx, dy, others) {
      var t = 7 / G().s, xs = [0, 960, 1920], ys = [0, 540, 1080];
      if (guidesOn) { xs = xs.concat(colEdges()); ys.push(SAFE.y, SAFE.y + SAFE.h); }
      others.forEach(function (o) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); });
      var bx = t, by = t, ax = 0, ay = 0, gx = null, gy = null;
      [0, box.w / 2, box.w].forEach(function (off) {
        xs.forEach(function (X) { var d = X - (box.x + dx + off); if (Math.abs(d) < bx) { bx = Math.abs(d); ax = d; gx = X; } });
      });
      [0, box.h / 2, box.h].forEach(function (off) {
        ys.forEach(function (Y) { var d = Y - (box.y + dy + off); if (Math.abs(d) < by) { by = Math.abs(d); ay = d; gy = Y; } });
      });
      return { dx: dx + ax, dy: dy + ay, x: gx, y: gy };
    }
    function startHandle(ev, k) {
      var e = selEls()[0]; if (!e || e.lock) return;
      push();
      var c0 = { x: e.x + e.w / 2, y: e.y + e.h / 2 }, rot = e.rot || 0, w0 = e.w, h0 = e.h;
      if (k === 'rot') {
        track(function (m) {
          var p = toSlide(m.clientX, m.clientY);
          var a = Math.atan2(p.y - c0.y, p.x - c0.x) * 180 / Math.PI + 90;
          if (m.shiftKey) a = Math.round(a / 15) * 15;
          else [0, 90, 180, 270, 360, -90].forEach(function (s) { if (Math.abs(a - s) < 3) a = s; });
          a = ((a % 360) + 360) % 360; if (a > 180) a -= 360;
          e.rot = Math.round(a * 10) / 10;
          var n = node(e.id); if (n) n.style.transform = Render.elTransform(e);
          drawOverlay();
        }, function () { changed(); drawPanel(); });
        return;
      }
      var hx = k.indexOf('e') > -1 ? 1 : k.indexOf('w') > -1 ? -1 : 0, hy = k.indexOf('s') > -1 ? 1 : k.indexOf('n') > -1 ? -1 : 0;
      var fl = rotPt(-hx * w0 / 2, -hy * h0 / 2, rot), F = { x: c0.x + fl.x, y: c0.y + fl.y }; // 움직이지 않는 맞은편 점
      var keep = !!((e.type === 'image' || e.ar) && hx && hy), ratio = w0 / h0;
      track(function (m) {
        var p = toSlide(m.clientX, m.clientY), d = rotPt(p.x - F.x, p.y - F.y, -rot);
        var w = hx ? Math.max(10, hx * d.x) : w0, hh = hy ? Math.max(isLine(e) ? 4 : 10, hy * d.y) : h0;
        if ((keep !== m.shiftKey) && hx && hy) { if (w / hh > ratio) hh = w / ratio; else w = hh * ratio; }
        var cl = rotPt(hx * w / 2, hy * hh / 2, rot), c = { x: F.x + cl.x, y: F.y + cl.y };
        e.w = round(w); e.h = round(hh); e.x = round(c.x - w / 2); e.y = round(c.y - hh / 2);
        if (e.type === 'text') e.auto = false;
        redrawEl(e); drawOverlay();
      }, function () { changed(); drawPanel(); });
    }
    function startMarquee(ev) {
      var p0 = toSlide(ev.clientX, ev.clientY), base = ev.shiftKey ? sel.slice() : [];
      track(function (m) {
        var p = toSlide(m.clientX, m.clientY);
        var r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
        var hit = els().filter(function (e) { return e.x < r.x + r.w && e.x + e.w > r.x && e.y < r.y + r.h && e.y + e.h > r.y; }).map(function (e) { return e.id; });
        sel = filterSel(base.concat(hit.filter(function (id) { return base.indexOf(id) < 0; })));
        drawOverlay(null, r);
      }, function () { drawOverlay(); drawPanel(); syncToolbar(); });
    }
    canvas.addEventListener('contextmenu', function (ev) {
      var n = ev.target.closest('.el');
      if (editingId && n && n.dataset.id === editingId) return;
      ev.preventDefault();
      if (n && sel.indexOf(n.dataset.id) < 0) setSel([n.dataset.id]);
      var a = { getBoundingClientRect: function () { return { left: ev.clientX, right: ev.clientX, top: ev.clientY, bottom: ev.clientY }; }, focus: function () {} };
      var items = sel.length ? [
        { label: '잘라내기', run: function () { if (copySel()) delSel(); } },
        { label: '복사', run: copySel },
        { label: '붙여넣기', run: pasteClip },
        { label: '복제', run: duplicate }, '-',
        { label: '맨 앞으로 가져오기', run: function () { arrange('front'); } },
        { label: '맨 뒤로 보내기', run: function () { arrange('back'); } }, '-',
        { label: '삭제', danger: true, run: delSel }
      ] : [
        { label: '붙여넣기', run: pasteClip },
        { label: '텍스트 상자 넣기', run: function () { addText(); } },
        { label: '그림 넣기', run: function () { pickImage(); } }
      ];
      var extra = [];
      X.ctx.forEach(function (f) { extra = extra.concat(safe(f, [selEls(), ev], []) || []); });
      if (extra.length) items = items.concat(['-'], extra);
      h.menu(a, items);
    });
    canvas.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') > -1) { e.preventDefault(); canvas.classList.add('drop'); } });
    canvas.addEventListener('dragleave', function () { canvas.classList.remove('drop'); });
    canvas.addEventListener('drop', function (e) {
      canvas.classList.remove('drop');
      var f = e.dataTransfer && e.dataTransfer.files[0];
      if (!f) return;
      e.preventDefault();
      var n = e.target.closest('.el'), t = n && byId(n.dataset.id);
      if (/^(video|audio)\//.test(f.type)) return addMediaFile(f, t && t.type === 'media' ? t : null);
      addImageFile(f, t && t.type === 'image' ? t : null);
    });

    /* ---------- 위쪽 도구 줄 ---------- */
    function pickBg(anchor) {
      colorPop(anchor, { none: '기본 바탕' }, function (v) { push(); slide().bg = v === 'none' ? '' : v; changed(); drawCanvas(); drawPanel(); });
    }
    function themeMenu(anchor) {
      h.menu(anchor, Render.THEMES.map(function (t) {
        return { label: t.name + (deck.theme === t.id ? ' (지금)' : ''), run: function () { setTheme(t.id); } };
      }));
    }
    function setTheme(v) { push(); deck.theme = v; changed(true); redrawAll(); }
    function startShow(i) { if (editingId) endEdit(); save.flush(); lastSave.catch(function () {}).then(function () { h.goPresent(deck.id, i); }); }   // 저장이 끝난 뒤에 발표를 열어 방금 고친 장이 빠지지 않게

    /* ---------- 도구 줄 탭 ---------- */
    function showTab(id) {
      var tab = $('.rtab[data-tab="' + id + '"]', rb); if (!tab) return;
      $$('.rtab', rb).forEach(function (t) { var on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      $$('.ribbon', rb).forEach(function (p) { p.hidden = p.dataset.panel !== id; });
    }
    $('.rtabs', rb).addEventListener('click', function (e) { var t = e.target.closest('.rtab'); if (t) showTab(t.dataset.tab); });
    $('.rtabs', rb).addEventListener('keydown', function (e) {
      var tabs = $$('.rtab', rb), i = tabs.indexOf(e.target.closest('.rtab'));
      if (i < 0) return;
      var to = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
      if (to < 0) return;
      e.preventDefault(); showTab(tabs[to].dataset.tab); tabs[to].focus();
    });
    rb.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) e.preventDefault(); }); // 글자 선택을 잃지 않게
    rb.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-c]'); if (!b || b.disabled) return;
      var c = b.dataset.c;
      if (X.cmds[c]) return safe(X.cmds[c], [b]);
      switch (c) {
        case 'newSlide': return layoutMenu(b);
        case 'themeMenu': if (editingId) endEdit(); return themeMenu(b);
        case 'bgColor': if (editingId) endEdit(); return pickBg(b);
        case 'bgImage': if (editingId) endEdit(); return pickImage('bg');
        case 'showFirst': return startShow(0);
        case 'showCur': return startShow(cur);
        case 'guides': guidesOn = !guidesOn; localStorage.setItem('pt-guides', guidesOn ? '1' : '0'); b.setAttribute('aria-pressed', String(guidesOn)); drawOverlay(); return;
        case 'fxorder':
          if (editingId) endEdit(); setSel([]);
          var hh = panel.querySelectorAll('.pgroup h3');
          for (var q = 0; q < hh.length; q++) if (hh[q].textContent === '효과 순서') { hh[q].scrollIntoView({ block: 'start', inline: 'nearest' }); panel.scrollLeft = 0; hh[q].parentNode.classList.add('flash'); setTimeout(function (n) { n.classList.remove('flash'); }.bind(null, hh[q].parentNode), 900); }
          return;
        case 'addText': return addText();
        case 'addShape': if (editingId) endEdit(); return shapeMenu(b);
        case 'addImage': if (editingId) endEdit(); return pickImage();
        case 'addMedia': if (editingId) endEdit(); return mediaMenu(b);
        case 'grow': return stepSize(1);
        case 'shrink': return stepSize(-1);
        case 'foreColor': return colorPop(b, {}, function (v) { textCmd('foreColor', v); });
        case 'hiliteColor': return colorPop(b, { none: '형광펜 없음' }, function (v) { textCmd('hiliteColor', v); });
        case 'fill': return colorPop(b, { none: '채우기 없음' }, function (v) { setProp(selEls().filter(function (x) { return x.type === 'shape'; }), function (x) { x.fill = v; }); });
        case 'stroke': return colorPop(b, { none: '윤곽선 없음', sw: function (n) {
          setProp(selEls().filter(function (x) { return x.type === 'shape'; }), function (x) { x.sw = n; if (n > 0 && x.stroke === 'none') x.stroke = 'theme:ink'; }, 'shape-sw');
        } }, function (v) {
          setProp(selEls().filter(function (x) { return x.type === 'shape'; }), function (x) { x.stroke = v; if (v !== 'none' && !x.sw) x.sw = 4; });
        });
        case 'arrange': if (editingId) endEdit(); return arrangeMenu(b);
        default: return textCmd(c);
      }
    });
    $('#fsize').addEventListener('change', function () { if (this.value) textCmd('fontSize', +this.value * 2); });

    /* ---------- 오른쪽 서식 칸 ---------- */
    function sw(id, c, label) {
      return '<button class="swb" data-pick="' + id + '" aria-label="' + esc(label) + '"><span style="background:' + (c && c !== 'none' ? esc(Model.css(c)) : 'transparent') + '"' + (!c || c === 'none' ? ' class="none"' : '') + '></span>' + esc(label) + '</button>';
    }
    function numIn(id, label, v, step, unit) {
      return '<label class="num"><span>' + label + '</span><input class="input" type="number" data-n="' + id + '" value="' + v + '" step="' + (step || 1) + '">' + (unit ? '<em>' + unit + '</em>' : '') + '</label>';
    }
    function chk(id, label, on) { return '<label class="chk"><input type="checkbox" data-k="' + id + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; }
    function seg(id, opts, v) {
      return '<div class="seg" role="radiogroup">' + opts.map(function (o) { return '<button role="radio" aria-checked="' + (o[0] === v) + '" data-seg="' + id + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    }
    // 기능 파일이 더한 서식 묶음. order가 작을수록 위. pre면 핵심 묶음 위(order<0), 아니면 핵심 묶음 뒤·common() 앞
    function extPanel(list, pre) {
      return X.panels.filter(function (p) { return (p.order < 0) === pre; }).map(function (p) { return safe(p.fn, [list, list[0]], '') || ''; }).join('');
    }
    function drawPanel() {
      var list = selEls(), out = extPanel(list, true), mid = extPanel(list, false);
      if (!list.length && alt && alt.panel) { out += safe(alt.panel, [], '') || ''; }
      else if (!list.length) {
        var s = slide();
        out += '<div class="pgroup"><h3>슬라이드 ' + (cur + 1) + '</h3>' +
          '<div class="row wrap">' + sw('bg', s.bg || 'theme:bg', '배경색') +
          '<button class="btn ghost small" data-act="bgimg">' + (s.bgImage ? '배경 그림 바꾸기' : '배경 그림') + '</button>' +
          (s.bgImage ? '<button class="btn ghost small" data-act="bgimg-rm">배경 그림 빼기</button>' : '') + '</div></div>' +
          '<div class="pgroup"><h3>넘김 효과</h3><label class="lbl">이 장으로 넘어올 때<select class="input" data-sel="tr">' +
          Model.TRANS.map(function (t) { var v = s.tr ? s.tr.t : ''; return '<option value="' + t.id + '"' + (v === t.id ? ' selected' : '') + '>' + t.name + '</option>'; }).join('') +
          '<option value=""' + (s.tr ? '' : ' selected') + '>기본(서서히)</option></select></label>' +
          (s.tr && s.tr.t !== 'none' ? '<div class="grid2">' + numIn('trd', '길이', s.tr.d, 50, 'ms') + '</div>' : '') +
          '<div class="row wrap"><button class="btn ghost small" data-act="trPrev"' + (cur === 0 ? ' disabled' : '') + '>미리 보기</button>' +
          '<button class="btn ghost small" data-act="trAll">모든 장에 같게</button></div></div>' +
          orderPanel() +
          '<div class="pgroup"><h3>발표 전체 색</h3>' + (X.themeBox ? safe(X.themeBox, [], '') : seg('theme', Render.THEMES.map(function (t) { return [t.id, t.name]; }), deck.theme)) + '</div>' +
          '<div class="pgroup"><h3>슬라이드</h3><div class="row wrap">' +
          '<button class="btn ghost small" data-act="dupSlide">복제</button>' +
          '<button class="btn ghost small" data-act="up"' + (cur === 0 ? ' disabled' : '') + '>앞으로</button>' +
          '<button class="btn ghost small" data-act="down"' + (cur === deck.slides.length - 1 ? ' disabled' : '') + '>뒤로</button>' +
          '<button class="btn danger-ghost small" data-act="delSlide">삭제</button></div></div>' +
          mid + '<div class="pgroup help-keys"><h3>빠른 사용법</h3><p>두 번 눌러 글 고치기. Shift를 누른 채 누르면 여러 개 고르기. 빈 곳을 끌면 여러 개를 한꺼번에 고르기. 방향키로 조금씩 옮기기(Shift와 함께 크게). Ctrl+C, V, D로 복사·붙여넣기·복제. Ctrl+Z로 되돌리기.</p></div>';
      } else if (list.length > 1) {
        out += '<div class="pgroup"><h3>' + list.length + '개 고름</h3><div class="grid3">' +
          [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽'], ['top', '위쪽'], ['middle', '중간'], ['bottom', '아래쪽']].map(function (a) {
            return '<button class="btn ghost small" data-align="' + a[0] + '">' + a[1] + '</button>';
          }).join('') + '</div><div class="row wrap" style="margin-top:8px"><button class="btn ghost small" data-act="dist-h">가로 간격 같게</button><button class="btn ghost small" data-act="dist-v">세로 간격 같게</button></div></div>' + mid + common(list[0]);
      } else {
        var e = list[0];
        out += '<div class="pgroup"><h3>위치와 크기</h3><div class="grid2">' + numIn('x', '가로 위치', round(e.x)) + numIn('y', '세로 위치', round(e.y)) +
          numIn('w', '너비', round(e.w)) + numIn('h', '높이', round(e.h)) + numIn('rot', '회전', e.rot || 0, 1, '도') + '</div>' +
          (e.type === 'text' ? chk('auto', '글에 맞춰 높이 자동', e.auto) : '') + chk('ar', '가로세로 비율 고정', e.ar) + '</div>';
        if (e.type === 'shape') {
          var so = Model.strokeOnly(e.kind), arr = isLine(e) || e.kind === 'elbow' || e.kind === 'elbowArrow';
          out += '<div class="pgroup"><h3>' + (so ? '선' : '도형') + '</h3><div class="row wrap">' +
            (so ? '' : sw('fill', e.fill, '채우기')) + sw('stroke', e.stroke, so ? '선 색' : '윤곽선') + '</div><div class="grid2">' +
            numIn('sw', '두께', e.sw, 1, 'px') + (e.kind === 'round' || e.kind === 'callout' ? numIn('r', '모서리', e.r, 2, 'px') : '') + '</div>' +
            (arr ? chk('arrowS', '시작 화살표', e.arrowS) + chk('arrowE', '끝 화살표', e.arrowE) : '') + '</div>';
        }
        if (e.type === 'image') {
          out += '<div class="pgroup"><h3>그림</h3><div class="row wrap"><button class="btn ghost small" data-act="img">' + (e.src ? '그림 바꾸기' : '그림 고르기') + '</button>' +
            (e.src ? '<button class="btn ghost small" data-act="ratio">원래 비율로</button>' : '') + '</div>' +
            seg('fit', [['cover', '채우기'], ['contain', '전체 보이기'], ['fill', '늘이기']], e.fit) +
            '<div class="grid2" style="margin-top:8px">' + numIn('r', '모서리', e.r, 2, 'px') + '</div>' +
            '<label class="lbl">그림 설명(화면 읽기용)<input class="input" data-t="alt" value="' + esc(e.alt || '') + '"></label></div>';
        }
        if (e.type === 'media') {
          var au = e.kind === 'audio', has = e.src || e.url;
          out += '<div class="pgroup"><h3>' + (au ? '소리' : '영상') + '</h3><div class="row wrap">' +
            '<button class="btn ghost small" data-act="mdfile">' + (has ? '파일 바꾸기' : '파일 고르기') + '</button>' +
            '<button class="btn ghost small" data-act="mdurl">' + (e.url ? '주소 바꾸기' : '주소로 넣기') + '</button></div>' +
            (e.src ? '<p class="hint">발표 파일 안에 들어 있음 · ' + mb(Math.round(e.src.length * 0.75)) + ' · 인터넷 없이 재생</p>' : '') +
            (e.url ? '<p class="hint">' + (Model.ytId(e.url) ? '유튜브 영상' : '인터넷 주소') + ' · 발표할 때 인터넷 필요' + (Model.ytId(e.url) ? '. 내보낸 HTML 파일을 컴퓨터에서 바로 열면 유튜브가 재생되지 않을 수 있음' : '') + '</p>' : '') +
            '<p class="sub-h">재생</p>' + seg('mplay', [['auto', '장이 열리면'], ['step', '클릭하면'], ['manual', '직접 누르기']], e.play) +
            (e.play === 'step' ? '<div class="grid2" style="margin-top:8px">' + numIn('pstep', '클릭 순서', e.pstep || 1) + '</div>' : '') +
            '<p class="hint">' + (e.play === 'auto' ? '이 장으로 넘어오면 바로 재생합니다.' : e.play === 'step' ? '이 순서의 클릭(→ 키)에 재생합니다. 앞으로 돌아가면 멈춥니다.' :
              au ? '발표 중 소리 아이콘을 눌러 재생·멈춤합니다.' : '발표 중 영상의 조작 단추로 재생합니다.') + '</p>' +
            chk('loop', '반복 재생', e.loop) + (au ? chk('bg', '다음 장에서도 계속 틀기', e.bg) + chk('icon', '발표 때 소리 아이콘 보이기', e.icon !== false) : chk('muted', '소리 끄고 재생', e.muted)) +
            '<label class="lbl">설명(화면 읽기용)<input class="input" data-t="alt" value="' + esc(e.alt || '') + '"></label>' +
            '<p class="hint">노래·영상은 저작권을 확인하고 넣으세요.</p></div>';
        }
        if (hasText(e)) {
          out += '<div class="pgroup"><h3>글</h3><label class="lbl">글꼴<select class="input" data-sel="ff">' +
            Object.keys(Model.FONTS).map(function (k) { return '<option value="' + k + '"' + (e.s.ff === k ? ' selected' : '') + '>' + Model.FONTS[k] + '</option>'; }).join('') + '</select></label>' +
            '<div class="grid2">' + numIn('lh', '줄 간격', e.s.lh, 0.05, '배') + numIn('ls', '글자 간격', Math.round(e.s.ls * 100), 1, '%') + numIn('ps', '문단 간격', e.s.ps || 0, 0.1, 'em') + numIn('pad', '안쪽 여백', e.s.pad, 2, 'px') + '</div>' +
            '<p class="sub-h">세로 맞춤</p>' + seg('valign', [['top', '위'], ['middle', '가운데'], ['bottom', '아래']], e.s.valign) + '</div>';
        }
        out += mid + common(e);
      }
      panel.innerHTML = out;
    }
    var REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var fx = PtPlayer(document.createElement('div'), { n: 0, reduce: REDUCE });
    function maxStep() {
      return els().reduce(function (m, x) { return Math.max(m, x.anim && !x.hide ? x.anim.step : 0, x.emph ? x.emph.step : 0, x.exit ? x.exit.step : 0, x.type === 'media' && x.play === 'step' ? x.pstep || 0 : 0); }, 0);
    }
    // 앞 장에서 이 장으로 넘어가는 모습을 캔버스 위에서 보여 준다
    function previewTr() {
      if (cur === 0) return;
      var box = document.createElement('div');
      box.className = 'tr-prev fit'; box.setAttribute('aria-hidden', 'true');
      canvas.appendChild(box); Render.fit(box);
      var pair = [deck.slides[cur - 1], deck.slides[cur]];
      var pl = PtPlayer(box, { n: 2, reduce: REDUCE, html: function (i) { return Render.slideHTML(pair[i], deck.theme, { deck: deck, index: cur - 1 + i }); } });
      pl.go(0);
      var tr = slide().tr, d = tr ? (tr.d != null ? tr.d : Model.trDur(tr.t)) : 300;
      setTimeout(function () { pl.go(1); }, 250);
      setTimeout(function () { box.remove(); }, 250 + d + 500);
    }
    function elName(x) {
      if (x.name) return x.name;
      var t = Model.elText(x).replace(/\s+/g, ' ').trim();
      if (t) return t.length > 18 ? t.slice(0, 18) + '…' : t;
      var td = Model.typeDef(x.type);
      if (td) return td.name || x.type;
      if (x.type === 'image') return x.alt ? x.alt.slice(0, 18) : '그림';
      if (x.type === 'media') return x.alt ? x.alt.slice(0, 18) : x.kind === 'audio' ? '소리' : '영상';
      var k = Model.SHAPES.filter(function (q) { return q.id === x.kind; })[0];
      return x.type === 'shape' ? (k ? k.name : '도형') : '글상자';
    }
    /* ---------- 효과 순서 목록 ---------- */
    var FXKIND = { anim: '나타나기', emph: '강조', exit: '사라지기' };
    function fxItems() {
      var out = [];
      els().forEach(function (x) {
        ['anim', 'emph', 'exit'].forEach(function (k) {
          if (!x[k] || (k === 'anim' && x.hide)) return;
          var list = k === 'anim' ? Model.ANIMS : k === 'emph' ? Model.EMPHS : Model.EXITS;
          var nm = list.filter(function (q) { return q.id === x[k].t; })[0];
          out.push({ el: x, key: k, step: x[k].step, label: (nm ? nm.name : x[k].t) + (k === 'anim' && x.anim.by === 'p' ? ' · 문단별' : '') });
        });
      });
      return out.sort(function (a, b) { return a.step - b.step; });
    }
    function orderPanel() {
      var items = fxItems(), hidden = els().filter(function (x) { return x.hide; });
      var out = '<div class="pgroup"><h3>효과 순서</h3>';
      if (!items.length && !hidden.length) return out + '<p class="hint">이 장에는 클릭 효과가 없습니다. 요소를 고른 뒤 "나타나기", "강조", "사라지기"에서 넣습니다.</p></div>';
      var last = null;
      items.forEach(function (it) {
        if (it.step !== last) { out += (last !== null ? '</ol>' : '') + '<p class="sub-h">클릭 ' + it.step + '</p><ol class="olist">'; last = it.step; }
        var ref = it.el.id + '|' + it.key;
        out += '<li><button class="oname" data-osel="' + it.el.id + '">' + esc(elName(it.el)) + '<em>' + FXKIND[it.key] + ' · ' + esc(it.label) + '</em></button>' +
          '<button class="tb" data-om="' + ref + '|-1" aria-label="' + esc(elName(it.el)) + ' ' + FXKIND[it.key] + ' 앞 단계로" title="앞 단계로">▲</button>' +
          '<button class="tb" data-om="' + ref + '|1" aria-label="' + esc(elName(it.el)) + ' ' + FXKIND[it.key] + ' 뒤 단계로" title="뒤 단계로">▼</button></li>';
      });
      if (last !== null) out += '</ol>';
      if (hidden.length) out += '<p class="sub-h">누르면 나타남</p><ol class="olist">' + hidden.map(function (x) {
        return '<li><button class="oname" data-osel="' + x.id + '">' + esc(elName(x)) + '<em>처음에 숨김</em></button></li>'; }).join('') + '</ol>';
      return out + '<p class="hint">같은 클릭 안에서 ▲를 누르면 앞으로 따로 떼고, 혼자일 때 누르면 앞 단계와 합칩니다.</p>' +
        '<button class="btn ghost small" data-act="slidePlay"' + (items.length ? '' : ' disabled') + '>이 장 재생해 보기</button></div>';
    }
    // 단계 옮기기: 같은 단계에 다른 효과가 있으면 0.5만큼 옮겨 새 단계로 떼고, 혼자면 옆 단계와 합친 뒤 1부터 다시 번호를 매긴다
    function moveFx(id, key, dir) {
      var items = fxItems(), it = items.filter(function (q) { return q.el.id === id && q.key === key; })[0]; if (!it) return;
      var s0 = it.step, alone = items.filter(function (q) { return q.step === s0; }).length === 1;
      var steps = items.map(function (q) { return q.step; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      var ns = alone ? s0 + dir : s0 + dir * 0.5;
      if (alone && steps.indexOf(ns) < 0) { if (dir < 0 ? s0 === steps[0] : s0 === steps[steps.length - 1]) return; }
      push();
      it.el[key].step = ns;
      var vals = fxItems().map(function (q) { return q.el[q.key].step; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
      els().forEach(function (x) { ['anim', 'emph', 'exit'].forEach(function (k) { if (x[k] && !(k === 'anim' && x.hide)) x[k].step = vals.indexOf(x[k].step) + 1; }); });
      changed(); drawCanvas(); drawPanel();
      var b = panel.querySelector('[data-om="' + id + '|' + key + '|' + dir + '"]'); if (b) b.focus();
    }
    // 이 장을 처음부터 마지막 단계까지 캔버스 위에서 재생
    function playSlide() {
      var box = document.createElement('div');
      box.className = 'tr-prev fit'; box.setAttribute('aria-hidden', 'true');
      canvas.appendChild(box); Render.fit(box);
      var s1 = slide(), pl = PtPlayer(box, { n: 1, reduce: REDUCE, html: function () { return Render.slideHTML(s1, deck.theme, { play: true, deck: deck, index: cur }); } });
      pl.go(0);
      var k = 0, tm = setInterval(function () {
        if (k++ >= pl.max) { clearInterval(tm); setTimeout(function () { box.remove(); }, 400); return; }
        pl.next();
      }, 900);
      box.addEventListener('pointerdown', function () { clearInterval(tm); box.remove(); });
      box.style.pointerEvents = 'auto';
    }
    function fxPanel(list) {
      var e = list[0], one = list.length === 1, a = e.anim;
      var out = '<div class="pgroup"><h3>나타나기</h3><label class="lbl">효과<select class="input" data-sel="anim">' +
        '<option value="">없음(처음부터 보임)</option>' +
        Model.ANIMS.map(function (q) { return '<option value="' + q.id + '"' + (a && a.t === q.id ? ' selected' : '') + '>' + q.name + '</option>'; }).join('') + '</select></label>';
      if (a) out += '<div class="grid3">' + numIn('astep', '클릭 순서', a.step, 1) + numIn('ad', '길이', a.d, 50, 'ms') + numIn('adelay', '지연', a.delay, 50, 'ms') + '</div>' +
        '<p class="hint">같은 순서끼리는 한 번 누를 때 함께 나타납니다.</p>' + (one && e.type === 'text' ? chk('abyp', '문단별로 하나씩', a.by === 'p') : '') + '<button class="btn ghost small" data-act="animPrev">미리 보기</button>';
      out += '</div>';
      var m = e.emph, x = e.exit;
      out += '<div class="pgroup"><h3>강조</h3><label class="lbl">효과<select class="input" data-sel="emph">' +
        '<option value="">없음</option>' + Model.EMPHS.map(function (q) { return '<option value="' + q.id + '"' + (m && m.t === q.id ? ' selected' : '') + '>' + q.name + '</option>'; }).join('') + '</select></label>' +
        (m ? '<div class="grid2">' + numIn('mstep', '클릭 순서', m.step, 1) + numIn('md', '길이', m.d, 50, 'ms') + '</div>' : '') + '</div>';
      out += '<div class="pgroup"><h3>사라지기·흐리게</h3><label class="lbl">효과<select class="input" data-sel="exit">' +
        '<option value="">없음</option>' + Model.EXITS.map(function (q) { return '<option value="' + q.id + '"' + (x && x.t === q.id ? ' selected' : '') + '>' + q.name + '</option>'; }).join('') + '</select></label>' +
        (x ? '<div class="grid2">' + numIn('xstep', '클릭 순서', x.step, 1) + numIn('xd', '길이', x.d, 50, 'ms') + '</div>' +
          '<p class="hint">흐리게는 지나간 단계를 옅게 남길 때 씁니다.</p>' : '') + '</div>';
      if (!one) return out;
      var t = e.t3d || { rx: 0, ry: 0, p: 1600 };
      out += '<div class="pgroup"><h3>3D 기울기</h3><div class="grid3">' + numIn('rx', '앞뒤', t.rx, 5, '도') + numIn('ry', '좌우', t.ry, 5, '도') + numIn('pp', '원근', t.p, 100, 'px') + '</div>' +
        '<p class="hint">0도면 평평합니다. 원근 값이 작을수록 깊이가 강해집니다.</p></div>';
      var c = e.act || { t: '' };
      var ACTS = [['', '아무것도 안 함'], ['next', '다음으로'], ['prev', '이전 장으로'], ['first', '처음 장으로'], ['last', '마지막 장으로'], ['go', '다른 장으로'], ['back', '이동하기 전 장으로 돌아가기'], ['url', '웹 주소 열기'], ['toggle', '다른 요소 보이기·감추기']];
      out += '<div class="pgroup"><h3>발표 때 누르면</h3><select class="input" data-sel="act" aria-label="발표 때 누르면">' +
        ACTS.map(function (o) { return '<option value="' + o[0] + '"' + (c.t === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
      if (c.t === 'go') out += '<label class="lbl">갈 장<select class="input" data-sel="actTo">' + deck.slides.map(function (q, i) {
        return '<option value="' + q.id + '"' + (c.to === q.id ? ' selected' : '') + '>' + (i + 1) + '. ' + esc((Model.slideTitle(q) || '제목 없음').slice(0, 24)) + '</option>'; }).join('') + '</select></label>';
      if (c.t === 'url') out += '<label class="lbl">웹 주소(https://로 시작)<input class="input" data-t="href" inputmode="url" value="' + esc(c.href || '') + '" placeholder="https://"></label>';
      if (c.t === 'toggle') {
        var others = els().filter(function (x) { return x.id !== e.id; });
        out += '<p class="sub-h">보이거나 감출 요소</p>' + (others.length ? others.map(function (x) {
          return '<label class="chk"><input type="checkbox" data-tg="' + x.id + '"' + (c.ids.indexOf(x.id) > -1 ? ' checked' : '') + '> ' + esc(elName(x)) + (x.hide ? ' (처음에 숨김)' : '') + '</label>'; }).join('') : '<p class="hint">이 장에 다른 요소가 없습니다.</p>');
      }
      out += chk('hide', '발표 때 처음에는 숨기기', e.hide) + '</div>';
      return out;
    }
    function common(e) {
      return (alt ? '' : fxPanel(selEls())) + '<div class="pgroup"><h3>효과</h3><label class="lbl">투명도 <input type="range" min="0" max="100" step="5" data-n="op" value="' + Math.round((1 - (e.op == null ? 1 : e.op)) * 100) + '"></label>' +
        chk('shadow', '그림자', e.shadow) + '</div>' +
        '<div class="pgroup"><h3>순서와 편집</h3><div class="row wrap">' +
        '<button class="btn ghost small" data-arr="front">맨 앞으로</button><button class="btn ghost small" data-arr="back">맨 뒤로</button>' +
        '<button class="btn ghost small" data-act="dup">복제</button><button class="btn danger-ghost small" data-act="del">삭제</button></div></div>';
    }
    // 기능 파일의 처리기가 먼저 본다. true를 돌려주면 핵심 처리는 건너뛴다.
    function panelExt(type, ev) {
      var hs = X.on[type];
      for (var i = 0; i < hs.length; i++) if (safe(hs[i], [ev, selEls()])) return true;
      return false;
    }
    panel.addEventListener('click', function (ev) {
      if (panelExt('click', ev)) return;
      var b = ev.target.closest('button'); if (!b) return;
      var list = selEls(), e = list[0];
      if (b.dataset.osel) { setSel([b.dataset.osel]); return; }
      if (b.dataset.om) { var om = b.dataset.om.split('|'); return moveFx(om[0], om[1], +om[2]); }
      if (b.dataset.pick) {
        var k = b.dataset.pick;
        if (k === 'bg') return pickBg(b);
        return colorPop(b, { none: k === 'fill' ? '채우기 없음' : '없음' }, function (v) { setProp(list, function (x) { x[k] = v; if (k === 'stroke' && v !== 'none' && !x.sw) x.sw = 4; }); });
      }
      if (b.dataset.seg) {
        var v = b.dataset.v, sk = b.dataset.seg;
        if (sk === 'theme') return setTheme(v);
        if (sk === 'fit') return setProp(list, function (x) { x.fit = v; });
        if (sk === 'mplay') { var ns0 = maxStep() + 1; setProp(list, function (x) { x.play = v; if (v === 'step') x.pstep = x.pstep || ns0; else delete x.pstep; }); return drawPanel(); }
        if (sk === 'valign') return setProp(list, function (x) { x.s.valign = v; });
      }
      if (b.dataset.align) return align(b.dataset.align);
      if (b.dataset.arr) return arrange(b.dataset.arr);
      switch (b.dataset.act) {
        case 'bgimg': return pickImage('bg');
        case 'trPrev': return previewTr();
        case 'slidePlay': return playSlide();
        case 'trAll':
          push(); var tr = slide().tr ? Model.copy(slide().tr) : undefined;
          deck.slides.forEach(function (q) { q.tr = tr ? Model.copy(tr) : undefined; }); changed(true); h.toast('모든 장의 넘김 효과를 같게 했습니다'); return;
        case 'animPrev': list.forEach(function (x) { var nd = node(x.id); if (nd && x.anim) fx.build(nd, x.anim); }); return;
        case 'bgimg-rm': push(); slide().bgImage = ''; changed(); drawCanvas(); drawPanel(); return;
        case 'dupSlide': return dupSlide();
        case 'delSlide': return delSlide();
        case 'up': return moveSlide(-1);
        case 'down': return moveSlide(1);
        case 'dist-h': return distribute('h');
        case 'dist-v': return distribute('v');
        case 'dup': return duplicate();
        case 'del': return delSel();
        case 'img': return pickImage(e);
        case 'mdfile': return pickMedia(e.kind, e);
        case 'mdurl': return addMediaUrl(e);
        case 'ratio':
          if (e.lock) { h.toast('잠긴 요소입니다. 잠금을 풀고 고쳐 주세요'); return; }
          var im = new Image(); im.onload = function () { setProp([e], function (x) { x.h = round(x.w * im.naturalHeight / im.naturalWidth); }); }; im.src = e.src; return;
      }
    });
    panel.addEventListener('change', function (ev) {
      if (panelExt('change', ev)) return;
      var t = ev.target, list = selEls();
      if (t.dataset.sel === 'tr') {
        push(); var tv = t.value; slide().tr = tv ? { t: tv, d: Model.trDur(tv) } : undefined; changed(); drawCanvas(); drawPanel(); return;
      }
      if (t.dataset.n === 'trd') { var dv = parseFloat(t.value); if (!isFinite(dv) || !slide().tr) return; push(); slide().tr.d = Math.max(0, Math.min(3000, Math.round(dv))); changed(); return; }
      if (!list.length) return;
      if (t.dataset.sel === 'anim') {
        var av = t.value, nextStep = maxStep() + 1;
        setProp(list, function (x) { var by = x.anim && x.anim.by; x.anim = av ? { t: av, step: x.anim ? x.anim.step : nextStep, d: x.anim ? x.anim.d : 300, delay: x.anim ? x.anim.delay : 0 } : undefined; if (!av) delete x.anim; else if (by) x.anim.by = by; });
        drawPanel(); if (av) list.forEach(function (x) { var nd = node(x.id); if (nd) fx.build(nd, x.anim); }); return;
      }
      if (t.dataset.sel === 'emph' || t.dataset.sel === 'exit') {
        var key = t.dataset.sel, ev2 = t.value, ns = maxStep() + 1, dd = 200;
        setProp(list, function (x) { if (!ev2) delete x[key]; else x[key] = { t: ev2, step: x[key] ? x[key].step : ns, d: x[key] ? x[key].d : dd }; });
        drawPanel(); return;
      }
      if (/^(mstep|md|xstep|xd)$/.test(t.dataset.n)) {
        var nv2 = parseFloat(t.value); if (!isFinite(nv2)) return;
        var k2 = t.dataset.n[0] === 'm' ? 'emph' : 'exit', isStep = /step$/.test(t.dataset.n);
        return setProp(list.filter(function (x) { return x[k2]; }), function (x) {
          if (isStep) x[k2].step = Math.max(1, Math.min(50, Math.round(nv2))); else x[k2].d = Math.max(100, Math.min(3000, Math.round(nv2)));
        }, 'panel:' + t.dataset.n);
      }
      if (t.dataset.n === 'pstep') {
        var pv = parseFloat(t.value); if (!isFinite(pv)) return;
        return setProp(list.filter(function (x) { return x.type === 'media'; }), function (x) { x.pstep = Math.max(1, Math.min(50, Math.round(pv))); }, 'panel:pstep');
      }
      if (t.dataset.n === 'astep' || t.dataset.n === 'ad' || t.dataset.n === 'adelay') {
        var nv = parseFloat(t.value); if (!isFinite(nv)) return;
        return setProp(list.filter(function (x) { return x.anim; }), function (x) {
          if (t.dataset.n === 'astep') x.anim.step = Math.max(1, Math.min(50, Math.round(nv)));
          else if (t.dataset.n === 'ad') x.anim.d = Math.max(100, Math.min(3000, Math.round(nv)));
          else x.anim.delay = Math.max(0, Math.min(5000, Math.round(nv)));
        }, 'panel:' + t.dataset.n);
      }
      if (t.dataset.n === 'rx' || t.dataset.n === 'ry' || t.dataset.n === 'pp') {
        var tv3 = parseFloat(t.value); if (!isFinite(tv3)) return;
        setProp(list, function (x) {
          var q = x.t3d || { rx: 0, ry: 0, p: 1600 };
          if (t.dataset.n === 'pp') q.p = Math.max(300, Math.min(6000, Math.round(tv3))); else q[t.dataset.n] = Math.max(-70, Math.min(70, tv3));
          if (q.rx || q.ry) x.t3d = q; else delete x.t3d;
        }, 'panel:' + t.dataset.n);
        return;
      }
      if (t.dataset.sel === 'act') {
        var cv = t.value;
        setProp(list, function (x) {
          if (!cv) delete x.act;
          else if (cv === 'go') x.act = { t: 'go', to: (deck.slides[cur + 1] || deck.slides[0]).id };
          else if (cv === 'url') x.act = { t: 'url', href: '' };
          else if (cv === 'toggle') x.act = { t: 'toggle', ids: [] };
          else x.act = { t: cv };
        });
        drawPanel(); return;
      }
      if (t.dataset.sel === 'actTo') { var to = t.value; return setProp(list, function (x) { if (x.act) x.act.to = to; }); }
      if (t.dataset.t === 'href') {
        var hv = t.value.trim();
        if (hv && !/^https?:\/\/[^\s"'<>]+$/i.test(hv)) { h.toast('http:// 또는 https://로 시작하는 주소를 넣어 주세요'); return; }
        return setProp(list, function (x) { if (x.act) x.act.href = hv; });
      }
      if (t.dataset.tg) {
        var tid = t.dataset.tg, on2 = t.checked;
        setProp(list, function (x) { if (!x.act || x.act.t !== 'toggle') return; x.act.ids = x.act.ids.filter(function (q) { return q !== tid; }); if (on2) x.act.ids.push(tid); });
        // 처음부터 보이는 요소를 고르면 "처음에 숨기기"를 함께 켠다
        var tgt = byId(tid); if (on2 && tgt && !tgt.hide) { tgt.hide = true; redrawEl(tgt); drawPanel(); h.toast('고른 요소는 발표 때 처음에 숨겨집니다'); }
        return;
      }
      if (t.dataset.n) {
        var v = parseFloat(t.value); if (!isFinite(v)) return;
        var k = t.dataset.n;
        return setProp(list, function (x) {
          if (k === 'op') x.op = Math.round((1 - v / 100) * 100) / 100;
          else if (k === 'lh') x.s.lh = Math.max(0.8, Math.min(3, v));
          else if (k === 'ls') x.s.ls = Math.max(-20, Math.min(50, v)) / 100;
          else if (k === 'pad') x.s.pad = Math.max(0, v);
          else if (k === 'sw') x.sw = Math.max(0, v);
          else if (k === 'r') x.r = Math.max(0, v);
          else if (k === 'w' || k === 'h') { x[k] = Math.max(4, v); if (x.type === 'text' && k === 'h') x.auto = false; }
          else x[k] = v;
          if (x.type === 'text' && x.auto && (k === 'lh' || k === 'pad' || k === 'w')) setTimeout(function () { fitHeight(x); }, 0);
        }, 'panel:' + k);
      }
      if (t.dataset.k) { var key = t.dataset.k, on = t.checked; return setProp(list, function (x) { x[key] = on; if (key === 'auto' && on) setTimeout(function () { fitHeight(x); }, 0); }); }
      if (t.dataset.sel === 'ff') { var f = t.value; return setProp(list, function (x) { x.s.ff = f; }); }
      if (t.dataset.t === 'alt') { var a = t.value; return setProp(list, function (x) { x.alt = a; }); }
    });
    panel.addEventListener('input', function (ev) {
      if (panelExt('input', ev)) return;
      // 투명도 막대는 끄는 동안 바로 보이게
      var t = ev.target; if (t.dataset.n !== 'op') return;
      selEls().forEach(function (x) { var n = node(x.id); if (n) n.style.opacity = 1 - t.value / 100; });
    });

    /* ---------- 슬라이드 목록 ---------- */
    thumbs.addEventListener('click', function (e) { var b = e.target.closest('.thumb'); if (b) selectSlide(+b.dataset.i); });
    thumbs.addEventListener('contextmenu', function (e) {
      var b = e.target.closest('.thumb'); if (!b) return;
      e.preventDefault(); selectSlide(+b.dataset.i); slideMenu(b);
    });
    thumbs.addEventListener('dragstart', function (e) {
      var it = e.target.closest('.thumb-item'); if (!it) return;
      dragFrom = +it.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom));
    });
    thumbs.addEventListener('dragover', function (e) {
      if (dragFrom === null) return;
      var it = e.target.closest('.thumb-item'); if (!it) return;
      e.preventDefault();
      $$('.thumb-item', thumbs).forEach(function (x) { x.classList.remove('drop-before', 'drop-after'); });
      var r = it.getBoundingClientRect(), horiz = getComputedStyle(thumbs).flexDirection === 'row';
      it.classList.add((horiz ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2) ? 'drop-after' : 'drop-before');
    });
    thumbs.addEventListener('drop', function (e) {
      var it = e.target.closest('.thumb-item'); if (dragFrom === null || !it) return;
      e.preventDefault();
      var to = +it.dataset.i + (it.classList.contains('drop-after') ? 1 : 0);
      push();
      var s = deck.slides.splice(dragFrom, 1)[0]; if (to > dragFrom) to--;
      deck.slides.splice(to, 0, s); cur = to; dragFrom = null; sel = []; changed(true); redrawAll();
    });
    thumbs.addEventListener('dragend', function () { dragFrom = null; $$('.thumb-item', thumbs).forEach(function (x) { x.classList.remove('drop-before', 'drop-after'); }); });
    thumbs.addEventListener('keydown', function (e) {
      if (!e.target.closest('.thumb')) return;
      var go = function (i) { selectSlide(i); var b = $('.thumb[data-i="' + cur + '"]', thumbs); if (b) b.focus(); };
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSlide(); }
    });

    /* ---------- 그 밖의 단추 ---------- */
    $('#notes').addEventListener('focus', function () { push('notes'); });
    $('#notes').addEventListener('input', function () { slide().notes = this.value; changed(true); });
    $('#undo').onclick = undo; $('#redo').onclick = redo;
    $('#dtitle').addEventListener('input', function () { deck.title = this.value.trim() || '제목 없는 발표'; document.title = deck.title + ' 편집 · 발표 도구'; changed(true); });
    $('#dtitle').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });
    $('#play').onclick = function () { startShow(cur); };
    $('#exp').onclick = function () {
      if (editingId) endEdit(); save.flush();
      var ex = [];
      X.exp.forEach(function (f) { ex = ex.concat(safe(f, [], []) || []); });
      h.menu(this, [
        { label: 'HTML 파일로 내보내기', run: function () { h.exportHTML(deck); } },
        { label: 'PDF로 저장(인쇄)', run: function () { h.printDeck(deck); } },
        { label: '백업 파일(.json)로 내보내기', run: function () { h.exportJSON([deck], h.safeName(deck.title) + '.json'); } }
      ].concat(ex.length ? ['-'].concat(ex) : []).concat(h.GH.ready() ? ['-', { label: 'GitHub에 지금 저장', run: function () { pending = true; h.toast('GitHub에 올리는 중'); upload(false).then(function () { if (!pending) h.toast('GitHub에 저장했습니다'); }); } }] : []));
    };

    /* ---------- 단축키 ---------- */
    function onKey(e) {
      var mod = e.ctrlKey || e.metaKey, k = e.key;
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (X.keys.length) {
        var kst = { editing: !!editingId, busy: !!busyInput(e.target) };
        for (var ki = 0; ki < X.keys.length; ki++) if (safe(X.keys[ki], [e, kst])) return;
      }
      if (mod && k.toLowerCase() === 's') { e.preventDefault(); if (editingId) readEdit(); save.flush(); h.toast('저장했습니다'); return; }
      if (editingId) return;                        // 글 고치는 중에는 브라우저 기본 동작
      if (busyInput(e.target)) return;
      if (mod && !e.shiftKey && k.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
      if (mod && (k.toLowerCase() === 'y' || (e.shiftKey && k.toLowerCase() === 'z'))) { e.preventDefault(); return redo(); }
      if (mod && k.toLowerCase() === 'a') { e.preventDefault(); return setSel(els().map(function (x) { return x.id; })); }
      if (mod && k.toLowerCase() === 'd') { e.preventDefault(); return duplicate(); }
      if (mod && k.toLowerCase() === 'm') { e.preventDefault(); return addSlide('content'); }
      if (mod && k.toLowerCase() === 'b') { e.preventDefault(); return textCmd('bold'); }
      if (mod && k.toLowerCase() === 'i') { e.preventDefault(); return textCmd('italic'); }
      if (mod && k.toLowerCase() === 'u') { e.preventDefault(); return textCmd('underline'); }
      if (mod && (k === ']' || k === '}')) { e.preventDefault(); return arrange(e.shiftKey ? 'front' : 'forward'); }
      if (mod && (k === '[' || k === '{')) { e.preventDefault(); return arrange(e.shiftKey ? 'back' : 'backward'); }
      if (k === 'F5' || (mod && k === 'Enter')) { e.preventDefault(); save.flush(); return h.goPresent(deck.id, cur); }
      if (k === 'PageDown') { e.preventDefault(); return selectSlide(cur + 1); }
      if (k === 'PageUp') { e.preventDefault(); return selectSlide(cur - 1); }
      if (e.target.closest && e.target.closest('.thumbs, .panel, .ribbon, .bar, .menu, .pop')) return;
      if (!sel.length) return;
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); return delSel(); }
      if (k === 'Escape') { e.preventDefault(); return setSel([]); }
      if ((k === 'Enter' || k === 'F2') && sel.length === 1 && hasText(byId(sel[0]))) { e.preventDefault(); return beginEdit(sel[0]); }
      var step = e.shiftKey ? 10 : 1, dx = k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, dy = k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0;
      if (dx || dy) {
        e.preventDefault();
        var mv = selEls().filter(function (x) { return !x.lock; }); if (!mv.length) return;
        push('nudge');
        mv.forEach(function (x) { x.x = round(x.x + dx); x.y = round(x.y + dy); var n = node(x.id); if (n) { n.style.left = x.x + 'px'; n.style.top = x.y + 'px'; } });
        changed(); drawOverlay(); drawPanel();
      }
    }
    document.addEventListener('keydown', onKey);
    function onHide(event) {
      if (editingId) readEdit();
      if (saveEl.classList.contains('dirty')) save.flush();
      if (document.visibilityState === 'hidden' || event.type === 'pagehide') { autoUp.cancel(); upload(true); }
    }
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);

    h.setTeardown(function () {
      if (editingId) endEdit();
      closePop();
      X.hooks.teardown.forEach(function (f) { safe(f, []); });
      if (saveEl.classList.contains('dirty')) save.flush();
      refreshThumb.cancel(); autoUp.cancel();
      if (!deck.gh || deck.updatedAt > deck.gh.at) pending = true;
      upload(false);
      ['keydown', onKey, 'copy', onCopy, 'cut', onCut, 'paste', onPaste, 'visibilitychange', onHide, 'selectionchange', onSelChange].forEach(function (x, i, a) {
        if (i % 2 === 0) document.removeEventListener(x, a[i + 1]);
      });
      window.removeEventListener('pagehide', onHide);
    });

    /* ---------- 기능 파일에 내놓는 길(Editor.use) ---------- */
    function need(ok, what) { if (!ok) throw new Error(what); }
    // 서식 칸 묶음 등록은 panel 요소에 add·on을 붙여서 한다(api.panel이 요소이자 등록 창구)
    panel.add = function (fn, order) {
      need(typeof fn === 'function', 'api.panel.add: 함수가 필요합니다');
      X.panels.push({ fn: fn, order: +order || 0, n: X.panels.length });
      X.panels.sort(function (a, b) { return a.order - b.order || a.n - b.n; });
    };
    panel.themeBox = function (fn) { need(typeof fn === 'function', 'api.panel.themeBox: 함수가 필요합니다'); X.themeBox = fn; };   // 「발표 전체 색」 묶음 안쪽을 바꾼다
    panel.on = function (type, fn) {
      need(X.on[type] && typeof fn === 'function', 'api.panel.on: click, change, input 중 하나여야 합니다');
      X.on[type].push(fn);
    };
    var api = {
      deck: deck, h: h, canvas: canvas, panel: panel, rb: rb, thumbs: thumbs, $: $, $$: $$, esc: esc,
      setAlt: function (o) { alt = o || null; }, inAlt: function () { return !!alt },
      cur: function () { return cur; }, setCur: selectSlide, slide: slide, els: els, byId: byId,
      sel: function () { return sel.slice(); }, setSel: setSel, selEls: selEls, node: node, editingId: function () { return editingId; },
      beginEdit: beginEdit, endEdit: endEdit, push: push, changed: changed, undo: undo, redo: redo,
      redrawEl: redrawEl, redrawAll: redrawAll, drawCanvas: drawCanvas, drawPanel: drawPanel, drawOverlay: drawOverlay,
      drawThumbs: drawThumbs, drawThumb: drawThumb, syncToolbar: syncToolbar,
      insert: insert, setProp: setProp, delSel: delSel, copySel: copySel, pasteClip: pasteClip, clipText: function () { return clip ? clip.text : null; }, duplicate: duplicate,
      arrange: arrange, align: align, distribute: distribute, bbox: bbox,
      pop: pop, closePop: closePop, colorPop: colorPop, themeColor: themeColor,
      toSlide: toSlide, G: G, round: round, rotPt: rotPt, track: track, snap: snap, isLine: isLine, hasText: hasText, textCmd: textCmd,
      addSlide: addSlide, dupSlide: dupSlide, delSlide: delSlide, moveSlide: moveSlide, pickImage: pickImage, addImageFile: addImageFile,
      placeFree: placeFree, fitHeight: fitHeight, elName: elName, maxStep: maxStep,
      ui: { sw: sw, numIn: numIn, chk: chk, seg: seg },
      icon: I, addIcon: function (name, inner) { ICONS[name] = inner; },
      ribbon: {
        // tab: home | insert | design | show | view. html은 <div class="rg">…</div> 묶음(단추는 data-c="이름")
        add: function (tab, html, handlers, sync) {
          var pn = $('.ribbon[data-panel="' + tab + '"]', rb);
          need(pn, 'api.ribbon.add: 탭 이름이 올바르지 않습니다: ' + tab);
          var t = document.createElement('template'); t.innerHTML = html;
          Array.prototype.forEach.call(t.content.children, function (n) { n.setAttribute('data-ext', '1'); });
          pn.appendChild(t.content);
          Object.keys(handlers || {}).forEach(function (k) { X.cmds[k] = handlers[k]; });
          if (typeof sync === 'function') { X.syncs.push(sync); safe(sync, []); }
        },
        show: showTab
      },
      ctx: { add: function (fn) { need(typeof fn === 'function', 'api.ctx.add: 함수가 필요합니다'); X.ctx.push(fn); } },
      keys: { add: function (fn) { need(typeof fn === 'function', 'api.keys.add: 함수가 필요합니다'); X.keys.push(fn); } },
      arrangeMenu: { add: function (fn) { need(typeof fn === 'function', 'api.arrangeMenu.add: 함수가 필요합니다'); XA.arr.push(fn); } },
      exportMenu: { add: function (fn) { need(typeof fn === 'function', 'api.exportMenu.add: 함수가 필요합니다'); X.exp.push(fn); } },
      hook: function (name, fn) {
        need(X.hooks[name] && typeof fn === 'function', 'api.hook: 알 수 없는 이름입니다: ' + name);
        X.hooks[name].push(fn);
      }
    };
    uses.forEach(function (fn) { safe(fn, [api]); });

    histUI();
    redrawAll();
    if (ctx.converted) h.toast('이전 형식의 발표를 새 편집기 형식으로 바꿨습니다');
  }

  // 기능 파일이 편집 화면에 붙는 자리. fn(api)는 편집 화면이 열릴 때마다 불린다.
  function use(fn) { if (typeof fn !== 'function') throw new Error('Editor.use: 함수가 필요합니다'); uses.push(fn); }

  return { open: open, use: use };
})();
