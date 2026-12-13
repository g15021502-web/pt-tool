/* 발표 도구: 목록 · 편집 · 발표 화면 */
(function () {
  'use strict';
  Render.injectCSS();
  var APP_VERSION = '2026. 12. 13. (5)';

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
    return { id: uid(), title: title || '제목 없는 발표', theme: 'light', createdAt: now, updatedAt: now,
      slides: slides || [newSlide('cover', { title: title || '' })] };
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
        (opts.input != null ? '<input class="input" name="v" maxlength="120" value="' + esc(opts.input) + '" aria-label="' + esc(title) + '">' : '') +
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
    setTimeout(function () { document.addEventListener('pointerdown', outside); }, 0);
    function outside(e) { if (!m.contains(e.target)) closeMenu(); }
    closeMenu.cur = { el: m, off: function () { document.removeEventListener('pointerdown', outside); } };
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

  function exportHTML(deck) {
    var slides = deck.slides.map(function (s, i) {
      return '<section class="fit" aria-label="' + (i + 1) + '번 슬라이드">' + Render.slideHTML(s, deck.theme) + '</section>';
    }).join('\n');
    var html = '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(deck.title) + '</title><style>' + Render.CSS +
      'html,body{margin:0;height:100%;background:#000;overflow:hidden}section{position:fixed;inset:0;display:none}section.on{display:block}' +
      '.bar{position:fixed;left:0;bottom:0;height:6px;background:#f26a1b;transition:width .3s}' +
      '.num{position:fixed;right:16px;bottom:14px;color:#fff;font:600 15px system-ui;background:rgba(0,0,0,.5);padding:4px 10px;border-radius:4px}' +
      '@media print{html,body{overflow:visible;background:#fff}section{position:relative;display:block;width:16in;height:9in;page-break-after:always;--s:.8!important;--ox:0px!important;--oy:0px!important}.bar,.num{display:none}@page{size:16in 9in;margin:0}}' +
      '</style></head><body>' + slides + '<div class="bar"></div><div class="num"></div><script>' +
      '(function(){var S=[].slice.call(document.querySelectorAll("section")),i=0,n=S.length;' +
      'function sc(b){var w=innerWidth,h=innerHeight,s=Math.min(w/1920,h/1080);b.style.setProperty("--s",s);b.style.setProperty("--ox",(w-1920*s)/2+"px");b.style.setProperty("--oy",(h-1080*s)/2+"px")}' +
      'function go(k){i=Math.max(0,Math.min(n-1,k));S.forEach(function(s,j){s.classList.toggle("on",j===i)});document.querySelector(".bar").style.width=((i+1)/n*100)+"%";document.querySelector(".num").textContent=(i+1)+" / "+n}' +
      'S.forEach(sc);onresize=function(){S.forEach(sc)};' +
      'onkeydown=function(e){if(["ArrowRight","ArrowDown","PageDown"," ","Enter"].indexOf(e.key)>-1){e.preventDefault();go(i+1)}else if(["ArrowLeft","ArrowUp","PageUp","Backspace"].indexOf(e.key)>-1){go(i-1)}else if(e.key==="Home")go(0);else if(e.key==="End")go(n-1);else if(e.key==="f"||e.key==="F"){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()}};' +
      'var x0=null;onpointerdown=function(e){x0=e.clientX};onpointerup=function(e){if(x0==null)return;var d=e.clientX-x0;x0=null;if(Math.abs(d)>50)go(i+(d<0?1:-1));else go(i+(e.clientX>innerWidth/3?1:-1))};go(0)})();' +
      '<\/script></body></html>';
    download(safeName(deck.title) + '.html', html, 'text/html');
  }

  function printDeck(deck) {
    var root = document.createElement('div');
    root.id = 'print-root';
    root.innerHTML = deck.slides.map(function (s) {
      return '<div class="print-page">' + Render.slideHTML(s, deck.theme) + '</div>';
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
    var nd = newDeck(String(d.title || '가져온 발표'), d.slides.map(function (s) {
      var x = newSlide(Render.LAYOUTS.some(function (l) { return l.id === s.layout; }) ? s.layout : 'text');
      ['title', 'body', 'caption', 'number', 'label', 'label2', 'body2', 'notes', 'alt'].forEach(function (k) { if (typeof s[k] === 'string') x[k] = s[k]; });
      if (keepId && typeof s.id === 'string') x.id = s.id;
      if (typeof s.image === 'string' && /^data:image\//.test(s.image)) x.image = s.image;
      if (s.fit === 'contain') x.fit = 'contain';
      return x;
    }));
    if (Render.THEMES.some(function (t) { return t.id === d.theme; })) nd.theme = d.theme;
    if (!nd.slides.length) nd.slides.push(newSlide('cover'));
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
    return { app: 'pt-tool', version: 1, id: d.id, title: d.title, theme: d.theme, createdAt: d.createdAt, updatedAt: d.updatedAt, slides: d.slides };
  }
  function ghPath(d) { return GH.folder() + '/' + safeName(d.title).replace(/\s+/g, '_') + '__' + d.id + '.json'; }
  function ghId(name) { var m = /__([a-z0-9]{6,40})\.json$/i.exec(name); return m ? m[1] : null; }

  function ghUpload(d, r) {
    var path = ghPath(d), text = JSON.stringify(plainDeck(d), null, 1);
    var msg = '발표 저장: ' + d.title;
    var p = (r && r.path !== path)
      ? GH.write(path, text, null, msg).then(function (sha) { return GH.remove(r.path, r.sha, '발표 이름 바뀜: ' + d.title).then(function () { return sha; }); })
      : GH.write(path, text, r && r.sha, msg);
    return p.then(function (sha) { d.gh = { path: path, sha: sha, at: d.updatedAt }; return Store.put(d); });
  }

  // onlyId를 주면 그 발표 하나만 맞춘다
  function ghSync(onlyId) {
    var run = function () {
      var res = { up: 0, down: 0, del: 0 };
      return Promise.all([GH.list(), Store.all()]).then(function (v) {
        var remote = {}, locals = v[1] || [];
        v[0].forEach(function (f) { var id = ghId(f.name); if (id) remote[id] = f; });
        var steps = [];
        // 이 기기에서 지운 발표는 저장소에서도 지운다
        GH.deleted().forEach(function (id) {
          if (onlyId && id !== onlyId) return;
          var r = remote[id]; delete remote[id];
          steps.push(function () {
            return (r ? GH.remove(r.path, r.sha, '발표 삭제') : Promise.resolve()).then(function () { GH.markDeleted(id, false); if (r) res.del++; });
          });
        });
        locals.forEach(function (d) {
          if (onlyId && d.id !== onlyId) return;
          // 손대지 않은 예시 발표는 올리지 않는다
          if (d.sample && d.updatedAt === d.createdAt && !d.gh && !remote[d.id]) {
            // 저장소에 이미 발표가 있으면 이 기기의 예시는 치운다
            if (v[0].length) steps.push(function () { return Store.remove(d.id); });
            return;
          }
          var r = remote[d.id]; delete remote[d.id];
          var changed = !d.gh || d.updatedAt > d.gh.at;
          steps.push(function () {
            if (!r) {
              // 다른 기기에서 지운 발표: 여기서 고친 게 없으면 여기서도 지운다
              if (d.gh && d.gh.sha && !changed) return Store.remove(d.id).then(function () { res.del++; });
              return ghUpload(d, null).then(function () { res.up++; });
            }
            if (d.gh && d.gh.sha === r.sha) {
              return changed || d.gh.path !== ghPath(d) ? ghUpload(d, r).then(function () { res.up++; }) : null;
            }
            return GH.read(r.path).then(function (rd) {
              var nd = cleanDeck(rd, true);
              if (nd.id !== d.id) return null;
              if (nd.updatedAt > d.updatedAt) {
                nd.gh = { path: r.path, sha: r.sha, at: nd.updatedAt };
                return Store.put(nd).then(function () { res.down++; });
              }
              if (d.updatedAt > nd.updatedAt || r.path !== ghPath(d)) return ghUpload(d, r).then(function () { res.up++; });
              d.gh = { path: r.path, sha: r.sha, at: d.updatedAt };
              return Store.put(d);
            });
          });
        });
        // 저장소에만 있는 발표는 받아 온다
        if (!onlyId) Object.keys(remote).forEach(function (id) {
          var r = remote[id];
          steps.push(function () {
            return GH.read(r.path).then(function (rd) {
              if (!rd || !Array.isArray(rd.slides)) return;
              var nd = cleanDeck(rd, true);
              if (nd.id !== id) return;
              nd.gh = { path: r.path, sha: r.sha, at: nd.updatedAt };
              return Store.put(nd).then(function () { res.down++; });
            });
          });
        });
        // 같은 브랜치에 동시에 쓰면 충돌하므로 하나씩 차례로
        return steps.reduce(function (p, f) { return p.then(f); }, Promise.resolve()).then(function () { ghLast = Date.now(); localStorage.setItem('pt-gh-last', String(ghLast)); return res; });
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
        '<p>발표를 비공개 GitHub 저장소에 올려 두고, 다른 기기에서 같은 설정을 넣으면 그대로 받아 옵니다.</p>' +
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
          GH.setCfg(nc); out = { ok: true, isPrivate: info.isPrivate }; dlg.close();
        }).catch(function (er) { $('#gherr', dlg).textContent = er.message; $('#ghok', dlg).disabled = false; });
      });
      var off = $('#ghoff', dlg);
      if (off) off.onclick = function () { GH.setCfg(null); out = { off: true }; dlg.close(); };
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
    var d = sampleSlides(); d.sample = true; return d;
  }
  function sampleSlides() {
    return newDeck('발표 도구 사용법', [
      newSlide('cover', { title: '발표 도구 사용법', body: '만들고, 고치고, 어느 기기에서나 바로 발표합니다', caption: '처음 열면 보이는 예시 발표입니다. 지워도 됩니다.' }),
      newSlide('text', { title: '글자를 누르면 그 자리에서 고칩니다', body: '제목, 본문, 출처 칸을 눌러 바로 입력\n본문은 한 줄에 한 항목\n- Tab 키로 아래 단계, Shift+Tab으로 되돌리기\n오른쪽 칸에서 배치와 색을 바꿈', caption: '고친 내용은 이 기기에 저절로 저장됩니다.', notes: '발표 메모는 발표할 때 N 키나 발표자 화면에서 볼 수 있습니다.' }),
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

  function goPresent(id, i) {
    var el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(function () {});
    location.hash = '#/present/' + id + (i ? '?i=' + i : '');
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
      '<input type="file" id="imp" accept=".json,application/json" hidden>';

    var decks = [];
    var sortKey = localStorage.getItem('pt-sort') || 'updated';
    $('#sort').value = sortKey;

    function load() {
      return Store.all().then(function (d) { decks = d || []; draw(); });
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
        return '<li class="deck-row" data-id="' + d.id + '">' +
          '<a class="deck-thumb fit" href="#/edit/' + d.id + '" aria-label="' + esc(d.title) + ' 편집">' + Render.slideHTML(d.slides[0] || newSlide('cover'), d.theme) + '</a>' +
          '<div class="deck-meta"><a class="deck-title" href="#/edit/' + d.id + '">' + esc(d.title) + '</a>' +
          '<span class="deck-sub">' + d.slides.length + '장, ' + fmtDate(d.updatedAt) + ' 고침</span></div>' +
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
            if (!t) return; d.title = t; d.updatedAt = Date.now(); Store.put(d).then(draw);
          });
        } },
        { label: '복제', run: function () {
          var c = JSON.parse(JSON.stringify(d)); c.id = uid(); c.title = d.title + ' 사본'; c.createdAt = c.updatedAt = Date.now();
          c.slides.forEach(function (s) { s.id = uid(); }); delete c.gh;
          Store.put(c).then(load).then(function () { toast('복제했습니다'); });
        } },
        '-',
        { label: 'HTML 파일로 내보내기', run: function () { exportHTML(d); } },
        { label: 'PDF로 저장(인쇄)', run: function () { printDeck(d); } },
        { label: '백업 파일(.json)로 내보내기', run: function () { exportJSON([d], safeName(d.title) + '.json'); } },
        '-',
        { label: '삭제', danger: true, run: function () {
          if (d.gh) GH.markDeleted(d.id, true);
          Store.remove(d.id).then(load).then(function () {
            toast('"' + d.title + '"을 지웠습니다', { label: '되돌리기', run: function () { GH.markDeleted(d.id, false); Store.put(d).then(load); } });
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
      var cur = clamp(+q.i || 0, 0, deck.slides.length - 1);
      var dragFrom = null;
      document.title = deck.title + ' 편집 · 발표 도구';

      app.innerHTML =
        '<header class="bar edit-bar">' +
        '<a class="btn ghost" href="#/" aria-label="목록으로">' + back() + '<span class="hide-s">목록</span></a>' +
        '<input class="title-input" id="dtitle" value="' + esc(deck.title) + '" aria-label="발표 제목" maxlength="120">' +
        '<span class="save" id="save" aria-live="polite">저장됨</span><div class="grow"></div>' +
        '<button class="btn ghost" id="exp" aria-haspopup="menu">내보내기</button>' +
        '<button class="btn accent" id="play">발표</button></header>' +
        '<div class="editor">' +
        '<nav class="thumbs" id="thumbs" aria-label="슬라이드 목록"></nav>' +
        '<section class="work"><div class="canvas fit" id="canvas"></div>' +
        '<div class="work-foot"><span id="pos"></span><span class="hint hide-s">글자를 눌러 고치기. 본문에서 Tab은 아래 단계</span></div></section>' +
        '<aside class="panel" id="panel" aria-label="슬라이드 설정"></aside></div>' +
        '<input type="file" id="imgfile" accept="image/*" hidden>';

      var canvas = $('#canvas'), thumbs = $('#thumbs'), panel = $('#panel'), saveEl = $('#save');
      Render.fit(canvas);

      var save = debounce(function () {
        deck.updatedAt = Date.now();
        // 그사이 동기화로 바뀐 GitHub 정보는 살려 둔다
        lastSave = Store.get(deck.id).then(function (old) {
          if (old && old.gh && (!deck.gh || old.gh.at >= deck.gh.at)) deck.gh = old.gh;
          return Store.put(deck);
        }).then(function () { saveEl.textContent = '저장됨'; saveEl.classList.remove('dirty'); })
          .catch(function () { saveEl.textContent = '저장 실패'; toast('저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.'); });
      }, 500);
      var touched = false, pending = !deck.gh || deck.updatedAt > deck.gh.at, lastSave = Promise.resolve();
      // GitHub에 올리기: 손을 멈추고 15초 뒤, 다른 앱으로 넘어갈 때, 편집을 마칠 때
      function upload(quiet) {
        if (!GH.ready() || !pending || navigator.onLine === false) return;
        pending = false;
        var id = deck.id;
        return lastSave.catch(function () {}).then(function () { return ghSync(id); }).then(function () {
          return Store.get(id).then(function (d) { if (d && d.gh && (!deck.gh || d.gh.at >= deck.gh.at)) deck.gh = d.gh; });
        }).catch(function (e) { pending = true; if (!quiet) toast('GitHub에 올리지 못했습니다: ' + e.message); });
      }
      var autoUp = debounce(function () { upload(true); }, 15000);
      function changed() { touched = true; pending = true; autoUp(); saveEl.textContent = '저장 중'; saveEl.classList.add('dirty'); save(); }
      var refreshThumb = debounce(function () { drawThumb(cur); }, 250);

      function slide() { return deck.slides[cur]; }

      function drawThumbs() {
        thumbs.innerHTML = deck.slides.map(function (s, i) {
          return '<div class="thumb-item' + (i === cur ? ' on' : '') + '" data-i="' + i + '" draggable="true">' +
            '<span class="thumb-n">' + (i + 1) + '</span>' +
            '<button class="thumb fit" data-i="' + i + '" aria-label="' + (i + 1) + '번 슬라이드' + (s.title ? ': ' + esc(s.title) : '') + '"' + (i === cur ? ' aria-current="true"' : '') + '>' + Render.slideHTML(s, deck.theme) + '</button></div>';
        }).join('') + '<button class="btn ghost add-slide" id="add">슬라이드 추가</button>';
        $$('.thumb.fit', thumbs).forEach(Render.fit);
        $('#add').onclick = function (e) { addMenu(e.currentTarget); };
        var on = $('.thumb-item.on', thumbs);
        if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      function drawThumb(i) {
        var b = $('.thumb[data-i="' + i + '"]', thumbs);
        if (b) b.innerHTML = Render.slideHTML(deck.slides[i], deck.theme);
      }

      function drawCanvas() {
        canvas.innerHTML = Render.slideHTML(slide(), deck.theme, { edit: true });
        $('#pos').textContent = (cur + 1) + ' / ' + deck.slides.length;
        history.replaceState(null, '', '#/edit/' + deck.id + (cur ? '?i=' + cur : ''));
      }

      function drawPanel() {
        var s = slide(), hasImg = s.layout === 'image' || s.layout === 'full';
        panel.innerHTML =
          '<div class="pgroup"><h3>배치</h3><div class="layouts" role="radiogroup" aria-label="배치">' +
          Render.LAYOUTS.map(function (l) {
            return '<button role="radio" aria-checked="' + (s.layout === l.id) + '" data-layout="' + l.id + '" class="lay">' + layoutIcon(l.id) + '<span>' + l.name + '</span></button>';
          }).join('') + '</div></div>' +
          (hasImg ? '<div class="pgroup"><h3>그림</h3><div class="row">' +
            '<button class="btn ghost" data-act="pick-image">' + (s.image ? '그림 바꾸기' : '그림 넣기') + '</button>' +
            (s.image ? '<button class="btn ghost" data-act="rm-image">빼기</button>' : '') + '</div>' +
            (s.image ? '<div class="seg" role="radiogroup" aria-label="그림 맞춤"><button role="radio" aria-checked="' + (s.fit !== 'contain') + '" data-fit="cover">꽉 채우기</button><button role="radio" aria-checked="' + (s.fit === 'contain') + '" data-fit="contain">전체 보이기</button></div>' +
              '<label class="lbl">그림 설명(화면 읽기용)<input class="input" id="alt" value="' + esc(s.alt || '') + '"></label>' : '') + '</div>' : '') +
          '<div class="pgroup"><h3>색</h3><div class="seg" role="radiogroup" aria-label="발표 전체 색">' +
          Render.THEMES.map(function (t) { return '<button role="radio" aria-checked="' + (deck.theme === t.id) + '" data-theme="' + t.id + '">' + t.name + '</button>'; }).join('') +
          '</div><p class="note">발표 전체에 같이 적용됩니다.</p></div>' +
          '<div class="pgroup"><h3><label for="notes">발표 메모</label></h3><textarea class="input notes" id="notes" rows="5" placeholder="발표할 때 나만 보는 메모">' + esc(s.notes || '') + '</textarea></div>' +
          '<div class="pgroup"><h3>이 슬라이드</h3><div class="row wrap">' +
          '<button class="btn ghost" data-act="up"' + (cur === 0 ? ' disabled' : '') + '>앞으로</button>' +
          '<button class="btn ghost" data-act="down"' + (cur === deck.slides.length - 1 ? ' disabled' : '') + '>뒤로</button>' +
          '<button class="btn ghost" data-act="dup">복제</button>' +
          '<button class="btn danger-ghost" data-act="del">삭제</button></div></div>';
      }

      function select(i, focusThumb) {
        save.flush && saveEl.classList.contains('dirty') && save.flush();
        cur = clamp(i, 0, deck.slides.length - 1);
        $$('.thumb-item', thumbs).forEach(function (el) {
          var on = +el.dataset.i === cur; el.classList.toggle('on', on);
          var b = $('.thumb', el); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
          if (on) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
        drawCanvas(); drawPanel();
        if (focusThumb) { var b = $('.thumb[data-i="' + cur + '"]', thumbs); if (b) b.focus(); }
      }
      function redrawAll() { drawThumbs(); drawCanvas(); drawPanel(); }

      function addSlide(layout) {

        var s = newSlide(layout);
        deck.slides.splice(cur + 1, 0, s);
        cur++; changed(); redrawAll();
        var t = $('[data-field="title"]', canvas) || $('[data-field]', canvas);
        if (t) t.focus();
      }
      function addMenu(anchor) {
        menu(anchor, Render.LAYOUTS.map(function (l) { return { label: l.name, run: function () { addSlide(l.id); } }; }));
      }
      function move(d) {
        var j = cur + d; if (j < 0 || j >= deck.slides.length) return;
        var s = deck.slides.splice(cur, 1)[0]; deck.slides.splice(j, 0, s); cur = j; changed(); redrawAll();
      }
      function dup() {
        var c = JSON.parse(JSON.stringify(slide())); c.id = uid();
        deck.slides.splice(cur + 1, 0, c); cur++; changed(); redrawAll();
      }
      function del() {
        if (deck.slides.length === 1) { toast('슬라이드가 하나뿐이라 지울 수 없습니다'); return; }
        var at = cur, s = deck.slides.splice(cur, 1)[0];
        cur = clamp(cur, 0, deck.slides.length - 1); changed(); redrawAll();
        toast((at + 1) + '번 슬라이드를 지웠습니다', { label: '되돌리기', run: function () {
          deck.slides.splice(at, 0, s); cur = at; changed(); redrawAll();
        } });
      }
      function setImage(file) {
        loadImage(file).then(function (url) {
          var s = slide();
          if (s.layout !== 'image' && s.layout !== 'full') s.layout = 'image';
          s.image = url; changed(); drawCanvas(); drawPanel(); refreshThumb();
        }).catch(function (e) { toast(e.message); });
      }

      // 캔버스에서 글자 고치기
      canvas.addEventListener('input', function (e) {
        var f = e.target.closest('[data-field]'); if (!f) return;
        var v = f.dataset.list ? Render.readList(f) : f.innerText.replace(/\n$/, '');
        slide()[f.dataset.field] = v;
        f.classList.toggle('is-empty', !v.trim());
        changed(); refreshThumb();
      });
      canvas.addEventListener('paste', function (e) {
        var f = e.target.closest('[data-field]'); if (!f) return;
        var img = e.clipboardData && Array.prototype.filter.call(e.clipboardData.files || [], function (x) { return /^image\//.test(x.type); })[0];
        if (img) { e.preventDefault(); setImage(img); return; }
        if (f.dataset.list || !Render.PLAIN) {
          e.preventDefault();
          var t = (e.clipboardData || window.clipboardData).getData('text/plain');
          document.execCommand('insertText', false, f.dataset.list ? t : t);
        }
      });
      canvas.addEventListener('keydown', function (e) {
        var f = e.target.closest('[data-field]'); if (!f) return;
        if (e.key === 'Escape') { f.blur(); return; }
        if (f.dataset.list && e.key === 'Tab') {
          var sel = window.getSelection(), n = sel.anchorNode;
          var li = n && (n.nodeType === 1 ? n : n.parentNode).closest('li');
          if (li && f.contains(li)) {
            e.preventDefault();
            li.classList.toggle('sub', !e.shiftKey);
            slide()[f.dataset.field] = Render.readList(f); changed(); refreshThumb();
          }
        }
        if (!f.dataset.list && e.key === 'Enter' && f.dataset.field !== 'title' && f.dataset.field !== 'body' && !e.shiftKey) {
          e.preventDefault(); f.blur();
        }
      });
      canvas.addEventListener('click', function (e) {
        if (e.target.closest('[data-act="pick-image"]')) $('#imgfile').click();
      });
      canvas.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-act="pick-image"]')) { e.preventDefault(); $('#imgfile').click(); }
      });
      canvas.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') > -1) { e.preventDefault(); canvas.classList.add('drop'); } });
      canvas.addEventListener('dragleave', function () { canvas.classList.remove('drop'); });
      canvas.addEventListener('drop', function (e) {
        canvas.classList.remove('drop');
        var f = e.dataTransfer && e.dataTransfer.files[0];
        if (f) { e.preventDefault(); setImage(f); }
      });
      $('#imgfile').onchange = function () { var f = this.files[0]; this.value = ''; if (f) setImage(f); };

      // 슬라이드 목록: 누르기, 끌어 옮기기
      thumbs.addEventListener('click', function (e) {
        var b = e.target.closest('.thumb'); if (b) select(+b.dataset.i);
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
        var r = it.getBoundingClientRect();
        var horiz = getComputedStyle(thumbs).flexDirection === 'row';
        var after = horiz ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
        it.classList.add(after ? 'drop-after' : 'drop-before');
      });
      thumbs.addEventListener('drop', function (e) {
        var it = e.target.closest('.thumb-item'); if (dragFrom === null || !it) return;
        e.preventDefault();
        var to = +it.dataset.i + (it.classList.contains('drop-after') ? 1 : 0);
        var s = deck.slides.splice(dragFrom, 1)[0];
        if (to > dragFrom) to--;
        deck.slides.splice(to, 0, s); cur = to; dragFrom = null; changed(); redrawAll();
      });
      thumbs.addEventListener('dragend', function () {
        dragFrom = null; $$('.thumb-item', thumbs).forEach(function (x) { x.classList.remove('drop-before', 'drop-after'); });
      });
      thumbs.addEventListener('keydown', function (e) {
        if (!e.target.closest('.thumb')) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); select(cur + 1, true); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); select(cur - 1, true); }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); var b = $('.thumb[data-i="' + cur + '"]', thumbs); if (b) b.focus(); }
      });

      // 오른쪽 설정 칸
      panel.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var s = slide();
        if (b.dataset.layout) { s.layout = b.dataset.layout; changed(); drawCanvas(); drawPanel(); drawThumb(cur); return; }
        if (b.dataset.theme) { deck.theme = b.dataset.theme; changed(); redrawAll(); return; }
        if (b.dataset.fit) { s.fit = b.dataset.fit; changed(); drawCanvas(); drawPanel(); drawThumb(cur); return; }
        switch (b.dataset.act) {
          case 'pick-image': $('#imgfile').click(); break;
          case 'rm-image': s.image = ''; changed(); drawCanvas(); drawPanel(); drawThumb(cur); break;
          case 'up': move(-1); break;
          case 'down': move(1); break;
          case 'dup': dup(); break;
          case 'del': del(); break;
        }
      });
      panel.addEventListener('input', function (e) {
        if (e.target.id === 'notes') { slide().notes = e.target.value; changed(); }
        if (e.target.id === 'alt') { slide().alt = e.target.value; changed(); }
      });

      $('#dtitle').addEventListener('input', function () {
        deck.title = this.value.trim() || '제목 없는 발표'; document.title = deck.title + ' 편집 · 발표 도구'; changed();
      });
      $('#dtitle').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });
      $('#play').onclick = function () { save.flush(); goPresent(deck.id, cur); };
      $('#exp').onclick = function () {
        save.flush();
        menu(this, [
          { label: 'HTML 파일로 내보내기', run: function () { exportHTML(deck); } },
          { label: 'PDF로 저장(인쇄)', run: function () { printDeck(deck); } },
          { label: '백업 파일(.json)로 내보내기', run: function () { exportJSON([deck], safeName(deck.title) + '.json'); } }
        ].concat(GH.ready() ? ['-', { label: 'GitHub에 지금 저장', run: function () {
          save.flush();
          toast('GitHub에 올리는 중');
          ghSync(deck.id).then(function (r) { Store.get(deck.id).then(function (d) { if (d && d.gh) deck.gh = d.gh; }); toast(r.down ? '다른 기기에서 고친 내용이 더 새것이라 그것을 받아 왔습니다. 다시 열어 주세요.' : 'GitHub에 저장했습니다'); })
            .catch(function (e) { toast(e.message); });
        } }] : []));
      };

      function onKey(e) {
        var inField = e.target.closest && e.target.closest('[contenteditable], input, textarea, select');
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save.flush(); toast('저장했습니다'); return; }
        if (inField || document.querySelector('dialog[open]')) return;
        if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); save.flush(); goPresent(deck.id, cur); }
        if (e.target === document.body && (e.key === 'PageDown')) { e.preventDefault(); select(cur + 1); }
        if (e.target === document.body && (e.key === 'PageUp')) { e.preventDefault(); select(cur - 1); }
      }
      document.addEventListener('keydown', onKey);
      function onHide(event) {
        if (saveEl.classList.contains('dirty')) save.flush();
        if (document.visibilityState === 'hidden' || event.type === 'pagehide') { autoUp.cancel(); upload(true); }
      }
      document.addEventListener('visibilitychange', onHide);
      window.addEventListener('pagehide', onHide);
      teardown = function () {
        if (saveEl.classList.contains('dirty')) save.flush();
        refreshThumb.cancel();
        // 편집을 마치고 나가면 GitHub에도 올려 둔다(설정했을 때만)
        autoUp.cancel();
        if (!deck.gh || deck.updatedAt > deck.gh.at) pending = true;
        upload(false);
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onHide);
        window.removeEventListener('pagehide', onHide);
      };

      redrawAll();
    });
  }

  function back() { return '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>'; }

  // 배치 고르기 버튼의 작은 그림
  function layoutIcon(id) {
    var r = function (x, y, w, h, c) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" class="' + (c || '') + '"/>'; };
    var g = {
      cover: r(5, 6, 6, 1.5, 'a') + r(5, 18, 30, 4) + r(5, 24, 20, 2, 'm'),
      section: r(0, 0, 3, 36, 'p') + r(8, 15, 26, 4) + r(8, 21, 16, 2, 'm'),
      text: r(5, 5, 28, 3.5) + r(5, 13, 2, 1.5, 'p') + r(9, 12.5, 22, 2.5, 'm') + r(5, 18, 2, 1.5, 'p') + r(9, 17.5, 18, 2.5, 'm') + r(5, 23, 2, 1.5, 'p') + r(9, 22.5, 20, 2.5, 'm'),
      number: r(5, 6, 16, 12, 'a') + r(5, 22, 26, 3.5) + r(5, 28, 14, 2, 'm'),
      image: r(0, 0, 32, 36, 'm2') + r(37, 6, 22, 3.5) + r(37, 13, 18, 2.5, 'm') + r(37, 18, 20, 2.5, 'm'),
      full: r(0, 0, 64, 27, 'm2') + r(5, 29.5, 26, 3),
      compare: r(5, 5, 28, 3.5) + r(5, 12, 25, 1.2) + r(34, 12, 25, 1.2, 'p') + r(5, 16, 20, 2.5, 'm') + r(34, 16, 18, 2.5, 'm') + r(5, 21, 16, 2.5, 'm') + r(34, 21, 20, 2.5, 'm')
    };
    return '<svg viewBox="0 0 64 36" aria-hidden="true" class="lay-ico">' + g[id] + '</svg>';
  }

  function notFound() {
    app.innerHTML = '<main class="list-main"><div class="empty"><p>이 발표를 찾을 수 없습니다. 지워졌거나 다른 기기에 저장된 발표입니다.</p><a class="btn primary" href="#/">목록으로</a></div></main>';
  }

  /* ================= 발표 · 발표자 화면 ================= */
  function viewPresent(id, q, presenter) {
    Store.get(id).then(function (deck) {
      if (!deck) return notFound();
      var n = deck.slides.length, cur = clamp(+q.i || 0, 0, n - 1);
      var notesOn = false, hideT, started = Date.now(), paused = 0, pauseAt = 0, tick;
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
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
          '<p class="pr-lbl">발표 메모</p><div class="pr-notes" id="notes"></div></div>' +
          '<footer class="pr-foot"><button class="btn dark" id="prev">이전</button><button class="btn accent" id="nextb">다음</button></footer></div>';
        Render.fit($('#next'));
      } else {
        app.innerHTML =
          '<div class="show" id="show">' +
          '<div class="stage fit" id="stage" aria-live="polite"></div>' +
          '<div class="progress" id="prog" aria-hidden="true"></div>' +
          '<div class="show-notes" id="notes" hidden></div>' +
          '<div class="ctrl" id="ctrl">' +
          '<button class="btn dark" id="prev" aria-label="이전 장">이전</button><span class="ctrl-n" id="pos"></span>' +
          '<button class="btn dark" id="nextb" aria-label="다음 장">다음</button><span class="grow"></span>' +
          '<button class="btn dark" id="tnotes" aria-pressed="false">메모</button>' +
          '<button class="btn dark hide-s" id="pv">발표자 화면</button>' +
          '<button class="btn dark" id="fs">전체 화면</button>' +
          '<button class="btn dark" id="exit">끝내기</button></div></div>';
      }
      var stage = $('#stage');
      Render.fit(stage);

      function draw(dir) {
        var s = deck.slides[cur];
        stage.innerHTML = Render.slideHTML(s, deck.theme, { label: (cur + 1) + '번 슬라이드' + (s.title ? ': ' + s.title : '') });
        var el = $('.slide', stage);
        if (dir && !reduce) { el.classList.add(dir > 0 ? 'in-next' : 'in-prev'); }
        else if (dir) el.classList.add('in-fade');
        $('#pos').textContent = (cur + 1) + ' / ' + n;
        var notes = $('#notes');
        if (notes) notes.textContent = s.notes || (presenter ? '메모 없음' : '이 장에는 메모가 없습니다.');
        if (presenter) {
          var nx = deck.slides[cur + 1];
          $('#next').innerHTML = nx ? Render.slideHTML(nx, deck.theme) : '<div class="pr-end">마지막 장입니다</div>';
        } else {
          $('#prog').style.width = ((cur + 1) / n * 100) + '%';
        }
        history.replaceState(null, '', '#/' + (presenter ? 'presenter' : 'present') + '/' + deck.id + (cur ? '?i=' + cur : ''));
      }
      function go(i, from) {
        i = clamp(i, 0, n - 1); if (i === cur) return;
        var dir = i > cur ? 1 : -1; cur = i; draw(dir);
        if (chan && from !== 'remote') chan.postMessage({ id: deck.id, i: cur });
      }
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
      function toggleNotes() {
        notesOn = !notesOn; var el = $('#notes'); el.hidden = !notesOn;
        var b = $('#tnotes'); if (b) b.setAttribute('aria-pressed', String(notesOn));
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
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].indexOf(k) > -1) {
          if ((k === ' ' || k === 'Enter') && e.target.closest && e.target.closest('button')) return;
          e.preventDefault(); go(cur + 1);
        } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].indexOf(k) > -1) { e.preventDefault(); go(cur - 1); }
        else if (k === 'Home') go(0);
        else if (k === 'End') go(n - 1);
        else if (k === 'f' || k === 'F') toggleFS();
        else if ((k === 'n' || k === 'N') && !presenter) toggleNotes();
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
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { go(cur + (dx < 0 ? 1 : -1)); return; }
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && !presenter) {
          var r = stage.getBoundingClientRect();
          go(cur + (e.clientX - r.left > r.width / 3 ? 1 : -1));
        }
      });

      $('#prev').onclick = function () { go(cur - 1); };
      $('#nextb').onclick = function () { go(cur + 1); };
      function openPresenter() {
        var w = window.open(location.pathname + location.search + '#/presenter/' + deck.id + (cur ? '?i=' + cur : ''), 'pt-presenter', 'width=1200,height=760');
        if (!w) toast('새 창이 막혔습니다. 브라우저에서 팝업을 허용해 주세요.');
      }
      if (!presenter) {
        $('#tnotes').onclick = toggleNotes;
        $('#fs').onclick = toggleFS;
        $('#exit').onclick = exit;
        $('#pv').onclick = openPresenter;
        $('#show').addEventListener('pointermove', showCtrl);
        $('#ctrl').addEventListener('focusin', showCtrl);
        showCtrl();
      } else {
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

      function onMsg(ev) { var m = ev.data; if (m && m.id === deck.id && typeof m.i === 'number') go(m.i, 'remote'); }
      if (chan) chan.addEventListener('message', onMsg);

      teardown = function () {
        document.removeEventListener('keydown', onKey);
        if (chan) chan.removeEventListener('message', onMsg);
        clearTimeout(hideT); clearInterval(tick);
        document.body.classList.remove('hide-cursor');
      };
      draw(0);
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
