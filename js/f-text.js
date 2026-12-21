/* 글 도구: 글 속 링크, 찾기·바꾸기, 위·아래 첨자, 서식 지우기, 문단 간격, 목록 모양, 기호 넣기, 맞춤법 밑줄 */
(function () {
  'use strict';

  /* ---------- 그리기: 링크 모양, 문단 간격 ---------- */
  // 문단 간격(--ps)은 글 서식 s.ps가 있을 때만 Render.textStyle이 붙인다. 없으면 예전과 같은 간격(0, .35em)
  Render.addCSS('.slide .tc a{color:var(--primary);text-decoration:underline;text-underline-offset:.15em}' +
    '.slide .tc>*+*{margin-top:var(--ps,0)}' +
    '.slide .tc>ul>li+li,.slide .tc>ol>li+li{margin-top:calc(.35em + var(--ps,0em))}');

  var LINK_OK = /^https?:\/\/[^\s"'<>]+$/i;
  var DASH = '"– "';
  var SYMS = [['※', '참고 표시'], ['·', '가운뎃점'], ['…', '줄임표'], ['→', '오른쪽 화살표'], ['←', '왼쪽 화살표'], ['↑', '위 화살표'], ['↓', '아래 화살표'], ['↔', '양쪽 화살표'],
    ['✓', '확인 표시'], ['✕', '가위표'], ['○', '빈 동그라미'], ['●', '찬 동그라미'], ['□', '빈 네모'], ['■', '찬 네모'], ['△', '빈 삼각형'], ['▲', '찬 삼각형'],
    ['▽', '빈 역삼각형'], ['▼', '찬 역삼각형'], ['℃', '섭씨'], ['㎡', '제곱미터'], ['㎥', '세제곱미터'], ['㎞', '킬로미터'], ['㎏', '킬로그램'], ['㎝', '센티미터'],
    ['㎜', '밀리미터'], ['％', '퍼센트'], ['‰', '퍼밀'], ['±', '플러스마이너스'], ['×', '곱하기'], ['÷', '나누기'], ['≤', '작거나 같다'], ['≥', '크거나 같다'],
    ['≠', '같지 않다'], ['「', '홑낫표 열기'], ['」', '홑낫표 닫기'], ['『', '겹낫표 열기'], ['』', '겹낫표 닫기'], ['‘', '왼쪽 작은따옴표'], ['’', '오른쪽 작은따옴표'],
    ['“', '왼쪽 큰따옴표'], ['”', '오른쪽 큰따옴표'], ['§', '절'], ['№', '번호']];

  /* ---------- 글에서 찾기: 글자 노드만 다룬다 ---------- */
  var BLOCK = { DIV: 1, P: 1, LI: 1, UL: 1, OL: 1, BR: 1 };
  // root 안의 글자를 한 줄로 이은 글과 글자 노드별 시작 자리. 줄이 바뀌는 곳에는 줄바꿈을 끼워 찾는 말이 줄을 건너지 못하게 한다
  function textMap(root) {
    var text = '', segs = [];
    (function walk(n) {
      Array.prototype.forEach.call(n.childNodes, function (c) {
        if (c.nodeType === 3) { segs.push({ node: c, start: text.length }); text += c.nodeValue; }
        else if (c.nodeType === 1) {
          var blk = Model.own(BLOCK, c.tagName);
          if (blk && text && text.charAt(text.length - 1) !== '\n') text += '\n';
          walk(c);
          if (blk && text && text.charAt(text.length - 1) !== '\n') text += '\n';
        }
      });
    })(root);
    return { text: text, segs: segs };
  }
  function htmlMap(html) {
    var d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    var m = textMap(d.body); m.body = d.body; return m;
  }
  function findAll(text, q, cs) {
    var out = [];
    if (!q) return out;
    var hay = cs ? text : text.toLowerCase(), nd = cs ? q : q.toLowerCase();
    if (hay.length !== text.length) { hay = text; nd = q; }   // 소문자로 바꾸면 길이가 달라지는 글자는 구분해서 찾는다
    var i = 0, k;
    while ((k = hay.indexOf(nd, i)) > -1) { out.push({ s: k, e: k + nd.length }); i = k + nd.length; }
    return out;
  }
  function segAt(map, pos) {
    for (var i = map.segs.length - 1; i >= 0; i--) if (map.segs[i].start <= pos) return i;
    return -1;
  }
  // 찾은 곳이 글자 노드 하나 안에 들어 있는지(서식 경계에 걸치면 false)
  function inOneNode(map, m) {
    var a = segAt(map, m.s), b = segAt(map, m.e - 1);
    return a > -1 && a === b && m.e <= map.segs[a].start + map.segs[a].node.nodeValue.length;
  }
  // 글(html)에서 찾는 말을 바꾼다. onlyN가 있으면 그 번째만. 서식에 걸친 곳은 건너뛴다
  function replaceHTML(html, q, cs, rep, onlyN) {
    var map = htmlMap(html), ms = findAll(map.text, q, cs), done = 0, skipped = 0;
    for (var i = ms.length - 1; i >= 0; i--) {
      if (onlyN != null && i !== onlyN) continue;
      if (!inOneNode(map, ms[i])) { skipped++; continue; }
      var sg = map.segs[segAt(map, ms[i].s)], v = sg.node.nodeValue, a = ms[i].s - sg.start, b = ms[i].e - sg.start;
      sg.node.nodeValue = v.slice(0, a) + rep + v.slice(b); done++;
    }
    return { html: done ? Model.sanitize(map.body.innerHTML) : html, done: done, skipped: skipped };
  }
  function replaceStr(text, q, cs, rep, onlyN) {
    var ms = findAll(text, q, cs), out = text, done = 0;
    for (var i = ms.length - 1; i >= 0; i--) {
      if (onlyN != null && i !== onlyN) continue;
      out = out.slice(0, ms[i].s) + rep + out.slice(ms[i].e); done++;
    }
    return { text: out, done: done };
  }
  // 발표 전체의 찾은 곳 목록(장, 요소 차례). k: el(글상자·도형), cell(표 칸), plain(그 밖 종류, 찾기만), notes(발표 메모)
  function collect(deck, q, cs) {
    var out = [];
    if (!q) return out;
    deck.slides.forEach(function (s, si) {
      (s.els || []).forEach(function (e) {
        if (e.type === 'text' || e.type === 'shape') {
          var map = htmlMap(e.html);
          findAll(map.text, q, cs).forEach(function (m, n) { var ok = inOneNode(map, m); out.push({ k: 'el', si: si, id: e.id, n: n, rep: ok, cross: !ok }); });
        } else if (e.type === 'table' && Array.isArray(e.cells)) {
          e.cells.forEach(function (row, r) {
            (row || []).forEach(function (cell, c) {
              if (!cell || cell.m || !cell.html) return;
              var cm = htmlMap(cell.html);
              findAll(cm.text, q, cs).forEach(function (m, n) { var ok = inOneNode(cm, m); out.push({ k: 'cell', si: si, id: e.id, r: r, c: c, n: n, rep: ok, cross: !ok }); });
            });
          });
        } else {
          var d = Model.typeDef(e.type);
          if (d && d.plain) findAll(Model.elText(e), q, cs).forEach(function (m, n) { out.push({ k: 'plain', si: si, id: e.id, n: n, rep: false }); });
        }
      });
      findAll(s.notes || '', q, cs).forEach(function (m, n) { out.push({ k: 'notes', si: si, n: n, rep: true }); });
    });
    return out;
  }

  // 공통 요소(deck.master)와 바닥글의 찾은 곳 수(다음·이전으로는 가지 않고 개수만 알린다)
  function countExtra(deck, q, cs) {
    var n = 0;
    if (!q) return 0;
    ((deck.master && deck.master.els) || []).forEach(function (e) {
      if (e.type === 'text' || e.type === 'shape') n += findAll(htmlMap(e.html).text, q, cs).length;
      else if (e.type === 'table' && Array.isArray(e.cells)) e.cells.forEach(function (row) {
        (row || []).forEach(function (cell) { if (cell && !cell.m && cell.html) n += findAll(htmlMap(cell.html).text, q, cs).length; });
      });
    });
    if (deck.footer) n += findAll(String(deck.footer.text || ''), q, cs).length + findAll(String(deck.footer.date || ''), q, cs).length;
    return n;
  }

  /* ---------- 링크 주소 창 ---------- */
  // 돌려주는 값: { href } | { remove: true } | null(취소)
  function linkDialog(opts) {
    return new Promise(function (res) {
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg';
      dlg.innerHTML = '<form method="dialog"><h2>' + Render.esc(opts.title) + '</h2><p>' + Render.esc(opts.text) + '</p>' +
        '<input class="input" name="v" maxlength="500" value="' + Render.esc(opts.value || '') + '" aria-label="웹 주소" inputmode="url" placeholder="https://" autocomplete="off" spellcheck="false">' +
        '<p class="hint lk-err" role="alert" hidden>http:// 또는 https://로 시작하는 주소를 넣어 주세요.</p>' +
        '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button>' +
        (opts.existing ? '<button class="btn ghost" value="remove">' + Render.esc(opts.removeLabel || '링크 없애기') + '</button>' : '') +
        '<button class="btn primary" value="ok">' + Render.esc(opts.ok || '링크 걸기') + '</button></div></form>';
      document.body.appendChild(dlg);
      var inp = dlg.querySelector('input'), err = dlg.querySelector('.lk-err'), out = null;
      function norm() {
        var v = inp.value.trim();
        if (v && !/^[a-z][a-z0-9+.\-]*:/i.test(v)) v = 'https://' + v;   // 주소만 쓰면 https를 붙인다
        return v.length <= 500 && LINK_OK.test(v) ? v : '';
      }
      dlg.querySelector('form').addEventListener('submit', function (ev) {
        var act = ev.submitter ? ev.submitter.value : 'ok';
        if (act === 'ok') { var v = norm(); if (!v) { ev.preventDefault(); err.hidden = false; inp.focus(); return; } out = { href: v }; }
        else if (act === 'remove') out = { remove: true };
      });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); dlg.querySelector('button[value=ok]').click(); } });
      dlg.addEventListener('close', function () { dlg.remove(); res(out); });
      dlg.showModal(); inp.focus(); inp.select();
    });
  }

  Editor.use(function (api) {
    var h = api.h, $ = api.$;
    var toast = h.toast;
    var tail = [];   // 편집 화면을 떠날 때 뗄 것
    api.addIcon('find', '<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4.5 4.5"/>');
        api.addIcon('link', '<path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1"/><path d="M11.5 8.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1"/>');
    api.addIcon('sym', '<path d="M4.5 16h3.5v-1.6C5.6 13.2 4.5 11.4 4.5 9.2a5.5 5.5 0 0 1 11 0c0 2.2-1.1 4-3.5 5.2V16h3.5"/>');
    api.addIcon('clearfmt', '<path d="M3 4h9M7.5 4v10M5.5 14h4M13 10.5l5 5M18 10.5l-5 5"/>');
    api.addIcon('spell', '<path d="M3 12 6.5 3.5 10 12M4.3 9.2h4.4M11.5 15l2.5 2.5 4.5-6"/>');

    function th() { var t = api.textHost; return t && t.state ? t.state() : null; }
    // 글을 고치는 중인 칸(글상자·도형·표 칸). 없으면 null
    function editingTc() {
      var id = api.editingId();
      if (id) { var n = api.node(id); return n && n.querySelector('.tc'); }
      return api.canvas.querySelector('.tc[contenteditable="true"]');
    }
    var lastR = null;   // 글 고치는 칸 안에서 마지막으로 있던 자리(메뉴·창을 거쳐도 기억)
    function onSel() {
      var tc = editingTc(), s = window.getSelection();
      if (tc && s.rangeCount && tc.contains(s.getRangeAt(0).commonAncestorContainer)) lastR = s.getRangeAt(0).cloneRange();
    }
    document.addEventListener('selectionchange', onSel);
    tail.push(function () { document.removeEventListener('selectionchange', onSel); });
    function caretEl() {
      var tc = editingTc();
      if (!tc || !lastR || !tc.contains(lastR.commonAncestorContainer)) return null;
      var n = lastR.startContainer; return n.nodeType === 3 ? n.parentNode : n;
    }
    function fireInput(tc) { tc.dispatchEvent(new Event('input', { bubbles: true })); }
    function mapHTML(html, fn) {
      var d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
      fn(d.body, d);
      return Model.sanitize(d.body.innerHTML);
    }

    /* ---------- 링크 ---------- */
    function caretLink() {
      var n = caretEl(), tc = editingTc(); var a = n && n.closest ? n.closest('a[href]') : null;
      return a && tc && tc.contains(a) ? a : null;
    }
    function openLink() {
      var tc = editingTc();
      if (tc) {
        var a = caretLink(), collapsed = !lastR || lastR.collapsed;
        var s0 = window.getSelection();
        if (s0.rangeCount && tc.contains(s0.getRangeAt(0).commonAncestorContainer)) collapsed = s0.getRangeAt(0).collapsed;
        linkDialog({ title: a ? '링크 고치기' : '링크 걸기', text: a ? '이 링크의 웹 주소를 고치거나 링크를 없앱니다.' : (collapsed ? '글자를 고르지 않았으므로 주소가 글로 들어갑니다.' : '고른 글자에 링크를 겁니다.'),
          value: a ? a.getAttribute('href') : '', existing: !!a, ok: a ? '고치기' : '링크 걸기' }).then(function (r) {
          if (!r) return;
          if (a) {
            if (r.remove) { while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a); a.remove(); }
            else a.setAttribute('href', r.href);
            fireInput(tc); api.syncToolbar(); return;
          }
          if (collapsed) api.textCmd('insertHTML', '<a href="' + Render.esc(r.href) + '">' + Render.esc(r.href) + '</a>');
          else api.textCmd('createLink', r.href);
        });
        return;
      }
      var els = api.selEls();
      if (els.length !== 1) { toast('링크를 걸 글자를 고르거나, 요소를 하나 고르세요'); return; }
      var e = els[0], cur = e.act && e.act.t === 'url' ? e.act.href : '';
      linkDialog({ title: '누르면 웹 주소 열기', text: '발표할 때 이 요소를 누르면 새 창으로 열립니다. 글 일부에 링크를 걸려면 글을 두 번 눌러 고친 뒤 글자를 고르세요.',
        value: cur, existing: !!cur, removeLabel: '연결 없애기', ok: cur ? '고치기' : '연결하기' }).then(function (r) {
        if (!r) return;
        api.setProp([e], function (x) { if (r.remove) delete x.act; else x.act = { t: 'url', href: r.href }; });
      });
    }
    // 편집 화면에서는 링크를 눌러도 이동하지 않는다
    function stopNav(ev) { if (ev.target.closest && ev.target.closest('a[href]')) ev.preventDefault(); }
    api.canvas.addEventListener('click', stopNav);
    api.thumbs.addEventListener('click', stopNav);

    /* ---------- 글자 단추(홈 탭 글자 묶음에 끼워 넣기) ---------- */
    var home = api.rb.querySelector('[data-panel="home"]');
    var stBtn = home.querySelector('[data-c="strikeThrough"]');
    if (stBtn) stBtn.insertAdjacentHTML('afterend',
      '<button class="tb t" data-c="subscript" title="아래 첨자" aria-label="아래 첨자" aria-pressed="false">x<sub>2</sub></button>' +
      '<button class="tb t" data-c="superscript" title="위 첨자" aria-label="위 첨자" aria-pressed="false">x<sup>2</sup></button>' +
      '<button class="tb" data-c="removeFormat" title="서식 지우기" aria-label="서식 지우기">' + api.icon('clearfmt') + '</button>');
    var ulBtn = home.querySelector('[data-c="insertUnorderedList"]'), olBtn = home.querySelector('[data-c="insertOrderedList"]');
    if (ulBtn) ulBtn.insertAdjacentHTML('afterend', '<button class="tb lcaret" data-c="text-ul-style" aria-haspopup="menu" title="글머리 기호 모양" aria-label="글머리 기호 모양">▾</button>');
    if (olBtn) olBtn.insertAdjacentHTML('afterend', '<button class="tb lcaret" data-c="text-ol-style" aria-haspopup="menu" title="번호 모양" aria-label="번호 모양">▾</button>');

    /* ---------- 위·아래 첨자: <sub>·<sup> 태그로 남긴다(CSS 방식은 정리 때 지워지므로) ---------- */
    function scriptCmd(c) {
      var tag = c === 'subscript' ? 'sub' : 'sup', other = c === 'subscript' ? 'sup' : 'sub';
      var t = th();
      if (editingTc() || (t && t.editing)) {
        document.execCommand('styleWithCSS', false, false);
        api.textCmd(c);
        document.execCommand('styleWithCSS', false, true);
        return;
      }
      var list = api.selEls().filter(api.hasText);
      if (!list.length) { toast(t ? '표는 칸 안의 글을 고른 뒤 누르세요' : '글상자나 도형을 먼저 고르세요'); return; }
      var on = list.every(function (e) { return /<(sub|sup)[ >]/.test(e.html) && new RegExp('<' + tag + '[ >]').test(e.html); });
      api.setProp(list, function (e) {
        e.html = mapHTML(e.html, function (body, doc) {
          [].slice.call(body.querySelectorAll('sub,sup')).forEach(function (n) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); });
          if (on) return;
          var tw = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT), ns = [], n;
          while ((n = tw.nextNode())) if (n.nodeValue) ns.push(n);
          ns.forEach(function (tn) { var w = doc.createElement(tag); tn.parentNode.replaceChild(w, tn); w.appendChild(tn); });
        });
      }, 'text-script');
    }

    /* ---------- 목록 모양 ---------- */
    var NUMS = [['decimal', '1. 2. 3.'], ['hangul', '가. 나. 다.'], ['lower-alpha', 'a. b. c.']];
    var BULS = [['disc', '점'], ['dash', '줄표'], ['square', '네모']];
    function styleVal(v) { return v === 'dash' ? DASH : v; }
    function listOf(n) { return n && n.closest ? n.closest('ul,ol') : null; }
    function applyListStyle(tag, val) {
      var tc = editingTc();
      if (tc) {
        var li = listOf(caretEl());
        if (li && !tc.contains(li)) li = null;
        if (!li || li.tagName.toLowerCase() !== tag) {
          api.textCmd(tag === 'ol' ? 'insertOrderedList' : 'insertUnorderedList');
          li = listOf(caretEl());
          if (!li) { var s = window.getSelection(), an = s.rangeCount ? s.getRangeAt(0).startContainer : null; li = listOf(an && an.nodeType === 3 ? an.parentNode : an); }
        }
        if (!li) return;
        li.style.listStyleType = styleVal(val);
        fireInput(tc); return;
      }
      var list = api.selEls().filter(api.hasText);
      if (!list.length) { toast(th() ? '표는 칸 안의 글을 고친 뒤 고르세요' : '글상자나 도형을 먼저 고르세요'); return; }
      api.setProp(list, function (e) {
        e.html = mapHTML(e.html, function (body, doc) {
          var lists = [].slice.call(body.querySelectorAll('ul,ol'));
          if (!lists.length) {
            // 목록이 없으면 줄마다 항목으로 만든다
            var nl = doc.createElement(tag), run = null;
            [].slice.call(body.childNodes).forEach(function (c) {
              if (c.nodeType === 1 && (c.tagName === 'DIV' || c.tagName === 'P')) {
                var li2 = doc.createElement('li'); while (c.firstChild) li2.appendChild(c.firstChild);
                if (!li2.firstChild) li2.appendChild(doc.createElement('br'));
                nl.appendChild(li2); run = null;
              } else if (c.nodeType === 1 && c.tagName === 'BR') { run = null; }
              else { if (!run) { run = doc.createElement('li'); nl.appendChild(run); } run.appendChild(c); }
            });
            if (!nl.firstChild) { var e0 = doc.createElement('li'); e0.appendChild(doc.createElement('br')); nl.appendChild(e0); }
            while (body.firstChild) body.removeChild(body.firstChild);
            body.appendChild(nl); lists = [nl];
          }
          lists.forEach(function (l) {
            if (l.tagName.toLowerCase() !== tag) {
              var r = doc.createElement(tag); while (l.firstChild) r.appendChild(l.firstChild);
              l.parentNode.replaceChild(r, l); l = r;
            }
            l.style.listStyleType = styleVal(val);
          });
        });
      }, 'text-list-style');
    }
    function listMenu(b, tag) {
      var src = tag === 'ol' ? NUMS : BULS;
      h.menu(b, src.map(function (o) { return { label: (tag === 'ol' ? '번호 ' : '글머리 ') + o[1], run: function () { applyListStyle(tag, o[0]); } }; }));
    }

    /* ---------- 기호 ---------- */
    function insertSymbol(ch) {
      var t = th();
      if (api.editingId() || (t && t.editing)) { api.textCmd('insertText', ch); return; }
      api.insert(Model.textEl(560, 460, 800, 100, { fs: 44, auto: true, html: Model.linesToHTML(ch) }), true);
    }
    function symbolPop(b) {
      var html = '<p class="pop-h">기호 넣기</p><div class="sym-grid" role="group" aria-label="기호">' + SYMS.map(function (s) {
        return '<button type="button" class="sym-b" data-v="' + Render.esc(s[0]) + '" title="' + s[1] + '" aria-label="' + s[1] + '">' + Render.esc(s[0]) + '</button>';
      }).join('') + '</div>';
      var p = api.pop(b, html, function (v) { insertSymbol(v); }, 'symbols');
      p.addEventListener('keydown', function (ev) {
        var d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[ev.key]; if (!d) return;
        var bs = [].slice.call(p.querySelectorAll('.sym-b')), i = bs.indexOf(document.activeElement); if (i < 0) return;
        ev.preventDefault(); var n = i + d; if (n >= 0 && n < bs.length) bs[n].focus();
      });
    }

    /* ---------- 맞춤법 밑줄 ---------- */
    var spellOn = true;
    try { spellOn = localStorage.getItem('pt-spell') !== '0'; } catch (x) {}
    function applySpell() {
      var sl = api.canvas.querySelector('.slide'); if (sl) sl.setAttribute('spellcheck', spellOn ? 'true' : 'false');
      var nt = $('#notes'); if (nt) nt.spellcheck = spellOn;
    }
    api.hook('draw', applySpell);

    /* ---------- 찾기·바꾸기 ---------- */
    var bar = null, matches = [], ci = -1, HL = !!(window.CSS && CSS.highlights && typeof Highlight !== 'undefined');
    function qv() { return bar ? bar.querySelector('[data-f=q]').value.replace(/\n/g, '') : ''; }
    function rv() { return bar ? bar.querySelector('[data-f=r]').value.replace(/\n/g, ' ') : ''; }
    function csv() { return bar ? bar.querySelector('[data-f=case]').checked : false; }
    function msg(t) { if (bar) bar.querySelector('.fb-msg').textContent = t || ''; }
    function countText() {
      if (!bar) return;
      bar.querySelector('.fb-count').textContent = (matches.length ? ci + 1 : 0) + ' / ' + matches.length;
      var ex = bar.querySelector('.fb-extra'), n = countExtra(api.deck, qv(), csv());
      ex.hidden = !n; ex.textContent = n ? '공통 요소·바닥글에 ' + n + '곳' : '';
    }
    // 공통 요소를 고치는 중에는 화면의 목록이 공통 요소라 장을 오가며 찾을 수 없다
    function altBlocked() {
      if (!api.inAlt()) return false;
      msg('공통 요소 편집을 마친 뒤에 쓸 수 있습니다'); toast('공통 요소 편집을 마친 뒤에 찾고 바꿀 수 있습니다');
      return true;
    }
    function fieldRoot(m) {
      var n = m.id ? api.node(m.id) : null; if (!n) return null;
      if (m.k === 'cell') return n.querySelector('td[data-r="' + m.r + '"][data-c="' + m.c + '"] .tbc');
      return n.querySelector('.tc');
    }
    function mkHL(ranges, prio) { var hl = new Highlight(); ranges.forEach(function (r) { hl.add(r); }); hl.priority = prio; return hl; }
    // 지금 장에서 찾은 곳을 색으로 보인다(글 자료는 바꾸지 않음)
    function paint() {
      if (!HL) return;
      CSS.highlights.delete('pt-find'); CSS.highlights.delete('pt-find-cur');
      if (!bar || bar.hidden || !qv()) return;
      var q = qv(), cs = csv(), all = [], cur = [], cache = {};
      matches.forEach(function (m, i) {
        if (m.si !== api.cur() || (m.k !== 'el' && m.k !== 'cell')) return;
        var key = m.id + '|' + m.r + '|' + m.c, f = cache[key];
        if (!f) { var root = fieldRoot(m); if (!root) return; var map = textMap(root); f = cache[key] = { map: map, ms: findAll(map.text, q, cs) }; }
        var mm = f.ms[m.n]; if (!mm) return;
        var a = segAt(f.map, mm.s), z = segAt(f.map, mm.e - 1); if (a < 0 || z < 0) return;
        var r = document.createRange();
        try {
          r.setStart(f.map.segs[a].node, Math.min(mm.s - f.map.segs[a].start, f.map.segs[a].node.nodeValue.length));
          r.setEnd(f.map.segs[z].node, Math.min(mm.e - f.map.segs[z].start, f.map.segs[z].node.nodeValue.length));
        } catch (x) { return; }
        (i === ci ? cur : all).push(r);
      });
      if (all.length) CSS.highlights.set('pt-find', mkHL(all, 0));
      if (cur.length) CSS.highlights.set('pt-find-cur', mkHL(cur, 1));
    }
    function refresh() {
      matches = collect(api.deck, qv(), csv());
      if (ci >= matches.length) ci = matches.length - 1;
      if (ci < 0 && matches.length) ci = 0;
      if (!matches.length) ci = -1;
      countText();
    }
    function goTo(m) {
      var nt = $('#notes');
      if (nt) nt.classList.remove('find-hit');
      if (!m) { paint(); return; }
      if (m.si !== api.cur()) api.setCur(m.si);
      if (m.k === 'notes') {
        api.setSel([]);
        if (nt) {
          var ms = findAll(api.deck.slides[m.si].notes || '', qv(), csv())[m.n];
          if (ms) { try { nt.setSelectionRange(ms.s, ms.e); } catch (x) {} }
          nt.classList.add('find-hit');
        }
      } else if (api.sel().join() !== m.id) api.setSel([m.id]);
      paint();
    }
    function step(d) {
      if (!bar || altBlocked()) return;
      refresh(); msg('');
      if (!matches.length) { paint(); if (qv()) msg('찾지 못했습니다'); return; }
      ci = ((ci < 0 ? (d > 0 ? -1 : 0) : ci) + d + matches.length) % matches.length;
      countText(); goTo(matches[ci]);
    }
    function onQuery() {
      refresh(); msg('');
      if (!matches.length) { ci = -1; countText(); goTo(null); if (qv()) msg('찾지 못했습니다'); return; }
      var i = 0; for (; i < matches.length; i++) if (matches[i].si >= api.cur()) break;
      ci = i < matches.length ? i : 0; countText(); goTo(matches[ci]);
    }
    // 찾은 곳이 든 글에 fn(옛 글, 메모인지) → { value, done }을 적용하고 바꾼 수를 돌려준다
    function setField(m, fn) {
      var s = api.deck.slides[m.si], e = m.id ? (s.els || []).filter(function (x) { return x.id === m.id; })[0] : null, r;
      if (m.k === 'notes') { r = fn(s.notes || '', true); if (r.done) s.notes = r.value; return r.done; }
      if (!e) return 0;
      if (m.k === 'cell') { var cell = e.cells[m.r] && e.cells[m.r][m.c]; if (!cell) return 0; r = fn(cell.html || ''); if (r.done) cell.html = r.value; return r.done; }
      r = fn(e.html || ''); if (r.done) e.html = r.value; return r.done;
    }
    function replaceOne() {
      if (altBlocked()) return;
      refresh();
      if (!matches.length) { msg('찾지 못했습니다'); return; }
      var m = matches[ci], q = qv(), cs = csv(), rep = rv();
      if (m.k === 'plain') { msg('이 종류는 찾기만 되고 바꿀 수 없습니다'); step(1); return; }
      if (m.cross) { step(1); msg('서식이 달라 바꾸지 못했습니다. 다음으로 넘어갑니다'); return; }
      if (api.editingId()) api.endEdit();
      api.push();
      var ok = setField(m, function (v, isNote) {
        if (isNote) { var rs = replaceStr(v, q, cs, rep, m.n); return { value: rs.text, done: rs.done }; }
        var r = replaceHTML(v, q, cs, rep, m.n); return { value: r.html, done: r.done };
      });
      if (!ok) { msg('바꾸지 못했습니다'); return; }
      api.changed(); api.redrawAll();
      var keep = ci + findAll(rep, q, cs).length;   // 바꾼 글 안에 찾는 말이 또 있으면 그것은 건너뛴다
      refresh(); ci = matches.length ? Math.min(keep, matches.length - 1) : -1; countText();
      if (matches.length) goTo(matches[ci]); else goTo(null);
      msg('바꿨습니다');
    }
    function replaceAll() {
      var q = qv(), cs = csv(), rep = rv();
      if (!q) { msg('찾을 말을 넣어 주세요'); return; }
      if (altBlocked()) return;
      if (api.editingId()) api.endEdit();
      var plan = [], done = 0, skipped = 0, noRep = 0, touched = [];
      // 글상자·도형·표 칸의 글을 바꿀 계획에 모은다(장의 요소와 공통 요소가 같은 길)
      function planEls(els, own) {
        (els || []).forEach(function (e) {
          if (e.type === 'text' || e.type === 'shape') {
            var r = replaceHTML(e.html, q, cs, rep, null); skipped += r.skipped;
            if (r.done) { done += r.done; plan.push(function () { e.html = r.html; }); if (own) touched.push(e); }
          } else if (e.type === 'table' && Array.isArray(e.cells)) {
            e.cells.forEach(function (row) {
              (row || []).forEach(function (cell) {
                if (!cell || cell.m || !cell.html) return;
                var r2 = replaceHTML(cell.html, q, cs, rep, null); skipped += r2.skipped;
                if (r2.done) { done += r2.done; plan.push(function () { cell.html = r2.html; }); }
              });
            });
          } else {
            var d = Model.typeDef(e.type);
            if (d && d.plain) noRep += findAll(Model.elText(e), q, cs).length;
          }
        });
      }
      api.deck.slides.forEach(function (s) {
        planEls(s.els, true);
        var rn = replaceStr(s.notes || '', q, cs, rep, null);
        if (rn.done) { done += rn.done; plan.push(function () { s.notes = rn.text; }); }
      });
      if (api.deck.master) planEls(api.deck.master.els, false);
      var ft = api.deck.footer;
      if (ft) [['text', 120], ['date', 40]].forEach(function (k) {
        var rf = replaceStr(String(ft[k[0]] || ''), q, cs, rep, null);
        if (rf.done) { done += rf.done; plan.push(function () { ft[k[0]] = rf.text.slice(0, k[1]); }); }
      });
      if (!done && !skipped && !noRep) { msg('찾지 못했습니다'); return; }
      if (done) {
        api.push();   // 이름을 붙이지 않아 실행 취소 한 번으로 모두 되돌아간다
        plan.forEach(function (f) { f(); });
        api.changed(); api.redrawAll();   // 표 높이는 그릴 때 글에 맞게 다시 맞춘다(f-table의 draw 갈고리)
        touched.forEach(function (e) { if (e.type === 'text' && e.auto && api.byId(e.id)) api.fitHeight(e); });
      }
      refresh();
      var t = done ? done + '곳을 바꿨습니다.' : '바꾼 곳이 없습니다.';
      if (skipped) t += ' 서식이 달라 바꾸지 못한 곳 ' + skipped + '개.';
      if (noRep) t += ' 바꿀 수 없는 종류 ' + noRep + '곳(찾기만 됨).';
      msg(t); paint();
    }
    function ensureBar() {
      if (bar) return bar;
      bar = document.createElement('div');
      bar.className = 'find-bar'; bar.hidden = true; bar.setAttribute('role', 'search'); bar.setAttribute('aria-label', '찾기와 바꾸기');
      bar.innerHTML = '<div class="fb-row"><input class="input" data-f="q" aria-label="찾을 말" placeholder="찾을 말" autocomplete="off" spellcheck="false">' +
        '<span class="fb-count" aria-live="polite">0 / 0</span>' +
        '<button type="button" class="btn small ghost" data-f="prev" aria-label="이전 찾기">이전</button>' +
        '<button type="button" class="btn small ghost" data-f="next" aria-label="다음 찾기">다음</button>' +
        '<button type="button" class="btn small ghost" data-f="close" aria-label="찾기 창 닫기">닫기</button></div>' +
        '<p class="fb-extra" aria-live="polite" hidden></p>' +
        '<div class="fb-row"><input class="input" data-f="r" aria-label="바꿀 말" placeholder="바꿀 말" autocomplete="off" spellcheck="false">' +
        '<button type="button" class="btn small ghost" data-f="rep">바꾸기</button>' +
        '<button type="button" class="btn small ghost" data-f="all">모두 바꾸기</button></div>' +
        '<label class="chk fb-case"><input type="checkbox" data-f="case"> 대소문자 구분</label>' +
        '<p class="fb-msg" role="status"></p>';
      api.canvas.parentNode.appendChild(bar);
      bar.addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-f]'); if (!b) return;
        var f = b.dataset.f;
        if (f === 'next') step(1); else if (f === 'prev') step(-1); else if (f === 'close') closeBar();
        else if (f === 'rep') replaceOne(); else if (f === 'all') replaceAll();
      });
      bar.addEventListener('input', function (ev) { if (ev.target.dataset.f === 'q') onQuery(); });
      bar.addEventListener('change', function (ev) { if (ev.target.dataset.f === 'case') onQuery(); });
      bar.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeBar(); return; }
        if (ev.key === 'Enter' && ev.target.dataset.f === 'q') { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); }
        if (ev.key === 'Enter' && ev.target.dataset.f === 'r') { ev.preventDefault(); replaceOne(); }
      });
      return bar;
    }
    function openBar(focusReplace) {
      if (api.inAlt()) { toast('공통 요소 편집을 마친 뒤에 찾고 바꿀 수 있습니다'); return; }
      ensureBar();
      var pre = '';
      if (editingTc()) { pre = String(window.getSelection()).replace(/\s+/g, ' ').trim(); if (pre.length > 60) pre = ''; }
      bar.hidden = false;
      if (pre) bar.querySelector('[data-f=q]').value = pre;
      var f = bar.querySelector(focusReplace ? '[data-f=r]' : '[data-f=q]');
      f.focus(); f.select();
      refresh(); paint(); syncFind();
    }
    function closeBar() {
      if (!bar || bar.hidden) return;
      bar.hidden = true; paint(); msg('');
      var nt = $('#notes'); if (nt) nt.classList.remove('find-hit');
      syncFind();
    }
    api.hook('draw', function () {
      if (!bar || bar.hidden) return;
      matches = collect(api.deck, qv(), csv());
      if (ci >= matches.length) ci = matches.length - 1;
      countText(); paint();
    });
    api.hook('teardown', function () {
      tail.forEach(function (f) { f(); });
      if (HL) { CSS.highlights.delete('pt-find'); CSS.highlights.delete('pt-find-cur'); }
    });

    /* ---------- 도구 줄에 붙이기 ---------- */
    function syncFind() {
      var fb = api.rb.querySelector('[data-c="text-find"]'); if (fb) fb.setAttribute('aria-pressed', String(!!(bar && !bar.hidden)));
    }
    function syncAll() {
      var t = th(), on = !!(api.editingId() || (t && t.editing));
      ['subscript', 'superscript'].forEach(function (c) {
        var b = api.rb.querySelector('[data-c="' + c + '"]'); if (!b) return;
        var v = false; if (on) { try { v = document.queryCommandState(c); } catch (x) {} }
        b.setAttribute('aria-pressed', String(v));
      });
      var sp = api.rb.querySelector('[data-c="text-spell"]'); if (sp) sp.setAttribute('aria-pressed', String(spellOn));
    }
    api.ribbon.add('home',
      '<div class="rg"><button class="tb wide" data-c="text-find" aria-pressed="false" title="찾기·바꾸기 (찾기 Ctrl+F, 바꾸기 Ctrl+H)" aria-label="찾기·바꾸기">' + api.icon('find') + '<span>찾기·바꾸기</span></button></div>',
      {
        'subscript': function () { scriptCmd('subscript'); },
        'superscript': function () { scriptCmd('superscript'); },
        'text-find': function () { if (bar && !bar.hidden) closeBar(); else openBar(false); },
        'text-ul-style': function (b) { listMenu(b, 'ul'); },
        'text-ol-style': function (b) { listMenu(b, 'ol'); }
      }, syncAll);
    // 줄이 긴 홈 탭에서 잘 보이도록 도형 채우기 묶음 앞에 둔다
    var fg = home.querySelector('[data-c="text-find"]'), fillB = home.querySelector('[data-c="fill"]');
    if (fg && fillB && fillB.closest('.rg')) home.insertBefore(fg.closest('.rg'), fillB.closest('.rg'));
    api.ribbon.add('insert',
      '<div class="rg"><button class="tb wide" data-c="text-link" title="링크 (Ctrl+K)" aria-label="링크">' + api.icon('link') + '<span>링크</span></button>' +
      '<button class="tb wide" data-c="text-sym" aria-haspopup="true" title="기호" aria-label="기호">' + api.icon('sym') + '<span>기호</span></button></div>',
      { 'text-link': function () { openLink(); }, 'text-sym': function (b) { symbolPop(b); } });
    api.ribbon.add('view',
      '<div class="rg"><button class="tb wide opt" data-c="text-spell" aria-pressed="true" title="글을 고칠 때 틀린 글자에 밑줄 표시" aria-label="맞춤법 밑줄">' + api.icon('spell') + '<span>맞춤법 밑줄</span></button></div>',
      { 'text-spell': function () { spellOn = !spellOn; try { localStorage.setItem('pt-spell', spellOn ? '1' : '0'); } catch (x) {} applySpell(); syncAll(); } }, syncAll);

    /* ---------- 단축키 ---------- */
    api.keys.add(function (e, st) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
      var k = e.key.toLowerCase();
      if (k === 'f') { e.preventDefault(); openBar(false); return true; }
      if (k === 'h') { e.preventDefault(); openBar(true); return true; }
      if (k === 'k' && (st.editing || !st.busy)) { e.preventDefault(); openLink(); return true; }
      return false;
    });

    /* ---------- 서식 칸: 문단 간격 ---------- */
    api.panel.on('change', function (ev, list) {
      var t = ev.target; if (!t.dataset || t.dataset.n !== 'ps') return false;
      var v = parseFloat(t.value);
      if (!isFinite(v)) return true;
      v = Math.max(0, Math.min(3, Math.round(v * 100) / 100));
      var ts = list.filter(api.hasText);
      api.setProp(ts, function (x) { if (v) x.s.ps = v; else delete x.s.ps; });
      ts.forEach(function (x) { if (x.type === 'text' && x.auto) setTimeout(function () { if (api.byId(x.id)) api.fitHeight(x); }, 0); });
      return true;
    });

    applySpell();
  });
})();
