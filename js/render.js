/* 슬라이드 그리기: 편집·목록·발표·내보내기가 모두 이 함수를 같이 쓴다.
   슬라이드는 1920×1080 기준으로 그리고, 감싸는 틀의 크기에 맞춰 --s 배율로 줄인다. */
var Render = (function () {
  'use strict';

  var LAYOUTS = [
    { id: 'cover',   name: '표지' },
    { id: 'section', name: '구역 제목' },
    { id: 'text',    name: '제목과 본문' },
    { id: 'number',  name: '큰 숫자' },
    { id: 'image',   name: '그림과 글' },
    { id: 'full',    name: '그림 전체' },
    { id: 'compare', name: '둘 비교' }
  ];
  var THEMES = [
    { id: 'light', name: '밝게' },
    { id: 'dark',  name: '어둡게' },
    { id: 'paper', name: '종이' }
  ];

  var CSS = [
    '.slide{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;transform:translate(var(--ox,0px),var(--oy,0px)) scale(var(--s,1));overflow:hidden;',
    'background:var(--bg);color:var(--ink);font-family:"Pretendard GOV","Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;',
    'line-height:1.35;word-break:keep-all;overflow-wrap:break-word;box-sizing:border-box;text-align:left}',
    '.slide *{box-sizing:border-box;margin:0}',
    '.slide[data-theme=light]{--bg:#ffffff;--ink:#16202a;--muted:#55606b;--primary:#1f5fad;--accent:#f26a1b;--line:#d5dbe1;--soft:#eef1f4}',
    '.slide[data-theme=dark]{--bg:#0f1a26;--ink:#f2f4f6;--muted:#a9b4bf;--primary:#7db3f0;--accent:#ff8a47;--line:#2b3a4a;--soft:#172433}',
    '.slide[data-theme=paper]{--bg:#f6f3ec;--ink:#1d1b17;--muted:#5f594f;--primary:#24548f;--accent:#c94f14;--line:#d9d2c3;--soft:#ece7dc}',
    '.slide .f{white-space:pre-line;outline:none}',
    '.slide .f-title{font-size:64px;font-weight:700;line-height:1.25;letter-spacing:-0.01em;max-width:1640px}',
    '.slide .f-body{font-size:44px}',
    '.slide .f-caption{font-size:28px;color:var(--muted)}',
    '.slide .f-label{font-size:40px;font-weight:700;padding-top:28px}',
    '.slide ul.f-list{list-style:none;padding:0;display:flex;flex-direction:column;gap:24px;max-width:1640px}',
    '.slide ul.f-list li{position:relative;padding-left:48px;font-size:44px;line-height:1.35;white-space:pre-line}',
    '.slide ul.f-list li::before{content:"";position:absolute;left:0;top:.6em;width:22px;height:6px;background:var(--primary)}',
    '.slide ul.f-list li.sub{padding-left:96px;font-size:36px;color:var(--muted)}',
    '.slide ul.f-list li.sub::before{left:48px;width:14px;height:4px;background:var(--muted)}',
    '.slide .media{position:relative;background:var(--soft);overflow:hidden}',
    '.slide .media img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '.slide .media.contain img{object-fit:contain}',
    '.slide .media .ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:36px;color:var(--muted);border:4px dashed var(--line);margin:48px;cursor:pointer;text-align:center;padding:40px}',
    /* 표지 */
    '.slide.L-cover{padding:0 140px 120px;display:flex;flex-direction:column;justify-content:flex-end;gap:32px}',
    '.slide.L-cover::before{content:"";position:absolute;left:140px;top:128px;width:128px;height:12px;background:var(--accent)}',
    '.slide.L-cover .f-title{font-size:88px;line-height:1.18;max-width:1560px}',
    '.slide.L-cover .f-body{color:var(--muted);max-width:1400px}',
    '.slide.L-cover .f-caption{margin-top:24px}',
    /* 구역 제목 */
    '.slide.L-section{padding:0 200px;display:flex;flex-direction:column;justify-content:center;gap:28px}',
    '.slide.L-section::before{content:"";position:absolute;left:0;top:0;bottom:0;width:48px;background:var(--primary)}',
    '.slide.L-section .f-title{font-size:72px;max-width:1400px}',
    '.slide.L-section .f-caption{font-size:32px}',
    /* 제목과 본문 */
    '.slide.L-text{padding:112px 140px 96px;display:flex;flex-direction:column;gap:64px}',
    '.slide.L-text .f-caption{margin-top:auto}',
    /* 큰 숫자 */
    '.slide.L-number{padding:120px 140px 96px;display:flex;flex-direction:column;justify-content:center;gap:28px}',
    '.slide.L-number .f-number{font-size:280px;font-weight:800;line-height:1;letter-spacing:-0.03em;color:var(--accent);white-space:pre-line;outline:none}',
    '.slide.L-number .f-title{max-width:1400px}',
    '.slide.L-number .f-caption{margin-top:16px}',
    /* 그림과 글 */
    '.slide.L-image{display:grid;grid-template-columns:1fr 1fr}',
    '.slide.L-image .col{padding:112px 112px 96px 112px;display:flex;flex-direction:column;gap:48px}',
    '.slide.L-image .f-title{font-size:60px}',
    '.slide.L-image ul.f-list li{font-size:40px}',
    '.slide.L-image .f-caption{margin-top:auto}',
    /* 그림 전체 */
    '.slide.L-full .media{position:absolute;inset:0}',
    '.slide.L-full .band{position:absolute;left:0;right:0;bottom:0;padding:40px 140px 48px;background:var(--bg);display:flex;flex-direction:column;gap:12px}',
    '.slide.L-full .band .f-title{font-size:56px}',
    /* 둘 비교 */
    '.slide.L-compare{padding:112px 140px 96px;display:flex;flex-direction:column;gap:56px}',
    '.slide.L-compare .cols{display:grid;grid-template-columns:1fr 1fr;gap:96px;flex:1;min-height:0}',
    '.slide.L-compare .cols>div{display:flex;flex-direction:column;gap:32px;border-top:8px solid var(--ink)}',
    '.slide.L-compare .cols>div+div{border-top-color:var(--primary)}',
    '.slide.L-compare ul.f-list li{font-size:40px}',
    /* 편집할 때만 보이는 표시 */
    '.slide.editing [data-field]{cursor:text;border-radius:4px}',
    '.slide.editing [data-field]:hover{outline:3px dashed var(--line);outline-offset:10px}',
    '.slide.editing [data-field]:focus{outline:4px solid var(--primary);outline-offset:10px}',
    '.slide.editing .is-empty{position:relative;min-width:600px}',
    '.slide.editing .is-empty::after{content:attr(data-ph);color:var(--muted);opacity:.7;pointer-events:none}',
    '.slide.editing ul.is-empty::after{position:absolute;left:48px;top:0;font-size:inherit}',
    '.slide.editing ul.f-list.is-empty{font-size:44px}',
    '.slide.editing .f-number.is-empty::after{font-size:inherit}'
  ].join('\n');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function blank(v) { return !String(v == null ? '' : v).trim(); }

  // contenteditable="plaintext-only"을 지원하면 쓰고, 아니면 true로 받고 붙여넣기를 따로 막는다.
  var PLAIN = (function () {
    try { var d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; }
    catch (e) { return false; }
  })();

  function field(tag, name, val, edit, ph) {
    if (!edit && blank(val)) return '';
    var attrs = ' class="f f-' + name + (edit && blank(val) ? ' is-empty' : '') + '" data-field="' + name + '"';
    if (edit) attrs += ' contenteditable="' + (PLAIN ? 'plaintext-only' : 'true') + '" spellcheck="false" data-ph="' + esc(ph) + '"';
    return '<' + tag + attrs + '>' + esc(val) + '</' + tag + '>';
  }

  // 본문 목록: 줄마다 항목, "- "로 시작하면 아래 단계 항목
  function list(name, val, edit, ph) {
    var lines = String(val || '').split('\n').filter(function (l) { return l.trim(); });
    if (!edit && !lines.length) return '';
    var items = lines.map(function (l) {
      var sub = /^\s*-\s+/.test(l);
      return '<li' + (sub ? ' class="sub"' : '') + '>' + esc(l.replace(/^\s*-\s+/, '')) + '</li>';
    }).join('');
    if (edit && !items) items = '<li><br></li>';
    var attrs = ' class="f f-list f-' + name + (edit && !lines.length ? ' is-empty' : '') + '" data-field="' + name + '" data-list="1"';
    if (edit) attrs += ' contenteditable="true" spellcheck="false" data-ph="' + esc(ph) + '"';
    return '<ul' + attrs + '>' + items + '</ul>';
  }

  function media(slide, edit) {
    var cls = 'media' + (slide.fit === 'contain' ? ' contain' : '');
    if (slide.image) {
      return '<div class="' + cls + '"' + (edit ? ' data-drop="1"' : '') + '><img src="' + esc(slide.image) + '" alt="' + esc(slide.alt || slide.title || '슬라이드 그림') + '"></div>';
    }
    return '<div class="' + cls + '"' + (edit ? ' data-drop="1"' : '') + '>' +
      (edit ? '<div class="ph" data-act="pick-image" role="button" tabindex="0">그림을 끌어다 놓거나<br>여기를 눌러 넣기</div>' : '') + '</div>';
  }

  function inner(s, edit) {
    switch (s.layout) {
      case 'cover':
        return field('h1', 'title', s.title, edit, '발표 제목') +
          field('p', 'body', s.body, edit, '부제목') +
          field('p', 'caption', s.caption, edit, '발표자, 날짜');
      case 'section':
        return field('h2', 'title', s.title, edit, '구역 제목') +
          field('p', 'caption', s.caption, edit, '짧은 설명');
      case 'number':
        return field('div', 'number', s.number, edit, '0') +
          field('h2', 'title', s.title, edit, '이 숫자가 말하는 것') +
          field('p', 'caption', s.caption, edit, '출처와 기준일');
      case 'image':
        return media(s, edit) + '<div class="col">' +
          field('h2', 'title', s.title, edit, '제목') +
          list('body', s.body, edit, '한 줄에 한 항목') +
          field('p', 'caption', s.caption, edit, '그림 출처') + '</div>';
      case 'full':
        var band = field('h2', 'title', s.title, edit, '그림 설명') + field('p', 'caption', s.caption, edit, '출처');
        return media(s, edit) + (band ? '<div class="band">' + band + '</div>' : '');
      case 'compare':
        return field('h2', 'title', s.title, edit, '무엇과 무엇을 비교하나요') +
          '<div class="cols"><div>' + field('h3', 'label', s.label, edit, '왼쪽 이름') + list('body', s.body, edit, '한 줄에 한 항목') +
          '</div><div>' + field('h3', 'label2', s.label2, edit, '오른쪽 이름') + list('body2', s.body2, edit, '한 줄에 한 항목') + '</div></div>';
      default: // text
        return field('h2', 'title', s.title, edit, '이 장의 주장을 한 문장으로') +
          list('body', s.body, edit, '한 줄에 한 항목. "- "로 시작하면 아래 단계') +
          field('p', 'caption', s.caption, edit, '출처');
    }
  }

  function slideHTML(s, theme, opts) {
    var edit = !!(opts && opts.edit);
    var layout = s.layout || 'text';
    return '<div class="slide L-' + layout + (edit ? ' editing' : '') + '" data-theme="' + esc(theme || 'light') + '"' +
      (opts && opts.label ? ' role="img" aria-label="' + esc(opts.label) + '"' : '') + '>' + inner(s, edit) + '</div>';
  }

  // 편집한 목록(ul)을 다시 글로 읽는다
  function readList(ul) {
    var lis = ul.querySelectorAll('li');
    if (!lis.length) return ul.innerText.replace(/\n{2,}/g, '\n').trim();
    var out = [];
    Array.prototype.forEach.call(lis, function (li) {
      var t = li.innerText.replace(/\n+/g, ' ').trim();
      if (!t) return;
      if (/^-\s+/.test(t)) { out.push(t); return; }
      out.push((li.classList.contains('sub') ? '- ' : '') + t);
    });
    return out.join('\n');
  }

  // 틀 크기에 맞춰 슬라이드 배율을 정한다
  var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { setScale(e.target); });
  }) : null;
  function setScale(box) {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w) return;
    var s = h ? Math.min(w / 1920, h / 1080) : w / 1920;
    box.style.setProperty('--s', s);
    box.style.setProperty('--ox', ((w - 1920 * s) / 2) + 'px');
    box.style.setProperty('--oy', (h ? (h - 1080 * s) / 2 : 0) + 'px');
  }
  function fit(box) { setScale(box); if (ro) ro.observe(box); }
  if (!ro) window.addEventListener('resize', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.fit'), setScale);
  });

  function injectCSS() {
    if (document.getElementById('slide-css')) return;
    var st = document.createElement('style');
    st.id = 'slide-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  return { LAYOUTS: LAYOUTS, THEMES: THEMES, CSS: CSS, PLAIN: PLAIN, esc: esc, slideHTML: slideHTML, readList: readList, fit: fit, injectCSS: injectCSS };
})();
