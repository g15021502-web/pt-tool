/* 슬라이드 관리·보기: 숨기기, 여러 장 고르기·복사·붙여넣기, 여러 슬라이드 보기, 화면 확대·축소, 상태 줄 */
(function () {
  'use strict';

  // 발표 때 건너뛸 장(발표 묶음이 읽는다)
  Model.defField('slide', 'hidden', function (v) { return v === true ? true : undefined; });

  var CLIP_KEY = 'pt-slide-clip';
  var memClip = null;
  var Z_MIN = 50, Z_MAX = 400;

  Editor.use(function (api) {
    var deck = api.deck, h = api.h, $ = api.$, $$ = api.$$, esc = api.esc;
    var thumbs = api.thumbs, canvas = api.canvas;
    var editor2 = thumbs.parentNode, work = canvas.parentNode;
    var msel = [];            // 여러 장 고르기: 고른 장의 id(둘 이상일 때만 뜻이 있다)
    var anchorId = null;      // Shift+누름 범위의 시작 장
    var sorting = false, spaceDown = false;
    var sorter = null;
    var offs = [];            // 화면을 떠날 때 뗄 것들

    function listen(t, ev, fn, opt) { t.addEventListener(ev, fn, opt); offs.push(function () { t.removeEventListener(ev, fn, opt); }); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function idxOf(id) { for (var i = 0; i < deck.slides.length; i++) if (deck.slides[i].id === id) return i; return -1; }
    function curId() { return deck.slides[api.cur()].id; }

    /* ---------- 고른 장들 ---------- */
    function cleanPick() {
      msel = msel.filter(function (id) { return idxOf(id) > -1; });
      if (msel.length < 2) msel = [];
    }
    function targets() {          // 지금 일을 받을 장 번호(작은 순)
      cleanPick();
      if (msel.length) return msel.map(idxOf).sort(function (a, b) { return a - b; });
      return [api.cur()];
    }
    function setPick(ids) { msel = ids.length > 1 ? ids : []; }

    /* ---------- 표시 ---------- */
    function label(i) {
      var s = deck.slides[i], t = Model.slideTitle(s);
      return (i + 1) + '번 슬라이드' + (t ? ': ' + t : '') + (s.hidden ? ' (숨긴 장)' : '') + (msel.indexOf(s.id) > -1 ? ' (고른 장)' : '');
    }
    function decorate() {
      cleanPick();
      var cur = api.cur();
      $$('.thumb-item', thumbs).forEach(function (it) {
        var i = +it.dataset.i, s = deck.slides[i]; if (!s) return;
        it.classList.toggle('pick', msel.indexOf(s.id) > -1 && i !== cur);
        it.classList.toggle('hid', s.hidden === true);
        var b = $('.thumb', it); if (b) b.setAttribute('aria-label', label(i));
      });
      if (sorting) $$('.sort-item', sorter).forEach(function (it) {
        var i = +it.dataset.i, s = deck.slides[i]; if (!s) return;
        var pk = msel.indexOf(s.id) > -1;
        it.classList.toggle('on', i === cur);
        it.classList.toggle('pick', pk && i !== cur);
        it.classList.toggle('hid', s.hidden === true);
        it.setAttribute('aria-selected', i === cur || pk ? 'true' : 'false');
        it.tabIndex = i === cur ? 0 : -1;
      });
      updateStatus();
    }
    var mo = new MutationObserver(function () { decorate(); if (sorting) renderSorter(); });
    mo.observe(thumbs, { childList: true });
    offs.push(function () { mo.disconnect(); });

    /* ---------- 장 만들고 지우고 옮기기 ---------- */
    function commit(newCur) {
      api.setCur(newCur); api.drawThumbs(); api.changed(true); decorate();
    }
    function keepFocus(fn) {
      var inT = thumbs.contains(document.activeElement), inS = sorting && sorter.contains(document.activeElement);
      fn();
      if (inT) { var b = $('.thumb[data-i="' + api.cur() + '"]', thumbs); if (b) b.focus(); }
      if (inS) focusSortItem(api.cur());
    }
    function renew(list) {           // 새 id를 주고, 같이 복사한 장·요소끼리의 연결도 새 id로
      var smap = Object.create(null);
      list.forEach(function (s) {
        var nid = Model.uid(); smap[s.id] = nid; s.id = nid;
        var m = Object.create(null), gm = Object.create(null);
        (s.els || []).forEach(function (e) { var n = Model.uid(); m[e.id] = n; e.id = n; });
        (s.els || []).forEach(function (e) {
          if (e.act && e.act.t === 'toggle') e.act.ids = e.act.ids.map(function (x) { return m[x] || x; });
          if (e.gid) e.gid = gm[e.gid] || (gm[e.gid] = Model.uid());
        });
      });
      // 함께 복사된 장은 새 id로, 그 밖의 장은 이 발표에 있으면 그대로, 없으면(다른 발표에 붙여넣음) 연결을 지운다
      list.forEach(function (s) {
        (s.els || []).forEach(function (e) {
          if (!e.act || e.act.t !== 'go') return;
          if (smap[e.act.to]) e.act.to = smap[e.act.to];
          else if (idxOf(e.act.to) < 0) delete e.act;
        });
      });
      return list;
    }
    function delSlides() {
      var T = targets();
      if (T.length >= deck.slides.length) { h.toast('슬라이드가 하나는 남아 있어야 합니다'); return false; }
      api.push();
      for (var k = T.length - 1; k >= 0; k--) deck.slides.splice(T[k], 1);
      msel = [];
      commit(clamp(T[0], 0, deck.slides.length - 1));
      h.toast(T.length > 1 ? '슬라이드 ' + T.length + '장을 지웠습니다' : '슬라이드를 지웠습니다', { label: '되돌리기', run: api.undo });
      return true;
    }
    function dupSlides() {
      var T = targets();
      api.push();
      var copies = renew(T.map(function (i) { return Model.copy(deck.slides[i]); }));
      var at = T[T.length - 1] + 1;
      Array.prototype.splice.apply(deck.slides, [at, 0].concat(copies));
      setPick(copies.map(function (s) { return s.id; }));
      commit(at);
    }
    function toggleHide() {
      var T = targets();
      var all = T.every(function (i) { return deck.slides[i].hidden === true; });
      api.push();
      T.forEach(function (i) { if (all) delete deck.slides[i].hidden; else deck.slides[i].hidden = true; });
      api.changed(true); decorate(); api.drawPanel();
      h.toast(all ? '숨기기를 풀었습니다' : (T.length > 1 ? T.length + '장을 숨겼습니다' : '이 장을 숨겼습니다. 발표 때 건너뜁니다'));
    }
    // idxs의 장들을 to 자리(원래 목록 기준 0~길이)로 옮긴다
    function moveSlides(idxs, to) {
      idxs = idxs.slice().sort(function (a, b) { return a - b; });
      var ins = to - idxs.filter(function (i) { return i < to; }).length;
      var rest = deck.slides.filter(function (s, i) { return idxs.indexOf(i) < 0; });
      var moved = idxs.map(function (i) { return deck.slides[i]; });
      var out = rest.slice(0, ins).concat(moved, rest.slice(ins));
      if (out.every(function (s, i) { return s === deck.slides[i]; })) return false;
      api.push();
      deck.slides = out;
      setPick(moved.map(function (s) { return s.id; }));
      commit(ins);
      return true;
    }
    function shiftBlock(d) {
      var T = targets(), n = deck.slides.length;
      if (d < 0) { if (T[0] > 0) moveSlides(T, T[0] - 1); }
      else if (T[T.length - 1] < n - 1) moveSlides(T, T[T.length - 1] + 2);
    }
    function toEdge(front) { moveSlides(targets(), front ? 0 : deck.slides.length); }

    /* ---------- 복사·잘라내기·붙여넣기 ---------- */
    function copySlides(quiet) {
      var T = targets();
      var data = { pt: 1, slides: T.map(function (i) { return Model.copy(deck.slides[i]); }) };
      memClip = data;
      var ok = true;
      try {
        var txt = JSON.stringify(data);
        if (txt.length > 4500000) throw new Error('큼');
        localStorage.setItem(CLIP_KEY, txt);
      } catch (x) { ok = false; try { localStorage.removeItem(CLIP_KEY); } catch (y) { /* 무시 */ } }
      if (!quiet) h.toast(ok ? '슬라이드 ' + T.length + '장을 복사했습니다' : '그림이 커서 다른 발표에는 붙여넣을 수 없습니다. 이 창에서는 붙여넣을 수 있습니다');
      return T;
    }
    function readClip() {
      var data = null;
      try { var t = localStorage.getItem(CLIP_KEY); if (t) data = JSON.parse(t); } catch (x) { data = null; }
      if (!data) data = memClip;
      if (!data || data.pt !== 1 || !Array.isArray(data.slides) || !data.slides.length) return null;
      return data.slides.slice(0, 300);
    }
    function hasClip() { return !!readClip(); }
    function cutSlides() {
      if (targets().length >= deck.slides.length) { copySlides(true); h.toast('슬라이드가 하나는 남아 있어야 해서 잘라내지 않고 복사만 했습니다'); return; }
      copySlides(true); delSlides();
    }
    function pasteSlides() {
      var src = readClip(); if (!src) { h.toast('붙여넣을 슬라이드가 없습니다'); return false; }
      var list = renew(src.map(function (s) { return Model.cleanSlide(Model.copy(s)); }));
      api.push();
      var at = api.cur() + 1;
      Array.prototype.splice.apply(deck.slides, [at, 0].concat(list));
      setPick(list.map(function (s) { return s.id; }));
      commit(at);
      h.toast('슬라이드 ' + list.length + '장을 붙여넣었습니다');
      return true;
    }
    // 요소를 복사하면 슬라이드 복사본은 비운다(붙여넣기 때 옛 복사본이 끼어들지 않게)
    function dropSlideClip() { memClip = null; try { localStorage.removeItem(CLIP_KEY); } catch (x) { /* 무시 */ } }
    // 여러 슬라이드 보기에서는 화면에 보이지 않는 장에 글·그림이 붙지 않게 막는다
    listen(document, 'paste', function (ev) {
      if (!sorting || (ev.target && ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable="true"], dialog'))) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      h.toast('여러 슬라이드 보기에서는 글·그림을 붙여넣을 수 없습니다. 슬라이드 한 장을 열고 붙여넣어 주세요');
    }, true);
    listen(document, 'copy', dropSlideClip);
    listen(document, 'cut', dropSlideClip);

    /* ---------- 장 고르기(Ctrl·Shift) ---------- */
    function pick(i, e) {
      var mod = e.ctrlKey || e.metaKey, cur = api.cur(), id = deck.slides[i].id;
      if (e.shiftKey) {
        var a = idxOf(anchorId); if (a < 0) a = cur;
        var lo = Math.min(a, i), hi = Math.max(a, i), ids = [];
        for (var k = lo; k <= hi; k++) ids.push(deck.slides[k].id);
        setPick(ids);
        if (i !== cur) api.setCur(i);
      } else if (mod) {
        var base = msel.length ? msel.slice() : [curId()];
        var at = base.indexOf(id);
        if (at > -1) {
          base.splice(at, 1); setPick(base);
          if (i === cur && base.length) api.setCur(idxOf(base[base.length - 1]));
        } else {
          base.push(id); setPick(base); anchorId = id;
          api.setCur(i);
        }
      }
      decorate(); api.drawPanel();
    }
    function plainSelect(i) { msel = []; anchorId = deck.slides[i].id; }
    function extend(d) {      // Shift+화살표로 범위 넓히기
      var n = deck.slides.length, to = clamp(api.cur() + d, 0, n - 1);
      var a = idxOf(anchorId); if (a < 0) { a = api.cur(); anchorId = deck.slides[a].id; }
      var lo = Math.min(a, to), hi = Math.max(a, to), ids = [];
      for (var k = lo; k <= hi; k++) ids.push(deck.slides[k].id);
      setPick(ids); api.setCur(to); decorate(); api.drawPanel();
    }

    /* ---------- 메뉴 ---------- */
    function layoutMenu(anchor) {
      h.menu(anchor, Model.LAYOUTS.map(function (l) { return { label: l.name, run: function () { msel = []; api.addSlide(l.id); } }; }));
    }
    function slideMenu(anchor) {
      var T = targets(), n = T.length, hid = T.every(function (i) { return deck.slides[i].hidden === true; });
      var items = [
        { label: '여기에 새 슬라이드', run: function () { layoutMenu(anchor); } },
        { label: n > 1 ? n + '장 복제' : '복제', run: dupSlides },
        { label: hid ? '숨기기 풀기' : (n > 1 ? n + '장 숨기기' : '이 장 숨기기'), run: toggleHide }, '-',
        { label: '맨 앞으로', run: function () { toEdge(true); } },
        { label: '맨 뒤로', run: function () { toEdge(false); } }, '-',
        { label: '복사', run: function () { copySlides(); } },
        { label: '잘라내기', run: cutSlides }
      ];
      if (hasClip()) items.push({ label: '붙여넣기', run: pasteSlides });
      items.push('-', { label: n > 1 ? n + '장 삭제' : '삭제', danger: true, run: delSlides });
      h.menu(anchor, items);
    }

    /* ---------- 슬라이드 목록 처리(핵심 처리기보다 먼저 받는다) ---------- */
    function tIndex(t) { var b = t.closest && t.closest('.thumb'); return b ? +b.dataset.i : -1; }
    function focusThumb(i) { api.setCur(i); var b = $('.thumb[data-i="' + api.cur() + '"]', thumbs); if (b) b.focus(); decorate(); }
    var tdrag = null;
    listen(thumbs, 'click', function (e) {
      var i = tIndex(e.target); if (i < 0) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        e.stopPropagation(); e.preventDefault(); pick(i, e);
        var b = $('.thumb[data-i="' + api.cur() + '"]', thumbs); if (b) b.focus();
      } else plainSelect(i);
    }, true);
    listen(thumbs, 'contextmenu', function (e) {
      var i = tIndex(e.target); if (i < 0) return;
      e.stopPropagation(); e.preventDefault();
      cleanPick();
      if (msel.indexOf(deck.slides[i].id) < 0) plainSelect(i);
      if (i !== api.cur()) api.setCur(i);
      decorate();
      slideMenu(e.target.closest('.thumb'));
    }, true);
    listen(thumbs, 'keydown', function (e) {
      if (!e.target.closest('.thumb')) return;
      var mod = e.ctrlKey || e.metaKey, k = e.key, lk = k.toLowerCase(), n = deck.slides.length;
      var arrow = k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight';
      function eat() { e.preventDefault(); e.stopPropagation(); }
      if (mod && !e.shiftKey && !e.altKey && lk === 'c') { eat(); copySlides(); return; }
      if (mod && !e.shiftKey && !e.altKey && lk === 'x') { eat(); keepFocus(cutSlides); return; }
      if (mod && !e.shiftKey && !e.altKey && lk === 'v' && hasClip()) { eat(); keepFocus(pasteSlides); return; }
      if (mod && !e.shiftKey && !e.altKey && lk === 'd') { eat(); keepFocus(dupSlides); return; }
      if (mod && !e.shiftKey && lk === 'a') { eat(); setPick(deck.slides.map(function (s) { return s.id; })); decorate(); return; }
      if (mod && e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) { eat(); keepFocus(function () { shiftBlock(k === 'ArrowUp' ? -1 : 1); }); return; }
      if (!mod && e.shiftKey && arrow) {
        eat(); extend(k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1);
        var b = $('.thumb[data-i="' + api.cur() + '"]', thumbs); if (b) b.focus(); return;
      }
      if (!mod && k === 'Home') { eat(); plainSelect(0); focusThumb(0); return; }
      if (!mod && k === 'End') { eat(); plainSelect(n - 1); focusThumb(n - 1); return; }
      if (!mod && (k === 'Delete' || k === 'Backspace')) { eat(); keepFocus(delSlides); return; }
      if (!mod && arrow) plainSelect(clamp(api.cur() + (k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1), 0, n - 1)); // 옮기는 일은 핵심 처리기가 이어서 한다
    }, true);
    // 끌어 옮기기: 여러 장을 고른 상태에서 그중 하나를 끌면 한꺼번에 옮긴다(한 장은 핵심 처리기가 한다)
    function clearDropMarks(root) { $$('.drop-before, .drop-after', root).forEach(function (x) { x.classList.remove('drop-before', 'drop-after'); }); }
    listen(thumbs, 'dragstart', function (e) {
      var it = e.target.closest && e.target.closest('.thumb-item'); if (!it) return;
      cleanPick();
      var s = deck.slides[+it.dataset.i];
      if (msel.length && s && msel.indexOf(s.id) > -1) {
        e.stopPropagation(); tdrag = targets();
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'slides');
      } else { tdrag = null; if (msel.length) { msel = []; decorate(); } }
    }, true);
    listen(thumbs, 'dragover', function (e) {
      if (!tdrag) return;
      e.stopPropagation();
      var it = e.target.closest('.thumb-item'); if (!it) return;
      e.preventDefault(); clearDropMarks(thumbs);
      var r = it.getBoundingClientRect(), horiz = getComputedStyle(thumbs).flexDirection === 'row';
      it.classList.add((horiz ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2) ? 'drop-after' : 'drop-before');
    }, true);
    listen(thumbs, 'drop', function (e) {
      if (!tdrag) return;
      e.stopPropagation(); e.preventDefault();
      var it = e.target.closest('.thumb-item'), d = tdrag; tdrag = null;
      var to = it ? +it.dataset.i + (it.classList.contains('drop-after') ? 1 : 0) : -1;
      clearDropMarks(thumbs);
      if (to >= 0) moveSlides(d, to);
    }, true);
    listen(thumbs, 'dragend', function () { tdrag = null; clearDropMarks(thumbs); }, true);

    /* ---------- 여러 슬라이드 보기 ---------- */
    sorter = document.createElement('div');
    sorter.className = 'sorter'; sorter.id = 'sorter'; sorter.hidden = true;
    sorter.setAttribute('role', 'listbox'); sorter.setAttribute('aria-multiselectable', 'true'); sorter.setAttribute('aria-label', '여러 슬라이드');
    editor2.appendChild(sorter);
    function renderSorter() {
      var focusIn = !document.activeElement || document.activeElement === document.body || sorter.contains(document.activeElement);
      var cur = api.cur();
      sorter.innerHTML = deck.slides.map(function (s, i) {
        return '<div class="sort-item" role="option" data-i="' + i + '" draggable="true" tabindex="' + (i === cur ? 0 : -1) + '" aria-label="' + esc(label(i)) + '">' +
          '<div class="sort-thumb fit">' + Render.slideHTML(s, deck.theme, { deck: deck, index: i }) + '</div><span class="sort-n">' + (i + 1) + '</span></div>';
      }).join('');
      $$('.sort-thumb', sorter).forEach(Render.fit);
      decorate();
      if (focusIn) focusSortItem(cur);
    }
    function focusSortItem(i) { var el = $('.sort-item[data-i="' + i + '"]', sorter); if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); } }
    function syncSorterBtn() { var b = $('[data-c="slides-sorter"]', api.rb); if (b) b.setAttribute('aria-pressed', sorting ? 'true' : 'false'); }
    function openSorter() {
      if (sorting) return;
      if (api.editingId()) api.endEdit();
      api.setSel([]);
      sorting = true; editor2.classList.add('sorting'); sorter.hidden = false;
      renderSorter(); syncSorterBtn();
    }
    function closeSorter(toIndex) {
      if (!sorting) return;
      sorting = false; editor2.classList.remove('sorting'); sorter.hidden = true; sorter.innerHTML = '';
      if (toIndex != null) { plainSelect(toIndex); api.setCur(toIndex); }
      decorate(); syncSorterBtn();
      if (toIndex == null) { var b = $('.thumb[data-i="' + api.cur() + '"]', thumbs); if (b) b.focus(); }
    }
    function toggleSorter() { if (sorting) closeSorter(); else openSorter(); }
    function sIndex(t) { var it = t.closest && t.closest('.sort-item'); return it ? +it.dataset.i : -1; }
    function perRow() {
      var items = $$('.sort-item', sorter); if (!items.length) return 1;
      var top = items[0].offsetTop, c = 0;
      for (var i = 0; i < items.length; i++) { if (items[i].offsetTop !== top) break; c++; }
      return Math.max(1, c);
    }
    listen(sorter, 'click', function (e) {
      var i = sIndex(e.target); if (i < 0) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) pick(i, e);
      else { plainSelect(i); api.setCur(i); decorate(); api.drawPanel(); }
      focusSortItem(api.cur());
    });
    listen(sorter, 'dblclick', function (e) { var i = sIndex(e.target); if (i >= 0) closeSorter(i); });
    listen(sorter, 'contextmenu', function (e) {
      var i = sIndex(e.target); if (i < 0) return;
      e.preventDefault(); cleanPick();
      if (msel.indexOf(deck.slides[i].id) < 0) plainSelect(i);
      if (i !== api.cur()) api.setCur(i);
      decorate(); slideMenu(e.target.closest('.sort-item'));
    });
    listen(sorter, 'keydown', function (e) {
      var i = sIndex(e.target); if (i < 0) return;
      var mod = e.ctrlKey || e.metaKey, k = e.key, lk = k.toLowerCase(), n = deck.slides.length, cols = perRow();
      function eat() { e.preventDefault(); }
      function go(d) {
        if (e.shiftKey) extend(clamp(api.cur() + d, 0, n - 1) - api.cur());
        else { var to = clamp(api.cur() + d, 0, n - 1); plainSelect(to); api.setCur(to); decorate(); api.drawPanel(); }
        focusSortItem(api.cur());
      }
      if (k === 'Enter') { eat(); closeSorter(api.cur()); return; }
      if (k === 'Escape') { eat(); closeSorter(); return; }
      if (k === 'ArrowRight') { eat(); return go(1); }
      if (k === 'ArrowLeft') { eat(); return go(-1); }
      if (k === 'ArrowDown') { eat(); return go(cols); }
      if (k === 'ArrowUp') { eat(); return go(-cols); }
      if (k === 'Home') { eat(); return go(-n); }
      if (k === 'End') { eat(); return go(n); }
      if (k === 'Delete' || k === 'Backspace') { eat(); keepFocus(delSlides); return; }
      if (mod && lk === 'a') { eat(); setPick(deck.slides.map(function (s) { return s.id; })); decorate(); return; }
      if (mod && lk === 'c') { eat(); copySlides(); return; }
      if (mod && lk === 'x') { eat(); keepFocus(cutSlides); return; }
      if (mod && lk === 'v' && hasClip()) { eat(); keepFocus(pasteSlides); return; }
      if (mod && lk === 'd') { eat(); keepFocus(dupSlides); return; }
    });
    var sdrag = null;
    listen(sorter, 'dragstart', function (e) {
      var i = sIndex(e.target); if (i < 0) return;
      cleanPick();
      if (!(msel.length && msel.indexOf(deck.slides[i].id) > -1)) { plainSelect(i); if (i !== api.cur()) api.setCur(i); decorate(); }
      sdrag = targets();
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'slides');
    });
    listen(sorter, 'dragover', function (e) {
      if (!sdrag) return;
      e.preventDefault(); clearDropMarks(sorter);
      var it = e.target.closest('.sort-item');
      if (!it) { var last = $('.sort-item:last-child', sorter); if (last && e.target === sorter) last.classList.add('drop-after'); return; }
      var r = it.getBoundingClientRect();
      it.classList.add(e.clientX > r.left + r.width / 2 ? 'drop-after' : 'drop-before');
    });
    listen(sorter, 'drop', function (e) {
      if (!sdrag) return;
      e.preventDefault();
      var it = e.target.closest('.sort-item'), d = sdrag; sdrag = null;
      var to = it ? +it.dataset.i + (it.classList.contains('drop-after') ? 1 : 0) : deck.slides.length;
      clearDropMarks(sorter);
      keepFocus(function () { moveSlides(d, to); });
    });
    listen(sorter, 'dragend', function () { sdrag = null; clearDropMarks(sorter); });

    /* ---------- 화면 확대·축소 ---------- */
    var wrap = document.createElement('div');
    wrap.className = 'zoomwrap'; wrap.id = 'zoomwrap';
    work.insertBefore(wrap, canvas); wrap.appendChild(canvas);
    var zoomed = false;
    function percent() { return Math.round(api.G().s * 100); }
    function setZoom(z, cx, cy) {            // z: 배율(1 = 100%), 없으면 창에 맞춤
      if (cx == null) { var r0 = wrap.getBoundingClientRect(); cx = r0.left + wrap.clientWidth / 2; cy = r0.top + wrap.clientHeight / 2; }
      var p = api.toSlide(cx, cy);
      if (z) {
        z = clamp(Math.round(z * 100) / 100, Z_MIN / 100, Z_MAX / 100);
        canvas.style.width = (1920 * z) + 'px'; canvas.style.height = (1080 * z) + 'px';
        canvas.classList.add('zoomed'); zoomed = true;
      } else {
        canvas.style.width = ''; canvas.style.height = ''; canvas.classList.remove('zoomed'); zoomed = false;
      }
      Render.fit(canvas);                  // 배율을 바로 다시 계산한다
      if (zoomed) {
        var g = api.G(), r = canvas.getBoundingClientRect();
        wrap.scrollLeft += (r.left + g.ox + p.x * g.s) - cx;
        wrap.scrollTop += (r.top + g.oy + p.y * g.s) - cy;
      } else { wrap.scrollLeft = 0; wrap.scrollTop = 0; }
      api.drawOverlay(); updateStatus();
    }
    function stepZoom(dir, cx, cy) {
      var pc = percent();
      if (dir < 0 && pc <= Z_MIN) return;
      if (dir > 0 && pc >= Z_MAX) return;
      var t = dir > 0 ? (Math.floor(pc / 10 + 1e-9) + 1) * 10 : (Math.ceil(pc / 10 - 1e-9) - 1) * 10;
      setZoom(clamp(t, Z_MIN, Z_MAX) / 100, cx, cy);
    }
    var prevScale = canvas.onscale;
    canvas.onscale = function (s) { if (prevScale) prevScale(s); updateStatus(); };
    var wheelAcc = 0;
    listen(wrap, 'wheel', function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) < 40) return;
      var dir = wheelAcc < 0 ? 1 : -1; wheelAcc = 0;
      stepZoom(dir, e.clientX, e.clientY);
    }, { passive: false });
    // 빈 곳을 스페이스+끌기 또는 가운데 단추로 끌어 옮기기
    listen(wrap, 'pointerdown', function (e) {
      if (!(e.button === 1 || (e.button === 0 && spaceDown))) return;
      e.preventDefault(); e.stopPropagation();
      var x0 = e.clientX, y0 = e.clientY, sl = wrap.scrollLeft, st = wrap.scrollTop;
      wrap.classList.add('panning');
      function mv(ev) { wrap.scrollLeft = sl - (ev.clientX - x0); wrap.scrollTop = st - (ev.clientY - y0); }
      function up() {
        wrap.classList.remove('panning');
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
      }
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    }, true);
    var overWrap = false;     // 포인터가 작업 영역 위에 있으면 단추에 포커스가 있어도 스페이스는 화면 옮기기로 쓴다
    listen(wrap, 'pointerenter', function () { overWrap = true; });
    listen(wrap, 'pointerleave', function () { overWrap = false; });
    listen(document, 'keyup', function (e) {
      if (e.key !== ' ') return;
      if (spaceDown) e.preventDefault();      // 포커스가 있던 단추가 눌리지 않게
      spaceDown = false; wrap.classList.remove('pan');
    });
    listen(window, 'blur', function () { spaceDown = false; wrap.classList.remove('pan'); });

    /* ---------- 상태 줄 ---------- */
    var bar = document.createElement('div');
    bar.className = 'statusbar'; bar.id = 'statusbar';
    bar.innerHTML =
      '<span class="st-pos" id="st-pos" aria-live="polite"></span><span class="st-hid" id="st-hid" hidden>숨김</span>' +
      '<span class="st-grow"></span>' +
      '<span class="st-zoom"><button type="button" class="st-b" id="st-out" aria-label="화면 줄이기" title="화면 줄이기 (Ctrl+-)">&minus;</button>' +
      '<input type="range" id="st-range" min="' + Z_MIN + '" max="' + Z_MAX + '" step="10" aria-label="화면 확대 비율">' +
      '<button type="button" class="st-b" id="st-in" aria-label="화면 키우기" title="화면 키우기 (Ctrl+=)">+</button>' +
      '<button type="button" class="st-pct" id="st-pct" title="창에 맞춤 (Ctrl+0)" aria-label="창에 맞추기"></button></span>';
    editor2.after(bar); editor2.classList.add('has-status');
    offs.push(function () { bar.remove(); });
    function updateStatus() {
      var cur = api.cur(), s = deck.slides[cur]; if (!s || !bar.parentNode) return;
      $('#st-pos', bar).textContent = '슬라이드 ' + (cur + 1) + ' / ' + deck.slides.length;
      $('#st-hid', bar).hidden = s.hidden !== true;
      var pc = percent();
      $('#st-pct', bar).textContent = pc + '%';
      $('#st-range', bar).value = clamp(pc, Z_MIN, Z_MAX);
      $('#st-out', bar).disabled = pc <= Z_MIN; $('#st-in', bar).disabled = pc >= Z_MAX;
    }
    $('#st-out', bar).onclick = function () { stepZoom(-1); };
    $('#st-in', bar).onclick = function () { stepZoom(1); };
    $('#st-pct', bar).onclick = function () { setZoom(0); };
    $('#st-range', bar).oninput = function () { setZoom(+this.value / 100); };

    /* ---------- 단축키 ---------- */
    api.keys.add(function (e, st) {
      var mod = e.ctrlKey || e.metaKey, k = e.key;
      if (sorting && k === 'Escape' && !st.busy) { e.preventDefault(); closeSorter(); return true; }
      if (st.busy || st.editing) return false;
      if (mod && !e.altKey) {
        if (k === '=' || k === '+') { e.preventDefault(); stepZoom(1); return true; }
        if (k === '-' || k === '_') { e.preventDefault(); stepZoom(-1); return true; }
        if (k === '0') { e.preventDefault(); setZoom(0); return true; }
      }
      if (k === ' ' && !mod && !sorting && e.target && !(e.target.closest && e.target.closest('.menu')) &&
        (overWrap || !(e.target.closest && e.target.closest('button, a, select, summary')))) {
        spaceDown = true; wrap.classList.add('pan'); e.preventDefault(); return true;
      }
      return false;
    });

    /* ---------- 도구 줄(보기 탭) ---------- */
    api.addIcon('sorter', '<rect x="2.5" y="3.5" width="6" height="5" rx=".8"/><rect x="11.5" y="3.5" width="6" height="5" rx=".8"/><rect x="2.5" y="11.5" width="6" height="5" rx=".8"/><rect x="11.5" y="11.5" width="6" height="5" rx=".8"/>');
    api.addIcon('zoomin', '<circle cx="8.5" cy="8.5" r="5.5"/><path d="m12.7 12.7 4 4M6 8.5h5M8.5 6v5"/>');
    api.addIcon('zoomout', '<circle cx="8.5" cy="8.5" r="5.5"/><path d="m12.7 12.7 4 4M6 8.5h5"/>');
    api.addIcon('zoomfit', '<path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/><rect x="6.5" y="7" width="7" height="6" rx=".8"/>');
    api.ribbon.add('view',
      '<div class="rg"><button class="tb wide opt" data-c="slides-sorter" aria-pressed="false" title="모든 슬라이드를 작은 그림으로 모아 보기(순서 바꾸기)">' + api.icon('sorter') + '<span>여러 슬라이드</span></button></div>' +
      '<div class="rg"><button class="tb wide" data-c="slides-zin" title="화면 키우기 (Ctrl+=)">' + api.icon('zoomin') + '<span>키우기</span></button>' +
      '<button class="tb wide" data-c="slides-zout" title="화면 줄이기 (Ctrl+-)">' + api.icon('zoomout') + '<span>줄이기</span></button>' +
      '<button class="tb wide" data-c="slides-zfit" title="창에 맞춤 (Ctrl+0)">' + api.icon('zoomfit') + '<span>창에 맞춤</span></button></div>',
      {
        'slides-sorter': toggleSorter,
        'slides-zin': function () { if (!sorting) stepZoom(1); },
        'slides-zout': function () { if (!sorting) stepZoom(-1); },
        'slides-zfit': function () { if (!sorting) setZoom(0); }
      });

    /* ---------- 서식 칸: 이 장 숨기기 ---------- */
    api.panel.add(function (list) {
      if (list.length) return '';
      var T = targets(), all = T.every(function (i) { return deck.slides[i].hidden === true; });
      return '<div class="pgroup"><h3>슬라이드 숨기기</h3>' +
        '<button type="button" class="btn ghost" data-slides="hide">' + (all ? '숨기기 풀기' : (T.length > 1 ? T.length + '장 숨기기' : '이 장 숨기기')) + '</button>' +
        '<p class="hint">숨긴 장은 발표할 때 건너뜁니다. 편집 화면에서는 그대로 보입니다.</p></div>';
    }, 0);
    api.panel.on('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-slides]'); if (!b) return false;
      if (b.dataset.slides === 'hide') toggleHide();
      return true;
    });

    /* ---------- 마무리 ---------- */
    api.hook('draw', function () { decorate(); });
    api.hook('teardown', function () { offs.forEach(function (f) { try { f(); } catch (x) { /* 무시 */ } }); offs = []; });
    anchorId = curId();
    decorate();
  });
})();
