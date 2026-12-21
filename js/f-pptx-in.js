/* PowerPoint 파일(.pptx) 가져오기: 바깥 라이브러리 없이 ZIP과 OOXML을 직접 읽어 앱의 발표(고칠 수 있는 요소)로 바꾼다.
   - window.PtPptxIn = { read(file, opts) → Promise<{ deck, report }>, importFile(file, opts) → Promise<deck|null>, showReport(report) }
   - 내보내기(f-pptx.js)의 반대 방향이다. 단위와 도형 이름 대응은 docs/f-pptx.md, 이 파일의 형식은 docs/f-pptx-in.md.
   - 가져온 파일은 믿을 수 없는 자료다: 압축 크기 한도, ppt/ 밖을 가리키는 경로 거부, XML은 DOMParser로만, 요소·장은 Model.cleanEl/cleanSlide로 정리. */
(function () {
  'use strict';

  var NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  // 압축 폭탄 방지: 파일 하나 50 MB, 전체 200 MB, 파일 수 5,000개
  var LIM = { entry: 50 * 1048576, total: 200 * 1048576, files: 5000, input: 200 * 1048576, slides: 300, imgChars: 2500000, deckImgChars: 60000000 };

  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function perr(code, msg) { var e = new Error(msg); e.code = code; e.friendly = true; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ================= ZIP 읽기(크기 한도 포함) ================= */
  function inflateCapped(raw, cap) {
    var rd = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    var chunks = [], size = 0;
    function pump() {
      return rd.read().then(function (r) {
        if (r.done) return;
        size += r.value.length;
        if (size > cap) { try { rd.cancel(); } catch (x) {} throw perr('big', '파일 안의 내용이 너무 큽니다'); }
        chunks.push(r.value);
        return pump();
      });
    }
    return pump().then(function () {
      var out = new Uint8Array(size), p = 0;
      chunks.forEach(function (c) { out.set(c, p); p += c.length; });
      return out;
    }, function (e) { if (e && e.friendly) throw e; throw perr('broken', '파일이 깨져 있습니다'); });
  }
  function normPath(p) {
    var out = [], segs = String(p).replace(/\\/g, '/').split('/'), i;
    for (i = 0; i < segs.length; i++) {
      if (segs[i] === '..') { if (!out.length) return null; out.pop(); }
      else if (segs[i] && segs[i] !== '.') out.push(segs[i]);
    }
    return out.join('/');
  }
  function openZip(file) {
    if (!file || file.size > LIM.input) return Promise.reject(perr('big', '파일이 너무 큽니다(200 MB 이하만 가져옵니다)'));
    return file.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf), dv = new DataView(buf), i = u8.length - 22;
      if (u8.length < 22) throw perr('notzip', 'PowerPoint 파일(.pptx)이 아닙니다');
      if (u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) throw perr('ole', '암호가 걸린 파일이거나 옛 형식(.ppt)입니다');
      if (u8[0] !== 0x50 || u8[1] !== 0x4B) throw perr('notzip', 'PowerPoint 파일(.pptx)이 아닙니다');
      for (; i >= 0 && i > u8.length - 65600; i--) if (dv.getUint32(i, true) === 0x06054b50) break;
      if (i < 0 || dv.getUint32(i, true) !== 0x06054b50) throw perr('broken', '파일이 깨져 있습니다');
      var n = dv.getUint16(i + 10, true), pos = dv.getUint32(i + 16, true);
      if (n === 0xFFFF || pos === 0xFFFFFFFF) throw perr('zip64', '너무 큰 파일 형식이라 가져올 수 없습니다');
      if (n > LIM.files) throw perr('big', '파일 안의 항목이 너무 많습니다');
      var map = {}, declared = 0, dec = new TextDecoder('utf-8'), k;
      for (k = 0; k < n; k++) {
        if (pos + 46 > u8.length || dv.getUint32(pos, true) !== 0x02014b50) throw perr('broken', '파일이 깨져 있습니다');
        var flag = dv.getUint16(pos + 8, true), method = dv.getUint16(pos + 10, true), csize = dv.getUint32(pos + 20, true), usize = dv.getUint32(pos + 24, true);
        var nl = dv.getUint16(pos + 28, true), el = dv.getUint16(pos + 30, true), cl = dv.getUint16(pos + 32, true), off = dv.getUint32(pos + 42, true);
        if (pos + 46 + nl > u8.length) throw perr('broken', '파일이 깨져 있습니다');
        var name = dec.decode(u8.subarray(pos + 46, pos + 46 + nl));
        pos += 46 + nl + el + cl;
        if (/\/$/.test(name)) continue;
        if (flag & 1) throw perr('ole', '암호가 걸린 파일입니다');
        var nn = normPath(name);
        if (!nn) continue;                                   // 위쪽 폴더를 가리키는 이름은 무시
        declared += usize;
        if (usize > LIM.entry || declared > LIM.total * 4) throw perr('big', '파일 안의 내용이 너무 큽니다');
        map[nn] = { method: method, csize: csize, off: off, usize: usize, counted: false };
      }
      var used = 0;
      function get(name) {
        var en = map[name];
        if (!en) return Promise.resolve(null);
        if (en.off + 30 > u8.length || dv.getUint32(en.off, true) !== 0x04034b50) return Promise.reject(perr('broken', '파일이 깨져 있습니다'));
        var start = en.off + 30 + dv.getUint16(en.off + 26, true) + dv.getUint16(en.off + 28, true);
        if (start + en.csize > u8.length) return Promise.reject(perr('broken', '파일이 깨져 있습니다'));
        var cap = Math.min(LIM.entry, LIM.total - used);
        if (cap <= 0) return Promise.reject(perr('big', '파일 안의 내용이 너무 큽니다'));
        var raw = u8.subarray(start, start + en.csize), p;
        if (en.method === 0) { p = en.csize > cap ? Promise.reject(perr('big', '파일 안의 내용이 너무 큽니다')) : Promise.resolve(new Uint8Array(raw)); }
        else if (en.method === 8) {
          if (typeof DecompressionStream === 'undefined') return Promise.reject(perr('broken', '이 브라우저에서는 압축을 풀 수 없습니다'));
          p = inflateCapped(raw, cap);
        } else return Promise.reject(perr('broken', '지원하지 않는 압축 방식입니다'));
        return p.then(function (d) { if (!en.counted) { en.counted = true; used += d.length; } return d; });
      }
      return { has: function (nm) { return !!map[nm]; }, get: get, names: Object.keys(map) };
    });
  }

  /* ================= XML 읽기 ================= */
  function parseXML(u8) {
    var text = new TextDecoder('utf-8').decode(u8);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw perr('unsafe', '안전하지 않은 내용이 들어 있어 가져오지 않았습니다');
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (!doc.documentElement || doc.getElementsByTagName('parsererror').length) throw perr('broken', '파일 안의 글 형식이 깨져 있습니다');
    return doc.documentElement;
  }
  function kids(n, name) {
    var out = [], c;
    if (!n) return out;
    for (c = n.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
    return out;
  }
  function kid(n, name) {
    if (!n) return null;
    for (var c = n.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
    return null;
  }
  function path(n, p) {
    var segs = p.split('/'), i;
    for (i = 0; i < segs.length && n; i++) n = kid(n, segs[i]);
    return n || null;
  }
  function desc(n, name) { return n ? Array.prototype.slice.call(n.getElementsByTagNameNS('*', name)) : []; }
  function at(n, a) { return n ? n.getAttribute(a) : null; }
  function nat(n, a, d) { var v = n ? n.getAttribute(a) : null; return v == null || v === '' ? d : num(v, d); }
  function rid(n, a) { return n ? n.getAttributeNS(NSR, a || 'id') : null; }
  function textOf(n) { return n ? (n.textContent || '') : ''; }

  /* ================= 꾸러미: 부품 읽기와 관계(rels) ================= */
  function dirOf(p) { var i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }
  // 관계의 대상을 ppt/ 안의 경로로. 바깥을 가리키면 null(따라가지 않는다)
  function resolveTarget(base, target) {
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
    var t = String(target).replace(/#.*$/, ''), d = dirOf(base);
    var full = t.charAt(0) === '/' ? t.slice(1) : (d ? d + '/' : '') + t;
    var n = normPath(full);
    return n && n.indexOf('ppt/') === 0 ? n : null;
  }
  function Pkg(zip) { this.zip = zip; this.xmlC = {}; this.relC = {}; this.imgC = {}; }
  Pkg.prototype.xml = function (p) {
    var me = this;
    if (!p) return Promise.resolve(null);
    if (!me.xmlC[p]) me.xmlC[p] = me.zip.get(p).then(function (u8) { return u8 ? parseXML(u8) : null; });
    return me.xmlC[p];
  };
  Pkg.prototype.rels = function (p) {
    var me = this;
    if (!p) return Promise.resolve({});
    if (!me.relC[p]) {
      var rp = (dirOf(p) ? dirOf(p) + '/' : '') + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels';
      me.relC[p] = me.zip.get(rp).then(function (u8) {
        var out = {};
        if (!u8) return out;
        kids(parseXML(u8), 'Relationship').forEach(function (r) {
          var id = at(r, 'Id'), ext = at(r, 'TargetMode') === 'External';
          if (!id) return;
          out[id] = { type: String(at(r, 'Type') || '').replace(/^.*\//, ''), ext: ext, raw: at(r, 'Target') || '', target: ext ? null : resolveTarget(p, at(r, 'Target')) };
        });
        return out;
      });
    }
    return me.relC[p];
  };

  /* ================= 색 ================= */
  var PRST = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080', orange: 'ffa500', purple: '800080', cyan: '00ffff', magenta: 'ff00ff',
    darkBlue: '00008b', darkRed: '8b0000', darkGreen: '006400', lightGray: 'd3d3d3', silver: 'c0c0c0', navy: '000080', teal: '008080', maroon: '800000', olive: '808000', lime: '00ff00', pink: 'ffc0cb', brown: 'a52a2a' };
  function hex2(v) { v = clamp(Math.round(v), 0, 255); return (v < 16 ? '0' : '') + v.toString(16); }
  function rgbOf(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function toHex(r, g, b) { return '#' + hex2(r) + hex2(g) + hex2(b); }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
    if (!s) return [l * 255, l * 255, l * 255];
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  var CLRMAP_DEF = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hlink: 'hlink', folHlink: 'folHlink' };
  // 색 요소(srgbClr·schemeClr 등) → { hex: '#rrggbb', a: 투명하지 않은 정도 0~1 } 또는 null. X.clrMap, X.theme, X.ph(phClr 대신 쓸 색)
  function colorOf(n, X) {
    if (!n) return null;
    var ln = n.localName, hex = null, v = at(n, 'val');
    if (ln === 'srgbClr') hex = /^[0-9a-f]{6}$/i.test(v || '') ? '#' + v.toLowerCase() : null;
    else if (ln === 'sysClr') { var lc = at(n, 'lastClr'); hex = /^[0-9a-f]{6}$/i.test(lc || '') ? '#' + lc.toLowerCase() : (v === 'window' ? '#ffffff' : '#000000'); }
    else if (ln === 'prstClr') hex = PRST[v] ? '#' + PRST[v] : '#000000';
    else if (ln === 'scrgbClr') hex = toHex(nat(n, 'r', 0) / 100000 * 255, nat(n, 'g', 0) / 100000 * 255, nat(n, 'b', 0) / 100000 * 255);
    else if (ln === 'hslClr') { var rr = hsl2rgb(nat(n, 'hue', 0) / 21600000, nat(n, 'sat', 0) / 100000, nat(n, 'lum', 0) / 100000); hex = toHex(rr[0], rr[1], rr[2]); }
    else if (ln === 'schemeClr') {
      if (v === 'phClr') hex = X.ph || null;
      else {
        var nm = (X.clrMap && X.clrMap[v]) || CLRMAP_DEF[v] || v;
        hex = (X.theme && X.theme.clr[nm]) || null;
      }
    }
    if (!hex) return null;
    var a = 1, c = kids(n), i;
    for (i = 0; i < c.length; i++) {
      var t = c[i].localName, val = nat(c[i], 'val', 0) / 100000, rgb = rgbOf(hex), hsl;
      if (t === 'alpha') a = clamp(val, 0, 1);
      else if (t === 'alphaMod') a = clamp(a * val, 0, 1);
      else if (t === 'lumMod' || t === 'lumOff' || t === 'satMod' || t === 'satOff' || t === 'hueMod' || t === 'hueOff') {
        hsl = rgb2hsl(rgb[0], rgb[1], rgb[2]);
        if (t === 'lumMod') hsl[2] *= val; else if (t === 'lumOff') hsl[2] += val;
        else if (t === 'satMod') hsl[1] *= val; else if (t === 'satOff') hsl[1] += val;
        else if (t === 'hueMod') hsl[0] = (hsl[0] * val) % 1; else hsl[0] = (hsl[0] + nat(c[i], 'val', 0) / 21600000 + 1) % 1;
        rgb = hsl2rgb(hsl[0], clamp(hsl[1], 0, 1), clamp(hsl[2], 0, 1));
        hex = toHex(rgb[0], rgb[1], rgb[2]);
      } else if (t === 'tint') hex = toHex(rgb[0] * val + 255 * (1 - val), rgb[1] * val + 255 * (1 - val), rgb[2] * val + 255 * (1 - val));
      else if (t === 'shade') hex = toHex(rgb[0] * val, rgb[1] * val, rgb[2] * val);
      else if (t === 'inv') hex = toHex(255 - rgb[0], 255 - rgb[1], 255 - rgb[2]);
      else if (t === 'gray') { var gy = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11; hex = toHex(gy, gy, gy); }
    }
    return { hex: hex, a: a };
  }
  // 채우기 요소 목록에서 첫 채우기를 찾아 { t: solid|none|grad|blip|patt|grp, hex, a, rid } 또는 null(지정 없음)
  function fillOfList(list, X) {
    var i;
    for (i = 0; i < list.length; i++) {
      var c = list[i], t = c.localName;
      if (t === 'noFill') return { t: 'none' };
      if (t === 'solidFill') { var s = colorOf(kids(c)[0], X); return s ? { t: 'solid', hex: s.hex, a: s.a } : { t: 'none' }; }
      if (t === 'gradFill') {
        var gs = kids(kid(c, 'gsLst'), 'gs'), first = gs.length ? colorOf(kids(gs[0])[0], X) : null;
        return first ? { t: 'grad', hex: first.hex, a: first.a } : { t: 'none' };
      }
      if (t === 'pattFill') { var fg = colorOf(kids(kid(c, 'fgClr'))[0], X); return fg ? { t: 'patt', hex: fg.hex, a: fg.a } : { t: 'none' }; }
      if (t === 'blipFill') return { t: 'blip', rid: rid(kid(c, 'blip'), 'embed'), link: rid(kid(c, 'blip'), 'link'), node: c };
      if (t === 'grpFill') return { t: 'grp' };
    }
    return null;
  }
  function fillOf(parent, X) { return fillOfList(kids(parent), X); }
  function parseTheme(root) {
    var th = { clr: {}, major: '', minor: '', fills: [], lns: [], bgs: [] };
    if (!root) return th;
    var cs = path(root, 'themeElements/clrScheme');
    kids(cs).forEach(function (c) {
      var x = kids(c)[0], v = x && (at(x, 'val') || ''), lc = x && at(x, 'lastClr');
      if (!x) return;
      th.clr[c.localName] = x.localName === 'sysClr' ? '#' + (/^[0-9a-f]{6}$/i.test(lc || '') ? lc.toLowerCase() : (v === 'window' ? 'ffffff' : '000000')) : /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : '#000000';
    });
    var fs = path(root, 'themeElements/fontScheme');
    th.major = at(path(fs, 'majorFont/latin'), 'typeface') || '';
    th.minor = at(path(fs, 'minorFont/latin'), 'typeface') || '';
    var fm = path(root, 'themeElements/fmtScheme');
    th.fills = kids(kid(fm, 'fillStyleLst'));
    th.lns = kids(kid(fm, 'lnStyleLst'));
    th.bgs = kids(kid(fm, 'bgFillStyleLst'));
    return th;
  }
  // 도형 스타일(p:style)의 채우기 참조: 테마 채우기 목록의 idx번째. phClr은 참조에 적힌 색으로 바꾼다
  function themeFill(list, idx, ref, X) {
    if (!ref || idx < 1) return { t: 'none' };
    var node = list[idx - 1], X2 = { clrMap: X.clrMap, theme: X.theme, ph: ref.hex };
    var f = node ? fillOfList([node], X2) : null;
    if (!f || f.t === 'blip' || f.t === 'grp') return { t: 'solid', hex: ref.hex, a: ref.a };
    return f;
  }

  /* ================= 도형 이름 대응(내보내기 f-pptx.js shapeGeom의 반대) ================= */
  var PRST_KIND = {
    rect: 'rect', roundRect: 'round', round1Rect: 'round', round2SameRect: 'round', snipRoundRect: 'round', snip1Rect: 'rect', snip2SameRect: 'rect', flowChartProcess: 'rect', flowChartAlternateProcess: 'round',
    ellipse: 'ellipse', flowChartConnector: 'ellipse', triangle: 'triangle', rtTriangle: 'rtriangle', diamond: 'diamond', flowChartDecision: 'diamond', hexagon: 'hexagon',
    rightArrow: 'arrowR', leftArrow: 'arrowL', upArrow: 'arrowU', downArrow: 'arrowD', leftRightArrow: 'arrowLR', chevron: 'chevron',
    star5: 'star', star4: 'star', star6: 'star', star7: 'star', star8: 'star', star10: 'star', star12: 'star', star16: 'star', star24: 'star', star32: 'star',
    pentagon: 'pentagon', octagon: 'octagon', plus: 'plus', mathPlus: 'plus', cross: 'plus', parallelogram: 'parallelogram', flowChartData: 'parallelogram', trapezoid: 'trapezoid', flowChartManualOperation: 'trapezoid',
    donut: 'ring', can: 'cylinder', flowChartMagneticDisk: 'cylinder',
    wedgeRoundRectCallout: 'callout', wedgeRectCallout: 'callout', wedgeEllipseCallout: 'callout', cloudCallout: 'callout', borderCallout1: 'callout',
    leftBracket: 'bracketL', rightBracket: 'bracketR'
  };
  var DASH_MAP = { solid: false, dot: 'dot', sysDot: 'dot', sysDash: true, dash: true, dashDot: true, sysDashDot: true, sysDashDotDot: true, lgDashDotDot: 'long', lgDash: 'long', lgDashDot: 'long' };
  var LINE_PRST = { line: 1, straightConnector1: 1, bentConnector2: 2, bentConnector3: 2, bentConnector4: 2, bentConnector5: 2, curvedConnector2: 2, curvedConnector3: 2, curvedConnector4: 2, curvedConnector5: 2 };

  /* ================= 글: 문단·글자 → 앱의 html ================= */
  function bool(v) { return v === '1' || v === 'true' ? true : v === '0' || v === 'false' ? false : undefined; }
  // 글자 속성(rPr 또는 defRPr) → 지정된 항목만 담은 객체
  function readRun(n, X) {
    var o = {};
    if (!n) return o;
    var sz = at(n, 'sz'); if (sz != null && sz !== '') o.sz = num(sz, 0);
    var b = bool(at(n, 'b')); if (b !== undefined) o.b = b;
    var i = bool(at(n, 'i')); if (i !== undefined) o.i = i;
    var u = at(n, 'u'); if (u) o.u = u !== 'none';
    var s = at(n, 'strike'); if (s) o.strike = s !== 'noStrike';
    var bl = at(n, 'baseline'); if (bl) o.base = num(bl, 0);
    var f = fillOf(n, X);
    if (f && f.t !== 'none' && f.hex) o.color = f.hex;
    var hl = kid(n, 'highlight'); if (hl) { var hc = colorOf(kids(hl)[0], X); if (hc) o.hl = hc.hex; }
    var lat = at(kid(n, 'latin'), 'typeface'); if (lat) o.font = lat;
    var ea = at(kid(n, 'ea'), 'typeface'); if (ea) o.fontEa = ea;
    var hk = kid(n, 'hlinkClick'); if (hk) o.link = rid(hk, 'id') || '';
    return o;
  }
  function spcOf(n) {
    if (!n) return null;
    var p = kid(n, 'spcPct'), q = kid(n, 'spcPts');
    return p ? { pct: nat(p, 'val', 0) / 100000 } : q ? { pts: nat(q, 'val', 0) / 100 } : null;
  }
  // 문단 속성(lvlNpPr 또는 pPr) → 지정된 항목만 담은 객체
  function readLvl(n, X) {
    var o = {};
    if (!n) return o;
    var al = at(n, 'algn'); if (al) o.algn = al;
    if (at(n, 'marL') != null) o.marL = nat(n, 'marL', 0);
    if (at(n, 'indent') != null) o.indent = nat(n, 'indent', 0);
    var ls = spcOf(kid(n, 'lnSpc')); if (ls) o.lnSpc = ls;
    var sb = spcOf(kid(n, 'spcBef')); if (sb) o.spcBef = sb;
    var sa = spcOf(kid(n, 'spcAft')); if (sa) o.spcAft = sa;
    if (kid(n, 'buNone')) o.bu = { k: 'none' };
    var bc = kid(n, 'buChar'); if (bc) o.bu = { k: 'char', ch: at(bc, 'char') || '\u2022' };
    var ba = kid(n, 'buAutoNum'); if (ba) o.bu = { k: 'auto', type: at(ba, 'type') || 'arabicPeriod' };
    if (kid(n, 'buBlip')) o.bu = { k: 'char', ch: '\u2022' };
    var dr = kid(n, 'defRPr'); if (dr) o.rp = readRun(dr, X);
    return o;
  }
  function mergeP(dst, src) {
    if (!src) return dst;
    Object.keys(src).forEach(function (k) {
      if (k === 'rp') { dst.rp = dst.rp || {}; Object.keys(src.rp).forEach(function (r) { dst.rp[r] = src.rp[r]; }); }
      else dst[k] = src[k];
    });
    return dst;
  }
  // 한 문단의 최종 속성: 낮은 순서부터 겹친다. sources = lvlNpPr 요소 또는 이미 읽은 객체의 배열
  function levelProps(lvl, ctx) {
    var X = ctx.X, P = { rp: {} }, L = 'lvl' + (clamp(lvl, 0, 8) + 1) + 'pPr';
    function add(root) { if (root) mergeP(P, readLvl(kid(root, L), X)); }
    add(X.defText);
    if (ctx.txStyle) add(ctx.txStyle);
    if (ctx.fontColor) P.rp.color = ctx.fontColor;
    (ctx.lsts || []).forEach(add);
    return P;
  }

  // 글상자 속성(bodyPr)을 낮은 순서부터 겹친다
  function readBodyPr(nodes) {
    var o = { lIns: 91440, tIns: 45720, rIns: 91440, bIns: 45720, anchor: 't', wrap: 'square', vert: '', fit: '', scale: 1 };
    nodes.forEach(function (n) {
      if (!n) return;
      ['lIns', 'tIns', 'rIns', 'bIns'].forEach(function (a) { if (at(n, a) != null) o[a] = nat(n, a, o[a]); });
      if (at(n, 'anchor')) o.anchor = at(n, 'anchor');
      if (at(n, 'wrap')) o.wrap = at(n, 'wrap');
      if (at(n, 'vert')) o.vert = at(n, 'vert');
      var na = kid(n, 'normAutofit'), sa = kid(n, 'spAutoFit'), no = kid(n, 'noAutofit');
      if (na) { o.fit = 'norm'; o.scale = at(na, 'fontScale') ? nat(na, 'fontScale', 100000) / 100000 : 1; }
      else if (sa) { o.fit = 'sp'; o.scale = 1; }
      else if (no) { o.fit = 'no'; o.scale = 1; }
    });
    return o;
  }

  var FONT_SERIF = /serif|batang|myeong|명조|times|georgia|바탕|궁서|gungsuh|palatino|mincho/i, FONT_MONO = /mono|consolas|courier|d2coding|coding|코딩|menlo/i;
  function fontName(rp, X) {
    var f = rp.font || '';
    if (/^\+mj/.test(f)) f = X.theme.major; else if (/^\+mn/.test(f) || !f) f = X.theme.minor;
    if (rp.fontEa && !/^\+/.test(rp.fontEa) && /[\uac00-\ud7a3]/.test(rp._text || '')) f = rp.fontEa;
    return f;
  }

  // 글 몸통(txBody)을 읽어 문단 목록으로. { paras, ... }
  function readParas(txBody, X, ctx, scale) {
    var paras = [];
    kids(txBody, 'p').forEach(function (p) {
      var pPr = kid(p, 'pPr'), lvl = clamp(nat(pPr, 'lvl', 0), 0, 8);
      var P = levelProps(lvl, ctx);
      mergeP(P, readLvl(pPr, X));
      var para = { lvl: lvl, P: P, runs: [], blank: true, k: X.k, pxpt: X.pxpt };
      kids(p).forEach(function (c) {
        var ln = c.localName;
        if (ln === 'br') { para.runs.push({ br: true }); return; }
        if (ln !== 'r' && ln !== 'fld') return;
        var t = textOf(kid(c, 't')).replace(/[\u0000-\u0008\u000e-\u001f]/g, '').replace(/_x000B_/g, '\n');
        var rp = {}; mergeP({ rp: rp }, { rp: P.rp });
        var own = readRun(kid(c, 'rPr'), X);
        Object.keys(own).forEach(function (k) { rp[k] = own[k]; });
        if (!t) return;
        if (/\S/.test(t)) para.blank = false;
        var sz = rp.sz || 1800;
        var r = { t: t, px: sz / 100 * X.pxpt * scale, b: !!rp.b, i: !!rp.i, u: !!rp.u, strike: !!rp.strike, base: rp.base || 0, color: rp.color || '#000000', hl: rp.hl || '', link: rp.link || '', font: '' };
        rp._text = t;
        r.font = fontName(rp, X);
        if (rp.link) {
          var rel = X.rels[rp.link];
          if (rel && rel.ext && /^https?:\/\//i.test(rel.raw)) r.href = rel.raw; else { r.href = ''; if (rel && rel.ext) X.note('link', 0); }
        }
        para.runs.push(r);
      });
      // 문단이 비어 있으면 끝 문단 속성(endParaRPr)의 크기를 줄 높이용으로 쓴다
      var ep = readRun(kid(p, 'endParaRPr'), X);
      para.endPx = (ep.sz || P.rp.sz || 1800) / 100 * X.pxpt * scale;
      paras.push(para);
    });
    return paras;
  }

  var BU_CHAR = { '\u2022': 'disc', '\u25CF': 'disc', 'l': 'disc', '\u25E6': 'circle', 'o': 'circle', '\u25CB': 'circle', '\u25AA': 'square', '\u25A0': 'square', '\u25AB': 'square', '\u00A7': 'square', 'n': 'square', '\u2013': '"\u2013 "', '-': '"\u2013 "', '\u2014': '"\u2013 "' };
  var BU_DEFAULT = ['disc', 'circle', 'square'];
  // 목록으로 묶는다: 글머리가 있는 문단의 깊이를 정한다. 깊이는 lvl과 왼쪽 들여쓰기(marL) 순서로 가른다
  function assignLists(paras) {
    var stack = [], anyLvl = paras.some(function (p) { return p.lvl > 0 && p.P.bu && p.P.bu.k !== 'none'; });
    paras.forEach(function (p) {
      var bu = p.P.bu;
      if (!bu || bu.k === 'none' || p.blank) { p.bullet = null; stack = []; return; }
      p.bullet = { kind: bu.k === 'auto' ? 'ol' : 'ul', ch: bu.ch, type: bu.type };
      var key = (anyLvl ? p.lvl * 1e9 : 0) + Math.round((p.P.marL || 0) / 100);
      while (stack.length && stack[stack.length - 1] > key) stack.pop();
      if (!stack.length || stack[stack.length - 1] < key) stack.push(key);
      p.depth = stack.length - 1;
    });
  }
  function listStyle(b, depth) {
    if (b.kind === 'ol') return /^alpha/.test(b.type || '') ? 'lower-alpha' : '';
    var s = BU_CHAR[b.ch] || 'disc';
    return s === BU_DEFAULT[Math.min(2, depth)] ? '' : s;
  }

  // 글자 크기·색·굵기의 "기본값"을 글자 수가 가장 많은 쪽으로 정한다
  function chooseBase(paras, dflt) {
    var fs = {}, col = {}, bold = 0, tot = 0, fonts = {}, first = null;
    paras.forEach(function (p) {
      var sc = p.bullet ? Math.pow(0.84, p.depth || 0) : 1;
      p.runs.forEach(function (r) {
        if (r.br) return;
        var w = r.t.replace(/\s/g, '').length;
        if (!w) return;
        var k = Math.round(r.px / sc); fs[k] = (fs[k] || 0) + w;
        col[r.color] = (col[r.color] || 0) + w;
        if (r.b) bold += w;
        tot += w;
        var fn = r.font || ''; fonts[fn] = (fonts[fn] || 0) + w;
      });
      if (!first && !p.blank) first = p;
    });
    function best(m, d) { var bk = null, bv = -1; Object.keys(m).forEach(function (k) { if (m[k] > bv || (m[k] === bv && +k > +bk)) { bk = k; bv = m[k]; } }); return bk == null ? d : bk; }
    var ff = best(fonts, '');
    return { fs: +best(fs, dflt || (paras[0] ? Math.round(paras[0].endPx) : 36)), color: best(col, '#000000'), bold: tot > 0 && bold * 2 > tot, ff: FONT_MONO.test(ff) ? 'mono' : FONT_SERIF.test(ff) ? 'serif' : 'sans',
      align: first ? ({ ctr: 'center', r: 'right', just: 'justify' }[first.P.algn] || 'left') : 'left', first: first };
  }
  var ALIGN_CSS = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify' };

  function runHTML(r, base, dsc) {
    var s = esc(r.t).replace(/\n/g, '<br>'), css = [];
    if (Math.abs(r.px - base.fs * dsc) > 0.6) css.push('font-size:' + Math.round(r.px) + 'px');
    if (r.color !== base.color) css.push('color:' + r.color);
    if (r.hl) css.push('background-color:' + r.hl);
    if (!r.b && base.bold) css.push('font-weight:400');
    if (css.length) s = '<span style="' + css.join(';') + '">' + s + '</span>';
    if (r.base > 0) s = '<sup>' + s + '</sup>'; else if (r.base < 0) s = '<sub>' + s + '</sub>';
    if (r.strike) s = '<s>' + s + '</s>';
    if (r.u) s = '<u>' + s + '</u>';
    if (r.i) s = '<i>' + s + '</i>';
    if (r.b && !base.bold) s = '<b>' + s + '</b>';
    if (r.href) s = '<a href="' + esc(r.href) + '">' + s + '</a>';
    return s;
  }
  function parasHTML(paras, base) {
    var out = '', stack = [];   // 열린 목록: { tag, liOpen }
    function closeTo(n) {
      while (stack.length > n) { var t = stack.pop(); out += (t.liOpen ? '</li>' : '') + '</' + t.tag + '>'; }
    }
    paras.forEach(function (p) {
      var inner = p.runs.map(function (r) { return r.br ? '<br>' : runHTML(r, base, p.bullet ? Math.pow(0.84, p.depth || 0) : 1); }).join('');
      if (!p.bullet) {
        closeTo(0);
        var st = [];
        var al = ALIGN_CSS[p.P.algn] || 'left';
        if (al !== base.align) st.push('text-align:' + al);
        var ml = Math.round((p.P.marL || 0) * (p.k || 0));
        if (ml > 2) st.push('margin-left:' + ml + 'px');
        out += '<div' + (st.length ? ' style="' + st.join(';') + '"' : '') + '>' + (inner || '<br>') + '</div>';
        return;
      }
      var d = p.depth, b = p.bullet, tag = b.kind;
      // 깊이가 줄면 닫고, 같은 깊이에서 종류가 바뀌면 새 목록
      closeTo(d + 1);
      if (stack.length === d + 1 && stack[d].tag !== tag) closeTo(d);
      while (stack.length < d + 1) {
        var ls = listStyle(b, stack.length);
        out += '<' + tag + (ls ? ' style="list-style-type:' + ls + '"' : '') + '>';
        stack.push({ tag: tag, liOpen: false });
        if (stack.length < d + 1) { out += '<li>'; stack[stack.length - 1].liOpen = true; }
      }
      var top = stack[stack.length - 1];
      if (top.liOpen) out += '</li>';
      out += '<li>' + inner;
      top.liOpen = true;
    });
    closeTo(0);
    return out;
  }
  // 글자 하나의 너비(줄바꿈 없는 글상자를 넓히는 데 쓴다)
  var mctx = null;
  function textWidth(t, px, bold) {
    try {
      if (!mctx) mctx = document.createElement('canvas').getContext('2d');
      mctx.font = (bold ? '700 ' : '400 ') + Math.round(px) + 'px Pretendard, "Malgun Gothic", sans-serif';
      return mctx.measureText(t).width;
    } catch (x) { return t.length * px * 0.55; }
  }
  function maxLineWidth(paras) {
    var mx = 0;
    paras.forEach(function (p) {
      var w = p.bullet ? 40 * 0 : 0;
      p.runs.forEach(function (r) {
        if (r.br) { mx = Math.max(mx, w); w = 0; return; }
        r.t.split('\n').forEach(function (seg, i) { if (i) { mx = Math.max(mx, w); w = 0; } w += textWidth(seg, r.px, r.b); });
      });
      mx = Math.max(mx, w);
    });
    return mx;
  }
  // 문단 사이 간격(em)과 줄 간격
  function spacing(paras, base) {
    var sum = 0, n = 0, allList = true;
    paras.forEach(function (p, i) {
      if (i === 0) return;
      var sb = p.P.spcBef, sa = paras[i - 1].P.spcAft, px = 0;
      function toPx(s) { return !s ? 0 : s.pts != null ? s.pts * (p.pxpt || 1) : s.pct * base.fs * 1.2; }
      px = toPx(sb) + (sa ? (sa.pts != null ? sa.pts * (p.pxpt || 1) : sa.pct * base.fs * 1.2) : 0);
      sum += px; n++;
      if (!p.bullet) allList = false;
    });
    var ps = n ? sum / n / base.fs : 0;
    if (n && allList) ps -= 0.35;
    ps = ps < 0.05 ? 0 : Math.round(clamp(ps, 0, 3) * 100) / 100;
    var lh = 1.2, f = base.first, ls = f && f.P.lnSpc;
    if (ls) lh = ls.pct != null ? ls.pct * 1.2 : ls.pts * (f.pxpt || 1) / base.fs;
    return { ps: ps, lh: Math.round(clamp(lh, 0.8, 3) * 100) / 100 };
  }

  /* ================= 위치·크기 ================= */
  function xfrmOf(n) {
    if (!n) return null;
    var off = kid(n, 'off'), ext = kid(n, 'ext');
    if (!off || !ext) return null;
    var co = kid(n, 'chOff'), ce = kid(n, 'chExt');
    return { x: nat(off, 'x', 0), y: nat(off, 'y', 0), w: nat(ext, 'cx', 0), h: nat(ext, 'cy', 0), rot: nat(n, 'rot', 0) / 60000,
      fh: at(n, 'flipH') === '1' || at(n, 'flipH') === 'true', fv: at(n, 'flipV') === '1' || at(n, 'flipV') === 'true',
      chX: nat(co, 'x', 0), chY: nat(co, 'y', 0), chW: nat(ce, 'cx', 0), chH: nat(ce, 'cy', 0) };
  }
  function normRot(r) { r = r % 360; if (r > 180) r -= 360; if (r <= -180) r += 360; return r; }
  // 묶음(frames: 바깥부터 안쪽 순서) 좌표 변환을 풀어 슬라이드 px 상자로
  function placeBox(b, frames, X) {
    var cx = b.x + b.w / 2, cy = b.y + b.h / 2, w = b.w, h = b.h, rot = b.rot || 0, fh = !!b.fh, fv = !!b.fv, i;
    for (i = frames.length - 1; i >= 0; i--) {
      var f = frames[i], sx = f.chW ? f.w / f.chW : 1, sy = f.chH ? f.h / f.chH : 1;
      cx = f.x + (cx - f.chX) * sx; cy = f.y + (cy - f.chY) * sy; w *= sx; h *= sy;
      var gx = f.x + f.w / 2, gy = f.y + f.h / 2;
      if (f.fh) { cx = 2 * gx - cx; fh = !fh; rot = -rot; }
      if (f.fv) { cy = 2 * gy - cy; fv = !fv; rot = -rot; }
      if (f.rot) {
        var th = f.rot * Math.PI / 180, dx = cx - gx, dy = cy - gy;
        cx = gx + dx * Math.cos(th) - dy * Math.sin(th); cy = gy + dx * Math.sin(th) + dy * Math.cos(th); rot += f.rot;
      }
    }
    return { x: X.ox + (cx - w / 2) * X.k, y: X.oy + (cy - h / 2) * X.k, w: Math.abs(w) * X.k, h: Math.abs(h) * X.k, rot: normRot(rot), fh: fh, fv: fv };
  }
  function placePt(px, py, frames, X) {
    var i;
    for (i = frames.length - 1; i >= 0; i--) {
      var f = frames[i], sx = f.chW ? f.w / f.chW : 1, sy = f.chH ? f.h / f.chH : 1;
      px = f.x + (px - f.chX) * sx; py = f.y + (py - f.chY) * sy;
      var gx = f.x + f.w / 2, gy = f.y + f.h / 2;
      if (f.fh) px = 2 * gx - px;
      if (f.fv) py = 2 * gy - py;
      if (f.rot) { var th = f.rot * Math.PI / 180, dx = px - gx, dy = py - gy; px = gx + dx * Math.cos(th) - dy * Math.sin(th); py = gy + dx * Math.sin(th) + dy * Math.cos(th); }
    }
    return { x: X.ox + px * X.k, y: X.oy + py * X.k };
  }

  /* ================= 자리 표시자 ================= */
  function phOf(n) {
    var nv = kid(n, 'nvSpPr') || kid(n, 'nvPicPr') || kid(n, 'nvGraphicFramePr') || kid(n, 'nvCxnSpPr');
    var ph = path(nv, 'nvPr/ph');
    return ph ? { type: at(ph, 'type') || 'obj', idx: at(ph, 'idx') } : null;
  }
  function normType(t) {
    if (t === 'ctrTitle') return 'title';
    if (t === 'subTitle' || t === 'obj' || t === 'pic' || t === 'chart' || t === 'tbl' || t === 'clipArt' || t === 'dgm' || t === 'media') return 'body';
    return t;
  }
  function findPh(root, ph, byIdx) {
    if (!root) return null;
    var list = kids(path(root, 'cSld/spTree')).filter(function (n) { return phOf(n); }), i, hit = null;
    if (byIdx && ph.idx != null) for (i = 0; i < list.length; i++) if (phOf(list[i]).idx === ph.idx) { hit = list[i]; break; }
    if (!hit) for (i = 0; i < list.length; i++) { var q = phOf(list[i]); if (q.type === ph.type && (q.idx || '') === (ph.idx || '')) { hit = list[i]; break; } }
    if (!hit) for (i = 0; i < list.length; i++) if (normType(phOf(list[i]).type) === normType(ph.type)) { hit = list[i]; break; }
    return hit;
  }
  function findPhs(ph, X) {
    var lay = X.layoutRoot ? findPh(X.layoutRoot, ph, true) : null;
    var mas = X.masterRoot ? findPh(X.masterRoot, lay ? phOf(lay) : ph, false) : null;
    return { lay: lay, mas: mas, kind: normType(ph.type) };
  }

  /* ================= 요소 만들기 ================= */
  function newId() { return Model.uid(); }
  function shortName(n) { var s = String(n || '').replace(/[\u0000-\u001f]/g, ' ').trim(); return s.slice(0, 40); }
  function common(el, cNv, X, fr) {
    var nm = shortName(at(cNv, 'name'));
    if (nm) el.name = nm;
    if (at(cNv, 'hidden') === '1' || at(cNv, 'hidden') === 'true') el.off = true;
    var hk = kid(cNv, 'hlinkClick');
    if (hk && rid(hk, 'id')) {
      var rel = X.rels[rid(hk, 'id')];
      if (rel && rel.ext && /^https?:\/\/[^\s"'<>]+$/i.test(rel.raw) && rel.raw.length <= 500) el.act = { t: 'url', href: rel.raw };
      else if (rel && rel.ext) X.note('link', 0);
    }
    return el;
  }
  function applyBox(el, bx) {
    el.x = Math.round(bx.x * 10) / 10; el.y = Math.round(bx.y * 10) / 10; el.w = Math.max(1, Math.round(bx.w * 10) / 10); el.h = Math.max(1, Math.round(bx.h * 10) / 10);
    el.rot = Math.round(bx.rot * 10) / 10;
    return el;
  }
  // 옮기지 못한 개체를 회색 상자로(자리는 그대로)
  function grayBox(bx, label, cNv, X) {
    var e = Model.shapeEl('rect', 0, 0, 10, 10, { fill: '#e5e7eb', textColor: '#4b5563' });
    applyBox(e, bx);
    e.html = '<div>' + esc(label) + '</div>';
    e.s.fs = 28; e.s.fw = 400;
    return common(e, cNv, X);
  }
  function toGray(el, label) {
    var keep = { id: el.id, x: el.x, y: el.y, w: el.w, h: el.h, rot: el.rot, name: el.name, off: el.off, gid: el.gid };
    Object.keys(el).forEach(function (k) { delete el[k]; });
    var g = Model.shapeEl('rect', keep.x, keep.y, keep.w, keep.h, { fill: '#e5e7eb', textColor: '#4b5563' });
    Object.keys(g).forEach(function (k) { el[k] = g[k]; });
    el.id = keep.id; el.rot = keep.rot; if (keep.name) el.name = keep.name; if (keep.off) el.off = true; if (keep.gid) el.gid = keep.gid;
    el.html = '<div>' + esc(label) + '</div>'; el.s.fs = 28; el.s.fw = 400;
  }

  // 선(꺾이지 않는 것): 시작점·끝점을 잇는 가로 선을 돌려 놓는다
  function lineEl(xf, own, cNv, spPrNodes, st, X, fr, kind2) {
    var lw = lineInfo(spPrNodes, st, X);
    var cx = xf.x + xf.w / 2, cy = xf.y + xf.h / 2, rot = (own.rot || 0) * Math.PI / 180;
    function rotP(px, py) { var dx = px - cx, dy = py - cy; return [cx + dx * Math.cos(rot) - dy * Math.sin(rot), cy + dx * Math.sin(rot) + dy * Math.cos(rot)]; }
    var p1 = rotP(xf.x + (own.fh ? xf.w : 0), xf.y + (own.fv ? xf.h : 0)), p2 = rotP(xf.x + (own.fh ? 0 : xf.w), xf.y + (own.fv ? 0 : xf.h));
    var a = placePt(p1[0], p1[1], fr, X), b = placePt(p2[0], p2[1], fr, X);
    var L = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    var arr = lw.head || lw.tail;
    var e = Model.shapeEl(arr ? 'arrowLine' : 'line', 0, 0, 10, 10, {});
    e.arrowS = lw.head; e.arrowE = lw.tail;
    e.stroke = lw.color || '#000000'; e.sw = Math.max(1, Math.round(lw.w * X.k * 10) / 10); e.dash = lw.dash;
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, H = 40;
    applyBox(e, { x: mx - L / 2, y: my - H / 2, w: Math.max(L, 1), h: H, rot: normRot(ang) });
    return common(e, cNv, X);
  }
  // 선 정보: 윤곽선 요소(a:ln)와 도형 스타일의 선 참조를 합친다
  function lineInfo(spPrNodes, st, X) {
    var ln = null, i, r = { visible: false, color: '', w: 0, dash: false, head: false, tail: false, a: 1 };
    for (i = 0; i < spPrNodes.length; i++) { var n = kid(spPrNodes[i], 'ln'); if (n) { ln = n; break; } }
    var lf = ln ? fillOf(ln, X) : null, lw = ln && at(ln, 'w') != null ? nat(ln, 'w', 0) : null;
    var themeLn = null, lr = st ? kid(st, 'lnRef') : null, lidx = lr ? nat(lr, 'idx', 0) : 0, ref = lr ? colorOf(kids(lr)[0], X) : null;
    if (lr && lidx > 0) themeLn = X.theme.lns[lidx - 1] || null;
    if (!lf && themeLn) lf = fillOfList(kids(themeLn), { clrMap: X.clrMap, theme: X.theme, ph: ref && ref.hex }) || (ref ? { t: 'solid', hex: ref.hex, a: ref.a } : null);
    else if (!lf && lr && lidx > 0 && ref) lf = { t: 'solid', hex: ref.hex, a: ref.a };
    if (lw == null) lw = themeLn ? nat(themeLn, 'w', 9525) : (ln || lf ? 9525 : 0);
    if (lf && (lf.t === 'solid' || lf.t === 'grad' || lf.t === 'patt') && lw > 0) { r.visible = true; r.color = lf.hex; r.a = lf.a; }
    r.w = lw;
    var src = ln || themeLn, d = src ? kid(src, 'prstDash') : null;
    if (d) r.dash = DASH_MAP[at(d, 'val')] !== undefined ? DASH_MAP[at(d, 'val')] : true;
    else if (src && kid(src, 'custDash')) r.dash = true;
    var he = src ? kid(src, 'headEnd') : null, te = src ? kid(src, 'tailEnd') : null;
    r.head = !!he && (at(he, 'type') || 'none') !== 'none'; r.tail = !!te && (at(te, 'type') || 'none') !== 'none';
    return r;
  }
  function adjOf(g, name, d) {
    var av = kid(g, 'avLst'), gd = kids(av, 'gd'), i;
    for (i = 0; i < gd.length; i++) if (at(gd[i], 'name') === name) { var m = /val\s+(-?\d+)/.exec(at(gd[i], 'fmla') || ''); if (m) return +m[1]; }
    return d;
  }

  // 도형 한 개(p:sp)
  function convSp(sp, X, fr, out) {
    var cNv = path(sp, 'nvSpPr/cNvPr'), spPr = kid(sp, 'spPr'), tx = kid(sp, 'txBody'), st = kid(sp, 'style');
    var ph = phOf(sp), P = ph ? findPhs(ph, X) : null;
    var spPrs = [spPr];
    if (P) { if (P.lay) spPrs.push(kid(P.lay, 'spPr')); if (P.mas) spPrs.push(kid(P.mas, 'spPr')); }
    var xf = null, i;
    for (i = 0; i < spPrs.length && !xf; i++) xf = xfrmOf(kid(spPrs[i], 'xfrm'));
    if (!xf) return;
    var own = xfrmOf(kid(spPr, 'xfrm')) || { rot: 0, fh: false, fv: false };
    var gn = null;
    for (i = 0; i < spPrs.length && !gn; i++) gn = kid(spPrs[i], 'prstGeom') || kid(spPrs[i], 'custGeom');
    var prst = gn && gn.localName === 'prstGeom' ? at(gn, 'prst') || 'rect' : gn ? 'custom' : 'rect';
    // 선
    if (LINE_PRST[prst] === 1 && !tx) { out.push(lineEl(xf, own, cNv, spPrs, st, X, fr)); return; }
    if (LINE_PRST[prst] === 2) { out.push(elbowEl(xf, own, cNv, spPrs, st, X, fr, prst)); return; }
    // 글
    var bpNodes = [], lsts = [], ctx = { X: X, txStyle: null, fontColor: '', lsts: lsts };
    if (P) {
      [P.mas, P.lay].forEach(function (n) { if (n) { bpNodes.push(path(n, 'txBody/bodyPr')); lsts.push(path(n, 'txBody/lstStyle')); } });
      var key = P.kind === 'title' ? 'titleStyle' : P.kind === 'body' ? 'bodyStyle' : 'otherStyle';
      ctx.txStyle = X.txStyles ? kid(X.txStyles, key) : null;
    }
    if (tx) { bpNodes.push(kid(tx, 'bodyPr')); lsts.push(kid(tx, 'lstStyle')); }
    var fontRef = st ? kid(st, 'fontRef') : null, fc = fontRef ? colorOf(kids(fontRef)[0], X) : null;
    if (fc) ctx.fontColor = fc.hex;
    var bp = readBodyPr(bpNodes);
    var paras = tx ? readParas(tx, X, ctx, bp.scale) : [];
    var hasText = paras.some(function (p) { return !p.blank; });
    if (bp.vert && bp.vert !== 'horz') X.note('vert', 0);
    // 채우기·윤곽선
    var fill = null;
    for (i = 0; i < spPrs.length && !fill; i++) fill = fillOf(spPrs[i], X);
    if (!fill && st) { var fref = kid(st, 'fillRef'), fidx = fref ? nat(fref, 'idx', 0) : 0; fill = themeFill(X.theme.fills, fidx, fref ? colorOf(kids(fref)[0], X) : null, X); }
    if (!fill) fill = { t: 'none' };
    var lw = lineInfo(spPrs, st, X);
    var hasFill = fill.t === 'solid' || fill.t === 'grad' || fill.t === 'patt';
    if (fill.t === 'grad') X.note('grad', 0);
    if (fill.t === 'blip' && !hasText) { X.note('shapepic', 0); }
    // 그림으로 채운 직사각형은 그림 요소로
    if (fill.t === 'blip' && prst === 'rect') { var relb = X.rels[fill.rid], ib = relb && relb.target ? X.img(relb.target) : null; if (ib) { out.push(picEl(sp, kid(sp, 'spPr'), fill.node, xf, own, cNv, X, fr, ib)); return; } }
    var isPrstRect = !gn || prst === 'rect';
    if (!hasText && !hasFill && !lw.visible) return;                            // 보이지 않는 빈 도형
    if (P && !hasText && !hasFill && !lw.visible) return;                       // 빈 자리 표시자
    var bx = placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: own.rot, fh: own.fh, fv: own.fv }, fr, X);
    var el, pad = Math.round(clamp(bp.lIns * X.k, 0, 200));
    if (hasText) assignLists(paras);
    var base = hasText ? chooseBase(paras, 0) : { fs: 36, color: '#000000', bold: false, ff: 'sans', align: 'left', first: null };
    var sp2 = hasText ? spacing(paras, base) : { ps: 0, lh: 1.2 };
    var align = { ctr: 'center', r: 'right', just: 'justify' }[base.first && base.first.P.algn] || 'left';
    base.align = align;
    var valign = bp.anchor === 'ctr' ? 'middle' : bp.anchor === 'b' ? 'bottom' : 'top';
    var html = '';
    if (hasText) { html = parasHTML(paras, base); noteFonts(paras, X); }
    var textBox = !hasFill && !lw.visible && isPrstRect && prst !== 'custom';
    if (textBox) {
      if (!hasText) return;
      el = Model.textEl(0, 0, 10, 10, { html: html, fs: Math.round(base.fs), fw: base.bold ? 700 : 400, color: base.color, align: align, valign: valign, lh: sp2.lh, pad: pad });
      el.s.ff = base.ff;
      if (sp2.ps) el.s.ps = sp2.ps;
      // 위·아래 안쪽 여백이 왼쪽과 다르면 상자를 맞춰 글 자리를 지킨다
      var tI = bp.tIns * X.k - pad, bI = bp.bIns * X.k - pad;
      if (Math.abs(tI) > 8 || Math.abs(bI) > 8) { bx.y += tI; bx.h -= tI + bI; }
      if (bp.wrap === 'none' && !bx.rot) {
        var need = maxLineWidth(paras) + pad * 2 + 6;
        if (need > bx.w) {
          var dw = need - bx.w;
          if (align === 'center') bx.x -= dw / 2; else if (align === 'right') bx.x -= dw;
          bx.w = need;
        }
      }
      applyBox(el, bx);
    } else {
      var kind = PRST_KIND[prst] || 'rect';
      if (prst === 'custom') { X.note('custgeom', 0); kind = 'rect'; }
      else if (!PRST_KIND[prst] && prst !== 'rect') X.note('shape', 0, prst);
      var r = 24;
      if (prst === 'roundRect') {
        var adj = adjOf(gn, 'adj', 16667);
        if (adj >= 49000) kind = 'pill'; else r = Math.round(adj / 100000 * Math.min(bx.w, bx.h));
      }
      var strokePx = lw.visible ? Math.max(0.5, Math.round(lw.w * X.k * 10) / 10) : 0;
      el = Model.shapeEl(kind, 0, 0, 10, 10, { fill: hasFill ? fill.hex : 'none', stroke: lw.visible ? lw.color : 'none', sw: strokePx, r: r });
      if (kind === 'callout') {
        var bh0 = bx.h, hNew = bh0 / 0.78, dy = (hNew - bh0) / 2, th = bx.rot * Math.PI / 180;
        var ccx = bx.x + bx.w / 2 - Math.sin(th) * dy, ccy = bx.y + bx.h / 2 + Math.cos(th) * dy;
        bx.x = ccx - bx.w / 2; bx.y = ccy - hNew / 2; bx.h = hNew;
      } else if (strokePx > 0 && !Model.strokeOnly(kind)) {
        bx.x -= strokePx / 2; bx.y -= strokePx / 2; bx.w += strokePx; bx.h += strokePx;      // 앱은 윤곽선을 안쪽에 그린다
      }
      if (Model.strokeOnly(kind)) { el.fill = 'none'; if (!lw.visible) { el.stroke = fill.hex || '#000000'; } }
      el.dash = lw.dash;
      if (hasFill && fill.a < 1 && !hasText) el.op = clamp(fill.a, 0, 1);
      if (bx.fh) el.flipH = true;
      if (bx.fv) el.flipV = true;
      if (html && !Model.strokeOnly(kind)) {
        el.html = html;
        el.s = { fs: Math.round(base.fs), fw: base.bold ? 700 : 400, color: base.color, align: align, valign: valign, lh: sp2.lh, ff: base.ff, ls: 0, pad: pad, fi: false, td: '' };
        if (sp2.ps) el.s.ps = sp2.ps;
      }
      applyBox(el, bx);
    }
    if (kidPath(spPr, 'effectLst/outerShdw')) el.shadow = true;
    common(el, cNv, X, fr);
    out.push(el);
  }
  function kidPath(n, p) { return path(n, p); }
  function noteFonts(paras, X) {
    paras.forEach(function (p) { p.runs.forEach(function (r) { if (r.t && /\S/.test(r.t) && r.font && !/^pretendard/i.test(r.font)) X.fonts[r.font] = true; }); });
  }

  // 꺾인 선(연결선)
  function elbowEl(xf, own, cNv, spPrs, st, X, fr, prst) {
    var lw = lineInfo(spPrs, st, X);
    var bx = placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: own.rot, fh: own.fh, fv: own.fv }, fr, X);
    if (/^curved/.test(prst)) X.note('curved', 0);
    var arr = lw.head || lw.tail;
    var e = Model.shapeEl(arr ? 'elbowArrow' : 'elbow', 0, 0, 10, 10, {});
    e.arrowS = lw.head; e.arrowE = lw.tail;
    e.stroke = lw.color || '#000000'; e.sw = Math.max(1, Math.round(lw.w * X.k * 10) / 10); e.dash = lw.dash;
    if (bx.fh) e.flipH = true;
    if (bx.fv) e.flipV = true;
    applyBox(e, bx);
    return common(e, cNv, X);
  }
  function convCxn(n, X, fr, out) {
    var cNv = path(n, 'nvCxnSpPr/cNvPr'), spPr = kid(n, 'spPr'), st = kid(n, 'style'), xf = xfrmOf(kid(spPr, 'xfrm'));
    if (!xf) return;
    var g = kid(spPr, 'prstGeom'), prst = g ? at(g, 'prst') : 'line', own = xf;
    if (LINE_PRST[prst] === 2) out.push(elbowEl(xf, own, cNv, [spPr], st, X, fr, prst));
    else out.push(lineEl(xf, own, cNv, [spPr], st, X, fr));
  }

  // 그림 한 장(p:pic). ib = 미리 읽어 둔 { url, w, h } (읽지 못했으면 null)
  function picEl(pic, spPr, blipFill, xf, own, cNv, X, fr, ib) {
    var bx = placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: own.rot, fh: own.fh, fv: own.fv }, fr, X);
    var el = Model.imageEl(ib.url, 0, 0, 10, 10, { fit: 'fill', alt: String(at(cNv, 'descr') || '').slice(0, 200) });
    var sr = kid(blipFill, 'srcRect');
    if (sr) {
      var l = nat(sr, 'l', 0) / 100000, t = nat(sr, 't', 0) / 100000, r = nat(sr, 'r', 0) / 100000, b = nat(sr, 'b', 0) / 100000;
      if (l >= 0 && t >= 0 && r >= 0 && b >= 0 && l + r < 0.98 && t + b < 0.98 && (l || t || r || b)) el.crop = { x: l, y: t, w: 1 - l - r, h: 1 - t - b };
    }
    var blip = kid(blipFill, 'blip');
    if (blip) {
      var am = kid(blip, 'alphaModFix'); if (am) el.op = clamp(nat(am, 'amt', 100000) / 100000, 0, 1);
      var flt = { b: 1, c: 1, s: 1, g: 0 }, any = false, lum = kid(blip, 'lum');
      if (kid(blip, 'grayscl')) { flt.g = 1; any = true; }
      if (lum) { flt.b = clamp(1 + nat(lum, 'bright', 0) / 100000, 0, 2); flt.c = clamp(1 + nat(lum, 'contrast', 0) / 100000, 0, 2); any = true; }
      if (any) el.flt = flt;
    }
    var g = kid(spPr, 'prstGeom'), prst = g ? at(g, 'prst') : 'rect';
    if (prst === 'roundRect') el.r = Math.round(adjOf(g, 'adj', 16667) / 100000 * Math.min(bx.w, bx.h));
    else if (prst === 'ellipse') { X.note('picshape', 0); }
    var lw = lineInfo([spPr], null, X);
    if (lw.visible) { el.stroke = lw.color; el.sw = Math.max(0.5, Math.round(lw.w * X.k * 10) / 10); }
    if (bx.fh) el.flipH = true;
    if (bx.fv) el.flipV = true;
    if (kid(spPr, 'effectLst') && kid(kid(spPr, 'effectLst'), 'outerShdw')) el.shadow = true;
    applyBox(el, bx);
    return common(el, cNv, X);
  }
  function convPic(pic, X, fr, out) {
    var cNv = path(pic, 'nvPicPr/cNvPr'), spPr = kid(pic, 'spPr'), bf = kid(pic, 'blipFill'), xf = xfrmOf(kid(spPr, 'xfrm'));
    var ph = phOf(pic);
    if (!xf && ph) { var P = findPhs(ph, X), i, c = [P.lay, P.mas]; for (i = 0; i < 2 && !xf; i++) if (c[i]) xf = xfrmOf(path(c[i], 'spPr/xfrm')); }
    if (!xf) return;
    var own = xfrmOf(kid(spPr, 'xfrm')) || { rot: 0, fh: false, fv: false };
    var blip = kid(bf, 'blip'), relId = rid(blip, 'embed'), rel = relId ? X.rels[relId] : null;
    var vid = path(pic, 'nvPicPr/nvPr/videoFile') || path(pic, 'nvPicPr/nvPr/audioFile');
    if (vid) X.note('media', 0);
    var ib = rel && rel.target ? X.img(rel.target) : null;
    if (!ib) {
      var why = rel && /\.(emf|wmf|tiff?|wdp|pict)$/i.test(rel.target || '') ? 'emf' : 'imgfail';
      X.note(why, 0);
      out.push(grayBox(placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: own.rot, fh: own.fh, fv: own.fv }, fr, X), '그림을 옮기지 못했습니다', cNv, X));
      return;
    }
    out.push(picEl(pic, spPr, bf, xf, own, cNv, X, fr, ib));
  }

  /* ================= 표 ================= */
  var MS2 = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';
  function tblStyleOf(id, X) {
    var o = null, node = id && X.tblStyles ? X.tblStyles[id] : null;
    if (node) {
      var fr = kid(node, 'firstRow'), tcs = kid(fr, 'tcStyle'), f = tcs ? fillOf(kid(tcs, 'fill'), X) : null;
      var tt = kid(fr, 'tcTxStyle'), tc0 = tt ? kids(tt).filter(function (c) { return c.localName !== 'font' && c.localName !== 'fontRef'; })[0] || kids(kid(tt, 'fontRef'))[0] : null;
      var tcc = tc0 ? colorOf(tc0, X) : null;
      var ih = path(node, 'wholeTbl/tcStyle/tcBdr/insideH/ln'), lf = ih ? fillOf(ih, X) : null;
      o = { headFill: f && f.hex ? f.hex : '', headColor: tcc ? tcc.hex : '', band: !!kid(node, 'band1H'), line: lf && lf.hex ? lf.hex : '', lines: lf ? 'rows' : 'none' };
    } else if (id === MS2) {
      var ac = X.theme.clr[(X.clrMap && X.clrMap.accent1) || 'accent1'];
      o = { headFill: ac || '#4472c4', headColor: '#ffffff', band: true, line: '#ffffff', lines: 'grid' };
    }
    return o;
  }
  function median(a) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }
  function modeOf(a) { var m = {}, bk = null, bv = 0; a.forEach(function (v) { m[v] = (m[v] || 0) + 1; if (m[v] > bv) { bv = m[v]; bk = v; } }); return bk; }
  function convTable(gf, xf, cNv, X, fr, out) {
    var tbl = desc(gf, 'tbl')[0];
    if (!tbl) return false;
    var grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(function (g) { return nat(g, 'w', 0); });
    var trs = kids(tbl, 'tr'), rows = Math.min(trs.length, 30), cols = Math.min(grid.length, 12), r, c;
    if (!rows || !cols) return false;
    if (trs.length > 30 || grid.length > 12) X.note('tabletrim', 0);
    var tblPr = kid(tbl, 'tblPr'), head = bool(at(tblPr, 'firstRow')) === true, band = bool(at(tblPr, 'bandRow')) === true;
    var sInfo = tblStyleOf(textOf(kid(tblPr, 'tableStyleId')).trim(), X);
    var cells = [], allParas = [], bodyParas = [], headParas = [], bord = [], noneB = 0, vert = false, pads = [];
    for (r = 0; r < rows; r++) {
      var tcs = kids(trs[r], 'tc'), row = [];
      for (c = 0; c < cols; c++) {
        var tc = tcs[c], cell = {};
        if (!tc) { row.push(cell); continue; }
        if (at(tc, 'hMerge') === '1' || at(tc, 'vMerge') === '1' || at(tc, 'hMerge') === 'true' || at(tc, 'vMerge') === 'true') { row.push({ m: true }); continue; }
        var cs = Math.max(1, Math.min(nat(tc, 'gridSpan', 1), cols - c)), rs = Math.max(1, Math.min(nat(tc, 'rowSpan', 1), rows - r));
        if (cs > 1) cell.cs = cs;
        if (rs > 1) cell.rs = rs;
        var tcPr = kid(tc, 'tcPr');
        var cf = tcPr ? fillOf(tcPr, X) : null;
        if (cf && cf.hex && cf.t !== 'none') cell.fill = cf.hex;
        var an = at(tcPr, 'anchor'); cell.valign = an === 't' ? 'top' : an === 'b' ? 'bottom' : 'middle';
        if (tcPr && at(tcPr, 'marL') != null) pads.push(Math.round(nat(tcPr, 'marL', 91440) * X.k));
        ['lnL', 'lnR', 'lnT', 'lnB'].forEach(function (tg) {
          var ln = tcPr ? kid(tcPr, tg) : null;
          if (!ln) return;
          var lf = fillOf(ln, X);
          if (lf && lf.hex && lf.t === 'solid' && nat(ln, 'w', 12700) > 0) { bord.push({ hex: lf.hex, w: Math.round(nat(ln, 'w', 12700) * X.k * 2) / 2 }); if (tg === 'lnL' || tg === 'lnR') vert = true; }
          else noneB++;
        });
        var isHead = head && r === 0;
        var ps = readParas(kid(tc, 'txBody'), X, { X: X, txStyle: null, fontColor: isHead && sInfo && sInfo.headColor ? sInfo.headColor : '', lsts: [] }, 1);
        assignLists(ps);
        cell._p = ps; cell._head = isHead;
        ps.forEach(function (p) { allParas.push(p); (isHead ? headParas : bodyParas).push(p); });
        row.push(cell);
      }
      cells.push(row);
    }
    var base = chooseBase(allParas, 0), bb = bodyParas.length ? chooseBase(bodyParas, 0) : base, hb = headParas.length ? chooseBase(headParas, 0) : bb;
    noteFonts(allParas, X);
    cells.forEach(function (row) {
      row.forEach(function (cell) {
        if (!cell._p) { return; }
        var ps = cell._p, fb = chooseBase(ps, base.fs);
        var al = { ctr: 'center', r: 'right', just: 'justify' }[fb.first && fb.first.P.algn] || 'left';
        cell.align = al;
        cell.html = parasHTML(ps, { fs: base.fs, color: cell._head ? hb.color : bb.color, bold: false, align: al });
        delete cell._p; delete cell._head;
      });
    });
    var wsum = grid.slice(0, cols).reduce(function (a, b) { return a + b; }, 0) || 1;
    var rh = trs.slice(0, rows).map(function (t) { return nat(t, 'h', 370840); }), hsum = rh.reduce(function (a, b) { return a + b; }, 0) || 1;
    var lines = 'none', lineHex = '#d5dbe1', lw = 2;
    if (bord.length) {
      lines = vert ? 'grid' : 'rows';
      lineHex = modeOf(bord.map(function (b) { return b.hex; }));
      lw = clamp(median(bord.map(function (b) { return b.w; })), 1, 20);
    } else if (noneB) lines = 'none';
    else if (sInfo) { lines = sInfo.lines; if (sInfo.line) lineHex = sInfo.line; }
    var st = { fs: Math.round(base.fs), color: bb.color, ff: 'sans', lh: 1.2, pad: clamp(pads.length ? median(pads) : 12, 0, 100), head: head, band: band, lines: lines, line: lineHex, lw: lw,
      headFill: sInfo && sInfo.headFill ? sInfo.headFill : '#eef1f4', headColor: head ? hb.color : bb.color };
    var bx = placeBox({ x: xf.x, y: xf.y, w: wsum, h: hsum, rot: 0 }, fr, X);
    var el = { id: newId(), type: 'table', x: bx.x, y: bx.y, w: Math.max(10, wsum * X.k), h: Math.max(10, hsum * X.k), rot: 0, rows: rows, cols: cols,
      cw: grid.slice(0, cols).map(function (g) { return g / wsum; }), rh: rh.map(function (h) { return h / hsum; }), cells: cells, st: st };
    el.x = Math.round(el.x * 10) / 10; el.y = Math.round(el.y * 10) / 10;
    common(el, cNv, X);
    out.push(el);
    return true;
  }

  /* ================= 차트 ================= */
  function cachePts(n) {
    var cache = n ? (desc(n, 'strCache')[0] || desc(n, 'numCache')[0]) : null, arr = [], ml = n ? desc(n, 'multiLvlStrCache')[0] : null;
    if (!cache && ml) cache = kid(ml, 'lvl');
    if (!cache) return null;
    var cnt = nat(kid(cache, 'ptCount'), 'val', 0), i;
    cnt = clamp(cnt, 0, 500);
    for (i = 0; i < cnt; i++) arr.push(null);
    kids(cache, 'pt').forEach(function (pt) { var k = nat(pt, 'idx', -1); if (k >= 0 && k < 500) { while (arr.length <= k) arr.push(null); arr[k] = textOf(kid(pt, 'v')); } });
    return arr;
  }
  function convChart(gf, xf, cNv, X, fr, out) {
    var cn = desc(gf, 'chart')[0], rel = cn ? X.rels[rid(cn, 'id')] : null, root = rel && rel.target ? X.xml(rel.target) : null;
    var bx = placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: 0 }, fr, X);
    function fail(msg) { X.note('chartfail', 0); out.push(grayBox(bx, msg || '차트를 옮기지 못했습니다', cNv, X)); return true; }
    if (!root) return fail();
    var plot = path(root, 'chart/plotArea');
    var ct = plot ? kids(plot).filter(function (n) { return /Chart$/.test(n.localName) && n.localName !== 'layout'; }) : [];
    if (!ct.length) return fail();
    var cht = ct[0], nm = cht.localName, kind = '';
    if (ct.length > 1) X.note('chartmix', 0);
    if (/^bar/.test(nm)) {
      var dir = at(kid(cht, 'barDir'), 'val') || 'col', grp = at(kid(cht, 'grouping'), 'val') || 'clustered';
      kind = dir === 'bar' ? 'hbar' : (grp === 'stacked' || grp === 'percentStacked' ? 'stack' : 'bar');
      if (dir === 'bar' && grp !== 'clustered') X.note('chartstack', 0);
    } else if (/^line/.test(nm) || /^area/.test(nm)) { kind = 'line'; if (/^area/.test(nm)) X.note('chartarea', 0); }
    else if (/^pie/.test(nm) || /^doughnut/.test(nm) || /^ofPie/.test(nm)) kind = 'donut';
    else return fail('이 종류의 차트는 옮기지 못했습니다');
    var sers = kids(cht, 'ser'), series = [], cats = null;
    sers.slice(0, kind === 'donut' ? 1 : 8).forEach(function (s) {
      var nmv = textOf(desc(kid(s, 'tx'), 'v')[0]);
      var cp = cachePts(kid(s, 'cat')), vp = cachePts(kid(s, 'val'));
      if (!cats && cp) cats = cp.map(function (v) { return v == null ? '' : v; });
      series.push({ name: nmv, vals: (vp || []).map(function (v) { var f = parseFloat(v); return isFinite(f) ? f : null; }) });
    });
    if (!series.length || !series.some(function (s) { return s.vals.length; })) return fail();
    var n = Math.max.apply(null, series.map(function (s) { return s.vals.length; }).concat([cats ? cats.length : 0]));
    n = clamp(n, 1, 30);
    if (!cats) { cats = []; for (var q = 0; q < n; q++) cats.push(String(q + 1)); }
    cats = cats.slice(0, 30).map(function (s) { return String(s).slice(0, 40); });
    while (cats.length < n) cats.push('');
    series.forEach(function (s) { s.name = s.name.slice(0, 40); s.vals = s.vals.slice(0, n); while (s.vals.length < n) s.vals.push(null); });
    if (kind === 'hbar') {
      // PowerPoint의 가로 막대는 첫 항목이 아래에 있다(축 방향이 보통일 때). 앱은 첫 항목이 위이므로 순서를 뒤집어 보이는 순서를 지킨다.
      var rev = path(root, 'chart/plotArea/catAx/scaling/orientation');
      if (!rev || at(rev, 'val') !== 'maxMin') { cats = cats.slice().reverse(); series.forEach(function (s) { s.vals = s.vals.slice().reverse(); }); }
    }
    var title = '', atd = at(path(root, 'chart/autoTitleDeleted'), 'val');
    var tn = path(root, 'chart/title');
    if (tn && atd !== '1') title = desc(tn, 't').map(textOf).join('').trim().slice(0, 80);
    var labels = desc(cht, 'showVal').some(function (v) { return at(v, 'val') === '1' || at(v, 'val') === 'true'; });
    var lg = path(root, 'chart/legend');
    var el = { id: newId(), type: 'chart', x: 0, y: 0, w: 100, h: 100, rot: 0, kind: kind, cats: cats, series: series,
      opt: { title: title, unit: '', src: '', labels: labels, legend: lg ? 'on' : 'off', hiCat: -1, hiSer: -1, sort: false, grid: false, fs: 28, digits: 0 } };
    applyBox(el, bx);
    X.note('chartconv', 0);
    common(el, cNv, X);
    out.push(el);
    return true;
  }

  /* ================= SmartArt: 미리 그려 둔 도형(diagramDrawing)을 풀어 옮긴다 ================= */
  function convDiagram(gf, xf, cNv, X, fr, out) {
    var rel = desc(gf, 'relIds')[0], dm = rel ? X.rels[rid(rel, 'dm')] : null, dmRoot = dm && dm.target ? X.xml(dm.target) : null, drawRel = null, i;
    var ext = dmRoot ? desc(dmRoot, 'dataModelExt')[0] : null;
    if (ext && at(ext, 'relId')) drawRel = X.rels[at(ext, 'relId')];
    if (!drawRel) { var ids = Object.keys(X.rels); for (i = 0; i < ids.length; i++) if (X.rels[ids[i]].type === 'diagramDrawing') { drawRel = X.rels[ids[i]]; break; } }
    var root = drawRel && drawRel.target ? X.xml(drawRel.target) : null;
    var bx = placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: 0 }, fr, X);
    if (!root) { X.note('smartartfail', 0); out.push(grayBox(bx, 'SmartArt를 옮기지 못했습니다', cNv, X)); return true; }
    var inner = [], f = { x: xf.x, y: xf.y, w: xf.w, h: xf.h, chX: 0, chY: 0, chW: xf.w, chH: xf.h, rot: 0, fh: false, fv: false };
    walkList(kids(kid(root, 'spTree')), X, fr.concat([f]), inner);
    var gid = Model.uid();
    inner.forEach(function (e) { e.gid = gid; });
    inner.forEach(function (e) { out.push(e); });
    X.note('smartart', 0);
    return true;
  }

  function convFrame(gf, X, fr, out) {
    var cNv = path(gf, 'nvGraphicFramePr/cNvPr'), xf = xfrmOf(kid(gf, 'xfrm'));
    var gd = kid(gf, 'graphic') && kid(kid(gf, 'graphic'), 'graphicData'), uri = at(gd, 'uri') || '';
    if (!xf) { var ph = phOf(gf); if (ph) { var P = findPhs(ph, X), c = [P.lay, P.mas], i; for (i = 0; i < 2 && !xf; i++) if (c[i]) xf = xfrmOf(path(c[i], 'spPr/xfrm')); } }
    if (!xf) return;
    if (/\/table$/.test(uri)) { if (convTable(gf, xf, cNv, X, fr, out)) return; }
    else if (/\/chart$/.test(uri)) { convChart(gf, xf, cNv, X, fr, out); return; }
    else if (/\/diagram$/.test(uri)) { convDiagram(gf, xf, cNv, X, fr, out); return; }
    else {
      // 삽입 개체(OLE) 등: 대체 그림이 있으면 그림으로
      var pic = desc(gf, 'pic')[0];
      if (pic) {
        var sp = kid(pic, 'spPr'), own = xfrmOf(kid(sp, 'xfrm')) || xf;
        var cnt = out.length;
        convPic(pic, X, fr, out);
        if (out.length > cnt) { common(out[out.length - 1], cNv, X); X.note('ole', 0); return; }
      }
    }
    X.note('ole', 0);
    out.push(grayBox(placeBox({ x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: 0 }, fr, X), '삽입한 개체를 옮기지 못했습니다', cNv, X));
  }

  function convGrp(g, X, fr, out) {
    var xf = xfrmOf(path(g, 'grpSpPr/xfrm')), cNv = path(g, 'nvGrpSpPr/cNvPr'), inner = [];
    if (xf) walkList(kids(g), X, fr.concat([{ x: xf.x, y: xf.y, w: xf.w, h: xf.h, chX: xf.chX, chY: xf.chY, chW: xf.chW || xf.w, chH: xf.chH || xf.h, rot: xf.rot, fh: xf.fh, fv: xf.fv }]), inner);
    else walkList(kids(g), X, fr, inner);
    var gid = Model.uid(), off = at(cNv, 'hidden') === '1';
    inner.forEach(function (e) { e.gid = gid; if (off) e.off = true; out.push(e); });
  }

  function walkList(nodes, X, fr, out) {
    nodes.forEach(function (n) {
      var ln = n.localName;
      if (X.decor && (ln === 'sp' || ln === 'pic' || ln === 'graphicFrame') && phOf(n)) return;
      try {
        if (ln === 'sp') convSp(n, X, fr, out);
        else if (ln === 'cxnSp') convCxn(n, X, fr, out);
        else if (ln === 'pic') convPic(n, X, fr, out);
        else if (ln === 'graphicFrame') convFrame(n, X, fr, out);
        else if (ln === 'grpSp') convGrp(n, X, fr, out);
        else if (ln === 'AlternateContent') { var fb = kid(n, 'Fallback') || kid(n, 'Choice'); if (fb) walkList(kids(fb), X, fr, out); }
      } catch (e) {
        if (e && e.friendly) throw e;
        X.note('error', 0);
        if (window.console) console.warn(e);
      }
    });
  }

  /* ================= 그림 읽기: 크기와 용량을 앱 규칙에 맞춘다 ================= */
  function sniff(u8) {
    if (u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'png';
    if (u8.length > 4 && u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'jpeg';
    if (u8.length > 6 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return 'gif';
    if (u8.length > 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'webp';
    if (u8.length > 4 && u8[0] === 0x42 && u8[1] === 0x4D) return 'bmp';
    return '';
  }
  function b64(u8) {
    var s = '', i;
    for (i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(s);
  }
  function loadImg(url) {
    return new Promise(function (ok, no) {
      var im = new Image();
      im.onload = function () { ok(im); };
      im.onerror = function () { no(new Error('그림을 읽지 못했습니다')); };
      im.src = url;
    });
  }
  // 그림 바이트 → { url(data 주소), w, h } 또는 null. 4 MB가 넘거나 긴 변이 1920px을 넘으면 줄인다
  function prepImage(pk, u8) {
    var kind = sniff(u8);
    if (!kind) return Promise.resolve(null);
    var burl = URL.createObjectURL(new Blob([u8], { type: 'image/' + (kind === 'jpeg' ? 'jpeg' : kind) }));
    return loadImg(burl).then(function (im) {
      var w = im.naturalWidth || 1, h = im.naturalHeight || 1, small = pk.budget.chars > LIM.deckImgChars;
      var maxSide = small ? 1280 : 1920, direct = u8.length <= 1500000 && Math.max(w, h) <= maxSide && kind !== 'bmp';
      var url;
      if (direct) url = 'data:image/' + kind + ';base64,' + b64(u8);
      else {
        var k = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        var g = c.getContext('2d');
        if (kind === 'png' || kind === 'gif' || kind === 'webp') {
          g.drawImage(im, 0, 0, c.width, c.height);
          url = c.toDataURL('image/png');
          if (url.length > LIM.imgChars) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', small ? 0.7 : 0.86); }
        } else {
          g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          url = c.toDataURL('image/jpeg', small ? 0.7 : 0.86);
        }
        if (url.length > LIM.imgChars * 1.4) {
          var k2 = 0.66; c.width = Math.round(c.width * k2); c.height = Math.round(c.height * k2);
          g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          url = c.toDataURL('image/jpeg', 0.7);
        }
        pk.rep.add('imgshrink', 0, '', 1);
      }
      pk.budget.chars += url.length;
      URL.revokeObjectURL(burl);
      return { url: url, w: w, h: h };
    }, function () { URL.revokeObjectURL(burl); return null; });
  }
  Pkg.prototype.image = function (p) {
    var me = this;
    if (!me.imgC[p]) me.imgC[p] = me.zip.get(p).then(function (u8) { return u8 ? prepImage(me, u8) : null; }).then(null, function () { return null; });
    return me.imgC[p];
  };

  /* ================= 결과 알림 목록 ================= */
  function Report() { this.items = {}; this.fonts = {}; }
  Report.prototype.add = function (kind, slideNo, detail, n) {
    var it = this.items[kind] || (this.items[kind] = { n: 0, slides: {}, detail: {} });
    it.n += n || 1;
    if (slideNo) it.slides[slideNo] = true;
    if (detail) it.detail[detail] = true;
  };
  var MSG = {
    error: function (n) { return '읽지 못해 빼놓은 개체 ' + n + '개'; },
    anim: function (n) { return '움직임 효과(나타나기 등) ' + n + '개는 옮기지 않았습니다'; },
    trans: function (n) { return '넘김 효과 ' + n + '개는 서서히 넘기기로 바꿨습니다'; },
    smartart: function (n) { return 'SmartArt ' + n + '개는 도형으로 풀어 옮겼습니다(고쳐 쓸 수는 있지만 모양이 조금 다를 수 있습니다)'; },
    smartartfail: function (n) { return 'SmartArt ' + n + '개는 옮기지 못해 회색 상자로 두었습니다'; },
    ole: function (n) { return '삽입한 개체 ' + n + '개는 대체 그림이나 회색 상자로 바뀌었습니다'; },
    chartfail: function (n) { return '차트 ' + n + '개는 값을 읽지 못해 회색 상자로 두었습니다'; },
    chartconv: function (n) { return '차트 ' + n + '개는 앱의 차트로 바꿨습니다(색, 눈금, 글자는 앱 서식으로 바뀝니다)'; },
    chartmix: function (n) { return '여러 종류가 섞인 차트 ' + n + '개는 첫 종류만 옮겼습니다'; },
    chartstack: function (n) { return '가로 누적 막대 차트 ' + n + '개는 가로 막대로 바뀌었습니다'; },
    chartarea: function (n) { return '영역 차트 ' + n + '개는 꺾은선으로 바뀌었습니다'; },
    emf: function (n) { return 'EMF·WMF 같은 형식의 그림 ' + n + '개는 브라우저가 열 수 없어 회색 상자로 두었습니다'; },
    imgfail: function (n) { return '읽지 못한 그림 ' + n + '개는 회색 상자로 두었습니다'; },
    imgshrink: function (n) { return '그림 ' + n + '장은 용량을 줄여 저장했습니다'; },
    grad: function (n) { return '그라데이션 채우기 ' + n + '개는 첫 색 한 가지로 바뀌었습니다'; },
    custgeom: function (n) { return '자유 곡선 도형 ' + n + '개는 사각형으로 바뀌었습니다'; },
    shape: function (n, d) { return '모양을 알 수 없는 도형 ' + n + '개는 사각형으로 바뀌었습니다' + (d ? '(' + d + ')' : ''); },
    curved: function (n) { return '곡선 연결선 ' + n + '개는 꺾인 선으로 바뀌었습니다'; },
    vert: function (n) { return '세로로 쓴 글 ' + n + '개는 가로로 바뀌었습니다'; },
    link: function (n) { return '웹 주소가 아닌 링크 ' + n + '개는 뺐습니다'; },
    media: function (n) { return '영상·소리 ' + n + '개는 대표 그림만 가져왔습니다'; },
    shapepic: function (n) { return '그림으로 채운 도형 ' + n + '개는 그림 없이 가져왔습니다'; },
    picshape: function (n) { return '원 같은 모양으로 오린 그림 ' + n + '개는 사각형 그림으로 바뀌었습니다'; },
    tabletrim: function (n) { return '큰 표 ' + n + '개는 30줄 12칸까지만 옮겼습니다'; },
    dropped: function (n) { return '정리하는 중 빠진 개체 ' + n + '개'; },
    sldlimit: function (n) { return '슬라이드는 ' + LIM.slides + '장까지만 가져왔습니다(' + n + '장 빠짐)'; },
    hidden: function (n) { return '숨긴 장 ' + n + '개는 숨긴 채로 가져왔습니다'; }
  };
  var INFO_ONLY = { hidden: 1 };
  Report.prototype.list = function () {
    var out = [], me = this;
    Object.keys(this.items).forEach(function (k) {
      if (INFO_ONLY[k] || !MSG[k]) return;
      var it = me.items[k], det = Object.keys(it.detail).slice(0, 5).join(', ');
      out.push({ kind: k, n: it.n, text: MSG[k](it.n, det), slides: Object.keys(it.slides).map(Number).sort(function (a, b) { return a - b; }) });
    });
    var fn = Object.keys(this.fonts);
    if (fn.length) out.push({ kind: 'font', n: fn.length, text: '글꼴 ' + fn.length + '종은 앱의 글꼴(Pretendard)로 표시됩니다: ' + fn.slice(0, 6).join(', ') + (fn.length > 6 ? ' 외' : ''), slides: [] });
    return out;
  };

  /* ================= 장 하나 읽기 ================= */
  function firstRel(rels, type) { var ids = Object.keys(rels), i; for (i = 0; i < ids.length; i++) if (rels[ids[i]].type === type) return rels[ids[i]]; return null; }
  function clrMapOf(mroot, lroot, sroot) {
    var m = {}, k;
    for (k in CLRMAP_DEF) m[k] = CLRMAP_DEF[k];
    var cm = kid(mroot, 'clrMap');
    if (cm) Array.prototype.forEach.call(cm.attributes, function (a) { m[a.name] = a.value; });
    [lroot, sroot].forEach(function (r) {
      var ov = r ? path(r, 'clrMapOvr/overrideClrMapping') : null;
      if (ov) Array.prototype.forEach.call(ov.attributes, function (a) { m[a.name] = a.value; });
    });
    return m;
  }
  function prefetchAll(pk, bag, relsList) {
    var jobs = [];
    relsList.forEach(function (rels) {
      Object.keys(rels).forEach(function (id) {
        var r = rels[id];
        if (!r.target) return;
        if (r.type === 'image') {
          if (!(r.target in bag.img)) { bag.img[r.target] = null; jobs.push(pk.image(r.target).then(function (v) { bag.img[r.target] = v; })); }
        } else if (/^(chart|diagramData|diagramDrawing|notesSlide)$/.test(r.type) && !(r.target in bag.xml)) {
          bag.xml[r.target] = null;
          jobs.push(pk.xml(r.target).then(function (x) { bag.xml[r.target] = x; }, function (e) { if (e && e.friendly && e.code !== 'broken') throw e; bag.xml[r.target] = null; }));
        }
      });
    });
    return Promise.all(jobs);
  }
  function mkX(pk, o) {
    var X = { k: pk.k, ox: pk.ox, oy: pk.oy, pxpt: pk.pxpt, theme: o.theme, clrMap: o.clrMap, rels: o.rels, layoutRoot: o.layoutRoot || null, masterRoot: o.masterRoot || null,
      txStyles: o.txStyles || null, defText: pk.defText, tblStyles: pk.tblStyles, fonts: pk.rep.fonts, slideNo: o.slideNo || 0, decor: !!o.decor };
    X.xml = function (p) { return p ? o.bag.xml[p] || null : null; };
    X.img = function (p) { return p ? o.bag.img[p] || null : null; };
    X.note = function (kind, n, detail) { pk.rep.add(kind, X.slideNo, detail, n || 1); };
    return X;
  }
  function decorFor(pk, key, root, rels, base, slideNo) {
    if (!pk.decorC[key]) {
      var bag = { img: {}, xml: {} };
      pk.decorC[key] = prefetchAll(pk, bag, [rels]).then(function () {
        var X = mkX(pk, { bag: bag, rels: rels, theme: base.theme, clrMap: base.clrMap, decor: true, slideNo: slideNo }), out = [];
        walkList(kids(path(root, 'cSld/spTree')), X, [], out);
        out.forEach(function (e) { e.lock = true; e.name = '배경 요소'; delete e.act; });
        return out;
      });
    }
    return pk.decorC[key];
  }
  function cloneDecor(list) {
    var gm = {};
    return list.map(function (e) {
      var c = Model.copy(e);
      c.id = newId();
      if (c.gid) c.gid = gm[c.gid] || (gm[c.gid] = newId());
      return c;
    });
  }
  // 배경: 슬라이드 → 배치 → 마스터 순으로 처음 찾은 것
  function bgOf(parts, X, bagFor) {
    var i;
    for (i = 0; i < parts.length; i++) {
      var p = parts[i], bg = p.root ? path(p.root, 'cSld/bg') : null;
      if (!bg) continue;
      var f = null, bpr = kid(bg, 'bgPr'), bref = kid(bg, 'bgRef');
      if (bpr) f = fillOf(bpr, X);
      else if (bref) {
        var idx = nat(bref, 'idx', 0), ref = colorOf(kids(bref)[0], X);
        f = idx >= 1001 ? themeFill(X.theme.bgs, idx - 1000, ref, X) : themeFill(X.theme.fills, idx, ref, X);
      }
      if (!f) continue;
      if (f.t === 'blip') {
        var rel = f.rid ? p.rels[f.rid] : null, ib = rel && rel.target ? X.img(rel.target) : null;
        return { image: ib ? ib.url : '' };
      }
      if (f.hex) return { color: f.hex };
      return { color: '' };
    }
    return { color: '' };
  }
  function notesOf(root) {
    var lines = [];
    kids(path(root, 'cSld/spTree'), 'sp').forEach(function (sp) {
      var ph = phOf(sp);
      if (!ph || normType(ph.type) !== 'body') return;
      kids(kid(sp, 'txBody'), 'p').forEach(function (p) {
        var t = '';
        kids(p).forEach(function (c) { if (c.localName === 'br') t += '\n'; else if (c.localName === 'r' || c.localName === 'fld') t += textOf(kid(c, 't')); });
        lines.push(t);
      });
    });
    return lines.join('\n').replace(/\s+$/, '').slice(0, 20000);
  }
  var TR_MAP = { fade: 'fade', push: 'push', wipe: 'wipe', zoom: 'zoom', cover: 'cover', pull: 'uncover' };
  var NSP14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
  function transitionOf(root, X) {
    var tr = desc(root, 'transition')[0];
    if (!tr) return null;
    var c = kids(tr).filter(function (n) { return n.localName !== 'sndAc'; })[0];
    if (!c) return null;
    var t = TR_MAP[c.localName];
    if (!t) { X.note('trans', 0); t = 'fade'; }
    var d = tr.getAttributeNS(NSP14, 'dur'), spd = at(tr, 'spd');
    var ms = d ? num(d, 500) : spd === 'fast' ? 300 : spd === 'slow' ? 800 : 500;
    return { t: t, d: Math.round(clamp(ms, 100, 3000)) };
  }
  function countAnim(root) {
    return desc(root, 'cTn').filter(function (c) { var nt = at(c, 'nodeType'); return at(c, 'presetClass') && (nt === 'clickEffect' || nt === 'withEffect' || nt === 'afterEffect'); }).length;
  }

  function convertSlide(pk, no, slidePath) {
    var bag = { img: {}, xml: {} }, S = {};
    return Promise.all([pk.xml(slidePath), pk.rels(slidePath)]).then(function (r) {
      S.root = r[0]; S.rels = r[1];
      if (!S.root) throw perr('broken', '슬라이드를 읽지 못했습니다');
      var lr = firstRel(S.rels, 'slideLayout');
      S.lpath = lr ? lr.target : null;
      return Promise.all([pk.xml(S.lpath), pk.rels(S.lpath)]);
    }).then(function (r) {
      S.lroot = r[0]; S.lrels = r[1];
      var mr = firstRel(S.lrels, 'slideMaster');
      S.mpath = mr ? mr.target : null;
      return Promise.all([pk.xml(S.mpath), pk.rels(S.mpath)]);
    }).then(function (r) {
      S.mroot = r[0]; S.mrels = r[1];
      var tr = firstRel(S.mrels, 'theme');
      return pk.xml(tr ? tr.target : null);
    }).then(function (troot) {
      var key = S.mpath || '';
      S.theme = pk.themeC[key] || (pk.themeC[key] = parseTheme(troot));
      return prefetchAll(pk, bag, [S.rels, S.lrels, S.mrels]);
    }).then(function () {
      var clrMap = clrMapOf(S.mroot, S.lroot, S.root);
      var X = mkX(pk, { bag: bag, rels: S.rels, theme: S.theme, clrMap: clrMap, layoutRoot: S.lroot, masterRoot: S.mroot, txStyles: kid(S.mroot, 'txStyles'), slideNo: no });
      var raw = { id: newId(), bg: '', bgImage: '', notes: '', els: [] };
      var showM = at(S.root, 'showMasterSp') !== '0', showLM = at(S.lroot, 'showMasterSp') !== '0';
      var base = { theme: S.theme, clrMap: clrMapOf(S.mroot, null, null) };
      var lbase = { theme: S.theme, clrMap: clrMapOf(S.mroot, S.lroot, null) };
      var pm = showM && showLM && S.mroot ? decorFor(pk, 'm:' + S.mpath, S.mroot, S.mrels, base, no) : Promise.resolve([]);
      var pl = showM && S.lroot ? decorFor(pk, 'l:' + S.lpath, S.lroot, S.lrels, lbase, no) : Promise.resolve([]);
      return Promise.all([pm, pl]).then(function (d) {
        var els = [], body = [];
        walkList(kids(path(S.root, 'cSld/spTree')), X, [], body);
        els = cloneDecor(d[0]).concat(cloneDecor(d[1]), body);
        raw.els = els;
        var bg = bgOf([{ root: S.root, rels: S.rels }, { root: S.lroot, rels: S.lrels }, { root: S.mroot, rels: S.mrels }], X);
        if (bg.color && bg.color.toLowerCase() !== '#ffffff') raw.bg = bg.color;
        if (bg.image) raw.bgImage = bg.image;
        var nr = firstRel(S.rels, 'notesSlide'), nroot = nr && nr.target ? bag.xml[nr.target] : null;
        if (nroot) raw.notes = notesOf(nroot);
        var tr = transitionOf(S.root, X);
        if (tr) raw.tr = tr;
        if (at(S.root, 'show') === '0') { raw.hidden = true; pk.rep.add('hidden', no, '', 1); }
        var an = countAnim(S.root);
        if (an) pk.rep.add('anim', no, '', an);
        return raw;
      });
    });
  }

  /* ================= 읽기 전체 ================= */
  function friendly(e) {
    if (e && e.friendly) return e.message;
    return '파일을 읽지 못했습니다. PowerPoint 파일(.pptx)이 맞는지 확인해 주세요';
  }
  function baseName(f) { return String(f && f.name || '가져온 발표').replace(/\.[^.]+$/, '').slice(0, 120) || '가져온 발표'; }

  // file(.pptx) → { deck, report }. opts.onProgress(i, n, text)
  function read(file, opts) {
    opts = opts || {};
    var prog = opts.onProgress || function () {}, rep = new Report();
    if (typeof DecompressionStream === 'undefined') return Promise.reject(perr('broken', '이 브라우저에서는 PowerPoint 파일을 열 수 없습니다. 최신 브라우저를 써 주세요'));
    var pk, slides = [], total = 0;
    return openZip(file).then(function (zip) {
      pk = new Pkg(zip);
      pk.rep = rep; pk.budget = { chars: 0 }; pk.decorC = {}; pk.themeC = {};
      if (!zip.has('ppt/presentation.xml')) throw perr('notpptx', 'PowerPoint 파일(.pptx)이 아닙니다');
      return Promise.all([pk.xml('ppt/presentation.xml'), pk.rels('ppt/presentation.xml'), pk.xml('ppt/tableStyles.xml').then(null, function () { return null; }), zip.get('docProps/core.xml').then(null, function () { return null; })]);
    }).then(function (r) {
      var root = r[0], rels = r[1], ts = r[2], core = r[3];
      var sz = kid(root, 'sldSz'), W = nat(sz, 'cx', 12192000), H = nat(sz, 'cy', 6858000);
      if (!(W > 0) || !(H > 0)) { W = 12192000; H = 6858000; }
      pk.k = Math.min(1920 / W, 1080 / H);
      pk.ox = (1920 - W * pk.k) / 2; pk.oy = (1080 - H * pk.k) / 2;
      pk.pxpt = 12700 * pk.k;
      pk.defText = kid(root, 'defaultTextStyle');
      pk.tblStyles = {};
      kids(ts, 'tblStyle').forEach(function (s) { if (at(s, 'styleId')) pk.tblStyles[at(s, 'styleId')] = s; });
      pk.title = '';
      if (core) { try { pk.title = textOf(desc(parseXML(core), 'title')[0]).trim().slice(0, 120); } catch (x) {} }
      var paths = kids(kid(root, 'sldIdLst'), 'sldId').map(function (s) { var rl = rels[rid(s, 'id')]; return rl && rl.type === 'slide' ? rl.target : null; }).filter(Boolean);
      if (!paths.length) throw perr('empty', '슬라이드가 들어 있지 않은 파일입니다');
      if (paths.length > LIM.slides) { rep.add('sldlimit', 0, '', paths.length - LIM.slides); paths = paths.slice(0, LIM.slides); }
      total = paths.length;
      var chain = Promise.resolve();
      paths.forEach(function (p, i) {
        chain = chain.then(function () { prog(i, total, (i + 1) + '번째 장을 가져오는 중'); return sleep(0); })
          .then(function () { return convertSlide(pk, i + 1, p); }).then(function (raw) { slides.push(raw); });
      });
      return chain;
    }).then(function () {
      prog(total, total, '정리하는 중');
      var cleaned = slides.map(function (s, i) {
        var c = Model.cleanSlide(s);
        if (c.els.length < s.els.length) rep.add('dropped', i + 1, '', s.els.length - c.els.length);
        return c;
      });
      var now = Date.now();
      var deck = { id: Model.uid(), version: 2, title: pk.title || baseName(file), theme: 'light', createdAt: now, updatedAt: now, slides: cleaned };
      return { deck: deck, report: { slides: cleaned.length, items: rep.list(), hiddenSlides: rep.items.hidden ? rep.items.hidden.n : 0 } };
    });
  }

  /* ================= 화면: 진행 창, 결과 창, 가져오기 ================= */
  function openDlg(html, cls) {
    var d = document.createElement('dialog');
    d.className = 'dlg wide' + (cls ? ' ' + cls : '');
    d.innerHTML = html;
    document.body.appendChild(d);
    d.addEventListener('close', function () { d.remove(); });
    d.showModal();
    return d;
  }
  function progressDlg() {
    var d = openDlg('<form method="dialog"><h2>PowerPoint 파일을 가져오는 중</h2><p class="pin-msg" role="status">파일을 여는 중</p><progress class="pin-bar" max="1" value="0" style="width:100%"></progress></form>', 'pin-dlg');
    d.addEventListener('cancel', function (e) { e.preventDefault(); });
    var msg = d.querySelector('.pin-msg'), bar = d.querySelector('.pin-bar');
    return {
      set: function (i, n, t) { msg.textContent = t + ' (' + Math.min(i + 1, n) + ' / ' + n + ')'; bar.value = n ? i / n : 0; },
      close: function () { d.close(); }
    };
  }
  function messageDlg(title, text, ok) {
    return new Promise(function (res) {
      var d = openDlg('<form method="dialog"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="dlg-act"><button class="btn primary" value="ok">' + esc(ok || '확인') + '</button></div></form>', 'pin-err');
      d.addEventListener('close', function () { res(); });
      d.querySelector('button').focus();
    });
  }
  function slideRange(a) {
    if (!a.length) return '';
    var parts = [], s = a[0], p = a[0], i;
    for (i = 1; i <= a.length; i++) {
      if (a[i] === p + 1) { p = a[i]; continue; }
      parts.push(s === p ? String(s) : s + '-' + p);
      s = p = a[i];
    }
    return parts.join(', ') + '번 장';
  }
  // 가져온 결과 알림 창. info = { slides, items, title }
  function showReport(info) {
    return new Promise(function (res) {
      var items = info.items || [];
      var list = items.length ? '<p class="pin-sub">그대로 옮기지 못한 것</p><ul class="pin-list">' + items.map(function (it) {
        var sl = slideRange(it.slides);
        return '<li>' + (sl ? '<details><summary>' + esc(it.text) + '</summary><p>' + esc(sl) + '</p></details>' : '<span>' + esc(it.text) + '</span>') + '</li>';
      }).join('') + '</ul>' : '<p>그대로 옮기지 못한 것은 없습니다.</p>';
      var d = openDlg('<form method="dialog"><h2 class="pin-title">' + info.slides + '장을 가져왔습니다</h2>' + list +
        '<div class="dlg-act"><button class="btn primary" value="ok">확인</button></div></form>', 'pin-report');
      d.addEventListener('close', function () { res(); });
      d.querySelector('button[value=ok]').focus();
    });
  }

  // 목록 화면에서: 파일 → 발표 하나를 만들어 save로 저장하고 결과를 알린다. 실패하면 알림 창을 띄우고 null
  function importFile(file, opts) {
    opts = opts || {};
    if (/\.ppt$/i.test(file.name || '')) return messageDlg('가져올 수 없는 파일 형식', '옛 형식(.ppt) 파일은 가져올 수 없습니다. PowerPoint에서 「다른 이름으로 저장」으로 .pptx로 저장한 뒤 다시 가져와 주세요.').then(function () { return null; });
    var pg = progressDlg();
    return read(file, { onProgress: pg.set }).then(function (r) {
      pg.close();
      return Promise.resolve(opts.save ? opts.save(r.deck) : null).then(function () {
        if (opts.toast) opts.toast('"' + r.deck.title + '"을 가져왔습니다');
        return showReport({ slides: r.report.slides, items: r.report.items }).then(function () { return r.deck; });
      });
    }, function (e) {
      pg.close();
      if (window.console && !(e && e.friendly)) console.warn(e);
      return messageDlg('가져오지 못했습니다', friendly(e)).then(function () { return null; });
    });
  }

  window.PtPptxIn = { read: read, importFile: importFile, showReport: showReport, LIMITS: LIM };

  /* ================= 편집 화면: 삽입 탭 단추, 끌어다 놓기 ================= */
  Editor.use(function (api) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation';
    input.hidden = true; input.id = 'pin-file'; input.setAttribute('aria-label', 'PowerPoint 파일 고르기');
    document.body.appendChild(input);
    var busy = false;

    function addFile(file) {
      if (busy || !file) return;
      if (/\.ppt$/i.test(file.name || '')) { messageDlg('가져올 수 없는 파일 형식', '옛 형식(.ppt) 파일은 가져올 수 없습니다. PowerPoint에서 .pptx로 저장한 뒤 다시 가져와 주세요.'); return; }
      busy = true;
      var pg = progressDlg();
      read(file, { onProgress: pg.set }).then(function (r) {
        pg.close();
        var d = api.deck, first = d.slides.length;
        api.push('PowerPoint 슬라이드 가져오기');
        r.deck.slides.forEach(function (s) { d.slides.push(s); });
        api.changed(true);
        api.redrawAll();
        api.setCur(first);
        api.h.toast(r.report.slides + '장을 발표 뒤에 붙였습니다');
        return showReport({ slides: r.report.slides, items: r.report.items });
      }, function (e) {
        pg.close();
        if (window.console && !(e && e.friendly)) console.warn(e);
        return messageDlg('가져오지 못했습니다', friendly(e));
      }).then(function () { busy = false; }, function () { busy = false; });
    }
    input.addEventListener('change', function () { var f = input.files[0]; input.value = ''; addFile(f); });

    api.ribbon.add('insert',
      '<div class="rg"><button class="tb wide" data-c="pptxin-add" aria-label="PowerPoint에서 슬라이드 가져오기" title="PowerPoint 파일(.pptx)의 슬라이드를 지금 발표 뒤에 붙입니다">' + api.icon('slide') + '<span>PowerPoint에서 가져오기</span></button></div>',
      { 'pptxin-add': function () { input.click(); } });

    // 편집 화면에 .pptx를 끌어다 놓으면 가져온다(핵심의 그림 놓기보다 먼저 받는다)
    function onDrop(e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f || !/\.pptx?$/i.test(f.name || '')) return;
      e.preventDefault(); e.stopPropagation();
      api.canvas.classList.remove('drop');
      addFile(f);
    }
    api.canvas.addEventListener('drop', onDrop, true);
    api.hook('teardown', function () { api.canvas.removeEventListener('drop', onDrop, true); input.remove(); });
  });
})();
