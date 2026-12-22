/* 발표 도구: 목록 · 편집 · 발표 화면 */
(function () {
  'use strict';
  Render.injectCSS();
  var APP_VERSION = '2026. 12. 23. (20)';

  var app = document.getElementById('app');
  var esc = Render.esc;
  var teardown = null;          // 화면을 바꿀 때 정리할 일
  var chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pt-sync') : null;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(t) {
    var d = new Date(t);
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function debounce(fn, ms) {
    var t; var f = function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); };
    f.flush = function () { clearTimeout(t); fn(); };
    f.cancel = function () { clearTimeout(t); };
    return f;
  }

  function newSlide(layout, data) {
    var s = { id: uid(), layout: layout || 'text', title: '', body: '', caption: '', number: '', label: '', label2: '', body2: '', image: '', fit: 'cover', notes: '' };
    if (data) for (var k in data) s[k] = data[k];
    return s;
  }
  function newDeck(title, slides) {
    var now = Date.now();
    return { id: uid(), version: 2, title: title || '제목 없는 발표', theme: 'light', createdAt: now, updatedAt: now,
      slides: slides || [Model.newSlide(Model.layout('title', { title: title || '' }))] };
  }

  /* ---------- 알림·확인 ---------- */
  var toastEl = document.createElement('div');
  toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastEl);
  var toastT;
  function toast(msg, action) {
    clearTimeout(toastT);
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button type="button" class="btn small">' + esc(action.label) + '</button>' : '');
    toastEl.classList.add('show');
    if (action) $('button', toastEl).onclick = function () { toastEl.classList.remove('show'); action.run(); };
    toastT = setTimeout(function () { toastEl.classList.remove('show'); }, action ? 6000 : 2600);
  }

  function ask(title, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg';
      dlg.innerHTML = '<form method="dialog"><h2>' + esc(title) + '</h2>' +
        (opts.text ? '<p>' + esc(opts.text) + '</p>' : '') +
        (opts.input != null ? '<input class="input" name="v" maxlength="' + (opts.max || 120) + '" value="' + esc(opts.input) + '" aria-label="' + esc(title) + '">' : '') +
        '<div class="dlg-act"><button class="btn ghost" value="cancel">취소</button><button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" value="ok">' + esc(opts.ok || '확인') + '</button></div></form>';
      document.body.appendChild(dlg);
      dlg.addEventListener('close', function () {
        var ok = dlg.returnValue === 'ok';
        var v = opts.input != null ? $('input', dlg).value.trim() : true;
        dlg.remove();
        res(ok ? v : null);
      });
      dlg.showModal();
      var inp = $('input', dlg);
      if (inp) { inp.focus(); inp.select(); }
    });
  }

  // 작은 펼침 메뉴
  function menu(anchor, items) {
    closeMenu();
    items = items.filter(Boolean);
    var m = document.createElement('div');
    m.className = 'menu'; m.setAttribute('role', 'menu');
    m.innerHTML = items.map(function (it, i) {
      return it === '-' ? '<hr>' : '<button type="button" role="menuitem" data-i="' + i + '"' + (it.danger ? ' class="danger"' : '') + '>' + esc(it.label) + '</button>';
    }).join('');
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    var left = Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8);
    var top = r.bottom + 6;
    if (top + m.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - m.offsetHeight - 6);
    m.style.left = Math.max(8, left) + 'px'; m.style.top = top + 'px';
    m.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]'); if (!b) return;
      closeMenu(); items[+b.dataset.i].run();
    });
    m.addEventListener('keydown', function (e) {
      var bs = $$('button', m), i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      if (e.key === 'Escape') { closeMenu(); anchor.focus(); }
    });
    $('button', m).focus();
    var tm = setTimeout(function () { document.addEventListener('pointerdown', outside); }, 0);
    function outside(e) { if (!m.contains(e.target)) closeMenu(); }
    // 열자마자 닫혀도 바깥 누름 감시가 남지 않게 예약도 함께 지운다
    closeMenu.cur = { el: m, off: function () { clearTimeout(tm); document.removeEventListener('pointerdown', outside); } };
  }
  function closeMenu() { if (closeMenu.cur) { closeMenu.cur.off(); closeMenu.cur.el.remove(); closeMenu.cur = null; } }

  /* ---------- 파일 주고받기 ---------- */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function safeName(t) { return String(t || '발표').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60); }

  function exportJSON(decks, name) {
    download(name, JSON.stringify({ app: 'pt-tool', version: 1, exportedAt: new Date().toISOString(), decks: decks.map(plainDeck) }), 'application/json');
  }

  // 내보낸 HTML이 어느 컴퓨터에서나 같은 글꼴로 보이도록 글꼴 파일을 파일 안에 넣는다.
  // 앱이 저장해 둔 글꼴을 쓰므로 인터넷이 없어도 된다. 못 읽으면 글꼴 없이 내보낸다.
  var fontCSS = null;
  function loadFontCSS() {
    if (fontCSS) return Promise.resolve(fontCSS);
    return fetch('fonts/PretendardVariable.woff2').then(function (r) {
      if (!r.ok) throw new Error('font');
      return r.blob();
    }).then(function (b) {
      return new Promise(function (ok, no) {
        var fr = new FileReader();
        fr.onload = function () { ok(fr.result); }; fr.onerror = no;
        fr.readAsDataURL(b);
      });
    }).then(function (url) {
      fontCSS = '@font-face{font-family:"Pretendard Variable";font-weight:45 920;font-style:normal;font-display:block;' +
        'src:url(' + url.replace(/^data:[^;,]*/, 'data:font/woff2') + ') format("woff2")}';
      return fontCSS;
    });
  }

  function exportHTML(deck) {
    // 가져온 HTML 발표는 그 파일 그대로가 결과물이다(f-html.js)
    if (PtHtml.isHtml(deck)) return download(safeName(deck.title) + '.html', deck.html.src, 'application/octet-stream');
    return PtHtml.askNotes(plainDeck(deck)).then(function (data) {
      if (!data) return;
      return loadFontCSS().then(function (f) { buildHTML(deck, f, data); }, function () {
        buildHTML(deck, '', data);
        toast('글꼴을 읽지 못해 글꼴 없이 내보냈습니다. 다른 컴퓨터에서는 맑은 고딕으로 보일 수 있습니다');
      });
    });
  }

  // saved: 파일 안에 함께 담는 발표 자료(다시 가져와 고칠 수 있게)
  function buildHTML(deck, font, saved) {
    var pages = deck.slides.map(function (s, i) {
      var t = Model.slideTitle(s);
      return Render.slideHTML(s, deck.theme, { play: true, label: (i + 1) + '번 슬라이드' + (t ? ': ' + t : ''), deck: deck, index: i });
    });
    var printPages = deck.slides.map(function (s, i) { return '<div class="pp">' + Render.slideHTML(s, deck.theme, { deck: deck, index: i }) + '</div>'; }).join('');
    var so = showOpts(deck);
    var data = JSON.stringify({ pages: pages, ids: deck.slides.map(function (s) { return s.id; }), hidden: so.hidden, auto: so.auto, autoEach: so.autoEach, loop: so.loop }).replace(/</g, '\\u003c');
    var html = '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(deck.title) + '</title><style>' + font + Render.CSS +
      'html,body{margin:0;height:100%;background:#000;overflow:hidden}#stage{position:fixed;inset:0;overflow:hidden;touch-action:pan-y;user-select:none}' +
      '.bar{position:fixed;left:0;bottom:0;height:6px;background:#c2410c;transition:width .3s}' +
      '.num{position:fixed;right:16px;bottom:14px;color:#fff;font:600 15px system-ui;background:rgba(0,0,0,.5);padding:4px 10px;border-radius:4px}#print{display:none}' +
      '.ai{position:fixed;left:16px;bottom:14px;color:#fff;font:600 15px system-ui;background:rgba(0,0,0,.5);padding:4px 10px;border-radius:4px}.ai[hidden]{display:none}' +
      '@media print{html,body{overflow:visible;background:#fff}#stage,.bar,.num,.ai{display:none}#print{display:block}.pp{position:relative;width:16in;height:9in;page-break-after:always;--s:.8;--ox:0px;--oy:0px;overflow:hidden}@page{size:16in 9in;margin:0}}' +
      '</style></head><body><div id="stage" aria-live="polite"></div><div id="print">' + printPages + '</div><div class="bar"></div><div class="num"></div><div class="ai" hidden></div>' +
      '<script type="application/json" id="pt-deck">' + JSON.stringify(saved).replace(/</g, '\\u003c') + '<\/script>' +
      '<script>' + PtPlayer.toString() + '\n' + Render.ytPoster.toString() + '\n(function(){var D=' + data + ',n=D.pages.length,st=document.getElementById("stage");' +
      // 파일로 열면 유튜브가 '동영상 플레이어 구성 오류'를 내므로 미리보기 그림(누르면 유튜브 새 창)으로 바꾼다
      'if(location.protocol==="file:")D.pages=D.pages.map(function(h){return h.replace(/<iframe class="md" src="https:\\/\\/www\\.youtube-nocookie\\.com\\/embed\\/([\\w-]+)[^"]*" title="([^"]*)"[^>]*><\\/iframe>(<a class="md-yt"[^>]*>[^<]*<\\/a>)?/g,function(m,id,t){return ytPoster(id,t)})});' +
      'function sc(){var w=innerWidth,h=innerHeight,s=Math.min(w/1920,h/1080);st.style.setProperty("--s",s);st.style.setProperty("--ox",(w-1920*s)/2+"px");st.style.setProperty("--oy",(h-1080*s)/2+"px")}sc();onresize=sc;' +
      'var P=PtPlayer(st,{n:n,ids:D.ids,hidden:D.hidden,auto:D.auto,autoEach:D.autoEach,loop:D.loop,reduce:matchMedia("(prefers-reduced-motion: reduce)").matches,html:function(i){return D.pages[i]},' +
      'onchange:function(i){var p=P.pos();document.querySelector(".bar").style.width=(p.k/(p.n||1)*100)+"%";document.querySelector(".num").textContent=p.k+" / "+p.n+(p.hidden?" (숨긴 장)":"")}});' +
      'var ai=document.querySelector(".ai");function au(){ai.textContent=P.autoOn?"자동 넘김 중 (S: 멈춤)":"자동 넘김 멈춤 (S: 이어 하기)"}if(P.hasAuto()){ai.hidden=false;au()}' +
      'onkeydown=function(e){if(e.target.closest&&e.target.closest("[data-click],[data-media]")&&(e.key==="Enter"||e.key===" "))return;if(["ArrowRight","ArrowDown","PageDown"," ","Enter"].indexOf(e.key)>-1){e.preventDefault();P.next()}else if(["ArrowLeft","ArrowUp","PageUp","Backspace"].indexOf(e.key)>-1){P.prev()}else if(e.key==="Home")P.go(0);else if(e.key==="End")P.go(n-1);else if((e.key==="s"||e.key==="S")&&P.hasAuto()){P.setAuto();au()}else if(e.key==="f"||e.key==="F"){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()}};' +
      'var x0=null;st.onpointerdown=function(e){x0=e.clientX};st.onpointerup=function(e){if(x0==null)return;var d=e.clientX-x0;x0=null;if(Math.abs(d)>50){d<0?P.next():P.prev();return}if(P.target(e))return;e.clientX>innerWidth/3?P.next():P.prev()};P.go(Math.max(0,D.hidden.indexOf(false)))})();' +
      '<\/script></body></html>';
    // text/html 로 만들면 내려받지 않고 여는 브라우저에서 앱 주소로 실행되어 저장한 토큰을 읽을 수 있다
    download(safeName(deck.title) + '.html', html, 'application/octet-stream');
  }

  function printDeck(deck) {
    if (window.PtPrint) return window.PtPrint.open(deck);   // 인쇄 옵션 창(f-print.js). 없으면 아래 예전 방식
    var root = document.createElement('div');
    root.id = 'print-root';
    root.innerHTML = deck.slides.map(function (s, i) {
      return '<div class="print-page">' + Render.slideHTML(s, deck.theme, { deck: deck, index: i }) + '</div>';
    }).join('');
    document.body.appendChild(root);
    document.body.classList.add('printing');
    var done = function () { root.remove(); document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); setTimeout(function () { if (document.getElementById('print-root')) done(); }, 1000); }, 100);
  }

  function readJSONFile(file) {
    return file.text().then(function (t) {
      var data = JSON.parse(t);
      var decks = Array.isArray(data) ? data : data.decks ? data.decks : data.slides ? [data] : [];
      if (!decks.length) throw new Error('발표가 들어 있지 않은 파일입니다');
      return decks.filter(function (d) { return d && Array.isArray(d.slides); }).map(function (d) { return cleanDeck(d, false); });
    });
  }

  // 파일에서 읽은 발표를 앱 형식으로 정리한다. keepId면 id·날짜를 그대로 둔다(동기화용).
  function cleanDeck(d, keepId) {
    var nd = newDeck(String(d.title || '가져온 발표').slice(0, 120), d.slides.map(Model.cleanSlide));
    if (Render.THEMES.some(function (t) { return t.id === d.theme; })) nd.theme = d.theme;
    Model.cleanDeckFields(d, nd);   // 기능 파일이 등록한 발표 전체 항목(GitHub에서 받아 합칠 때도 이 길을 지난다)
    // HTML 발표(f-html.js)는 장이 없는 것이 정상
    if (!nd.slides.length && !PtHtml.isHtml(nd)) nd.slides.push(Model.newSlide(Model.layout('title')));
    if (keepId && /^[a-z0-9]{6,40}$/.test(d.id || '')) {
      nd.id = d.id;
      if (typeof d.createdAt === 'number') nd.createdAt = d.createdAt;
      if (typeof d.updatedAt === 'number') nd.updatedAt = d.updatedAt;
    }
    return nd;
  }

  /* ---------- GitHub 저장소와 맞추기(동기화) ----------
     저장소 폴더에 발표 하나당 파일 하나(제목__id.json). 같은 발표가 양쪽에서 바뀌었으면 나중에 고친 쪽을 남긴다. */
  var ghQueue = Promise.resolve(), ghLast = +localStorage.getItem('pt-gh-last') || 0;
  function plainDeck(d) {
    var o = { app: 'pt-tool', version: 2, id: d.id, title: d.title, theme: d.theme, createdAt: d.createdAt, updatedAt: d.updatedAt, slides: d.slides };
    Model.deckFields().forEach(function (k) { if (d[k] !== undefined) o[k] = d[k]; });
    return o;
  }
  // HTML 발표는 이름을 .html.json 으로 둔다. 17판까지의 앱이 빈 발표로 읽어 덮어쓰지 않게(그 앱은 이 이름을 모른다)
  function ghPath(d) { return GH.folder() + '/' + safeName(d.title).replace(/\s+/g, '_') + '__' + d.id + (PtHtml.isHtml(d) ? '.html' : '') + '.json'; }
  function ghId(name) { var m = /__([a-z0-9]{6,40})(\.html)?\.json$/i.exec(name); return m ? m[1] : null; }
  // 맞추는 동안에도 고칠 수 있으므로, 처음에 읽은 발표를 다시 쓰지 않고 저장된 것에 올린 기록만 적는다
  function markSynced(id, gh) {
    return Store.update(id, function (now) { if (!now) return null; now.gh = gh; return now; });
  }

  // 예전 판이 남긴 올린 기록에는 위치가 없다. 지금 연결된 폴더에 올린 기록이면 지금 위치로, 그 밖에는(연결을 끊었던 경우 등)
  // '?'(모름)로 확정한다. 모름은 어느 위치와도 같지 않아 지우지 않는다. 설정을 바꾸기 전과 맞추기를 시작할 때 부른다
  function stampTarget() {
    var ready = GH.ready(), to = GH.target(), folder = GH.folder();
    return Store.all().then(function (list) {
      return (list || []).reduce(function (p, d) {
        if (!d.gh || d.gh.to) return p;
        var path = String(d.gh.path), here = ready && path.slice(0, path.lastIndexOf('/')) === folder;
        return p.then(function () {
          return Store.update(d.id, function (now) { if (!now || !now.gh || now.gh.to) return null; now.gh.to = here ? to : '?'; return now; });
        });
      }, Promise.resolve());
    });
  }

  function ghUpload(d, r) {
    var to = GH.target(), path = ghPath(d), text = JSON.stringify(plainDeck(d), null, 1), at = d.updatedAt;
    var msg = '발표 저장: ' + d.title;
    var renamed = !!r && r.path !== path;
    // 새 이름으로 올린 기록을 먼저 남긴다. 옛 파일 지우기에 실패하면 다음 맞춤 때 정리한다
    return GH.write(path, text, renamed || !r ? null : r.sha, msg)
      .then(function (sha) { return markSynced(d.id, { path: path, sha: sha, at: at, to: to }); })
      .then(function () { return renamed ? GH.remove(r.path, r.sha, '발표 이름 바뀜: ' + d.title) : null; });
  }
  function removeFiles(files, msg) {
    return files.reduce(function (p, f) { return p.then(function () { return GH.remove(f.path, f.sha, msg); }); }, Promise.resolve());
  }
  // 같은 발표의 파일이 둘 이상이면(이름 바꾸다 끊긴 경우 등) 나중에 고친 것만 남기고 그 파일을 돌려준다
  function newest(files, id) {
    if (files.length < 2) return Promise.resolve(files[0]);
    return Promise.all(files.map(function (f) {
      return GH.read(f.path).then(function (rd) { return { f: f, d: rd && rd.id === id ? rd : null }; });
    })).then(function (list) {
      // 고친 시각이 같으면 지금 이름과 같은 파일을 남긴다
      var mine = list.filter(function (x) { return x.d; }).map(function (x) {
        return { f: x.f, at: +x.d.updatedAt || 0, here: x.f.path === ghPath(cleanDeck(x.d, true)) };
      });
      mine.sort(function (a, b) { return (b.at - a.at) || (b.here - a.here); });
      if (!mine.length) return files[0];
      return removeFiles(mine.slice(1).map(function (x) { return x.f; }), '겹친 발표 파일 정리').then(function () { return mine[0].f; });
    });
  }

  // 발표 하나 맞추기. 맞추기를 시작한 뒤에 지우거나 고쳤을 수 있으니 지금 저장된 것을 본다
  function syncOne(id, files, anyRemote, res, to) {
    return Store.get(id).then(function (d) {
      // 맞추는 중에 저장 위치를 바꿨으면 그만둔다. 다음 맞춤이 새 위치로 다시 본다
      if (!d || GH.deleted().indexOf(id) > -1 || GH.target() !== to) return null;
      // 손대지 않은 예시 발표는 올리지 않는다. 저장소에 이미 발표가 있으면 이 기기의 예시는 치운다
      if (d.sample && d.updatedAt === d.createdAt && !d.gh && !files.length) return anyRemote ? Store.remove(id) : null;
      return newest(files, id).then(function (r) {
        var changed = !d.gh || d.updatedAt > d.gh.at;
        if (!r) {
          // 다른 기기에서 지운 발표: 이 위치에 올렸던 것이고 여기서 고친 게 없으면 여기서도 지운다.
          // 다른 위치에 올렸던 것(폴더·저장소를 바꾼 경우)은 지우지 않고 새 위치에 올린다
          if (d.gh && d.gh.sha && d.gh.to === to && !changed) return Store.remove(id).then(function () { res.del++; });
          return ghUpload(d, null).then(function () { res.up++; });
        }
        if (d.gh && d.gh.sha === r.sha) {
          if (changed || d.gh.path !== ghPath(d)) return ghUpload(d, r).then(function () { res.up++; });
          return d.gh.to === to ? null : markSynced(id, { path: d.gh.path, sha: d.gh.sha, at: d.gh.at, to: to });
        }
        return GH.read(r.path).then(function (rd) {
          var nd = cleanDeck(rd, true);
          if (nd.id !== id) return null;
          return Store.get(id).then(function (now) {
            if (!now) return null;
            if (nd.updatedAt > now.updatedAt) {
              nd.gh = { path: r.path, sha: r.sha, at: nd.updatedAt, to: to };
              return Store.update(id, function (cur) { return cur && nd.updatedAt > cur.updatedAt ? nd : null; })
                .then(function (put) { if (put) res.down++; });
            }
            if (now.updatedAt > nd.updatedAt || r.path !== ghPath(now)) return ghUpload(now, r).then(function () { res.up++; });
            return markSynced(id, { path: r.path, sha: r.sha, at: now.updatedAt, to: to });
          });
        });
      });
    });
  }

  // onlyId를 주면 그 발표 하나만 맞춘다
  function ghSync(onlyId) {
    var run = function () {
      var res = { up: 0, down: 0, del: 0 }, failed = null;
      var to;
      return stampTarget().then(function () {
        to = GH.target();
        return Promise.all([GH.list(), Store.all()]);
      }).then(function (v) {
        var remote = Object.create(null), locals = v[1] || [];
        v[0].forEach(function (f) { var id = ghId(f.name); if (id) (remote[id] = remote[id] || []).push(f); });
        var steps = [];
        // 이 기기에서 지운 발표는 저장소에서도 지운다
        var deleted = GH.deleted();
        deleted.forEach(function (id) {
          if (onlyId && id !== onlyId) return;
          var files = remote[id] || []; delete remote[id];
          steps.push(function () {
            if (GH.target() !== to) return null;
            return removeFiles(files, '발표 삭제').then(function () { GH.markDeleted(id, false); if (files.length) res.del++; });
          });
        });
        locals.forEach(function (d) {
          if (onlyId && d.id !== onlyId) return;
          var files = remote[d.id] || []; delete remote[d.id];
          if (deleted.indexOf(d.id) < 0) steps.push(function () { return syncOne(d.id, files, v[0].length, res, to); });
        });
        // 저장소에만 있는 발표는 받아 온다
        if (!onlyId) Object.keys(remote).forEach(function (id) {
          steps.push(function () {
            return newest(remote[id], id).then(function (r) {
              return GH.read(r.path).then(function (rd) {
                if (!rd || !Array.isArray(rd.slides) || GH.deleted().indexOf(id) > -1 || GH.target() !== to) return;
                var nd = cleanDeck(rd, true);
                if (nd.id !== id) return;
                nd.gh = { path: r.path, sha: r.sha, at: nd.updatedAt, to: to };
                return Store.put(nd).then(function () { res.down++; });
              });
            });
          });
        });
        // 같은 브랜치에 동시에 쓰면 충돌하므로 하나씩 차례로. 하나가 실패해도 나머지는 맞춘다
        return steps.reduce(function (p, f) { return p.then(f).catch(function (e) { failed = failed || e; }); }, Promise.resolve()).then(function () {
          if (failed) throw failed;
          ghLast = Date.now(); localStorage.setItem('pt-gh-last', String(ghLast));
          return res;
        });
      });
    };
    ghQueue = ghQueue.catch(function () {}).then(run);
    return ghQueue;
  }
  function syncMsg(r) {
    var parts = [];
    if (r.down) parts.push('받음 ' + r.down);
    if (r.up) parts.push('올림 ' + r.up);
    if (r.del) parts.push('지움 ' + r.del);
    return parts.length ? 'GitHub와 맞췄습니다(' + parts.join(', ') + ')' : 'GitHub와 이미 같습니다';
  }

  // GitHub 저장 설정 화면
  function ghSettings() {
    return new Promise(function (res) {
      var c = GH.cfg() || {};
      var dlg = document.createElement('dialog');
      dlg.className = 'dlg wide';
      dlg.innerHTML = '<form method="dialog" id="ghf"><h2>GitHub 저장소에 발표 저장</h2>' +
        '<p>발표를 비공개 GitHub 저장소에 올려 두고, 다른 기기에서 같은 설정을 넣으면 그대로 받아 옵니다. 저장소나 폴더를 바꾸면 이 기기의 발표를 새 위치에 올립니다.</p>' +
        '<label class="lbl">저장소(소유자/이름)<input class="input" name="repo" required placeholder="소유자/저장소 이름" value="' + esc(c.repo || '') + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<div class="row2"><label class="lbl">폴더<input class="input" name="folder" value="' + esc(c.folder || '발표자료') + '"></label>' +
        '<label class="lbl">브랜치(비우면 기본)<input class="input" name="branch" value="' + esc(c.branch || '') + '" autocapitalize="off" spellcheck="false"></label></div>' +
        '<label class="lbl">토큰<input class="input" name="token" type="password" ' + (c.token ? 'placeholder="저장되어 있음. 바꿀 때만 입력"' : 'required placeholder="github_pat_로 시작"') + ' autocomplete="off"></label>' +
        '<details class="help"><summary>토큰 만드는 방법</summary><ol>' +
        '<li>GitHub에서 Settings, Developer settings, Personal access tokens, Fine-grained tokens로 들어가 Generate new token</li>' +
        '<li>Repository access: Only select repositories에서 발표를 저장할 저장소 하나만 고르기</li>' +
        '<li>Permissions: Contents를 Read and write로. 다른 권한은 주지 않기</li>' +
        '<li>Expiration(만료일)을 정하고, 만든 토큰을 위 칸에 붙여넣기</li></ol></details>' +
        '<p class="warn">토큰은 이 기기의 브라우저 안에만 저장됩니다. 여러 사람이 쓰는 컴퓨터에서는 다 쓴 뒤 "연결 끊기"를 눌러 주세요. 기기를 잃어버리면 GitHub에서 토큰을 바로 지우면 됩니다.</p>' +
        '<p class="err" id="gherr" role="alert"></p>' +
        '<div class="dlg-act">' + (c.token ? '<button class="btn danger-ghost" type="button" id="ghoff">연결 끊기</button><span class="grow"></span>' : '') +
        '<button class="btn ghost" value="cancel" formnovalidate>취소</button><button class="btn primary" type="submit" id="ghok">연결 확인 후 저장</button></div></form>';
      document.body.appendChild(dlg);
      var f = $('#ghf', dlg), out = null;
      f.addEventListener('submit', function (e) {
        if (e.submitter && e.submitter.value === 'cancel') return;
        e.preventDefault();
        var nc = {
          repo: f.repo.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, ''),
          folder: f.folder.value.trim() || '발표자료',
          branch: f.branch.value.trim(),
          token: f.token.value.trim() || c.token || ''
        };
        if (!/^[\w.-]+\/[\w.-]+$/.test(nc.repo)) { $('#gherr', dlg).textContent = '저장소는 "소유자/이름" 모양으로 적어 주세요.'; return; }
        $('#ghok', dlg).disabled = true; $('#gherr', dlg).textContent = '연결 확인 중';
        GH.test(nc).then(function (info) {
          nc.branch = info.branch;
          return stampTarget().then(function () {
            GH.setCfg(nc); out = { ok: true, isPrivate: info.isPrivate }; dlg.close();
          });
        }).catch(function (er) { $('#gherr', dlg).textContent = er.message; $('#ghok', dlg).disabled = false; });
      });
      var off = $('#ghoff', dlg);
      if (off) off.onclick = function () {
        off.disabled = true;
        var done = function () { GH.setCfg(null); out = { off: true }; dlg.close(); };
        stampTarget().then(done, done);
      };
      dlg.addEventListener('close', function () { dlg.remove(); res(out); });
      dlg.showModal();
      f.repo.focus();
    });
  }

  // 그림은 긴 변 1920px 이하로 줄여서 저장한다
  function loadImage(file) {
    return new Promise(function (res, rej) {
      if (!/^image\//.test(file.type)) { rej(new Error('그림 파일이 아닙니다')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 1920, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var png = file.type === 'image/png' || file.type === 'image/svg+xml' || file.type === 'image/gif';
        var out = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
        if (png && out.length > 2.5e6) out = c.toDataURL('image/jpeg', 0.86);
        res(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('그림을 읽지 못했습니다')); };
      img.src = url;
    });
  }

  /* ---------- 처음 실행할 때 넣는 예시 ---------- */
  function sampleDeck() {
    var d = sampleSlides(); d.version = 1; Model.upgrade(d); d.sample = true; return d;
  }
  function sampleSlides() {
    return newDeck('발표 도구 사용법', [
      newSlide('cover', { title: '발표 도구 사용법', body: '만들고, 고치고, 어느 기기에서나 바로 발표합니다', caption: '처음 열면 보이는 예시 발표입니다. 지워도 됩니다.' }),
      newSlide('text', { title: '글자를 두 번 누르면 그 자리에서 고칩니다', body: '글상자·도형·그림은 끌어서 옮기고, 모서리 점으로 크기 조절\n위쪽 도구 줄에서 글자 크기·굵게·색·정렬·글머리 기호\n- 오른쪽 서식 칸에서 위치·크기·채우기·윤곽선·투명도\n- 방향키로 조금씩 옮기기, Ctrl+Z로 되돌리기\n도형·그림·텍스트 상자는 위쪽 도구 줄에서 넣기', caption: '고친 내용은 이 기기에 저절로 저장됩니다.', notes: '발표 메모는 슬라이드 아래 칸에 씁니다. 발표할 때 N 키나 발표자 화면에서 볼 수 있습니다.' }),
      newSlide('number', { number: '3초', title: '한 장을 보고 요점이 3초 안에 보이면 잘 만든 장입니다', caption: '팀 디자인 규칙(design-standards) 기준' }),
      newSlide('compare', { title: '컴퓨터와 휴대폰에서 넘기는 방법', label: '컴퓨터', body: '→, Space: 다음 장\n←: 이전 장\nF: 전체 화면, N: 발표 메모\nEsc: 발표 끝내기', label2: '휴대폰·태블릿', body2: '왼쪽으로 밀기: 다음 장\n오른쪽으로 밀기: 이전 장\n화면 오른쪽 누르기: 다음 장\n가로로 돌려서 크게 보기' }),
      newSlide('section', { title: '다 만들었으면 오른쪽 위 발표 버튼', caption: '발표자 화면을 열면 다음 장, 메모, 경과 시간을 같이 봅니다' })
    ]);
  }

  /* ---------- 화면 전환 ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#/, '') || '/';
    var q = {}, qi = h.indexOf('?');
    if (qi > -1) { h.slice(qi + 1).split('&').forEach(function (p) { var kv = p.split('='); q[kv[0]] = decodeURIComponent(kv[1] || ''); }); h = h.slice(0, qi); }
    var parts = h.split('/').filter(Boolean);
    return { view: parts[0] || 'list', id: parts[1], q: q };
  }
  function route() {
    closeMenu();
    if (teardown) { var t = teardown; teardown = null; t(); }
    var r = parseHash();
    document.body.dataset.view = r.view;
    if (r.view === 'edit') viewEdit(r.id, r.q);
    else if (r.view === 'present') viewPresent(r.id, r.q, false);
    else if (r.view === 'presenter') viewPresent(r.id, r.q, true);
    else viewList();
  }
  window.addEventListener('hashchange', route);

  function goPresent(id, i, from) {
    var el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(function () {});
    location.hash = '#/present/' + id + (i ? '?i=' + i : '') + (from ? (i ? '&' : '?') + 'back=' + from : '');
  }

  // HTML 발표 화면(f-html.js)에 넘기는 공용 도구
  function htmlTools() {
    return { app: app, toast: toast, ask: ask, newDeck: newDeck, Store: Store, download: download, safeName: safeName, loadImage: loadImage,
      loadFontCSS: loadFontCSS, goPresent: goPresent, back: back, GH: GH, ghSync: ghSync, setTeardown: function (f) { teardown = f; } };
  }

  /* ================= 목록 ================= */
  function viewList() {
    document.title = '발표 도구';
    app.innerHTML =
      '<header class="bar list-bar"><h1 class="brand">발표 도구</h1><div class="grow"></div>' +
      '<button class="btn ghost" id="sync" hidden>동기화</button>' +
      '<button class="btn ghost" id="more" aria-haspopup="menu">백업·가져오기</button>' +
      '<button class="btn primary" id="new">새 발표</button></header>' +
      '<main class="list-main" id="main">' +
      '<div class="list-tools"><input type="search" class="input" id="q" placeholder="제목으로 찾기" aria-label="제목으로 찾기">' +
      '<select class="input" id="sort" aria-label="정렬"><option value="updated">최근 고친 순</option><option value="created">만든 순</option><option value="title">제목 순</option></select></div>' +
      '<p class="count"><span id="count" aria-live="polite"></span><span class="ghstat" id="ghstat" aria-live="polite"></span></p><ul class="deck-list" id="dl"></ul>' +
      '<p class="appver">앱 버전 ' + APP_VERSION + '</p></main>' +
      '<input type="file" id="imp" accept=".json,.pptx,.ppt,.html,.htm,application/json,text/html" hidden>';

    var decks = [];
    var sortKey = localStorage.getItem('pt-sort') || 'updated';
    $('#sort').value = sortKey;

    function load() {
      return Store.all().then(function (d) {
        decks = d || [];
        decks.forEach(function (x) { if (Model.upgrade(x)) Store.put(x); });
        draw();
      });
    }
    // 한 발표의 첫 장을 그리다 오류가 나도 그 발표만 빈 그림으로 두고 목록은 이어서 그린다
    function thumbHTML(d) {
      try { return Render.slideHTML(d.slides[0] || Model.newSlide(), d.theme, { deck: d, index: 0 }); }
      catch (x) { if (window.console) console.warn(x); return ''; }
    }
    function draw() {
      var q = $('#q').value.trim().toLowerCase();
      var list = decks.filter(function (d) { return !q || d.title.toLowerCase().indexOf(q) > -1; });
      list.sort(function (a, b) {
        if (sortKey === 'title') return a.title.localeCompare(b.title, 'ko');
        if (sortKey === 'created') return b.createdAt - a.createdAt;
        return b.updatedAt - a.updatedAt;
      });
      $('#count').textContent = decks.length ? (q ? '찾은 발표 ' + list.length + '개' : '발표 ' + decks.length + '개') : '';
      var dl = $('#dl');
      if (!decks.length) {
        dl.innerHTML = '<li class="empty"><p>아직 만든 발표가 없습니다.</p><button class="btn primary" data-act="new">새 발표 만들기</button> <button class="btn ghost" data-act="sample">예시 발표 넣기</button></li>';
        return;
      }
      if (!list.length) { dl.innerHTML = '<li class="empty"><p>"' + esc(q) + '"이 들어간 제목이 없습니다.</p></li>'; return; }
      dl.innerHTML = list.map(function (d) {
        var web = PtHtml.isHtml(d);
        return '<li class="deck-row" data-id="' + d.id + '">' +
          '<a class="deck-thumb ' + (web ? 'hx-thumb' : 'fit') + '" href="#/edit/' + d.id + '" aria-label="' + esc(d.title) + ' 편집">' + (web ? '<span>HTML</span>' : thumbHTML(d)) + '</a>' +
          '<div class="deck-meta"><a class="deck-title" href="#/edit/' + d.id + '">' + esc(d.title) + '</a>' +
          '<span class="deck-sub">' + (web ? d.html.n + '장, HTML 발표, ' : d.slides.length + '장, ') + fmtDate(d.updatedAt) + ' 고침</span></div>' +
          '<div class="deck-act"><a class="btn ghost" href="#/edit/' + d.id + '">편집</a>' +
          '<button class="btn accent" data-act="present">발표</button>' +
          '<button class="btn ghost icon" data-act="menu" aria-label="' + esc(d.title) + ' 더 보기" aria-haspopup="menu">' + dots() + '</button></div></li>';
      }).join('');
      $$('.fit', dl).forEach(Render.fit);
    }

    function create() {
      ask('새 발표 제목', { input: '', ok: '만들기' }).then(function (t) {
        if (t === null) return;
        var d = newDeck(t || '제목 없는 발표');
        Store.put(d).then(function () { location.hash = '#/edit/' + d.id; });
      });
    }

    function rowMenu(btn, d) {
      menu(btn, [
        { label: '이름 바꾸기', run: function () {
          ask('발표 이름 바꾸기', { input: d.title, ok: '바꾸기' }).then(function (t) {
            if (!t) return;
            // 목록을 그린 뒤 바뀌었을 수 있으니 저장된 것의 이름만 바꾼다
            Store.update(d.id, function (now) { if (!now) return null; now.title = t; now.updatedAt = Date.now(); return now; }).then(load);
          });
        } },
        { label: '복제', run: function () {
          var c = JSON.parse(JSON.stringify(d)); c.id = uid(); c.title = d.title + ' 사본'; c.createdAt = c.updatedAt = Date.now();
          var smap = Object.create(null);
          c.slides.forEach(function (s) { var n = uid(); smap[s.id] = n; s.id = n; }); delete c.gh; delete c.sample;
          // 장 id가 모두 바뀌므로 「이 장으로 가기」 연결도 새 id로
          c.slides.forEach(function (s) { (s.els || []).forEach(function (e) { if (e.act && e.act.t === 'go' && smap[e.act.to]) e.act.to = smap[e.act.to]; }); });
          Store.put(c).then(load).then(function () { toast('복제했습니다'); });
        } },
        '-',
        { label: 'HTML 파일로 내보내기', run: function () { exportHTML(d); } },
        PtHtml.isHtml(d) ? null : { label: 'PDF로 저장(인쇄)', run: function () { printDeck(d); } },
        { label: '백업 파일(.json)로 내보내기', run: function () { exportJSON([d], safeName(d.title) + '.json'); } },
        '-',
        { label: '삭제', danger: true, run: function () {
          // 올리는 중이거나 목록이 옛것이면 올린 기록이 없어 보일 수 있어, 언제나 지웠다고 적어 둔다
          GH.markDeleted(d.id, true);
          Store.get(d.id).then(function (now) {
            var last = now || d;   // 되돌릴 때는 마지막으로 저장된 내용으로
            return Store.remove(d.id).then(load).then(function () {
              toast('"' + last.title + '"을 지웠습니다', { label: '되돌리기', run: function () {
                // 저장소에서 지우는 중이었을 수 있으니 올린 기록을 버려 다시 올라가게 한다
                delete last.gh; GH.markDeleted(last.id, false); Store.put(last).then(load);
              } });
            });
          });
        } }
      ]);
    }

    $('#new').onclick = create;
    $('#q').oninput = draw;
    $('#sort').onchange = function () { sortKey = this.value; localStorage.setItem('pt-sort', sortKey); draw(); };
    $('#more').onclick = function () {
      menu(this, [
        { label: '파일에서 발표 가져오기', run: function () { $('#imp').click(); } },
        { label: '전체 백업 내보내기', run: function () {
          if (!decks.length) { toast('내보낼 발표가 없습니다'); return; }
          var d = new Date();
          exportJSON(decks, '발표도구_백업_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json');
        } },
        { label: '예시 발표 넣기', run: function () { Store.put(sampleDeck()).then(load); } },
        '-',
        { label: GH.ready() ? 'GitHub 저장 설정 바꾸기' : 'GitHub 저장소에 저장하기(설정)', run: function () {
          ghSettings().then(function (r) {
            if (!r) return;
            if (r.off) { syncUI(); toast('이 기기에서 GitHub 연결을 끊었습니다'); return; }
            syncUI();
            if (!r.isPrivate) toast('주의: 이 저장소는 공개 저장소입니다. 발표 내용이 누구에게나 보입니다.');
            doSync();
          });
        } }
      ]);
    };
    $('#imp').onchange = function () {
      var f = this.files[0]; this.value = '';
      if (!f) return;
      if (/\.html?$/i.test(f.name)) {   // HTML 파일(f-html.js)
        PtHtml.importFile(f, { Store: Store, cleanDeck: cleanDeck, newDeck: newDeck, toast: toast }).then(load)
          .catch(function (e) { toast('가져오지 못했습니다: ' + (e.message || '파일 형식 확인')); });
        return;
      }
      if (window.PtPptxIn && /\.pptx?$/i.test(f.name)) { window.PtPptxIn.importFile(f, { save: Store.put, toast: toast }).then(function (d) { if (d) load(); }); return; }   // PowerPoint 파일(f-pptx-in.js)
      readJSONFile(f).then(function (list) {
        return Promise.all(list.map(Store.put)).then(function () { toast('발표 ' + list.length + '개를 가져왔습니다'); load(); });
      }).catch(function (e) { toast('가져오지 못했습니다: ' + (e.message || '파일 형식 확인')); });
    };
    $('#dl').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'new') return create();
      if (act === 'sample') return Store.put(sampleDeck()).then(load);
      var id = b.closest('.deck-row').dataset.id;
      var d = decks.filter(function (x) { return x.id === id; })[0];
      if (act === 'present') goPresent(id);
      if (act === 'menu') rowMenu(b, d);
    });

    function syncUI(text) {
      var on = GH.ready();
      $('#sync').hidden = !on;
      $('#ghstat').textContent = on ? (text || (ghLast ? 'GitHub와 맞춤 ' + fmtDate(ghLast).slice(-5) : 'GitHub 저장 켜짐')) : '';
    }
    function doSync(quiet) {
      if (!GH.ready()) return Promise.resolve();
      var b = $('#sync'); b.disabled = true; b.textContent = '맞추는 중';
      return ghSync().then(function (r) {
        if (!$('#sync')) return;
        b.disabled = false; b.textContent = '동기화'; syncUI();
        if (!quiet || r.up || r.down || r.del) toast(syncMsg(r));
        return load();
      }).catch(function (e) {
        if (!$('#sync')) return;
        b.disabled = false; b.textContent = '동기화'; syncUI('GitHub 맞추기 실패');
        toast(e.message);
        return load();   // 일부만 실패했을 수 있으니 받은 것은 보여 준다
      });
    }
    $('#sync').onclick = function () { doSync(false); };
    syncUI();

    // GitHub 저장이 켜져 있으면 목록을 열 때, 앱으로 돌아올 때 맞춘다(30초 안에 맞췄으면 건너뜀)
    function autoSync() {
      if (!GH.ready() || navigator.onLine === false || Date.now() - ghLast < 30000) return false;
      ghLast = Date.now();
      doSync(true);
      return true;
    }
    function onVisible() { if (document.visibilityState === 'visible') autoSync(); }
    document.addEventListener('visibilitychange', onVisible);
    teardown = function () { document.removeEventListener('visibilitychange', onVisible); };

    // 처음 실행이면 예시 발표 하나를 넣어 둔다
    load().then(function () {
      if (GH.ready()) { localStorage.setItem('pt-seeded', '1'); autoSync(); return; }
      if (!decks.length && !localStorage.getItem('pt-seeded')) {
        localStorage.setItem('pt-seeded', '1');
        Store.put(sampleDeck()).then(load);
      }
    });
  }

  function dots() { return '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="10" r="2"/><circle cx="10" cy="10" r="2"/><circle cx="16" cy="10" r="2"/></svg>'; }

  /* ================= 편집 ================= */
  function viewEdit(id, q) {
    Store.get(id).then(function (deck) {
      if (!deck) return notFound();
      if (PtHtml.isHtml(deck)) return PtHtml.openEditor(deck, q, htmlTools());
      var converted = Model.upgrade(deck);
      if (converted) Store.put(deck);
      Editor.open({ deck: deck, q: q, converted: converted, h: {
        app: app, $: $, $$: $$, esc: esc, clamp: clamp, debounce: debounce, toast: toast, menu: menu, ask: ask, back: back,
        Store: Store, GH: GH, ghSync: ghSync, loadImage: loadImage, goPresent: goPresent,
        exportHTML: exportHTML, printDeck: printDeck, exportJSON: exportJSON, safeName: safeName,
        setTeardown: function (f) { teardown = f; }
      } });
    });
  }

  function back() { return '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>'; }

  function notFound() {
    app.innerHTML = '<main class="list-main"><div class="empty"><p>이 발표를 찾을 수 없습니다. 지워졌거나 다른 기기에 저장된 발표입니다.</p><a class="btn primary" href="#/">목록으로</a></div></main>';
  }

  // 발표 재생기에 넘길 숨긴 장·자동 넘김·반복 설정
  function showOpts(deck) {
    var sh = deck.show || {};
    return { hidden: deck.slides.map(function (s) { return s.hidden === true; }), auto: sh.auto > 0 ? sh.auto : 0,
      autoEach: deck.slides.map(function (s) { return s.auto > 0 ? s.auto : 0; }), loop: sh.loop === true };
  }

  /* ================= 발표 · 발표자 화면 ================= */
  function viewPresent(id, q, presenter) {
    Store.get(id).then(function (deck) {
      if (!deck) return notFound();
      // HTML 발표는 발표자 화면이 따로 없다
      if (PtHtml.isHtml(deck)) return PtHtml.openPresent(deck, q, htmlTools());
      Model.upgrade(deck);
      var n = deck.slides.length, cur = clamp(+q.i || 0, 0, n - 1);
      var so = showOpts(deck), tools = null;
      if (!q.i && so.hidden[cur]) { var fv = so.hidden.indexOf(false); if (fv > -1) cur = fv; } // 처음 장이 숨긴 장이면 첫 보이는 장부터
      var notesOn = false, hideT, started = Date.now(), paused = 0, pauseAt = 0, tick;
      var osReduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      var reduce = osReduce || localStorage.getItem('pt-reduce') === '1';
      document.title = deck.title + (presenter ? ' 발표자 화면' : ' 발표');

      if (presenter) {
        app.innerHTML =
          '<div class="presenter">' +
          '<header class="pr-head"><strong>' + esc(deck.title) + '</strong><span id="pos"></span><div class="grow"></div>' +
          '<span class="timer" id="timer" aria-label="경과 시간">00:00</span>' +
          '<button class="btn ghost dark" id="pause">멈춤</button><button class="btn ghost dark" id="reset">다시 재기</button>' +
          '<span class="clock" id="clock"></span></header>' +
          '<div class="pr-cur fit" id="stage"></div>' +
          '<div class="pr-side"><p class="pr-lbl">다음 장</p><div class="pr-next fit" id="next"></div>' +
          '<p class="pr-lbl pr-lblrow">발표 메모<span class="grow"></span><button class="btn dark small" id="nfsm" aria-label="메모 글자 작게" title="메모 글자 작게">가 -</button>' +
          '<button class="btn dark small" id="nfsp" aria-label="메모 글자 크게" title="메모 글자 크게">가 +</button></p><div class="pr-notes" id="notes"></div></div>' +
          '<footer class="pr-foot"><button class="btn dark" id="prev">이전</button><button class="btn accent" id="nextb">다음</button></footer></div>';
        Render.fit($('#next'));
      } else {
        app.innerHTML =
          '<div class="show" id="show">' +
          '<div class="stage fit" id="stage" aria-live="polite"></div>' +
          '<div class="progress" id="prog" aria-hidden="true"></div>' +
          '<div class="show-notes" id="notes" hidden></div><div class="auto-ind" id="aind" role="status" hidden></div>' +
          '<div class="ctrl" id="ctrl">' +
          '<button class="btn dark" id="prev" aria-label="이전 장">이전</button><span class="ctrl-n" id="pos"></span>' +
          '<button class="btn dark" id="nextb" aria-label="다음 장">다음</button><span class="grow"></span>' +
          '<button class="btn dark" id="ttools" aria-haspopup="menu" title="레이저·펜·검은 화면·모든 장 보기">도구</button>' +
          '<button class="btn dark" id="tnotes" aria-pressed="false">메모</button>' +
          '<button class="btn dark hide-s" id="tmotion" aria-pressed="' + reduce + '" title="M 키">움직임 줄이기</button>' +
          '<button class="btn dark hide-s" id="pv">발표자 화면</button>' +
          '<button class="btn dark" id="fs">전체 화면</button>' +
          '<button class="btn dark" id="exit">끝내기</button></div></div>';
      }
      var stage = $('#stage');
      Render.fit(stage);

      var ids = deck.slides.map(function (s) { return s.id; });
      var popt, player = PtPlayer(stage, popt = {
        n: n, ids: ids, reduce: reduce, toast: toast, silent: !!presenter,
        hidden: so.hidden, loop: so.loop, auto: presenter ? 0 : so.auto, autoEach: presenter ? null : so.autoEach, // 자동 넘김은 발표 화면 한 곳에서만
        html: function (i) {
          var s = deck.slides[i], st = Model.slideTitle(s);
          return Render.slideHTML(s, deck.theme, { play: true, label: (i + 1) + '번 슬라이드' + (st ? ': ' + st : ''), deck: deck, index: i });
        },
        onchange: function (i, step, max) {
          var moved = i !== lastI; lastI = i; cur = i;
          var s = deck.slides[cur];
          var ps = player.pos();
          $('#pos').textContent = ps.k + ' / ' + ps.n + (ps.hidden ? ' (숨긴 장)' : '') + (max ? ' · ' + step + '/' + max : '');
          if (tools && moved) tools.slide(cur);
          var notes = $('#notes');
          if (notes && moved) notes.textContent = s.notes || (presenter ? '메모 없음' : '이 장에는 메모가 없습니다.');
          if (presenter) {
            if (moved) { var nj = cur + 1; while (nj < n && so.hidden[nj]) nj++; var nx = deck.slides[nj]; $('#next').innerHTML = nx ? Render.slideHTML(nx, deck.theme, { deck: deck, index: cur + 1 }) : '<div class="pr-end">마지막 장입니다</div>'; }
          } else {
            $('#prog').style.width = (ps.k / (ps.n || 1) * 100) + '%';
          }
          history.replaceState(null, '', '#/' + (presenter ? 'presenter' : 'present') + '/' + deck.id + (cur ? '?i=' + cur : ''));
          if (chan && !remote) chan.postMessage({ id: deck.id, i: cur, s: step });
        }
      });
      var remote = false, lastI = -1;
      function go(i) { player.go(i); }
      function next() { player.next(); }
      function prev() { player.prev(); }
      function exit() {
        if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
        if (presenter) { window.close(); location.hash = '#/edit/' + deck.id + (cur ? '?i=' + cur : ''); }
        else location.hash = '#/edit/' + deck.id + (cur ? '?i=' + cur : '');
      }
      function toggleFS() {
        if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () { toast('이 기기는 전체 화면을 지원하지 않습니다. 홈 화면에 앱으로 추가하면 넓게 보입니다.'); });
        else toast('이 기기는 전체 화면을 지원하지 않습니다. 홈 화면에 앱으로 추가하면 넓게 보입니다.');
      }
      function toggleMotion() {
        popt.reduce = !popt.reduce;
        if (!osReduce) localStorage.setItem('pt-reduce', popt.reduce ? '1' : '0');
        var b = $('#tmotion'); if (b) b.setAttribute('aria-pressed', String(popt.reduce));
        toast(popt.reduce ? '움직임을 줄였습니다. 효과가 짧게 서서히 바뀝니다.' : (osReduce ? '기기 설정에서 움직임 줄이기가 켜져 있습니다.' : '효과를 원래대로 보여 줍니다.'));
        if (osReduce) popt.reduce = true;
      }
      function toggleNotes() {
        notesOn = !notesOn; var el = $('#notes'); el.hidden = !notesOn;
        var b = $('#tnotes'); if (b) b.setAttribute('aria-pressed', String(notesOn));
      }
      // 자동 넘김 표시(화면 구석): S 키로 멈추고 이어 한다
      function showAuto() {
        var a = $('#aind'); if (!a) return;
        a.hidden = false;
        a.textContent = player.autoOn ? '자동 넘김 중 (S: 멈춤)' : '자동 넘김 멈춤 (S: 이어 하기)';
      }
      function showCtrl() {
        var c = $('#ctrl'); if (!c) return;
        c.classList.add('on'); document.body.classList.remove('hide-cursor');
        clearTimeout(hideT);
        hideT = setTimeout(function () { if (!c.matches(':hover') && !c.contains(document.activeElement)) { c.classList.remove('on'); document.body.classList.add('hide-cursor'); } }, 2500);
      }

      function onKey(e) {
        if (document.querySelector('dialog[open]')) return;
        var k = e.key;
        if (tools && tools.key(e)) return;
        if ((k === 's' || k === 'S') && !presenter && player.hasAuto()) { player.setAuto(); showAuto(); return; }
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].indexOf(k) > -1) {
          if ((k === ' ' || k === 'Enter') && e.target.closest && e.target.closest('button,[data-click],[data-media]')) return;
          e.preventDefault(); next();
        } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].indexOf(k) > -1) { e.preventDefault(); prev(); }
        else if (k === 'Home') go(0);
        else if (k === 'End') go(n - 1);
        else if (k === 'f' || k === 'F') toggleFS();
        else if ((k === 'n' || k === 'N') && !presenter) toggleNotes();
        else if (k === 'm' || k === 'M') toggleMotion();
        else if ((k === 'p' || k === 'P') && !presenter) openPresenter();
        else if (k === 'Escape' && !document.fullscreenElement) exit();
        else if (/^[0-9]$/.test(k)) {
          // 숫자를 이어 누르면 그 번호로 이동
          numBuf += k; clearTimeout(numT);
          numT = setTimeout(function () { go(+numBuf - 1); numBuf = ''; }, 600);
        }
      }
      var numBuf = '', numT;
      document.addEventListener('keydown', onKey);

      // 밀어서 넘기기, 눌러서 넘기기
      var x0 = null, y0 = 0;
      stage.addEventListener('pointerdown', function (e) { x0 = e.clientX; y0 = e.clientY; });
      stage.addEventListener('pointerup', function (e) {
        if (x0 === null) return;
        var dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) next(); else prev(); return; }
        if (player.target(e)) return; // 누르면 하는 일이 있는 요소는 재생기가 처리
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && !presenter) {
          var r = stage.getBoundingClientRect();
          if (e.clientX - r.left > r.width / 3) next(); else prev();
        }
      });

      $('#prev').onclick = prev;
      $('#nextb').onclick = next;
      function openPresenter() {
        var w = window.open(location.pathname + location.search + '#/presenter/' + deck.id + (cur ? '?i=' + cur : ''), 'pt-presenter', 'width=1200,height=760');
        if (!w) toast('새 창이 막혔습니다. 브라우저에서 팝업을 허용해 주세요.');
      }
      if (!presenter) {
        $('#tnotes').onclick = toggleNotes;
        if (window.PtShowTools) tools = PtShowTools({ root: $('#show'), stage: stage, deck: deck, hidden: so.hidden, go: go, menu: menu, toast: toast, cur: function () { return cur; } });
        $('#ttools').onclick = function () { if (tools) tools.menu(this); };
        $('#tmotion').onclick = toggleMotion;
        $('#fs').onclick = toggleFS;
        $('#exit').onclick = exit;
        $('#pv').onclick = openPresenter;
        $('#show').addEventListener('pointermove', showCtrl);
        $('#ctrl').addEventListener('focusin', showCtrl);
        showCtrl();
      } else {
        var nfs = +localStorage.getItem('pt-notes-fs') || 24;
        var setNfs = function (v) { nfs = clamp(v, 14, 64); $('#notes').style.fontSize = nfs + 'px'; localStorage.setItem('pt-notes-fs', String(nfs)); };
        setNfs(nfs);
        $('#nfsm').onclick = function () { setNfs(nfs - 4); };
        $('#nfsp').onclick = function () { setNfs(nfs + 4); };
        var fmt = function (ms) { var s = Math.floor(ms / 1000); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
        tick = setInterval(function () {
          var el = pauseAt ? pauseAt - started - paused : Date.now() - started - paused;
          $('#timer').textContent = fmt(el);
          var d = new Date(); $('#clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
        }, 500);
        $('#pause').onclick = function () {
          if (pauseAt) { paused += Date.now() - pauseAt; pauseAt = 0; this.textContent = '멈춤'; }
          else { pauseAt = Date.now(); this.textContent = '이어 재기'; }
        };
        $('#reset').onclick = function () { started = Date.now(); paused = 0; pauseAt = pauseAt ? started : 0; };
      }

      function onMsg(ev) { var m = ev.data; if (m && m.id === deck.id && typeof m.i === 'number') { remote = true; try { player.go(m.i, m.s || 0); } finally { remote = false; } } }
      if (chan) chan.addEventListener('message', onMsg);

      teardown = function () {
        player.stop();
        document.removeEventListener('keydown', onKey);
        if (chan) chan.removeEventListener('message', onMsg);
        clearTimeout(hideT); clearInterval(tick);
        if (tools) tools.destroy();
        document.body.classList.remove('hide-cursor');
      };
      if (!presenter && player.hasAuto()) showAuto();
      player.go(cur, 0);
    });
  }

  /* ---------- 앱 설치·오프라인 ---------- */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // 새 버전이 자리 잡으면 바로 바꾼다. 편집 중이면 저장이 끝나도록 알림으로 묻는다.
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloaded) return;
      if (document.body.dataset.view === 'list') { reloaded = true; location.reload(); }
      else toast('새 버전을 받았습니다', { label: '새로 고침', run: function () { reloaded = true; location.reload(); } });
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        // 앱을 다시 보거나 열 때마다 새 버전이 있는지 확인
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
      }).catch(function () {});
    });
  }

  route();
})();
