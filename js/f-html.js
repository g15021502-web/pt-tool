/* HTML 파일: 앱에서 내보낸 HTML 다시 열기, 바깥 HTML 발표를 모양 그대로 고치고 발표하기 */
var PtHtml = (function () {
  'use strict';

  // 가져온 HTML은 남이 만든 것일 수 있다. 이 앱의 저장 공간에는 GitHub 토큰이 있으므로
  // 편집 틀은 스크립트를 막고(allow-same-origin만), 발표 틀은 앱 저장 공간을 못 보게(allow-scripts만) 한다.
  // 두 권한을 한 틀에 함께 주면 안 된다.
  var SANDBOX_EDIT = 'allow-same-origin';
  var SANDBOX_SHOW = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';
  var MAX = 30 * 1024 * 1024;           // 바깥 HTML과, 편집 화면에서 그림을 바꾼 뒤의 크기
  var APP_MAX = 500 * 1024 * 1024;      // 앱에서 내보낸 파일(그림·영상이 세 번 담겨 커진다)
  var XLINK = 'http://www.w3.org/1999/xlink';

  // 크기는 여기서 보지 않는다. 여기서 버리면 백업 되돌리기·동기화 때 발표 내용이 통째로 사라진다
  Model.defField('deck', 'html', function (v) {
    if (!v || typeof v !== 'object' || typeof v.src !== 'string' || !v.src) return undefined;
    return { src: v.src, n: Math.round(Math.max(1, Math.min(2000, +v.n || 1))) };
  });

  function isHtml(d) { return !!(d && d.html && typeof d.html.src === 'string'); }
  function $$(s, r) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  function esc(s) { return Render.esc(s); }
  function parse(src) { return new DOMParser().parseFromString(src, 'text/html'); }
  function drop(node) { if (node.parentNode) node.parentNode.removeChild(node); }

  /* ---------- 장 찾기 ---------- */
  function outermost(list) {
    return list.filter(function (e) { return !list.some(function (o) { return o !== e && o.contains(e); }); });
  }
  function findSlides(doc) {
    var tries = ['.slide', '.slides > section', 'body > section, body > main > section, body > div > section'];
    for (var i = 0; i < tries.length; i++) {
      var got = outermost($$(tries[i], doc.body));
      if (got.length) return got;
    }
    return [doc.body];
  }
  function noteOf(s) { return s.querySelector('.note, .notes, aside'); }
  function slideName(s) {
    var c = (s.querySelector('h1,h2,h3') || s).cloneNode(true);
    $$('aside,.note,.notes,script,style', c).forEach(drop);
    // 줄바꿈 앞뒤 낱말이 붙지 않게
    $$('br', c).forEach(function (b) { b.parentNode.replaceChild(b.ownerDocument.createTextNode(' '), b); });
    return c.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) || '(글 없음)';
  }

  /* ---------- 원본과 문자열 ---------- */
  function docString(doc, root) {
    return (doc.doctype ? '<!DOCTYPE ' + doc.doctype.name + '>\n' : '') + root.outerHTML;
  }
  // 저장하는 HTML: 편집할 때 붙인 번호를 뗀다
  function serialize(doc) {
    var root = doc.documentElement.cloneNode(true);
    [root].concat($$('*', root)).forEach(function (e) { e.removeAttribute('data-pt-n'); });
    return docString(doc, root);
  }
  // 화면의 요소와 원본의 요소를 잇는 번호를 붙인 원본
  function master(src) {
    var doc = parse(src);
    [doc.documentElement].concat($$('*', doc.documentElement)).forEach(function (e, i) { e.setAttribute('data-pt-n', i); });
    return doc;
  }

  /* ---------- 가져오기 ---------- */
  // 한글 HTML은 EUC-KR로 저장된 것이 있어 파일에 적힌 방식대로 읽는다
  function decode(buf) {
    var b = new Uint8Array(buf), label = '';
    if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) label = 'utf-8';
    else if (b[0] === 0xFF && b[1] === 0xFE) label = 'utf-16le';
    else if (b[0] === 0xFE && b[1] === 0xFF) label = 'utf-16be';
    else {
      var head = String.fromCharCode.apply(null, b.subarray(0, 4096));
      var m = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
      if (m) label = m[1].toLowerCase();
      if (/^utf-?16/.test(label)) label = 'utf-8';
      if (/^(cp949|ms949|windows-949|x-windows-949|uhc)$/.test(label)) label = 'euc-kr';
    }
    var reader = null;
    try { if (label) reader = new TextDecoder(label); } catch (e) {}
    if (!reader) {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { reader = new TextDecoder('euc-kr'); }
    }
    var text = reader.decode(b);
    return reader.encoding === 'utf-8' ? text : utf8Meta(text);
  }
  // 저장할 때는 UTF-8이므로 파일 속 선언도 맞춘다
  function utf8Meta(text) {
    var re = /(<meta[^>]+charset\s*=\s*["']?\s*)[\w-]+/i;
    if (re.test(text)) return text.replace(re, '$1utf-8');
    return text.replace(/<head(\s[^>]*)?>/i, function (m) { return m + '<meta charset="utf-8">'; });
  }
  function relativeRefs(doc) {
    return $$('img[src],script[src],link[rel=stylesheet][href],source[src],video[src],audio[src],image', doc).some(function (e) {
      var u = e.getAttribute('src') || e.getAttribute('href') || e.getAttributeNS(XLINK, 'href') || '';
      return !!u && !/^\s*(data:|https?:|blob:|#|\/\/)/i.test(u);
    });
  }
  // h: { Store, cleanDeck, newDeck, toast }
  function importFile(file, h) {
    if (file.size > APP_MAX) return Promise.reject(new Error('파일이 너무 큽니다'));
    return file.arrayBuffer().then(decode).then(function (text) {
      if (!text.trim()) throw new Error('내용이 없는 파일입니다');
      var doc = parse(text);
      var data = doc.querySelector('script#pt-deck[type="application/json"]');
      var deck;
      if (data) {
        var d = JSON.parse(data.textContent);
        if (!d || !Array.isArray(d.slides)) throw new Error('발표가 들어 있지 않은 파일입니다');
        deck = h.cleanDeck(d, false);
        return h.Store.put(deck).then(function () { h.toast('발표를 가져왔습니다'); });
      }
      if (file.size > MAX) throw new Error('파일이 너무 큽니다(30MB까지)');
      // 예전 방식으로 내보낸 파일은 화면을 스크립트 속 자료로 그려서, 글을 고쳐도 발표에 안 나타난다
      if (doc.querySelector('#stage') && doc.querySelector('#print .pp .slide')) {
        throw new Error('예전 앱에서 내보낸 HTML은 그대로 고칠 수 없습니다. 원래 발표가 있는 기기에서 다시 내보내 주세요');
      }
      if (!doc.body.firstElementChild) throw new Error('발표 내용이 없는 HTML입니다');
      var title = (doc.title || file.name.replace(/\.html?$/i, '')).trim().slice(0, 120);
      deck = h.newDeck(title, []);
      deck.html = { src: text, n: findSlides(doc).length };
      return h.Store.put(deck).then(function () {
        h.toast(relativeRefs(doc) ? '가져왔습니다. 옆에 따로 있던 그림·글꼴 파일은 함께 오지 않습니다' : 'HTML 발표를 가져왔습니다');
      });
    });
  }

  /* ---------- 앱 발표를 내보낼 때: 다시 열 수 있게 담을 자료 ---------- */
  // 선택 창에서 숨긴 요소는 내보낸 파일에 담지 않는다는 약속을 담는 자료에도 지킨다
  function dropHidden(o) {
    if (!o || typeof o !== 'object') return o;
    for (var k in o) {
      if (k === 'els' && Array.isArray(o[k])) o[k] = o[k].filter(function (e) { return !(e && e.off); });
      dropHidden(o[k]);
    }
    return o;
  }
  // full: plainDeck 결과. 메모가 있으면 담을지 묻는다. 취소하면 null
  function askNotes(full) {
    var data = dropHidden(Model.copy(full));
    if (!data.slides.some(function (s) { return s.notes; })) return Promise.resolve(data);
    return new Promise(function (res) {
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg';
      dlg.innerHTML = '<form method="dialog"><h2>발표 메모도 파일에 담을까요?</h2>' +
        '<p>HTML 파일에는 나중에 다시 열어 고칠 수 있는 자료가 함께 담깁니다. 파일을 남에게 줄 때는 메모를 빼는 편이 안전합니다.</p>' +
        '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button>' +
        '<button class="btn ghost" value="with">메모 담아 저장</button>' +
        '<button class="btn primary" value="without">메모 빼고 저장</button></div></form>';
      document.body.appendChild(dlg);
      dlg.addEventListener('close', function () {
        var v = dlg.returnValue;
        dlg.remove();
        if (v === 'with') return res(data);
        if (v !== 'without') return res(null);
        var c = Model.copy(data);
        c.slides.forEach(function (s) { s.notes = ''; });
        res(c);
      });
      dlg.showModal();
    });
  }

  /* ---------- 발표 ---------- */
  // 막힌 틀에서는 localStorage를 읽는 것만으로 오류가 나 발표 스크립트가 멈추므로, 그때는 잠깐 쓰는 저장 공간을 대신 둔다
  var STORE_SHIM = '<script>["localStorage","sessionStorage"].forEach(function(n){try{window[n].length}catch(e){var m=Object.create(null);' +
    'Object.defineProperty(window,n,{configurable:true,value:{getItem:function(k){return k in m?m[k]:null},setItem:function(k,v){m[k]=String(v)},' +
    'removeItem:function(k){delete m[k]},clear:function(){m=Object.create(null)},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}})}})<\/script>';
  // 발표 스크립트보다 먼저 돌게 머리에 넣는다(문서 선언 앞에 두면 화면 방식이 바뀐다)
  function withShim(src) {
    var m = /<head(\s[^>]*)?>/i.exec(src) || /^\s*<!doctype[^>]*>/i.exec(src);
    var at = m ? m.index + m[0].length : 0;
    return src.slice(0, at) + STORE_SHIM + src.slice(at);
  }
  // h: { app, loadFontCSS, setTeardown }
  function openPresent(deck, q, h) {
    var backTo = q.back === 'edit' ? '#/edit/' + deck.id + (q.i ? '?i=' + (+q.i || 0) : '') : '#/';
    h.app.innerHTML = '<div id="hx-show" class="hx-show"><iframe sandbox="' + SANDBOX_SHOW + '" allow="fullscreen; autoplay" title="' + esc(deck.title) + ' 발표"></iframe>' +
      '<button type="button" class="btn dark hx-exit" id="hx-exit">발표 끝내기</button></div>';
    document.title = deck.title + ' 발표';
    var frame = h.app.querySelector('iframe'), gone = false;
    function exit() {
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      location.hash = backTo;
    }
    function onMsg(e) { if (e.source === frame.contentWindow && e.data === 'pt-exit') exit(); }
    function onKey(e) { if (e.key === 'Escape') exit(); }
    window.addEventListener('message', onMsg);
    document.addEventListener('keydown', onKey);
    h.setTeardown(function () {
      gone = true;
      window.removeEventListener('message', onMsg);
      document.removeEventListener('keydown', onKey);
    });
    h.app.querySelector('#hx-exit').onclick = exit;
    var show = function (font) {
      if (gone) return;
      frame.onload = function () { frame.focus(); };
      // 틀 안에서 누른 키는 밖에서 알 수 없어, 끝내기 키만 알려 주는 작은 스크립트를 덧붙인다
      // 고치던 장부터: 주소 끝의 #s번호를 아는 발표 파일에서 통한다
      var from = +q.i || 0;
      frame.srcdoc = withShim(deck.html.src) + '<style>' + font + '</style>' +
        '<script>addEventListener("keydown",function(e){if(e.key==="Escape")parent.postMessage("pt-exit","*")},true);' +
        (from > 0 ? 'location.hash="s' + (from + 1) + '"' : '') + '<\/script>';
    };
    h.loadFontCSS().then(show, function () { show(''); });
  }

  /* ---------- 편집 ---------- */
  var EDIT_CSS =
    '[data-pt-slide]:not([data-pt-cur]){display:none!important}' +
    '[data-pt-cur]{visibility:visible!important;opacity:1!important}' +
    '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}' +
    '[contenteditable]{outline:3px solid #c2410c!important;outline-offset:4px;cursor:text;user-select:text!important;-webkit-user-select:text!important}' +
    '[data-pt-picked]{outline:4px dashed #c2410c!important;outline-offset:4px}' +
    '[data-pt-note]{display:block!important;visibility:visible!important;position:fixed!important;left:0;right:0;bottom:0;top:auto;width:auto;max-height:45%;overflow:auto;' +
    'z-index:2147483647;background:#0b1220!important;color:#f8fafc!important;padding:24px 40px!important;font-size:28px!important;line-height:1.6!important}' +
    '[data-pt-note] ul{list-style:disc;padding-left:1.2em}';

  // 화면에 올릴 사본: 스크립트와 스스로 움직이는 것들을 뺀다(원본은 그대로)
  function editCopy(doc, font) {
    var root = doc.documentElement.cloneNode(true);
    $$('script,noscript,base,iframe,frame,object,embed,meta[http-equiv],link:not([rel=stylesheet])', root).forEach(drop);
    $$('*', root).forEach(function (e) {
      Array.prototype.slice.call(e.attributes).forEach(function (a) {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name);
      });
    });
    var st = doc.createElement('style');
    st.textContent = font + EDIT_CSS;
    (root.querySelector('head') || root).appendChild(st);
    return docString(doc, root);
  }

  function nSteps(s) {
    var n = parseInt(s.getAttribute('data-steps') || '1', 10) || 1;
    $$('[data-show],[data-from]', s).forEach(function (e) {
      String(e.getAttribute('data-show') || e.getAttribute('data-from')).split(/\s+/).forEach(function (v) { if (+v > n) n = +v; });
    });
    return Math.min(50, Math.max(1, n));
  }
  // 발표 스크립트가 하는 것과 같은 방식으로 그 단계의 모습을 만든다
  function showStep(s, k) {
    $$('[data-show]', s).forEach(function (e) { e.classList.toggle('is-on', (' ' + e.getAttribute('data-show') + ' ').indexOf(' ' + k + ' ') > -1); });
    $$('[data-from]', s).forEach(function (e) { e.classList.toggle('is-on', k >= parseInt(e.getAttribute('data-from'), 10)); });
    $$('.step[data-step]', s).forEach(function (e) {
      if (+e.getAttribute('data-step') === k) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current');
    });
  }

  // 매달린 그림 하나 때문에 onload가 늦어도, 글을 다 읽으면 바로 시작한다
  function whenReady(f, fn) {
    (function look() {
      if (!f.isConnected) return;
      var d = f.contentDocument;
      if (d && d.URL === 'about:srcdoc' && d.readyState !== 'loading' && d.body) fn(d);
      else setTimeout(look, 30);
    })();
  }

  /* ---------- 글자 다듬기 ---------- */
  function textNodes(root) {
    var w = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT), out = [], n;
    while ((n = w.nextNode())) out.push(n);
    return out;
  }
  function isBr(n) { return !!n && n.nodeName === 'BR'; }
  // 글을 바로 고치는 칸은 원본의 들여쓰기·줄바꿈까지 보여 주므로, 고치기 전에 화면에서 보이던 대로 모은다
  function collapse(el, win) {
    // inline-block 단추나 숨긴 조각 옆의 띄어쓰기는 화면에 보이므로, 덩어리(block) 옆만 지운다
    var block = function (n) { return !!n && n.nodeType === 1 && /^(block|flex|grid|table|list-item|flow-root)/.test(win.getComputedStyle(n).display); };
    // 문장 속 조각을 고칠 때 가장자리 띄어쓰기는 옆 낱말과의 사이라 남긴다
    var edges = el.hasAttribute('data-pt-wrap') || win.getComputedStyle(el).display !== 'inline';
    textNodes(el).forEach(function (t) {
      if (/^(pre|break-spaces)/.test(win.getComputedStyle(t.parentNode).whiteSpace)) return;
      var v = t.nodeValue.replace(/[\t\n\r ]+/g, ' ');
      var first = edges && !t.previousSibling && t.parentNode === el, last = edges && !t.nextSibling && t.parentNode === el;
      if (first || isBr(t.previousSibling)) v = v.replace(/^ /, '');
      if (last || isBr(t.nextSibling)) v = v.replace(/ $/, '');
      if (v === ' ' && (block(t.previousSibling) || block(t.nextSibling))) v = '';
      t.nodeValue = v;
    });
  }
  // Enter로 넣은 줄바꿈 문자를 <br>로. 맨 끝에 하나 덧붙는 것은 커서 자리용이라 버린다.
  // keep: 원래 줄바꿈 문자를 그대로 보이던 요소(pre)의 번호
  function breakLines(root, keep) {
    var list = textNodes(root).filter(function (t) { return t.nodeValue; }), end = list[list.length - 1];
    var inPre = function (t) {
      for (var e = t.parentNode; e && e !== root; e = e.parentNode) if (keep[e.getAttribute('data-pt-n')]) return true;
      return false;
    };
    var atEnd = function (n) {
      for (; n !== root; n = n.parentNode) {
        for (var x = n.nextSibling; x; x = x.nextSibling) if (x.nodeType !== 3 || x.nodeValue) return false;
      }
      return true;
    };
    if (end && !inPre(end) && atEnd(end)) end.nodeValue = end.nodeValue.replace(/\n$/, '');
    list.forEach(function (t) {
      if (inPre(t)) return;
      var parts = t.nodeValue.split('\n');
      if (parts.length < 2) return;
      parts.forEach(function (p, i) {
        if (i) t.parentNode.insertBefore(root.ownerDocument.createElement('br'), t);
        if (p) t.parentNode.insertBefore(root.ownerDocument.createTextNode(p), t);
      });
      t.parentNode.removeChild(t);
    });
  }
  // 그림 속 글: 색·굵기가 다른 조각은 따로 고쳐야 모양이 남는다
  function askParts(values) {
    return new Promise(function (res) {
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg';
      dlg.innerHTML = '<form method="dialog"><h2>그림 속 글 고치기</h2>' +
        (values.length > 1 ? '<p>모양이 다른 조각마다 따로 고칩니다.</p>' : '') +
        values.map(function (v, i) { return '<input class="input" name="v" maxlength="300" value="' + esc(v).replace(/"/g, '&quot;') + '" aria-label="글 ' + (i + 1) + '">'; }).join('') +
        '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button><button class="btn primary" value="ok">바꾸기</button></div></form>';
      document.body.appendChild(dlg);
      dlg.addEventListener('close', function () {
        var out = dlg.returnValue === 'ok' ? $$('input', dlg).map(function (i) { return i.value.trim(); }) : null;
        dlg.remove();
        res(out);
      });
      dlg.showModal();
      dlg.querySelector('input').select();
    });
  }

  // 고른 장만 보이게 한다. 발표 스크립트가 붙이던 표시(on 등)를 대신 붙인다(저장에는 안 들어감)
  function showSlide(fdoc, slides, i) {
    var at = function (m) { return fdoc.querySelector('[data-pt-n="' + m.getAttribute('data-pt-n') + '"]'); };
    var s = at(slides[i]);
    if (!s) return null;
    slides.forEach(function (m) {
      var e = at(m);
      if (!e || e === fdoc.body) return;
      e.setAttribute('data-pt-slide', '');
      e.removeAttribute('data-pt-cur');
    });
    if (s !== fdoc.body) {
      s.setAttribute('data-pt-cur', '');
      s.classList.add('on', 'active', 'present', 'current');
      s.removeAttribute('hidden');
      s.removeAttribute('aria-hidden');
      if (fdoc.defaultView.getComputedStyle(s).display === 'none') s.style.display = 'block';
    }
    return s;
  }

  function hasText(el) {
    return Array.prototype.some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.nodeValue.trim(); });
  }

  // 요소 안의 그림(<image>)을 <use>가 가리키는 정의까지 따라가며 모은다
  function imagesIn(doc, node, seen, out) {
    var tag = node.tagName.toLowerCase();
    if (tag === 'image') { if (out.indexOf(node) < 0) out.push(node); return out; }
    if (tag === 'use') {
      var ref = String(node.getAttribute('href') || node.getAttributeNS(XLINK, 'href') || '');
      var target = ref.charAt(0) === '#' ? doc.getElementById(ref.slice(1)) : null;
      if (target && seen.indexOf(target) < 0) { seen.push(target); imagesIn(doc, target, seen, out); }
      return out;
    }
    for (var i = 0; i < node.children.length; i++) imagesIn(doc, node.children[i], seen, out);
    return out;
  }
  function picSrc(e) { return e.getAttribute('src') || e.getAttribute('href') || e.getAttributeNS(XLINK, 'href') || ''; }

  // h: { app, toast, ask, Store, download, safeName, loadImage, loadFontCSS, goPresent, setTeardown, back, GH, ghSync }
  function openEditor(deck, q, h) {
    var doc = master(deck.html.src), slides = findSlides(doc);
    var cur = Math.max(0, Math.min(slides.length - 1, +q.i || 0)), step = 1;
    var undoStack = [], redoStack = [], frame = null, fdoc = null, font = '', gone = false;
    var editing = null, before = null, preText = false, preInside = {}, pics = null, picTarget = null, notesOn = false;
    var saveT = null, upT = null, dirty = false, rev = 0, lastSave = Promise.resolve();
    var pending = !deck.gh || deck.updatedAt > deck.gh.at;   // GitHub에 올릴 것이 남았는지
    var wrote = new Set([deck.updatedAt]), failing = false;  // 이 화면이 읽었거나 쓴 저장본의 시각

    h.app.innerHTML =
      '<div class="hx">' +
      '<header class="bar hx-bar"><a class="btn ghost icon" href="#/" aria-label="목록으로">' + h.back() + '</a>' +
      '<h1 class="hx-title">' + esc(deck.title) + '</h1><span class="hx-tag">HTML 발표</span><div class="grow"></div>' +
      '<button type="button" class="btn ghost" id="hx-undo">실행 취소</button>' +
      '<button type="button" class="btn ghost" id="hx-redo">다시 실행</button>' +
      '<button type="button" class="btn ghost" id="hx-convert">앱 상자로 바꾸기</button>' +
      '<button type="button" class="btn ghost" id="hx-save">HTML 파일로 저장</button>' +
      '<button type="button" class="btn accent" id="hx-present">발표</button></header>' +
      '<div class="hx-body">' +
      '<nav class="hx-nav" aria-label="장 목록"><div class="hx-tools">' +
      '<button type="button" class="btn ghost small" id="hx-up">위로</button>' +
      '<button type="button" class="btn ghost small" id="hx-down">아래로</button>' +
      '<button type="button" class="btn danger-ghost small" id="hx-del">지우기</button></div>' +
      '<ol class="hx-list" id="hx-list"></ol></nav>' +
      '<main class="hx-main"><div class="hx-stage" id="hx-stage"></div>' +
      '<div class="hx-under"><div id="hx-steps" class="hx-steps" role="group" aria-label="단계"></div><div class="grow"></div>' +
      '<button type="button" class="btn ghost small" id="hx-notes" aria-pressed="false">발표 메모 고치기</button></div></main>' +
      '<aside class="hx-side" id="hx-side" aria-label="고치기"></aside>' +
      '</div><input type="file" id="hx-pic-file" accept="image/*" hidden></div>';
    document.title = deck.title + ' 편집';

    function $(s) { return h.app.querySelector(s); }
    var stage = $('#hx-stage');

    function byN(n) { return /^\d+$/.test(n) ? doc.querySelector('[data-pt-n="' + n + '"]') : null; }
    function snapshot() { return docString(doc, doc.documentElement); }

    /* ----- 저장 ----- */
    // 고치는 동안 다른 기기의 더 새 판이 들어왔으면 덮어쓰지 않고, 여기서 고친 것은 사본으로 남긴다
    function keepAsCopy() {
      deck.id = Model.uid();
      deck.title = (deck.title + ' (이 기기 사본)').slice(0, 120);
      delete deck.gh; delete deck.sample;
      deck.createdAt = deck.updatedAt;
      pending = true;
      if (!gone) {
        history.replaceState(null, '', '#/edit/' + deck.id);
        $('.hx-title').textContent = deck.title;
      }
      h.toast('다른 곳에서 더 새로 고친 판이 있어, 여기서 고친 것은 사본으로 남깁니다');
      return h.Store.put(deck);
    }
    // 저장이 끝나야 '고친 것 없음'으로 본다. 실패하면 잠시 뒤 다시 쓴다
    function save() {
      clearTimeout(saveT);
      if (!dirty) return;
      var mine = rev, id = deck.id, theirs = false;
      deck.html = { src: serialize(doc), n: slides.length };
      deck.updatedAt = Date.now();
      wrote.add(deck.updatedAt);
      lastSave = h.Store.update(id, function (old) {
        if (old && !wrote.has(old.updatedAt)) { theirs = true; return null; }
        if (old && old.gh && (!deck.gh || old.gh.at >= deck.gh.at)) deck.gh = old.gh;
        return deck;
      }).then(function () { return theirs && deck.id === id ? keepAsCopy() : null; })
        .then(function () { if (mine === rev) dirty = false; failing = false; })
        .catch(function (e) {
          if (!failing) h.toast('저장하지 못했습니다: ' + (e && e.message || '저장 공간 확인'));
          failing = true;
          pending = true;
          if (!gone) { clearTimeout(saveT); saveT = setTimeout(save, 4000); clearTimeout(upT); upT = setTimeout(function () { upload(true); }, 15000); }
        });
    }
    function upload(quiet) {
      clearTimeout(upT);
      if (!h.GH.ready() || !pending || navigator.onLine === false) return;
      pending = false;
      lastSave.then(function () { return h.ghSync(deck.id); }).then(function () {
        return h.Store.get(deck.id).then(function (d) { if (d && d.gh && (!deck.gh || d.gh.at >= deck.gh.at)) deck.gh = d.gh; });
      }).catch(function (e) { pending = true; if (!quiet) h.toast('GitHub에 올리지 못했습니다: ' + e.message); });
    }
    function changed() {
      dirty = true; pending = true; rev++;
      clearTimeout(saveT); saveT = setTimeout(save, 500);
      clearTimeout(upT); upT = setTimeout(function () { upload(true); }, 15000);
      buttons();
    }
    function push(snap) {
      undoStack.push(snap || snapshot());
      if (undoStack.length > 30) undoStack.shift();
      redoStack.length = 0;
    }
    function restore(from, to) {
      if (!from.length) return;
      endEdit();
      to.push(snapshot());
      doc = parse(from.pop());
      slides = findSlides(doc);
      cur = Math.min(cur, slides.length - 1);
      changed(); drawList(); load();
    }
    function undo() { restore(undoStack, redoStack); }
    function redo() { restore(redoStack, undoStack); }
    function buttons() {
      $('#hx-undo').disabled = !undoStack.length;
      $('#hx-redo').disabled = !redoStack.length;
      $('#hx-up').disabled = cur <= 0;
      $('#hx-down').disabled = cur >= slides.length - 1;
      $('#hx-del').disabled = slides.length < 2;
    }

    /* ----- 장 목록 ----- */
    function drawList() {
      $('#hx-list').innerHTML = slides.map(function (s, i) {
        return '<li><button type="button" data-i="' + i + '"' + (i === cur ? ' aria-current="true"' : '') + '><span>' + (i + 1) + '</span><span>' + esc(slideName(s)) + '</span></button></li>';
      }).join('');
    }
    function renameCurrent() {
      var b = $('#hx-list button[data-i="' + cur + '"] span:last-child');
      if (b) b.textContent = slideName(slides[cur]);
    }
    function select(i) {
      endEdit(); clearPick();
      cur = Math.max(0, Math.min(slides.length - 1, i)); step = 1;
      $$('#hx-list button', h.app).forEach(function (b) {
        if (+b.getAttribute('data-i') === cur) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
        else b.removeAttribute('aria-current');
      });
      apply(); buttons();
    }

    /* ----- 편집 틀 ----- */
    function fit() {
      if (!frame) return;
      var w = stage.clientWidth, ht = stage.clientHeight, k = Math.min(w / 1920, ht / 1080) || 0.3;
      frame.style.transform = 'translate(' + Math.max(0, (w - 1920 * k) / 2) + 'px,' + Math.max(0, (ht - 1080 * k) / 2) + 'px) scale(' + k + ')';
    }
    // 틀을 통째로 새로 만든다. 옛 화면이 잠깐 남아 그것을 고치는 일이 없게
    function load() {
      editing = null; pics = null; fdoc = null;
      stage.innerHTML = '';
      var f = document.createElement('iframe');
      f.id = 'hx-frame'; f.title = '고치는 화면';
      f.setAttribute('sandbox', SANDBOX_EDIT);
      var start = function (d) {
        if (f !== frame || gone) return;
        fdoc = d;
        fdoc.addEventListener('mousedown', onDown, true);
        fdoc.addEventListener('click', onClick, true);
        fdoc.addEventListener('input', onInput, true);
        fdoc.addEventListener('keydown', onFrameKey, true);
        fdoc.addEventListener('submit', function (e) { e.preventDefault(); }, true);
        apply();
      };
      frame = f;
      f.srcdoc = editCopy(doc, font);
      stage.appendChild(f);
      whenReady(f, start);
      fit(); side(); buttons();
    }
    function frameSlide() { return fdoc ? fdoc.querySelector('[data-pt-n="' + slides[cur].getAttribute('data-pt-n') + '"]') : null; }
    // 고른 장만 보이게 한다. 발표 스크립트가 붙이던 표시(on 등)를 대신 붙인다(저장에는 안 들어감)
    function apply() {
      var s = fdoc && showSlide(fdoc, slides, cur);
      if (!s) return;
      step = Math.min(step, nSteps(s));
      showStep(s, step);
      drawSteps(s);
      applyNotes();
      side();
    }
    function drawSteps(s) {
      var n = nSteps(s), out = '';
      if (n > 1) for (var k = 1; k <= n; k++) out += '<button type="button" class="btn ghost small" data-k="' + k + '" aria-pressed="' + (k === step) + '">' + k + '단계</button>';
      $('#hx-steps').innerHTML = out;
    }
    function applyNotes() {
      if (!fdoc) return;
      $$('[data-pt-note]', fdoc).forEach(function (e) { e.removeAttribute('data-pt-note'); });
      var s = frameSlide(), n = s && noteOf(s);
      $('#hx-notes').disabled = !n;
      $('#hx-notes').setAttribute('aria-pressed', String(notesOn && !!n));
      if (notesOn && n) n.setAttribute('data-pt-note', '');
    }

    /* ----- 글 고치기 ----- */
    function textTarget(t) {
      var s = frameSlide(), el = t;
      while (el && el !== s && !hasText(el)) el = el.parentElement;
      if (!el || !hasText(el) || !s.contains(el) || el.localName === 'foreignObject') return null;
      // 굵게·색 같은 조각을 눌러도 문장 전체를 고치게
      while (el !== s && el.parentElement !== s && fdoc.defaultView.getComputedStyle(el).display === 'inline' && hasText(el.parentElement)) el = el.parentElement;
      var m = byN(el.getAttribute('data-pt-n'));
      if (!m || m.querySelector('script,noscript,iframe,object,embed')) return null;
      return el;
    }
    function beginEdit(el) {
      endEdit(); clearPick();
      var host = el;
      // 단추 안에서는 글을 바로 못 고쳐서 잠깐 감싼다
      if (el.tagName === 'BUTTON') {
        host = fdoc.createElement('span');
        host.setAttribute('data-pt-wrap', '');
        while (el.firstChild) host.appendChild(el.firstChild);
        el.appendChild(host);
      }
      var win = fdoc.defaultView;
      var isPre = function (e) { return /^(pre|break-spaces)/.test(win.getComputedStyle(e).whiteSpace); };
      preText = isPre(host);
      preInside = {};
      $$('*', host).forEach(function (e) { if (isPre(e)) preInside[e.getAttribute('data-pt-n')] = true; });
      before = snapshot();
      collapse(host, win);
      host.setAttribute('contenteditable', 'plaintext-only');
      host.setAttribute('spellcheck', 'false');
      editing = host;
      side();
      return host;
    }
    function endEdit() {
      if (!editing) return;
      var el = editing;
      editing = null; before = null;
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      if (el.hasAttribute('data-pt-wrap') && el.parentNode) {
        var p = el.parentNode;
        while (el.firstChild) p.insertBefore(el.firstChild, el);
        p.removeChild(el);
      }
      side();
    }
    // 글만 원본에 옮긴다. 속성은 원본 것을 그대로 둔다(화면 사본에서 뺀 것들이 사라지지 않게)
    function writeBack(el) {
      var target = el.hasAttribute('data-pt-wrap') ? el.parentElement : el;
      var m = byN(target.getAttribute('data-pt-n'));
      if (!m) return;
      var old = {};
      $$('*', m).forEach(function (e) { old[e.getAttribute('data-pt-n')] = e; });
      var copy = el.cloneNode(true);
      if (!preText) breakLines(copy, preInside);
      m.innerHTML = copy.innerHTML;
      $$('*', m).forEach(function (e) {
        var o = old[e.getAttribute('data-pt-n')];
        if (!o || o.tagName !== e.tagName) return;
        Array.prototype.slice.call(e.attributes).forEach(function (a) { e.removeAttributeNode(a); });
        Array.prototype.forEach.call(o.attributes, function (a) { e.setAttributeNodeNS(a.cloneNode()); });
      });
    }
    function onInput(e) {
      if (!editing || !editing.contains(e.target)) return;
      if (before) { push(before); before = null; }
      writeBack(editing);
      renameCurrent();
      changed();
    }
    function svgText(t) {
      var m = byN(t.getAttribute('data-pt-n'));
      if (!m) return;
      var nodes = textNodes(m).filter(function (n) { return n.nodeValue.trim(); });
      if (!nodes.length) return;
      var old = nodes.map(function (n) { return n.nodeValue.replace(/\s+/g, ' ').trim(); });
      askParts(old).then(function (now) {
        if (!now || gone || now.join('\n') === old.join('\n')) return;
        push();
        nodes.forEach(function (n, i) {
          // 조각 사이 띄어쓰기는 그대로 둔다
          if (now[i] !== old[i]) n.nodeValue = n.nodeValue.match(/^\s*/)[0] + now[i] + n.nodeValue.match(/\s*$/)[0];
        });
        changed(); renameCurrent(); load();
      });
    }

    /* ----- 그림 ----- */
    function clearPick() {
      pics = null;
      if (fdoc) $$('[data-pt-picked]', fdoc).forEach(function (e) { e.removeAttribute('data-pt-picked'); });
    }
    function pickPicture(t) {
      var svg = t.closest('svg'), box = null;
      while (svg) { box = svg; svg = svg.parentElement && svg.parentElement.closest('svg'); }
      if (!box && t.tagName !== 'IMG') return false;
      var el = box || t, m = byN(el.getAttribute('data-pt-n'));
      if (!m) return false;
      endEdit(); clearPick();
      el.setAttribute('data-pt-picked', '');
      var from = m;
      var used = box && t.closest('use');
      if (used && byN(used.getAttribute('data-pt-n'))) from = byN(used.getAttribute('data-pt-n'));
      var list = box ? imagesIn(doc, from, [], []) : [m];
      if (box && !list.length) list = imagesIn(doc, m, [], []);
      pics = { whole: m, list: list };
      picTarget = list[0] || m;
      side();
      return true;
    }
    function sharedCount(img) {
      return slides.filter(function (s) { return s.contains(img) || imagesIn(doc, s, [], []).indexOf(img) > -1; }).length;
    }
    function setPicture(url) {
      var m = picTarget;
      if (!m || !doc.contains(m)) return;
      var tag = m.tagName.toLowerCase();
      var old = tag === 'img' || tag === 'image' ? picSrc(m).length : m.outerHTML.length;
      if (serialize(doc).length - old + url.length > MAX) { h.toast('발표가 30MB를 넘게 되어 바꾸지 않았습니다. 더 작은 그림을 골라 주세요'); return; }
      push();
      if (tag === 'img') {
        m.setAttribute('src', url); m.removeAttribute('srcset'); m.removeAttribute('sizes');
        // <picture>의 source가 남으면 옛 그림이 그대로 보인다
        if (m.parentElement.tagName === 'PICTURE') $$('source', m.parentElement).forEach(drop);
      }
      else if (tag === 'image') { m.removeAttributeNS(XLINK, 'href'); m.setAttribute('href', url); }
      else {
        // 그려 놓은 그림(svg) 전체를 사진 한 장으로 바꾼다
        var im = doc.createElement('img');
        keepDefs(m);
        im.setAttribute('src', url);
        im.setAttribute('alt', m.getAttribute('aria-label') || '');
        // 단계 넘김·꾸밈 규칙이 이 속성들을 본다
        Array.prototype.forEach.call(m.attributes, function (a) {
          if (a.name === 'id' || a.name === 'class' || a.name === 'title' || a.name.indexOf('data-') === 0) im.setAttribute(a.name, a.value);
        });
        var w = m.getAttribute('width'), ht = m.getAttribute('height');
        if (w) im.setAttribute('width', w);
        if (ht) im.setAttribute('height', ht);
        im.setAttribute('style', (m.getAttribute('style') ? m.getAttribute('style') + ';' : '') + (w || ht ? '' : 'width:100%;height:100%;') + 'object-fit:contain;max-width:100%');
        m.parentNode.replaceChild(im, m);
      }
      pics = null;
      changed(); load();
      h.toast('그림을 바꿨습니다');
    }

    /* ----- 서식 칸 ----- */
    function side() {
      var box = $('#hx-side');
      if (!pics) {
        box.innerHTML = '<h2>고치기</h2><p>' + (editing ? '글을 고치는 중입니다. 다른 곳을 누르면 끝납니다. 줄을 바꾸려면 Enter를 누릅니다.' :
          '화면에서 글을 누르면 그 자리에서 고칩니다. 그림을 누르면 바꿀 수 있습니다.') + '</p>' +
          '<p class="hx-help">고친 내용은 저절로 저장됩니다. 위치와 크기는 원본 모양 그대로 둡니다.</p>';
        return;
      }
      var whole = pics.whole, isImg = whole.tagName.toLowerCase() === 'img';
      var rows = pics.list.map(function (p, i) {
        var src = picSrc(p), n = sharedCount(p);
        return '<li>' + (/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(src) ? '<img src="' + esc(src) + '" alt="">' : '') +
          (n > 1 ? '<span>' + n + '장에 함께 쓰는 그림입니다. 바꾸면 모두 바뀝니다.</span>' : '<span>이 장의 그림입니다.</span>') +
          '<button type="button" class="btn ghost small" data-pic="' + i + '">이 그림 바꾸기</button></li>';
      }).join('');
      box.innerHTML = '<h2>그림</h2>' + (rows ? '<ul class="hx-pics">' + rows + '</ul>' : '<p>직접 그린 그림입니다. 사진이나 그림 파일로 통째로 바꿀 수 있습니다.</p>') +
        (isImg ? '' : '<button type="button" class="btn ghost small" data-pic="whole">그려 놓은 그림 전체를 파일로 바꾸기</button>');
    }

    /* ----- 틀 안 누르기·키 ----- */
    function onDown(e) {
      var t = e.target;
      if (!t.closest || (editing && editing.contains(t))) return;
      endEdit();
      // 그림(svg) 안에 넣은 보통 글(foreignObject)은 글로 고친다
      if ((t.closest('svg') && !t.closest('foreignObject')) || t.tagName === 'IMG') return;
      var el = textTarget(t);
      // 누르는 순간 고칠 수 있게 해야 커서가 누른 자리에 선다
      if (el) beginEdit(el);
    }
    function onClick(e) {
      var t = e.target;
      if (!t.closest) return;
      e.preventDefault();
      if (editing && editing.contains(t)) return;
      var stepBtn = t.closest('.step[data-step]');
      if (editing) {
        editing.focus();
        var sel = fdoc.getSelection();
        if (!sel.rangeCount || !editing.contains(sel.anchorNode)) {
          var r = fdoc.caretRangeFromPoint ? fdoc.caretRangeFromPoint(e.clientX, e.clientY) : null;
          if (!r || !editing.contains(r.startContainer)) { r = fdoc.createRange(); r.selectNodeContents(editing); r.collapse(false); }
          sel.removeAllRanges(); sel.addRange(r);
        }
        if (stepBtn) setStep(+stepBtn.getAttribute('data-step'));
        return;
      }
      if (t.closest('text')) { svgText(t.closest('text')); return; }
      if (!pickPicture(t)) { clearPick(); side(); }
    }
    function onFrameKey(e) {
      var key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); exportNow(); return; }
      if (editing) { if (e.key === 'Escape') { editing.blur(); endEdit(); } return; }
      shortcuts(e);
    }
    function shortcuts(e) {
      var key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 'PageDown') { e.preventDefault(); select(cur + 1); }
      else if (e.key === 'PageUp') { e.preventDefault(); select(cur - 1); }
    }
    function setStep(k) {
      var s = frameSlide();
      if (!s) return;
      step = k; showStep(s, k); drawSteps(s);
    }
    function exportNow() {
      endEdit(); save();
      h.download(h.safeName(deck.title) + '.html', serialize(doc), 'application/octet-stream');
    }

    /* ----- 앱 상자로 바꾸기(f-html-conv.js) ----- */
    var converting = false;
    function convert() {
      if (converting) return;
      endEdit(); save();
      h.ask('앱 상자로 바꿔 새 발표를 만들까요?', {
        text: '글·그림·표를 앱에서 옮기고 키울 수 있게 됩니다. 글꼴이 조금 달라질 수 있고(줄은 원본에서 보이던 자리에서 나눕니다), 그린 그림은 한 장의 그림이 되며, 누르면 나오는 효과는 앱 방식으로 바뀝니다. 원본 HTML 발표는 그대로 남습니다.',
        ok: '만들기'
      }).then(function (ok) {
        if (ok === null || gone) return;
        converting = true;
        var btn = $('#hx-convert');
        btn.disabled = true;
        var kit = { master: master, findSlides: findSlides, editCopy: editCopy, showSlide: showSlide, showStep: showStep, nSteps: nSteps, noteOf: noteOf, whenReady: whenReady, sandbox: SANDBOX_EDIT };
        var src = serialize(doc);
        PtHtmlConv.convert(src, font, kit, function (i, n) {
          if (!gone) btn.textContent = '바꾸는 중 ' + i + '/' + n;
          return !gone;
        }).then(function (r) {
          if (gone) return;
          var made = h.newDeck((deck.title + ' (앱 상자)').slice(0, 120), r.slides);
          return h.Store.put(made).then(function () {
            h.toast(r.failed ? '새 발표를 만들었습니다. 그림 ' + r.failed + '개는 옮기지 못했습니다' : '새 발표를 만들었습니다');
            location.hash = '#/edit/' + made.id;
          });
        }).catch(function (e) {
          if (!gone) h.toast('바꾸지 못했습니다: ' + (e && e.message || '알 수 없는 오류'));
        }).then(function () {
          converting = false;
          if (!gone) { btn.disabled = false; btn.textContent = '앱 상자로 바꾸기'; }
        });
      });
    }

    /* ----- 화면 단추 ----- */
    function move(d) {
      var j = cur + d;
      if (j < 0 || j >= slides.length) return;
      endEdit(); push();
      var a = unit(slides[cur]), b = unit(slides[j]);
      if (a.parentNode === b.parentNode) b.parentNode.insertBefore(a, d < 0 ? b : b.nextSibling);
      else {
        // 서로 다른 묶음에 있으면 두 장의 자리만 맞바꾼다
        var x = slides[cur], y = slides[j], mark = doc.createTextNode('');
        x.parentNode.replaceChild(mark, x);
        y.parentNode.replaceChild(x, y);
        mark.parentNode.replaceChild(y, mark);
      }
      slides = findSlides(doc); cur = j;
      changed(); drawList(); load();
    }
    // 장 하나만 감싼 틀은 장과 함께 옮기고 지운다
    function unit(s) {
      var u = s;
      while (u !== doc.body && u.parentNode !== doc.body && Array.prototype.every.call(u.parentNode.childNodes, function (n) {
        return n === u || n.nodeType === 8 || (n.nodeType === 3 && !n.nodeValue.trim());
      })) u = u.parentNode;
      return u;
    }
    // 지우는 부분에 정의된 그림 조각을 다른 곳에서 쓰면 남겨 둔다
    function keepDefs(slide) {
      var holder = null, moved = true;
      while (moved) {
        moved = false;
        var root = doc.documentElement.cloneNode(true);
        var gone2 = root.querySelector('[data-pt-n="' + slide.getAttribute('data-pt-n') + '"]');
        if (gone2) drop(gone2);
        var rest = root.outerHTML;
        $$('[id]', slide).forEach(function (e) {
          if (e.namespaceURI !== 'http://www.w3.org/2000/svg' || !slide.contains(e)) return;
          var id = e.getAttribute('id');
          var name = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), q = '\\s*(?:"|\'|&quot;)?\\s*';
          var used = new RegExp('url\\(' + q + '#' + name + q + '\\)|href="#' + name + '"').test(rest);
          if (!used) return;
          if (!holder) {
            holder = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
            holder.setAttribute('width', '0'); holder.setAttribute('height', '0');
            holder.setAttribute('style', 'position:absolute'); holder.setAttribute('aria-hidden', 'true');
            holder.appendChild(doc.createElementNS('http://www.w3.org/2000/svg', 'defs'));
            holder.setAttribute('data-pt-n', 'k' + Date.now());
            slide.parentNode.insertBefore(holder, slide);
          }
          holder.firstChild.appendChild(e);
          moved = true;
        });
      }
    }
    function remove() {
      if (slides.length < 2) return;
      endEdit();
      h.ask((cur + 1) + '장을 지울까요?', { text: '「실행 취소」로 되돌릴 수 있습니다.', ok: '지우기', danger: true }).then(function (ok) {
        if (ok === null || gone) return;
        push();
        var s = unit(slides[cur]);
        keepDefs(s);
        drop(s);
        slides = findSlides(doc); cur = Math.min(cur, slides.length - 1); step = 1;
        changed(); drawList(); load();
      });
    }

    $('#hx-list').onclick = function (e) { var b = e.target.closest('button[data-i]'); if (b) select(+b.getAttribute('data-i')); };
    $('#hx-up').onclick = function () { move(-1); };
    $('#hx-down').onclick = function () { move(1); };
    $('#hx-del').onclick = remove;
    $('#hx-undo').onclick = undo;
    $('#hx-redo').onclick = redo;
    $('#hx-save').onclick = exportNow;
    $('#hx-convert').onclick = convert;
    $('#hx-present').onclick = function () { endEdit(); save(); h.goPresent(deck.id, cur, 'edit'); };
    $('#hx-steps').onclick = function (e) { var b = e.target.closest('button[data-k]'); if (b) { endEdit(); setStep(+b.getAttribute('data-k')); } };
    $('#hx-notes').onclick = function () { endEdit(); notesOn = !notesOn; applyNotes(); };
    $('#hx-side').onclick = function (e) {
      var b = e.target.closest('button[data-pic]');
      if (!b || !pics) return;
      var k = b.getAttribute('data-pic');
      picTarget = k === 'whole' ? pics.whole : pics.list[+k];
      $('#hx-pic-file').click();
    };
    $('#hx-pic-file').onchange = function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      h.loadImage(f).then(function (url) { if (!gone) setPicture(url); }).catch(function (x) { h.toast(x.message); });
    };

    function onKey(e) {
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); exportNow(); return; }
      shortcuts(e);
    }
    function onHide() { if (document.visibilityState === 'hidden') { save(); upload(true); } }
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    window.addEventListener('resize', fit);
    h.setTeardown(function () {
      endEdit(); save(); upload(false); gone = true;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      window.removeEventListener('resize', fit);
    });

    drawList(); buttons(); side();
    var start = function (css) { if (gone) return; font = css; load(); select(cur); };
    h.loadFontCSS().then(start, function () { start(''); });
  }

  return { isHtml: isHtml, importFile: importFile, askNotes: askNotes, openEditor: openEditor, openPresent: openPresent, findSlides: findSlides };
})();
