/* PowerPoint 파일(.pptx) 내보내기: 바깥 라이브러리 없이 ZIP과 OOXML을 직접 만든다.
   - window.PtZip = { make(files), read(blob) }  ZIP 쓰기·읽기(가져오기 묶음도 쓴다)
   - window.PtPptx = { build(deck, opts) → Promise<Blob>, exportDeck(deck, h) }
   자료 형식과 옮기지 못하는 것은 docs/f-pptx.md. */
(function () {
  'use strict';

  /* ================= ZIP ================= */
  var crcT = null;
  function crc32(u8) {
    if (!crcT) {
      crcT = new Uint32Array(256);
      for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) crc = crcT[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function toU8(d) { return typeof d === 'string' ? new TextEncoder().encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d); }
  function pipeThrough(u8, T) {
    return new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  // 압축을 못 쓰는 브라우저에서는 null을 돌려주고, 만드는 쪽이 저장만 한다
  function deflate(u8) {
    if (typeof CompressionStream === 'undefined') return Promise.resolve(null);
    try { return pipeThrough(u8, new CompressionStream('deflate-raw')); } catch (x) { return Promise.resolve(null); }
  }
  function inflate(u8) { return pipeThrough(u8, new DecompressionStream('deflate-raw')); }

  // files: { 이름: 글자 또는 Uint8Array } 또는 [{ name, data }]. 넣은 순서대로 쓴다.
  function zipMake(files, mime) {
    var list = Array.isArray(files) ? files : Object.keys(files).map(function (k) { return { name: k, data: files[k] }; });
    var parts = [], cd = [], offset = 0, now = new Date();
    var dt = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    var tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    var chain = Promise.resolve();
    list.forEach(function (f) {
      chain = chain.then(function () {
        var data = toU8(f.data), name = toU8(String(f.name)), crc = crc32(data);
        return (data.length > 64 ? deflate(data) : Promise.resolve(null)).then(function (z) {
          var method = 0, body = data;
          if (z && z.length < data.length) { method = 8; body = z; }
          var h = new DataView(new ArrayBuffer(30));
          h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
          h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true);
          h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
          parts.push(new Uint8Array(h.buffer), name, body);
          cd.push({ name: name, crc: crc, csize: body.length, usize: data.length, method: method, offset: offset });
          offset += 30 + name.length + body.length;
        });
      });
    });
    return chain.then(function () {
      var cdStart = offset, cdSize = 0;
      cd.forEach(function (c) {
        var h = new DataView(new ArrayBuffer(46));
        h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint16(10, c.method, true);
        h.setUint16(12, tm, true); h.setUint16(14, dt, true); h.setUint32(16, c.crc, true); h.setUint32(20, c.csize, true); h.setUint32(24, c.usize, true);
        h.setUint16(28, c.name.length, true); h.setUint32(42, c.offset, true);
        parts.push(new Uint8Array(h.buffer), c.name);
        cdSize += 46 + c.name.length;
      });
      var e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, cd.length, true); e.setUint16(10, cd.length, true);
      e.setUint32(12, cdSize, true); e.setUint32(16, cdStart, true);
      parts.push(new Uint8Array(e.buffer));
      return new Blob(parts, { type: mime || 'application/zip' });
    });
  }

  // blob(또는 ArrayBuffer·Uint8Array) → { 이름: Uint8Array }. 폴더 항목은 건너뛰고, ZIP64는 읽지 못한다.
  function zipRead(src) {
    var p = src && typeof src.arrayBuffer === 'function' ? src.arrayBuffer() : Promise.resolve(src instanceof Uint8Array ? src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength) : src);
    return p.then(function (buf) {
      var u8 = new Uint8Array(buf), dv = new DataView(buf), i = u8.length - 22;
      for (; i >= 0 && i > u8.length - 65600; i--) if (dv.getUint32(i, true) === 0x06054b50) break;
      if (i < 0 || dv.getUint32(i, true) !== 0x06054b50) throw new Error('ZIP 파일이 아닙니다');
      var n = dv.getUint16(i + 10, true), pos = dv.getUint32(i + 16, true), entries = [], dec = new TextDecoder('utf-8');
      for (var k = 0; k < n; k++) {
        if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error('ZIP 목록이 깨졌습니다');
        var method = dv.getUint16(pos + 10, true), csize = dv.getUint32(pos + 20, true), nl = dv.getUint16(pos + 28, true), el = dv.getUint16(pos + 30, true), cl = dv.getUint16(pos + 32, true), off = dv.getUint32(pos + 42, true);
        entries.push({ name: dec.decode(u8.subarray(pos + 46, pos + 46 + nl)), method: method, csize: csize, off: off });
        pos += 46 + nl + el + cl;
      }
      var out = {}, chain = Promise.resolve();
      entries.forEach(function (en) {
        if (/\/$/.test(en.name)) return;
        chain = chain.then(function () {
          if (dv.getUint32(en.off, true) !== 0x04034b50) throw new Error('ZIP 항목이 깨졌습니다: ' + en.name);
          var start = en.off + 30 + dv.getUint16(en.off + 26, true) + dv.getUint16(en.off + 28, true);
          var raw = u8.subarray(start, start + en.csize);
          if (en.method === 0) { out[en.name] = new Uint8Array(raw); return; }
          if (en.method !== 8) throw new Error('지원하지 않는 압축 방식입니다: ' + en.name);
          return inflate(raw).then(function (d) { out[en.name] = d; });
        });
      });
      return chain.then(function () { return out; });
    });
  }
  window.PtZip = { make: zipMake, read: zipRead, crc32: crc32 };

  /* ================= 작은 도구 ================= */
  var NSA = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  var NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var NSP = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var NS3 = ' xmlns:a="' + NSA + '" xmlns:r="' + NSR + '" xmlns:p="' + NSP + '"';
  var SW = 12192000, SH = 6858000;
  var RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

  // XML에 넣을 글: 쓸 수 없는 제어 문자는 지우고 특수 문자는 바꾼다
  function xs(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function E(px) { return Math.round(px * 6350); }         // 1px = 6350 EMU (1920px = 12192000)
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function rotUnits(deg) { return Math.round((((num(deg, 0) % 360) + 360) % 360) * 60000); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- 색 ---------- */
  function hex6(c) {
    if (typeof c !== 'string') return null;
    c = c.trim();
    var m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) return (m[1].charAt(0) + m[1].charAt(0) + m[1].charAt(1) + m[1].charAt(1) + m[1].charAt(2) + m[1].charAt(2)).toUpperCase();
    m = /^#([0-9a-f]{6})/i.exec(c);
    if (m) return m[1].toUpperCase();
    m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(c);
    if (m) return [m[1], m[2], m[3]].map(function (v) { var h = clamp(+v, 0, 255).toString(16); return (h.length < 2 ? '0' : '') + h; }).join('').toUpperCase();
    return null;
  }
  var cvs = null;
  function namedColor(s) {
    try {
      if (!cvs) cvs = document.createElement('canvas').getContext('2d');
      cvs.fillStyle = '#010203'; cvs.fillStyle = s;
      var v = cvs.fillStyle;
      return v === '#010203' ? null : hex6(v);
    } catch (x) { return null; }
  }
  // 발표의 색 조합(+바꾼 색)을 실제 값으로. 앱 CSS가 정한 값을 그대로 읽는다.
  function deckTheme(deck) {
    var id = deck.theme || 'light', out = {}, el = document.createElement('div');
    el.className = 'slide'; el.setAttribute('data-theme', id);
    el.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
    document.body.appendChild(el);
    var cs = getComputedStyle(el), fb = (Render.themeColors && (Model.own(Render.themeColors, id) ? Render.themeColors[id] : Render.themeColors.light)) || {};
    Model.THEME_KEYS.forEach(function (k) {
      out[k] = hex6(cs.getPropertyValue('--' + k)) || hex6(fb[k]) || '000000';
      var o = deck.colors && deck.colors[k];
      if (typeof o === 'string' && /^#[0-9a-f]{6}$/i.test(o)) out[k] = hex6(o);
    });
    el.remove();
    return out;
  }
  function col(c, th) {
    if (!c || c === 'none') return null;
    if (c.indexOf('theme:') === 0) return Model.own(th, c.slice(6)) && th[c.slice(6)] || null;
    var v = /^var\(--([a-z]+)\)/.exec(c);
    if (v) return Model.own(th, v[1]) && th[v[1]] || null;
    return hex6(c) || namedColor(c);
  }
  function solid(hex, alpha) {
    return '<a:solidFill><a:srgbClr val="' + hex + '">' + (alpha != null && alpha < 1 ? '<a:alpha val="' + Math.round(clamp(alpha, 0, 1) * 100000) + '"/>' : '') + '</a:srgbClr></a:solidFill>';
  }

  var FONTS = { sans: 'Pretendard', serif: 'Noto Serif KR', mono: 'D2Coding' };
  function fontXML(ff) { var f = xs(Model.own(FONTS, ff) ? FONTS[ff] : FONTS.sans); return '<a:latin typeface="' + f + '"/><a:ea typeface="' + f + '"/><a:cs typeface="' + f + '"/>'; }

  /* ================= 글 → 문단·글자 묶음 ================= */
  // tc = { th, link(href) → 관계 번호, base: { fs, fw, color(hex), ff, ls, fi, td, align, lh, alpha } }
  function cssPx(v) { var m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? +m[1] : null; }
  function styleRp(n, rp, tc) {
    var o = {}, k;
    for (k in rp) o[k] = rp[k];
    var t = n.tagName;
    if (t === 'B' || t === 'STRONG') o.b = true;
    else if (t === 'I' || t === 'EM') o.i = true;
    else if (t === 'U') o.u = true;
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL') o.s = true;
    else if (t === 'SUB') o.base = -25000;
    else if (t === 'SUP') o.base = 30000;
    else if (t === 'A') {
      var hr = n.getAttribute('href');
      if (hr && /^(https?:|mailto:)/i.test(hr) && tc.link) o.href = tc.link(hr);
    }
    var st = n.style;
    if (!st) return o;
    var c = st.getPropertyValue('color');
    if (c) { var h = col(c, tc.th); if (h) o.color = h; }
    var bg = st.getPropertyValue('background-color');
    if (bg) { var hb = col(bg, tc.th); if (hb) o.bg = hb; }
    var fs = cssPx(st.getPropertyValue('font-size'));
    if (fs) o.px = fs;
    var fw = st.getPropertyValue('font-weight');
    if (fw) o.b = fw === 'bold' || fw === 'bolder' || +fw >= 600;
    var fi = st.getPropertyValue('font-style');
    if (fi) o.i = fi === 'italic' || fi === 'oblique';
    var td = (st.getPropertyValue('text-decoration-line') || st.getPropertyValue('text-decoration') || '');
    if (td) { if (td.indexOf('none') > -1) { o.u = false; o.s = false; } if (td.indexOf('underline') > -1) o.u = true; if (td.indexOf('line-through') > -1) o.s = true; }
    return o;
  }
  function blockSt(n, st) {
    var o = {}, k;
    for (k in st) o[k] = st[k];
    var s = n.style;
    if (s) {
      var al = s.getPropertyValue('text-align');
      if (al === 'center' || al === 'right' || al === 'left' || al === 'justify') o.align = al;
      var ml = cssPx(s.getPropertyValue('margin-left')), pl = cssPx(s.getPropertyValue('padding-left'));
      if (ml || pl) o.indent = (st.indent || 0) + (ml || 0) + (pl || 0);
    }
    return o;
  }
  function collectParas(html, tc) {
    var base = tc.base, paras = [];
    var body = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html').body;
    var rp0 = { b: base.fw >= 600, i: !!base.fi, u: base.td === 'underline', s: base.td === 'line-through', color: base.color, px: base.fs, bg: null, base: 0, href: null };
    function isBlock(n) { return n.nodeType === 1 && /^(DIV|P|UL|OL|LI)$/.test(n.tagName); }
    function hasBlock(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) if (isBlock(c) || (c.nodeType === 1 && hasBlock(c))) return true;
      return false;
    }
    function addText(par, text, rp) {
      String(text).split(/\r?\n/).forEach(function (l, i) {
        if (i) par.runs.push({ br: true, rp: rp });
        if (l) par.runs.push({ t: l, rp: rp });
      });
    }
    function inline(par, node, rp) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { addText(par, n.nodeValue, rp); return; }
        if (n.nodeType !== 1) return;
        if (n.tagName === 'BR') { par.runs.push({ br: true, rp: rp }); return; }
        inline(par, n, styleRp(n, rp, tc));
      });
    }
    function finish(p) {
      var r = p.runs;
      if (r.length && r[r.length - 1].br) r.pop();              // 블록 끝의 줄바꿈은 줄을 늘리지 않는다
      var st = p.st, list = st.list, cont = false;
      if (list && st.li) { if (st.li.used) { list = null; cont = true; } else st.li.used = true; }
      paras.push({ runs: r, st: st, list: list, cont: cont, px: base.fs * st.scale });
    }
    function walkList(ul, st, rp) {
      var kind = ul.tagName === 'OL' ? 'ol' : 'ul', level = st.list ? st.list.level + 1 : 0, scale = st.list ? st.scale * 0.84 : st.scale, idx = 0;
      Array.prototype.forEach.call(ul.childNodes, function (li) {
        if (li.nodeType !== 1) return;
        if (li.tagName === 'UL' || li.tagName === 'OL') {
          // 글 고치기에서 들여쓰면 목록 안에 목록이 li 밖에 곧바로 들어간다. 앱 화면은 이것도 한 단계 아래(.84em)로 그린다
          var stn = blockSt(li, st), rpn = styleRp(li, rp, tc);
          stn.list = { kind: kind, level: level, idx: idx, nested: !!st.list }; stn.scale = scale; stn.li = { used: true };
          if (st.list) rpn.px = rpn.px * 0.84;
          walkList(li, stn, rpn);
          return;
        }
        if (li.tagName !== 'LI') { walk([li], st, rp); return; }
        var st2 = blockSt(li, st);
        st2.list = { kind: kind, level: level, idx: idx, nested: !!st.list }; st2.scale = scale; st2.li = { used: false };
        idx++;
        var rpl = styleRp(li, rp, tc);
        if (st.list) rpl.px = rpl.px * 0.84;     // 목록 안의 목록은 .84em
        walk(li.childNodes, st2, rpl);
      });
    }
    function walk(nodes, st, rp) {
      var cur = null;
      function fl() { if (cur) { finish(cur); cur = null; } }
      function open() { if (!cur) cur = { runs: [], st: st }; return cur; }
      Array.prototype.forEach.call(nodes, function (n) {
        if (n.nodeType === 3) { if (!cur && !/\S/.test(n.nodeValue)) return; addText(open(), n.nodeValue, rp); return; }
        if (n.nodeType !== 1) return;
        var tag = n.tagName;
        if (tag === 'BR') { open().runs.push({ br: true, rp: rp }); return; }
        if (tag === 'UL' || tag === 'OL') { fl(); walkList(n, st, rp); return; }
        if (tag === 'DIV' || tag === 'P' || tag === 'LI') { fl(); walk(n.childNodes, blockSt(n, st), styleRp(n, rp, tc)); return; }
        var rp2 = styleRp(n, rp, tc);
        if (hasBlock(n)) { fl(); walk(n.childNodes, st, rp2); return; }
        inline(open(), n, rp2);
      });
      fl();
    }
    walk(body.childNodes, { align: base.align || 'left', indent: 0, list: null, scale: 1, li: null }, rp0);
    return paras;
  }

  function rPrXML(tag, rp, tc) {
    var base = tc.base, at = ' lang="ko-KR" altLang="en-US"';
    var px = rp.px || base.fs;
    at += ' sz="' + clamp(Math.round(px * 50), 100, 400000) + '"';
    if (rp.b) at += ' b="1"';
    if (rp.i) at += ' i="1"';
    if (rp.u) at += ' u="sng"';
    if (rp.s) at += ' strike="sngStrike"';
    if (rp.base) at += ' baseline="' + rp.base + '"';
    if (base.ls) at += ' spc="' + Math.round(base.ls * px * 50) + '"';
    var inn = '';
    if (rp.color) inn += solid(rp.color, base.alpha);
    if (rp.bg) inn += '<a:highlight><a:srgbClr val="' + rp.bg + '"/></a:highlight>';
    inn += fontXML(base.ff);
    if (rp.href) inn += '<a:hlinkClick r:id="' + rp.href + '"/>';
    return '<a:' + tag + at + '>' + inn + '</a:' + tag + '>';
  }
  var ALGN = { left: 'l', center: 'ctr', right: 'r', justify: 'just' };
  var BULLET = ['\u2022', '\u25E6', '\u25AA'];
  var NUMTYPE = ['arabicPeriod', 'alphaLcPeriod', 'romanLcPeriod'];
  function paraXML(p, tc) {
    var base = tc.base, st = p.st, at = '', inn = '';
    var marPx = st.indent || 0, indPx = 0;
    if (p.list || p.cont) {
      var lvl = st.list.level, S0 = st.scale / Math.pow(0.84, lvl), padL = 0, k;
      for (k = 0; k <= lvl; k++) { padL = 1.25 * base.fs * S0 * Math.pow(0.84, k); marPx += padL; }
      if (p.list) indPx = -padL;
    }
    at += ' algn="' + (Model.own(ALGN, st.align) ? ALGN[st.align] : 'l') + '"';
    if (marPx) at += ' marL="' + E(marPx) + '"';
    if (indPx) at += ' indent="' + E(indPx) + '"';
    if (base.lh) inn += '<a:lnSpc><a:spcPct val="' + Math.round(clamp(base.lh / 1.2, 0.5, 4) * 100000) + '"/></a:lnSpc>';
    if (p.list && (p.list.idx > 0 || p.list.nested)) inn += '<a:spcBef><a:spcPts val="' + Math.round(0.35 * p.px * 50) + '"/></a:spcBef>';
    if (p.list) {
      inn += '<a:buClr><a:srgbClr val="' + tc.th.primary + '"/></a:buClr>';
      if (p.list.kind === 'ol') inn += '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="' + NUMTYPE[Math.min(2, p.list.level)] + '"/>';
      else inn += '<a:buFont typeface="Arial"/><a:buChar char="' + BULLET[Math.min(2, p.list.level)] + '"/>';
    } else if (p.cont) inn += '<a:buNone/>';
    var runs = '';
    var baseRp = { b: base.fw >= 600, i: !!base.fi, u: base.td === 'underline', s: base.td === 'line-through', color: base.color, px: p.px };
    p.runs.forEach(function (r) {
      if (r.br) { runs += '<a:br>' + rPrXML('rPr', r.rp, tc) + '</a:br>'; return; }
      runs += '<a:r>' + rPrXML('rPr', r.rp, tc) + '<a:t>' + xs(r.t) + '</a:t></a:r>';
    });
    return '<a:p><a:pPr' + at + '>' + inn + '</a:pPr>' + runs + rPrXML('endParaRPr', baseRp, tc) + '</a:p>';
  }
  function parasXML(html, tc) {
    return collectParas(html, tc).map(function (p) { return paraXML(p, tc); }).join('');
  }
  // 글상자·도형 안 글의 본문 속성
  function bodyPr(s) {
    var pad = E(num(s.pad, 8)), an = s.valign === 'middle' ? 'ctr' : s.valign === 'bottom' ? 'b' : 't';
    return '<a:bodyPr wrap="square" lIns="' + pad + '" tIns="' + pad + '" rIns="' + pad + '" bIns="' + pad + '" rtlCol="0" anchor="' + an + '"><a:noAutofit/></a:bodyPr>';
  }
  function textBase(s, th, alpha) {
    return { fs: num(s.fs, 44), fw: num(s.fw, 400), color: col(s.color, th) || th.ink, ff: s.ff || 'sans', ls: num(s.ls, 0), fi: !!s.fi, td: s.td || '', align: s.align || 'left', lh: num(s.lh, 1.3), alpha: alpha };
  }

  /* ================= 장 하나를 만드는 데 쓰는 상태 ================= */
  function newSlideCtx(pk, idx) {
    var sc = { pk: pk, idx: idx, th: pk.th, deck: pk.deck, nid: 2, rels: [], relMap: Object.create(null), anim: [], inGroup: Object.create(null), idxEl: 0 };
    sc.id = function () { return sc.nid++; };
    // 관계(rels): 같은 대상은 한 번만. rId1은 레이아웃이 쓴다.
    sc.rel = function (type, target, ext) {
      var key = type + '|' + target;
      if (sc.relMap[key]) return sc.relMap[key];
      var id = 'rId' + (sc.rels.length + 2);
      sc.rels.push({ id: id, type: type, target: target, ext: !!ext });
      sc.relMap[key] = id;
      return id;
    };
    sc.link = function (href) { return sc.rel('hyperlink', href, true); };
    return sc;
  }
  function warn(sc, msg) { sc.pk.warn[msg] = (sc.pk.warn[msg] || 0) + 1; }

  /* ---------- 그림 준비: data 주소 → 바이트 + 원래 크기 ---------- */
  function loadImg(url) {
    return new Promise(function (ok, no) {
      var im = new Image();
      im.onload = function () { ok(im); };
      im.onerror = function () { no(new Error('그림을 읽지 못했습니다')); };
      im.src = url;
    });
  }
  function dataBytes(url) {
    var i = url.indexOf(','), bin = atob(url.slice(i + 1)), u = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
    return u;
  }
  function canvasPng(im, w, h) {
    return new Promise(function (ok, no) {
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      c.toBlob(function (b) { if (!b) return no(new Error('그림을 바꾸지 못했습니다')); b.arrayBuffer().then(function (ab) { ok(new Uint8Array(ab)); }); }, 'image/png');
    });
  }
  // 같은 그림은 한 번만 담는다. { name, w, h }를 돌려준다(name은 ppt/media 안의 파일 이름)
  function prepImage(pk, src) {
    var m = /^data:image\/(png|jpe?g|gif|webp);base64,/i.exec(src || '');
    if (!m) return Promise.reject(new Error('지원하지 않는 그림'));
    if (pk.imgCache[src]) return pk.imgCache[src];
    var kind = m[1].toLowerCase().replace('jpg', 'jpeg');
    var pr = loadImg(src).then(function (im) {
      var w = im.naturalWidth || 1, h = im.naturalHeight || 1;
      var done = function (bytes, ext) {
        var name = 'image' + (pk.media.length + 1) + '.' + ext;
        pk.media.push({ name: name, bytes: bytes });
        return { name: name, w: w, h: h };
      };
      if (kind === 'webp') return canvasPng(im, w, h).then(function (b) { return done(b, 'png'); });
      return done(dataBytes(src), kind);
    });
    pk.imgCache[src] = pr;
    return pr;
  }
  var fontP = null;
  function fontData() {
    if (!fontP) fontP = fetch('fonts/PretendardVariable.woff2').then(function (r) { if (!r.ok) throw new Error('font'); return r.blob(); }).then(function (b) {
      return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { ok(fr.result.replace(/^data:[^;,]*/, 'data:font/woff2')); }; fr.onerror = no; fr.readAsDataURL(b); });
    }).catch(function () { return null; });
    return fontP;
  }
  // 차트의 SVG를 2배 크기 그림으로. 글꼴을 SVG 안에 넣어야 어느 화면에서나 같은 글자로 그려진다.
  function svgPng(svg, w, h) {
    return fontData().then(function (fd) {
      var css = (fd ? '@font-face{font-family:"Pretendard Variable";font-weight:45 920;src:url(' + fd + ') format("woff2")}' : '') +
        'svg{font-family:"Pretendard Variable",Pretendard,"Malgun Gothic",sans-serif}';
      var s = svg.replace('<svg ', '<svg width="' + w + '" height="' + h + '" ').replace(/>/, '><style>' + css + '</style>');
      var url = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml;charset=utf-8' }));
      return loadImg(url).then(function (im) {
        return sleep(30).then(function () { return canvasPng(im, w * 2, h * 2); });
      }).then(function (b) { URL.revokeObjectURL(url); return b; }, function (e) { URL.revokeObjectURL(url); throw e; });
    });
  }

  /* ================= 요소 → XML ================= */
  function xfrmXML(x, y, w, h, o) {
    o = o || {};
    return '<a:xfrm' + (o.rot ? ' rot="' + rotUnits(o.rot) + '"' : '') + (o.flipH ? ' flipH="1"' : '') + (o.flipV ? ' flipV="1"' : '') + '>' +
      '<a:off x="' + E(x) + '" y="' + E(y) + '"/><a:ext cx="' + Math.max(0, E(w)) + '" cy="' + Math.max(0, E(h)) + '"/></a:xfrm>';
  }
  function cNvPr(sc, e, name, o) {
    o = o || {};
    var id = sc.id();
    sc.lastId = id;
    var nm = (e && e.name) || name;
    var hl = '';
    if (o.link) hl = '<a:hlinkClick r:id="' + sc.link(o.link) + '"/>';
    else if (e && e.act && e.act.t === 'url') hl = '<a:hlinkClick r:id="' + sc.link(e.act.href) + '"/>';
    return '<p:cNvPr id="' + id + '" name="' + xs(nm) + '"' + (o.descr ? ' descr="' + xs(o.descr) + '"' : '') + (e && e.off ? ' hidden="1"' : '') + (hl ? '>' + hl + '</p:cNvPr>' : '/>');
  }
  var SHADOW = '<a:effectLst><a:outerShdw blurRad="114300" dist="63500" dir="5400000" algn="t" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="28000"/></a:srgbClr></a:outerShdw></a:effectLst>';
  function dashXML(d) {
    if (!d) return '<a:prstDash val="solid"/>';
    if (d === 'dot') return '<a:custDash><a:ds d="10000" sp="200000"/></a:custDash>';
    if (d === 'long') return '<a:custDash><a:ds d="600000" sp="300000"/></a:custDash>';
    return '<a:custDash><a:ds d="300000" sp="200000"/></a:custDash>';
  }
  function lnXML(hex, sw, o) {
    o = o || {};
    if (!hex || !(sw > 0)) return '<a:ln><a:noFill/></a:ln>';
    var round = o.dash === 'dot' || o.cap === 'rnd';
    return '<a:ln w="' + E(sw) + '" cap="' + (round ? 'rnd' : 'flat') + '">' + solid(hex, o.alpha) + dashXML(o.dash) + '<a:round/>' + (o.head || '') + (o.tail || '') + '</a:ln>';
  }
  function av(list) {
    return '<a:avLst>' + list.map(function (g) { return '<a:gd name="' + g[0] + '" fmla="val ' + Math.round(g[1]) + '"/>'; }).join('') + '</a:avLst>';
  }
  // 상자의 한쪽만 쓰는 도형(말풍선 본체, 대괄호)을 돌려 놓았을 때도 같은 자리에 보이도록 새 상자를 구한다
  function placeShift(e, w2, h2, dx, dy) {
    var cx0 = e.x + e.w / 2, cy0 = e.y + e.h / 2, th = num(e.rot, 0) * Math.PI / 180;
    var ncx = cx0 + dx * Math.cos(th) - dy * Math.sin(th), ncy = cy0 + dx * Math.sin(th) + dy * Math.cos(th);
    return { x: ncx - w2 / 2, y: ncy - h2 / 2, w: w2, h: h2 };
  }
  // 앱의 도형 → { prst, av, box }. 같은 모양이 되도록 조절값을 앱의 그리기 식에서 가져왔다.
  function shapeGeom(e) {
    var w = e.w, h = e.h, ss = Math.min(w, h), k = e.kind, box = null, a = [], prst = 'rect';
    var P = function (name, list) { prst = name; a = list || []; };
    switch (k) {
      case 'round': P('roundRect', [['adj', clamp(Math.min(num(e.r, 24), w / 2, h / 2) / ss * 100000, 0, 50000)]]); break;
      case 'pill': P('roundRect', [['adj', 50000]]); break;
      case 'ellipse': P('ellipse'); break;
      case 'triangle': P('triangle', [['adj', 50000]]); break;
      case 'rtriangle': P('rtTriangle'); break;
      case 'diamond': P('diamond'); break;
      case 'hexagon': P('hexagon', [['adj', Math.min(w * 0.25, h * 0.5) / ss * 100000], ['vf', 115470]]); break;
      case 'arrowR': P('rightArrow', [['adj1', 50000], ['adj2', Math.min(w * 0.45, h * 0.9) / ss * 100000]]); break;
      case 'arrowL': P('leftArrow', [['adj1', 50000], ['adj2', Math.min(w * 0.45, h * 0.9) / ss * 100000]]); break;
      case 'arrowU': P('upArrow', [['adj1', 50000], ['adj2', Math.min(h * 0.45, w * 0.9) / ss * 100000]]); break;
      case 'arrowD': P('downArrow', [['adj1', 50000], ['adj2', Math.min(h * 0.45, w * 0.9) / ss * 100000]]); break;
      case 'arrowLR': P('leftRightArrow', [['adj1', 50000], ['adj2', Math.min(w * 0.3, h * 0.9) / ss * 100000]]); break;
      case 'chevron': P('chevron', [['adj', Math.min(w * 0.4, h * 0.5) / ss * 100000]]); break;
      case 'star': P('star5', [['adj', 22500], ['hf', 105146], ['vf', 110557]]); break;
      case 'pentagon': P('pentagon', [['hf', 105146], ['vf', 110557]]); break;
      case 'octagon': P('octagon', [['adj', 29000]]); break;
      case 'plus': P('plus', [['adj', 33333]]); break;
      case 'parallelogram': P('parallelogram', [['adj', w * 0.25 / ss * 100000]]); break;
      case 'trapezoid': P('trapezoid', [['adj', w * 0.2 / ss * 100000]]); break;
      case 'ring': P('donut', [['adj', 22500]]); break;
      case 'cylinder': P('can', [['adj', Math.min(h * 0.16, w / 2) * 2 / ss * 100000]]); break;
      case 'callout':
        // 앱의 말풍선은 아래 22%가 꼬리다. PowerPoint는 꼬리가 상자 밖으로 나가므로 본체만 상자로 잡는다.
        var bh = h * 0.78, rc = Math.min(num(e.r, 24), w / 4, bh / 3);
        box = placeShift(e, w, bh, 0, -(h - bh) / 2);
        P('wedgeRoundRectCallout', [['adj1', -30000], ['adj2', (h - bh / 2) / bh * 100000], ['adj3', rc / Math.min(w, bh) * 100000]]);
        break;
      case 'bracketL': case 'bracketR':
        var bl = Math.min(w, Math.max(8, h * 0.12));
        box = placeShift(e, bl, h, (k === 'bracketL' ? -1 : 1) * (w - bl) / 2, 0);
        P(k === 'bracketL' ? 'leftBracket' : 'rightBracket', [['adj', 0]]);
        break;
      default: P('rect');
    }
    return { prst: prst, av: a, box: box };
  }
  function geomXML(g) { return '<a:prstGeom prst="' + g.prst + '">' + av(g.av) + '</a:prstGeom>'; }

  function isConnector(k) { return k === 'line' || k === 'arrowLine' || k === 'elbow' || k === 'elbowArrow'; }
  var HEADS = { tri: 'triangle', open: 'arrow', dot: 'oval' };

  function textElXML(e, sc) {
    if (Render.isEmpty(e.html)) return '';
    var s = e.s || {}, tc = { th: sc.th, link: sc.link, base: textBase(s, sc.th, e.op < 1 ? e.op : null) };
    var paras = parasXML(e.html, tc);
    return '<p:sp><p:nvSpPr>' + cNvPr(sc, e, '텍스트 ' + sc.idxEl) + '<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr>' + xfrmXML(e.x, e.y, e.w, e.h, { rot: e.rot }) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln>' + (e.shadow ? SHADOW : '') + '</p:spPr>' +
      '<p:txBody>' + bodyPr(s) + '<a:lstStyle/>' + (paras || '<a:p><a:endParaRPr lang="ko-KR"/></a:p>') + '</p:txBody></p:sp>';
  }

  function shapeElXML(e, sc) {
    var th = sc.th, s = e.s || {}, k = e.kind, alpha = e.op < 1 ? e.op : null;
    if (isConnector(k)) {
      var lw = Math.max(1, num(e.sw, 6)), hex = col(e.stroke, th) || th.ink, elb = k === 'elbow' || k === 'elbowArrow';
      var ah = Model.own(HEADS, e.ah) ? HEADS[e.ah] : 'triangle';
      var head = e.arrowS ? '<a:headEnd type="' + ah + '" w="med" len="med"/>' : '', tail = e.arrowE ? '<a:tailEnd type="' + ah + '" w="med" len="med"/>' : '';
      var ln = lnXML(hex, lw, { dash: e.dash, alpha: alpha, head: head, tail: tail, cap: e.arrowS || e.arrowE ? 'flat' : 'rnd' });
      var fl = { rot: e.rot, flipH: e.flipH, flipV: e.flipV };
      var xf = elb ? xfrmXML(e.x, e.y, e.w, e.h, fl) : xfrmXML(e.x, e.y + e.h / 2, e.w, 0, fl);
      return '<p:cxnSp><p:nvCxnSpPr>' + cNvPr(sc, e, elb ? '꺾인 선' : '선') + '<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>' + xf +
        '<a:prstGeom prst="' + (elb ? 'bentConnector3' : 'line') + '">' + (elb ? av([['adj1', 50000]]) : '<a:avLst/>') + '</a:prstGeom>' + ln + (e.shadow ? SHADOW : '') + '</p:spPr></p:cxnSp>';
    }
    var g = shapeGeom(e), b = g.box || { x: e.x, y: e.y, w: e.w, h: e.h };
    var strokeHex = e.stroke !== 'none' ? col(e.stroke, th) : null, sw = strokeHex ? num(e.sw, 0) : 0;
    var bracket = k === 'bracketL' || k === 'bracketR';
    // 앱은 윤곽선을 도형 안쪽에 그린다. PowerPoint는 가장자리 한가운데에 그리므로 상자를 절반만큼 줄인다.
    if (sw > 0 && !bracket) b = { x: b.x + sw / 2, y: b.y + sw / 2, w: Math.max(1, b.w - sw), h: Math.max(1, b.h - sw) };
    var fillHex = bracket ? null : col(e.fill, th);
    var fill = fillHex ? solid(fillHex, alpha) : '<a:noFill/>';
    var ln2 = bracket ? lnXML(strokeHex || th.ink, Math.max(1, num(e.sw, 6)), { dash: e.dash, alpha: alpha, cap: 'flat' }) : lnXML(strokeHex, sw, { dash: e.dash, alpha: alpha });
    var paras = Render.isEmpty(e.html) || bracket ? '' : parasXML(e.html, { th: th, link: sc.link, base: textBase(s, th, alpha) });
    var tx = paras ? '<p:txBody>' + bodyPr(s) + '<a:lstStyle/>' + paras + '</p:txBody>' : '';
    return '<p:sp><p:nvSpPr>' + cNvPr(sc, e, '도형 ' + sc.idxEl) + '<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' +
      xfrmXML(b.x, b.y, b.w, b.h, { rot: e.rot, flipH: e.flipH, flipV: e.flipV }) + geomXML(g) + fill + ln2 + (e.shadow ? SHADOW : '') + '</p:spPr>' + tx + '</p:sp>';
  }

  // 그림 한 장: o = { name, descr, rid, x, y, w, h, rot, flipH, flipV, src: {l,t,r,b}(0~1), adj(둥근 모서리 0~50000), ln, alpha, lum, gray, shadow }
  function picXML(sc, e, o) {
    var inn = '';
    if (o.alpha != null && o.alpha < 1) inn += '<a:alphaModFix amt="' + Math.round(o.alpha * 100000) + '"/>';
    if (o.gray) inn += '<a:grayscl/>';
    if (o.lum) inn += '<a:lum bright="' + Math.round(o.lum.bright * 100000) + '" contrast="' + Math.round(o.lum.contrast * 100000) + '"/>';
    var sr = o.src ? '<a:srcRect l="' + Math.round(o.src.l * 100000) + '" t="' + Math.round(o.src.t * 100000) + '" r="' + Math.round(o.src.r * 100000) + '" b="' + Math.round(o.src.b * 100000) + '"/>' : '';
    var geom = o.adj > 0 ? '<a:prstGeom prst="roundRect">' + av([['adj', o.adj]]) + '</a:prstGeom>' : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
    return '<p:pic><p:nvPicPr>' + cNvPr(sc, e, o.name, { descr: o.descr }) + '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
      '<p:blipFill><a:blip r:embed="' + o.rid + '">' + inn + '</a:blip>' + sr + '<a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
      '<p:spPr>' + xfrmXML(o.x, o.y, o.w, o.h, { rot: o.rot, flipH: o.flipH, flipV: o.flipV }) + geom + (o.ln || '') + (o.shadow ? SHADOW : '') + '</p:spPr></p:pic>';
  }
  function imageElXML(e, sc) {
    if (!e.src) return Promise.resolve('');
    return prepImage(sc.pk, e.src).then(function (im) {
      var rid = sc.rel('image', '../media/' + im.name), x = e.x, y = e.y, w = e.w, h = e.h, src = null;
      if (e.crop) {
        var c = e.crop;
        src = { l: c.x, t: c.y, r: 1 - c.x - c.w, b: 1 - c.y - c.h };
      } else if (e.fit === 'contain') {
        var f2 = Math.min(w / im.w, h / im.h), nw = im.w * f2, nh = im.h * f2;
        x += (w - nw) / 2; y += (h - nh) / 2; w = nw; h = nh;
      } else if (e.fit !== 'fill') {
        var ia = im.w / im.h, ba = w / h;
        if (ia > ba) { var vw = ba / ia; src = { l: (1 - vw) / 2, t: 0, r: (1 - vw) / 2, b: 0 }; }
        else { var vh = ia / ba; src = { l: 0, t: (1 - vh) / 2, r: 0, b: (1 - vh) / 2 }; }
      }
      var o = { name: '그림 ' + sc.idxEl, descr: e.alt || '', rid: rid, x: x, y: y, w: w, h: h, rot: e.rot, flipH: e.flipH, flipV: e.flipV, src: src,
        alpha: e.op < 1 ? e.op : null, shadow: e.shadow };
      if (num(e.r, 0) > 0 && e.fit !== 'contain') o.adj = clamp(Math.min(e.r, w / 2, h / 2) / Math.min(w, h) * 100000, 0, 50000);
      var sh = e.stroke && e.stroke !== 'none' ? col(e.stroke, sc.th) : null;
      if (sh && e.sw > 0) o.ln = lnXML(sh, e.sw, {});
      if (e.flt) {
        var f = e.flt;
        if (f.g) o.gray = true;
        if (f.b !== 1 || f.c !== 1) o.lum = { bright: clamp(num(f.b, 1) - 1, -1, 1), contrast: clamp(num(f.c, 1) - 1, -1, 1) };
        if (f.s !== 1 && !f.g) warn(sc, '그림의 채도 보정은 옮기지 않았습니다');
      }
      return picXML(sc, e, o);
    }, function () { warn(sc, '읽을 수 없는 그림은 빼고 내보냈습니다'); return ''; });
  }

  function chartElXML(e, sc) {
    var C = {};
    Object.keys(sc.th).forEach(function (k) { C[k] = '#' + sc.th[k]; });
    if (!Render.chartSVG) { warn(sc, '차트를 그리지 못해 빼고 내보냈습니다'); return Promise.resolve(''); }
    var svg = Render.chartSVG({ kind: e.kind, w: e.w, h: e.h, cats: e.cats, series: e.series, opt: e.opt }, C);
    warn(sc, '차트는 그림으로 바꿨습니다');
    return svgPng(svg, Math.round(e.w), Math.round(e.h)).then(function (bytes) {
      var name = 'image' + (sc.pk.media.length + 1) + '.png';
      sc.pk.media.push({ name: name, bytes: bytes });
      var title = (e.opt && e.opt.title) || '';
      return picXML(sc, e, { name: '차트 ' + sc.idxEl, descr: '차트' + (title ? ': ' + title : ''), rid: sc.rel('image', '../media/' + name), x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot,
        alpha: e.op < 1 ? e.op : null, shadow: e.shadow });
    }, function () { warn(sc, '차트를 그림으로 바꾸지 못해 빼고 내보냈습니다'); return ''; });
  }

  function htmlText(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mediaElXML(e, sc) {
    var url = e.url || '', yt = url ? Model.ytId(url) : '';
    var line1 = e.kind === 'audio' ? (url ? '인터넷 소리' : '소리: 앱에서 재생') : yt ? '유튜브 영상' : url ? '인터넷 영상' : '영상: 앱에서 재생';
    var html = '<div>' + htmlText(line1) + '</div>' + (url ? '<div>' + htmlText(url) + '</div>' : '') + (e.alt ? '<div>' + htmlText(e.alt) + '</div>' : '');
    warn(sc, '영상·소리는 안내 상자로 바꿨습니다');
    var tc = { th: sc.th, link: sc.link, base: { fs: 30, fw: 400, color: 'FFFFFF', ff: 'sans', ls: 0, fi: false, td: '', align: 'center', lh: 1.3, alpha: null } };
    return '<p:sp><p:nvSpPr>' + cNvPr(sc, e, '영상 ' + sc.idxEl, { link: url }) + '<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' + xfrmXML(e.x, e.y, e.w, e.h, { rot: e.rot }) +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + solid('1B2530') + '<a:ln><a:noFill/></a:ln></p:spPr>' +
      '<p:txBody>' + bodyPr({ pad: 16, valign: 'middle' }) + '<a:lstStyle/>' + parasXML(html, tc) + '</p:txBody></p:sp>';
  }

  function tableElXML(e, sc) {
    var th = sc.th, st = e.st || {}, rows = e.rows, cols = e.cols, r, c;
    var colW = e.cw.map(function (f) { return E(f * e.w); }), rowH = e.rh.map(function (f) { return E(f * e.h); });
    var cover = [];
    for (r = 0; r < rows; r++) { cover.push([]); for (c = 0; c < cols; c++) cover[r].push(null); }
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
      var cell = e.cells[r][c];
      if (cell.m) continue;
      for (var rr = r; rr < Math.min(rows, r + (cell.rs || 1)); rr++) for (var cc = c; cc < Math.min(cols, c + (cell.cs || 1)); cc++) {
        if (rr === r && cc === c) continue;
        cover[rr][cc] = { h: cc > c, v: rr > r };
      }
    }
    var lineHex = col(st.line, th) || th.line, inkHex = col(st.color, th) || th.ink, lw = num(st.lw, 2), pad = E(num(st.pad, 12));
    var line = function (tag, on, w, hex) {
      return on && w > 0 ? '<a:' + tag + ' w="' + E(w) + '" cap="flat" cmpd="sng" algn="ctr">' + solid(hex) + '<a:prstDash val="solid"/></a:' + tag + '>' : '<a:' + tag + ' w="0"><a:noFill/></a:' + tag + '>';
    };
    var xml = '';
    for (r = 0; r < rows; r++) {
      var band = st.band && (st.head ? r > 0 && r % 2 === 0 : r % 2 === 1), head = st.head && r === 0;
      xml += '<a:tr h="' + rowH[r] + '">';
      for (c = 0; c < cols; c++) {
        var cl = e.cells[r][c], cv = cover[r][c], at = '';
        if (cl.cs > 1) at += ' gridSpan="' + cl.cs + '"';
        if (cl.rs > 1) at += ' rowSpan="' + cl.rs + '"';
        if (cv) { if (cv.h) at += ' hMerge="1"'; if (cv.v) at += ' vMerge="1"'; }
        var base = { fs: num(st.fs, 32), fw: head ? 700 : 400, color: head ? (col(st.headColor, th) || th.ink) : inkHex, ff: st.ff || 'sans', ls: 0, fi: false, td: '', align: cl.align || 'left', lh: num(st.lh, 1.3), alpha: null };
        var paras = cv ? '' : parasXML(cl.html, { th: th, link: sc.link, base: base });
        var fillHex = cl.fill ? col(cl.fill, th) : head ? col(st.headFill, th) : band ? th.soft : null;
        var lines = st.lines || 'rows';
        var lB = head && lines !== 'none' ? line('lnB', true, lw * 2, inkHex) : line('lnB', lines !== 'none', lw, lineHex);
        var grid = lines === 'grid';
        var va = cl.valign === 'top' ? 't' : cl.valign === 'bottom' ? 'b' : 'ctr';
        xml += '<a:tc' + at + '><a:txBody><a:bodyPr/><a:lstStyle/>' + (paras || '<a:p><a:endParaRPr lang="ko-KR" sz="' + Math.round(base.fs * 50) + '"/></a:p>') + '</a:txBody>' +
          '<a:tcPr marL="' + pad + '" marR="' + pad + '" marT="' + pad + '" marB="' + pad + '" anchor="' + va + '">' +
          line('lnL', grid, lw, lineHex) + line('lnR', grid, lw, lineHex) + line('lnT', grid, lw, lineHex) + lB + (fillHex ? solid(fillHex) : '<a:noFill/>') + '</a:tcPr></a:tc>';
      }
      xml += '</a:tr>';
    }
    var totalH = rowH.reduce(function (a, b) { return a + b; }, 0), totalW = colW.reduce(function (a, b) { return a + b; }, 0);
    if (e.rot) warn(sc, '돌린 표는 돌리지 않고 내보냈습니다');
    return '<p:graphicFrame><p:nvGraphicFramePr>' + cNvPr(sc, e, '표 ' + sc.idxEl) + '<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="' + E(e.x) + '" y="' + E(e.y) + '"/><a:ext cx="' + totalW + '" cy="' + totalH + '"/></p:xfrm>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr' + (st.head ? ' firstRow="1"' : '') + (st.band ? ' bandRow="1"' : '') + '/>' +
      '<a:tblGrid>' + colW.map(function (w) { return '<a:gridCol w="' + w + '"/>'; }).join('') + '</a:tblGrid>' + xml + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
  }

  function elXML(e, sc) {
    sc.idxEl++;
    if (e.t3d) warn(sc, '3D 기울기는 옮기지 않았습니다');
    if (e.act && e.act.t !== 'url') warn(sc, '누르면 다른 장으로 가는 동작은 옮기지 않았습니다');
    var p;
    if (e.type === 'text') p = Promise.resolve(textElXML(e, sc));
    else if (e.type === 'shape') p = Promise.resolve(shapeElXML(e, sc));
    else if (e.type === 'image') p = imageElXML(e, sc);
    else if (e.type === 'media') p = Promise.resolve(mediaElXML(e, sc));
    else if (e.type === 'table') p = Promise.resolve(tableElXML(e, sc));
    else if (e.type === 'chart') p = chartElXML(e, sc);
    else { warn(sc, '이 형식에서 다루지 않는 요소는 빼고 내보냈습니다'); p = Promise.resolve(''); }
    return p.then(function (xml) {
      if (xml && e.anim && !e.off) sc.anim.push({ id: sc.lastId, step: e.anim.step || 1, d: e.anim.d || 300, kind: /^<p:sp>/.test(xml) ? 'sp' : 'other' });
      return xml;
    });
  }

  // 같은 gid를 가진 요소를 하나의 그룹으로 묶는다(같은 장에서 둘 이상일 때만)
  function elementsXML(els, sc) {
    var groups = Object.create(null), seen = Object.create(null), out = '', chain = Promise.resolve();
    els.forEach(function (e) { if (e.gid) (groups[e.gid] = groups[e.gid] || []).push(e); });
    els.forEach(function (e) {
      chain = chain.then(function () {
        var g = e.gid && groups[e.gid].length > 1 ? groups[e.gid] : null;
        if (!g) return elXML(e, sc).then(function (x) { out += x; });
        if (seen[e.gid]) return null;
        seen[e.gid] = true;
        var gid = sc.id(), inner = '', n0 = sc.anim.length, sub = Promise.resolve();
        var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        g.forEach(function (m) { minX = Math.min(minX, m.x); minY = Math.min(minY, m.y); maxX = Math.max(maxX, m.x + m.w); maxY = Math.max(maxY, m.y + m.h); });
        g.forEach(function (m) { sub = sub.then(function () { return elXML(m, sc).then(function (x) { inner += x; }); }); });
        return sub.then(function () {
          for (var i = n0; i < sc.anim.length; i++) sc.inGroup[sc.anim[i].id] = true;   // 그룹 안 요소의 나타나기는 넣지 않는다
          if (!inner) return;
          var w = E(maxX - minX), h = E(maxY - minY);
          var xf = '<a:xfrm><a:off x="' + E(minX) + '" y="' + E(minY) + '"/><a:ext cx="' + w + '" cy="' + h + '"/><a:chOff x="' + E(minX) + '" y="' + E(minY) + '"/><a:chExt cx="' + w + '" cy="' + h + '"/></a:xfrm>';
          out += '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="' + gid + '" name="그룹"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>' + xf + '</p:grpSpPr>' + inner + '</p:grpSp>';
        });
      });
    });
    return chain.then(function () { return out; });
  }

  /* ---------- 바닥글 ---------- */
  function footerXML(sc, s, index) {
    var f = sc.deck.footer;
    if (!f || typeof f !== 'object' || s.noFooter) return '';
    if (f.skipFirst && index === 0) return '';
    var th = sc.th, y = 989, out = '';
    var tc = { th: th, base: { fs: 28, fw: 400, color: th.muted, ff: 'sans', ls: 0, fi: false, td: '', align: 'left', lh: 1.3, alpha: null } };
    function box(name, x, w, algn, inner) {
      return '<p:sp><p:nvSpPr><p:cNvPr id="' + sc.id() + '" name="' + name + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>' + xfrmXML(x, y, w, 40) +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"><a:noAutofit/></a:bodyPr><a:lstStyle/>' +
        '<a:p><a:pPr algn="' + algn + '"/>' + inner + '</a:p></p:txBody></p:sp>';
    }
    var rp = function () { return rPrXML('rPr', { px: 28, color: th.muted }, tc); };
    var run = function (t) { return '<a:r>' + rp() + '<a:t>' + xs(t) + '</a:t></a:r>'; };
    if (f.text) out += box('바닥글', 96, 620, 'l', run(f.text));
    if (f.date) out += box('날짜', 700, 520, 'ctr', run(f.date));
    if (f.num) out += box('쪽 번호', 1264, 560, 'r', '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">' + rp() + '<a:t>' + (index + 1) + '</a:t></a:fld>');
    return out;
  }

  /* ---------- 넘김 효과, 나타나기 ---------- */
  var TR = { fade: '<p:fade/>', push: '<p:push dir="l"/>', wipe: '<p:wipe dir="l"/>', zoom: '<p:zoom dir="in"/>', cover: '<p:cover dir="l"/>', uncover: '<p:pull dir="l"/>', cube: '<p:fade/>', flip: '<p:fade/>' };
  function transitionXML(s, sc) {
    if (!s.tr || s.tr.t === 'none') return '';
    var inner = Model.own(TR, s.tr.t) ? TR[s.tr.t] : TR.fade, d = num(s.tr.d, 300);
    if (s.tr.t === 'cube' || s.tr.t === 'flip') warn(sc, '입체(3D) 넘김 효과는 서서히 넘기기로 바꿨습니다');
    return '<p:transition spd="' + (d <= 300 ? 'fast' : d <= 600 ? 'med' : 'slow') + '">' + inner + '</p:transition>';
  }
  // 클릭하면 서서히 나타나기만. 같은 단계의 요소는 한 번 눌러 함께 나타난다.
  function timingXML(sc) {
    var list = sc.anim.filter(function (a) { return !sc.inGroup[a.id]; });
    if (!list.length) return '';
    var steps = {}, keys = [];
    list.forEach(function (a) { if (!steps[a.step]) { steps[a.step] = []; keys.push(a.step); } steps[a.step].push(a); });
    keys.sort(function (a, b) { return a - b; });
    var n = 3, body = '', bld = '';
    keys.forEach(function (k) {
      var outer = n++, mid = n++, inn = '';
      steps[k].forEach(function (a, i) {
        var e1 = n++, e2 = n++, e3 = n++;
        inn += '<p:par><p:cTn id="' + e1 + '" presetID="10" presetClass="entr" presetSubtype="0" fill="hold"' + (a.kind === 'sp' ? ' grpId="0"' : '') + ' nodeType="' + (i ? 'withEffect' : 'clickEffect') + '"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' +
          '<p:set><p:cBhvr><p:cTn id="' + e2 + '" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="' + a.id + '"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>' +
          '<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="' + e3 + '" dur="' + clamp(Math.round(a.d), 100, 3000) + '"/><p:tgtEl><p:spTgt spid="' + a.id + '"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>';
        if (a.kind === 'sp') bld += '<p:bldP spid="' + a.id + '" grpId="0" animBg="1"/>';
      });
      body += '<p:par><p:cTn id="' + outer + '" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="' + mid + '" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' + inn + '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>';
    });
    return '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' + body +
      '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>' +
      (bld ? '<p:bldLst>' + bld + '</p:bldLst>' : '') + '</p:timing>';
  }

  /* ================= 장 ================= */
  function bgXML(s, sc) {
    var th = sc.th, hex = (s.bg && col(s.bg, th)) || th.bg, fill = solid(hex);
    var plain = '<p:bg><p:bgPr>' + fill + '<a:effectLst/></p:bgPr></p:bg>';
    if (!s.bgImage) return Promise.resolve(plain);
    return prepImage(sc.pk, s.bgImage).then(function (im) {
      var ia = im.w / im.h, ba = 16 / 9, l = 0, t = 0;
      if (ia > ba) l = (1 - ba / ia) / 2; else t = (1 - ia / ba) / 2;       // 앱은 배경 그림을 꽉 채워(cover) 보여 준다
      var rid = sc.rel('image', '../media/' + im.name);
      return '<p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="' + rid + '"/><a:srcRect l="' + Math.round(l * 100000) + '" t="' + Math.round(t * 100000) + '" r="' + Math.round(l * 100000) + '" b="' + Math.round(t * 100000) + '"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>';
    }, function () { warn(sc, '읽을 수 없는 배경 그림은 빼고 내보냈습니다'); return plain; });
  }

  function slideXML(s, idx, pk) {
    var sc = newSlideCtx(pk, idx), deck = pk.deck;
    var mEls = !s.noMaster && deck.master && Array.isArray(deck.master.els) ? deck.master.els : [];
    var bg, body;
    return bgXML(s, sc).then(function (b) { bg = b; return elementsXML(s.els || [], sc); }).then(function (xml) {
      body = xml; return elementsXML(mEls, sc);
    }).then(function (mx) {
      var anim = pk.opts.anim ? timingXML(sc) : '';
      if (!pk.opts.anim && sc.anim.length) warn(sc, '나타나기 효과는 넣지 않았습니다');
      var xml = HEAD + '<p:sld' + NS3 + (s.hidden ? ' show="0"' : '') + '><p:cSld>' + bg + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + body + mx + footerXML(sc, s, idx) + '</p:spTree></p:cSld>' +
        '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' + transitionXML(s, sc) + anim + '</p:sld>';
      var notes = (s.notes || '').trim();
      if (notes) sc.rels.push({ id: 'rId' + (sc.rels.length + 2), type: 'notesSlide', target: '../notesSlides/notesSlide' + (idx + 1) + '.xml' });
      return { xml: xml, rels: sc.rels, notes: notes };
    });
  }
  function relsXML(list) {
    return HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map(function (r) {
        return '<Relationship Id="' + r.id + '" Type="' + (/^http/.test(r.type) ? r.type : RT + r.type) + '" Target="' + xs(r.target) + '"' + (r.ext ? ' TargetMode="External"' : '') + '/>';
      }).join('') + '</Relationships>';
  }

  /* ================= 그 밖의 부품 ================= */
  function themeXML(th) {
    var C = function (tag, v) { return '<a:' + tag + '><a:srgbClr val="' + v + '"/></a:' + tag + '>'; };
    var fills = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    var lns = [6350, 12700, 19050].map(function (w) { return '<a:ln w="' + w + '" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>'; }).join('');
    var fnt = function (tag) { return '<a:' + tag + '><a:latin typeface="Pretendard"/><a:ea typeface="Pretendard"/><a:cs typeface="Pretendard"/></a:' + tag + '>'; };
    return HEAD + '<a:theme xmlns:a="' + NSA + '" name="발표 도구"><a:themeElements><a:clrScheme name="발표 도구">' +
      C('dk1', th.ink) + C('lt1', th.bg) + C('dk2', th.muted) + C('lt2', th.soft) + C('accent1', th.primary) + C('accent2', th.accent) + C('accent3', th.muted) + C('accent4', th.line) +
      C('accent5', th.ink) + C('accent6', th.soft) + C('hlink', th.primary) + C('folHlink', th.muted) + '</a:clrScheme>' +
      '<a:fontScheme name="Pretendard">' + fnt('majorFont') + fnt('minorFont') + '</a:fontScheme>' +
      '<a:fmtScheme name="발표 도구"><a:fillStyleLst>' + fills + fills + fills + '</a:fillStyleLst><a:lnStyleLst>' + lns + '</a:lnStyleLst>' +
      '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
      '<a:bgFillStyleLst>' + fills + fills + fills + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
  }
  var GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  var CLRMAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  var LVL1 = ' marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"';
  function txDef(sz) { return '<a:defRPr sz="' + sz + '" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr>'; }
  function masterXML() {
    return HEAD + '<p:sldMaster' + NS3 + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>' + GRP + '</p:spTree></p:cSld>' + CLRMAP +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
      '<p:txStyles><p:titleStyle><a:lvl1pPr' + LVL1 + '>' + txDef(4400) + '</a:lvl1pPr></p:titleStyle>' +
      '<p:bodyStyle><a:lvl1pPr' + LVL1 + '>' + txDef(2800) + '</a:lvl1pPr></p:bodyStyle>' +
      '<p:otherStyle><a:defPPr><a:defRPr lang="ko-KR"/></a:defPPr><a:lvl1pPr' + LVL1 + '>' + txDef(1800) + '</a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>';
  }
  function layoutXML() {
    return HEAD + '<p:sldLayout' + NS3 + ' type="blank" preserve="1"><p:cSld name="빈 화면"><p:spTree>' + GRP + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
  }
  function notesMasterXML() {
    var img = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="슬라이드 이미지 개체 틀 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>';
    var body = '<p:sp><p:nvSpPr><p:cNvPr id="3" name="메모 개체 틀 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="ko-KR"/><a:t>발표 메모</a:t></a:r></a:p></p:txBody></p:sp>';
    return HEAD + '<p:notesMaster' + NS3 + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>' + GRP + img + body + '</p:spTree></p:cSld>' + CLRMAP +
      '<p:notesStyle><a:lvl1pPr' + LVL1 + '>' + txDef(1200) + '</a:lvl1pPr></p:notesStyle></p:notesMaster>';
  }
  function notesXML(text) {
    var ps = text.split(/\r?\n/).map(function (l) { return '<a:p><a:r><a:rPr lang="ko-KR" altLang="en-US"/><a:t>' + xs(l) + '</a:t></a:r></a:p>'; }).join('');
    return HEAD + '<p:notes' + NS3 + '><p:cSld><p:spTree>' + GRP +
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="슬라이드 이미지 개체 틀 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="메모 개체 틀 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>' + ps + '</p:txBody></p:sp>' +
      '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';
  }

  /* ================= 파일 하나로 ================= */
  // opts: { anim(나타나기 효과 넣기), onProgress(done, total, text) }. 돌려주는 Blob에 ptWarnings(바뀐 점 목록)가 붙는다.
  function build(deck, opts) {
    opts = opts || {};
    var pk = { deck: deck, th: deckTheme(deck), opts: opts, media: [], imgCache: Object.create(null), warn: Object.create(null) };
    var slides = deck.slides || [], total = slides.length, out = [], chain = Promise.resolve();
    var tick = function (i, t) { if (opts.onProgress) opts.onProgress(i, total, t); return sleep(0); };
    slides.forEach(function (s, i) {
      chain = chain.then(function () { return tick(i, (i + 1) + '번째 장을 바꾸는 중'); }).then(function () { return slideXML(s, i, pk); }).then(function (r) { out.push(r); });
    });
    return chain.then(function () { return tick(total, '파일로 묶는 중'); }).then(function () {
      var n = out.length, files = {}, ct = [], th = pk.th, ext = {};
      pk.media.forEach(function (m) { ext[m.name.replace(/^.*\./, '')] = true; });
      var ov = function (part, type) { ct.push('<Override PartName="' + part + '" ContentType="application/vnd.openxmlformats-officedocument.' + type + '+xml"/>'); };
      files['_rels/.rels'] = relsXML([
        { id: 'rId1', type: RT + 'officeDocument', target: 'ppt/presentation.xml' },
        { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
        { id: 'rId3', type: RT + 'extended-properties', target: 'docProps/app.xml' }]);
      var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      files['docProps/core.xml'] = HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + xs(deck.title || '발표') + '</dc:title><dc:creator>발표 도구</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>';
      files['docProps/app.xml'] = HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><TotalTime>0</TotalTime><Application>발표 도구</Application><PresentationFormat>와이드스크린</PresentationFormat><Slides>' + n + '</Slides></Properties>';
      var prel = [{ id: 'rId1', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' }], sldIds = '';
      out.forEach(function (r, i) {
        var no = i + 1;
        prel.push({ id: 'rId' + (i + 2), type: 'slide', target: 'slides/slide' + no + '.xml' });
        sldIds += '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>';
        files['ppt/slides/slide' + no + '.xml'] = r.xml;
        files['ppt/slides/_rels/slide' + no + '.xml.rels'] = relsXML([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }].concat(r.rels));
        ov('/ppt/slides/slide' + no + '.xml', 'presentationml.slide');
        if (r.notes) {
          files['ppt/notesSlides/notesSlide' + no + '.xml'] = notesXML(r.notes);
          files['ppt/notesSlides/_rels/notesSlide' + no + '.xml.rels'] = relsXML([{ id: 'rId1', type: 'notesMaster', target: '../notesMasters/notesMaster1.xml' }, { id: 'rId2', type: 'slide', target: '../slides/slide' + no + '.xml' }]);
          ov('/ppt/notesSlides/notesSlide' + no + '.xml', 'presentationml.notesSlide');
        }
      });
      var k = n + 2;
      prel.push({ id: 'rId' + k, type: 'notesMaster', target: 'notesMasters/notesMaster1.xml' });
      prel.push({ id: 'rId' + (k + 1), type: 'presProps', target: 'presProps.xml' });
      prel.push({ id: 'rId' + (k + 2), type: 'viewProps', target: 'viewProps.xml' });
      prel.push({ id: 'rId' + (k + 3), type: 'theme', target: 'theme/theme1.xml' });
      prel.push({ id: 'rId' + (k + 4), type: 'tableStyles', target: 'tableStyles.xml' });
      files['ppt/presentation.xml'] = HEAD + '<p:presentation' + NS3 + ' saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
        '<p:notesMasterIdLst><p:notesMasterId r:id="rId' + k + '"/></p:notesMasterIdLst><p:sldIdLst>' + sldIds + '</p:sldIdLst><p:sldSz cx="' + SW + '" cy="' + SH + '"/><p:notesSz cx="6858000" cy="9144000"/>' +
        '<p:defaultTextStyle><a:defPPr><a:defRPr lang="ko-KR"/></a:defPPr><a:lvl1pPr' + LVL1 + '>' + txDef(1800) + '</a:lvl1pPr></p:defaultTextStyle></p:presentation>';
      files['ppt/_rels/presentation.xml.rels'] = relsXML(prel);
      files['ppt/presProps.xml'] = HEAD + '<p:presentationPr' + NS3 + '/>';
      files['ppt/viewProps.xml'] = HEAD + '<p:viewPr' + NS3 + '><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>';
      files['ppt/tableStyles.xml'] = HEAD + '<a:tblStyleLst xmlns:a="' + NSA + '" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>';
      files['ppt/theme/theme1.xml'] = themeXML(th);
      files['ppt/theme/theme2.xml'] = themeXML(th);
      files['ppt/slideMasters/slideMaster1.xml'] = masterXML();
      files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = relsXML([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }]);
      files['ppt/slideLayouts/slideLayout1.xml'] = layoutXML();
      files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = relsXML([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]);
      files['ppt/notesMasters/notesMaster1.xml'] = notesMasterXML();
      files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] = relsXML([{ id: 'rId1', type: 'theme', target: '../theme/theme2.xml' }]);
      ov('/ppt/presentation.xml', 'presentationml.presentation.main');
      ov('/ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster');
      ov('/ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout');
      ov('/ppt/notesMasters/notesMaster1.xml', 'presentationml.notesMaster');
      ov('/ppt/presProps.xml', 'presentationml.presProps');
      ov('/ppt/viewProps.xml', 'presentationml.viewProps');
      ov('/ppt/tableStyles.xml', 'presentationml.tableStyles');
      ov('/ppt/theme/theme1.xml', 'theme');
      ov('/ppt/theme/theme2.xml', 'theme');
      ct.push('<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>');
      ct.push('<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>');
      pk.media.forEach(function (m) { files['ppt/media/' + m.name] = m.bytes; });
      var MIME = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif' };
      var ctXML = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        Object.keys(ext).map(function (x) { return '<Default Extension="' + x + '" ContentType="' + MIME[x] + '"/>'; }).join('') + ct.join('') + '</Types>';
      var ordered = { '[Content_Types].xml': ctXML };
      Object.keys(files).forEach(function (name) { ordered[name] = files[name]; });
      return zipMake(ordered, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    }).then(function (blob) {
      blob.ptWarnings = Object.keys(pk.warn);
      return blob;
    });
  }

  /* ================= 화면: 내보내기 안내 창 ================= */
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function exportDeck(deck, h) {
    var dlg = document.createElement('dialog');
    dlg.className = 'dlg wide'; dlg.setAttribute('aria-labelledby', 'pptx-t');
    dlg.innerHTML = '<form method="dialog"><h2 id="pptx-t">PowerPoint 파일로 내보내기</h2>' +
      '<div id="pptx-info"><p>글, 도형, 그림, 표, 발표 메모는 PowerPoint에서 고칠 수 있는 개체로 들어갑니다.</p>' +
      '<p>차트는 그림으로, 영상과 소리는 안내 상자로 바뀌고, 움직임 효과는 일부만 들어갑니다.</p>' +
      '<p>글꼴(Pretendard)이 그 컴퓨터에 없으면 다른 글꼴로 보일 수 있습니다.</p>' +
      '<label class="pptx-chk"><input type="checkbox" id="pptx-anim"> 나타나기 효과도 넣기(PowerPoint에서 확인되지 않은 기능)</label></div>' +
      '<div id="pptx-run" hidden><p id="pptx-msg" role="status"></p><progress id="pptx-bar" max="1" value="0" style="width:100%"></progress></div>' +
      '<div class="dlg-act"><button class="btn ghost" value="cancel" id="pptx-cancel">닫기</button><button class="btn primary" value="go" id="pptx-go" type="button">파일 만들기</button></div></form>';
    document.body.appendChild(dlg);
    var busy = false;
    dlg.addEventListener('cancel', function (ev) { if (busy) ev.preventDefault(); });
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('#pptx-go').onclick = function () {
      if (busy) return;
      busy = true;
      var go = dlg.querySelector('#pptx-go'), cancel = dlg.querySelector('#pptx-cancel'), msg = dlg.querySelector('#pptx-msg'), bar = dlg.querySelector('#pptx-bar');
      var anim = dlg.querySelector('#pptx-anim').checked;
      dlg.querySelector('#pptx-info').hidden = true; dlg.querySelector('#pptx-run').hidden = false;
      go.disabled = true; cancel.disabled = true;
      build(deck, { anim: anim, onProgress: function (i, n, t) { msg.textContent = t + ' (' + Math.min(i + 1, n) + ' / ' + n + ')'; bar.value = n ? i / n : 1; } }).then(function (blob) {
        saveBlob(blob, ((h && h.safeName) ? h.safeName(deck.title) : String(deck.title || '발표')) + '.pptx');
        busy = false; dlg.close();
        var w = blob.ptWarnings || [];
        if (h && h.toast) h.toast('PowerPoint 파일을 내려받았습니다' + (w.length ? '. 바뀐 점: ' + w.slice(0, 2).join(', ') + (w.length > 2 ? ' 외 ' + (w.length - 2) + '건' : '') : ''));
      }, function (err) {
        busy = false; go.disabled = false; cancel.disabled = false;
        dlg.querySelector('#pptx-info').hidden = false; dlg.querySelector('#pptx-run').hidden = true;
        if (h && h.toast) h.toast('파일을 만들지 못했습니다: ' + (err && err.message || err));
        if (window.console) console.warn(err);
      });
    };
    dlg.showModal();
    dlg.querySelector('#pptx-go').focus();
  }

  window.PtPptx = { build: build, exportDeck: exportDeck };

  Editor.use(function (api) {
    api.exportMenu.add(function () {
      return [{ label: 'PowerPoint 파일(.pptx)', run: function () { exportDeck(api.deck, api.h); } }];
    });
  });
})();
