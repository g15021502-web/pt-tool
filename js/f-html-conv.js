/* HTML 발표를 앱 상자(글·도형·그림·표)로 바꿔 새 발표를 만든다. 원본 HTML 발표는 건드리지 않는다 */
var PtHtmlConv = (function () {
  'use strict';
  var XLINK = 'http://www.w3.org/1999/xlink';
  var IMG_OK = /^data:image\/(png|jpe?g|gif|webp);base64,/i;
  var INHERITED = ['color', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-opacity',
    'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'visibility'];
  var OWN = INHERITED.concat(['opacity', 'display', 'stop-color', 'stop-opacity']);

  // 매달린 그림이 있어도 멈추지 않게
  function within(p, ms) { return Promise.race([p, new Promise(function (ok, no) { setTimeout(function () { no(new Error('시간 초과')); }, ms); })]); }
  function $$(s, r) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function px(v) { return parseFloat(v) || 0; }
  function round(v) { return Math.round(v * 10) / 10; }

  // 어떤 색 표기든 화면이 칠하는 값으로 읽는다. 투명하면 null
  var probe = null;
  function probeCtx() {
    if (!probe) { var c = document.createElement('canvas'); c.width = c.height = 1; probe = c.getContext('2d', { willReadFrequently: true }); }
    return probe;
  }
  function color(v) {
    if (!v || v === 'transparent' || v === 'none') return null;
    probeCtx();
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = 'rgba(0,0,0,0)';
    probe.fillStyle = v;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    if (!d[3]) return null;
    return { hex: '#' + [d[0], d[1], d[2]].map(function (n) { return (n < 16 ? '0' : '') + n.toString(16); }).join(''), op: Math.round(d[3] / 255 * 100) / 100 };
  }
  function weight(v) { return Math.max(3, Math.min(8, Math.round((+v || 400) / 100))) * 100; }

  /* ---------- 그린 그림(svg)을 그림 한 장으로 ---------- */
  function collectRefs(doc, node, out) {
    [node].concat($$('*', node)).forEach(function (e) {
      Array.prototype.forEach.call(e.attributes, function (a) {
        var ids = [], re = /url\(\s*["']?#([^"')\s]+)/g, m;
        while ((m = re.exec(a.value))) ids.push(m[1]);
        if (a.localName === 'href' && a.value.charAt(0) === '#') ids.push(a.value.slice(1));
        ids.forEach(function (id) {
          if (out.seen[id]) return;
          out.seen[id] = true;
          var t = doc.getElementById(id);
          if (t && !node.contains(t)) { out.list.push(t); collectRefs(doc, t, out); }
        });
      });
    });
    return out;
  }
  function loadImg(src) {
    return new Promise(function (ok, no) {
      var img = new Image();
      var t = setTimeout(function () { no(new Error('그림을 읽지 못했습니다')); }, 5000);
      img.onload = function () { clearTimeout(t); ok(img); };
      img.onerror = function () { clearTimeout(t); no(new Error('그림을 읽지 못했습니다')); };
      img.src = src;
    });
  }
  function toPNG(img, w, h) {
    var k = Math.max(1, Math.min(2, 1920 / Math.max(w, h)));
    k = Math.min(k, 4096 / Math.max(w, h));   // 지나치게 큰 그림은 줄인다(캔버스가 못 만든다)
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  // 따로 떼어 낸 svg에는 바깥의 정의·색 변수·꾸밈 규칙이 없어서 함께 담아 준다
  function rasterSVG(ctx, svg, w, h) {
    var win = ctx.win, copy = svg.cloneNode(true);
    var from = [svg].concat($$('*', svg)), to = [copy].concat($$('*', copy));
    from.forEach(function (e, i) {
      if (i === 0 || e.closest('defs,symbol')) return;
      var cs = win.getComputedStyle(e), out = [];
      for (var k = 0; k < cs.length; k++) if (cs[k].indexOf('--') === 0) out.push(cs[k] + ':' + cs.getPropertyValue(cs[k]));
      OWN.forEach(function (p) { out.push(p + ':' + cs.getPropertyValue(p)); });
      if (cs.getPropertyValue('transform') !== 'none') out.push('transform:' + cs.getPropertyValue('transform'), 'transform-origin:' + cs.getPropertyValue('transform-origin'), 'transform-box:' + cs.getPropertyValue('transform-box'));
      to[i].setAttribute('style', out.join(';'));
    });
    var cs0 = win.getComputedStyle(svg), style = [];
    for (var k = 0; k < cs0.length; k++) if (cs0[k].indexOf('--') === 0) style.push(cs0[k] + ':' + cs0.getPropertyValue(cs0[k]));
    INHERITED.forEach(function (p) { style.push(p + ':' + cs0.getPropertyValue(p)); });
    style.push('width:' + w + 'px', 'height:' + h + 'px', 'position:static', 'margin:0', 'padding:0', 'border:0', 'background:none', 'transform:none', 'display:block');
    copy.setAttribute('style', style.join(';'));
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', w); copy.setAttribute('height', h);
    var refs = collectRefs(ctx.doc, svg, { seen: {}, list: [] }).list;
    var defs = ctx.doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
    refs.forEach(function (t) { defs.appendChild(t.cloneNode(true)); });
    var st = ctx.doc.createElementNS('http://www.w3.org/2000/svg', 'style');
    var hasText = svg.querySelector('text') || refs.some(function (t) { return t.querySelector('text'); });
    st.textContent = (hasText ? ctx.font : '') + ctx.css;
    copy.insertBefore(defs, copy.firstChild);
    copy.insertBefore(st, copy.firstChild);
    var xml = new XMLSerializer().serializeToString(copy);
    return loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)).then(function (img) { return toPNG(img, w, h); });
  }

  /* ---------- 한 장의 한 단계에서 상자 뽑기 ---------- */
  function isNote(e) { return e.matches('.note,.notes,aside'); }
  function inline(ctx, e) {
    return e.tagName === 'BR' || ctx.win.getComputedStyle(e).display === 'inline' && !/^(IMG|SVG|VIDEO|CANVAS|IFRAME|TABLE)$/i.test(e.tagName);
  }
  function isTextBlock(ctx, el) {
    if (!el.textContent.trim()) return false;
    return $$('*', el).every(function (c) { return inline(ctx, c); });
  }
  // 점·번호가 있는 목록이고 항목마다 따로 꾸민 것이 없으면 상자 하나로 둔다
  function isList(ctx, el) {
    if (!/^(UL|OL)$/.test(el.tagName) || !el.textContent.trim()) return false;
    var items = Array.prototype.slice.call(el.children);
    return items.length && items.every(function (li) {
      var cs = ctx.win.getComputedStyle(li);
      return li.tagName === 'LI' && cs.listStyleType !== 'none' && !color(cs.backgroundColor) &&
        !px(cs.borderTopWidth) && !px(cs.borderBottomWidth) && !px(cs.borderLeftWidth) && !(px(cs.outlineWidth) && cs.outlineStyle !== 'none') && isTextBlock(ctx, li);
    });
  }
  // 화면에서 줄이 바뀐 자리를 글자 위치로 찾는다. 앱 글꼴·상자 폭이 조금 달라도 원본과 같은 자리에서 나눈다
  function charLines(ctx, root) {
    var lines = [], line = null, prev = null, forced = false, range = ctx.doc.createRange();
    var one = function (t) {
      var v = t.nodeValue, pre = /^pre/.test(ctx.win.getComputedStyle(t.parentNode).whiteSpace);
      for (var i = 0, len = 1; i < v.length; i += len) {
        var code = v.charCodeAt(i);
        len = code >= 0xd800 && code <= 0xdbff ? 2 : 1;
        if (pre && v.charAt(i) === '\n') forced = true;
        if (/\s/.test(v.charAt(i))) continue;
        range.setStart(t, i); range.setEnd(t, i + len);
        var b = range.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        if (!line || (b.left < prev.left - 1 && b.top > prev.top + 1)) {
          line = { node: t, at: i, end: i + len, soft: !!line && !forced, left: b.left, top: b.top, right: b.right, bottom: b.bottom, glyph: b.height };
          lines.push(line);
        } else {
          line.left = Math.min(line.left, b.left); line.top = Math.min(line.top, b.top);
          line.right = Math.max(line.right, b.right); line.bottom = Math.max(line.bottom, b.bottom);
          line.glyph = Math.max(line.glyph, b.height);
          if (t === line.node) line.end = i + len;
        }
        prev = b; forced = false;
      }
    };
    if (root.nodeType === 3) one(root);
    else {
      var walker = ctx.doc.createTreeWalker(root, 5 /* 요소와 글 */), n;
      while ((n = walker.nextNode())) {
        if (n.nodeType === 3) one(n); else if (n.tagName === 'BR') forced = true;
      }
    }
    return lines;
  }
  function softBreaks(lines) {
    var map = new Map();
    lines.forEach(function (l) {
      if (!l.soft) return;
      if (!map.has(l.node)) map.set(l.node, []);
      map.get(l.node).push(l.at);
    });
    return map;
  }
  function nodeHTML(ctx, t, pre, breaks) {
    var v = t.nodeValue, cuts = (breaks && breaks.get(t)) || [];
    var parts = [], from = 0;
    cuts.forEach(function (at) { parts.push(v.slice(from, at)); from = at; });
    parts.push(v.slice(from));
    return parts.map(function (p) { return pre ? esc(p).replace(/\n/g, '<br>') : esc(p.replace(/[\t\n\r ]+/g, ' ')); }).join('<br>');
  }
  // 낱말 사이를 여백(margin·padding)으로 벌린 곳은 띄어쓰기로 채운다
  function gap(ctx, width, parentStyle) {
    if (width < 2) return '';
    probeCtx();
    probe.font = parentStyle.fontWeight + ' ' + parentStyle.fontSize + ' ' + parentStyle.fontFamily;
    var one = probe.measureText('\u00a0').width || px(parentStyle.fontSize) * 0.25;
    return new Array(Math.min(40, Math.max(1, Math.round(width / one))) + 1).join('\u00a0');
  }
  function inlineHTML(ctx, node, base, breaks) {
    var ps = ctx.win.getComputedStyle(node), pre = /^pre/.test(ps.whiteSpace);
    return Array.prototype.map.call(node.childNodes, function (n) {
      if (n.nodeType === 3) return nodeHTML(ctx, n, pre, breaks);
      if (n.nodeType !== 1) return '';
      if (n.tagName === 'BR') return '<br>';
      var cs = ctx.win.getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return '';
      var mine = { color: (color(cs.color) || {}).hex, fw: weight(cs.fontWeight), fs: px(cs.fontSize), fi: cs.fontStyle === 'italic', td: cs.textDecorationLine };
      var inner = inlineHTML(ctx, n, mine, breaks), st = [];
      if (mine.color && mine.color !== base.color) st.push('color:' + mine.color);
      if (mine.fw !== base.fw) st.push('font-weight:' + mine.fw);
      if (Math.abs(mine.fs - base.fs) > 0.5) st.push('font-size:' + Math.round(mine.fs * ctx.k) + 'px');
      if (mine.fi && !base.fi) st.push('font-style:italic');
      if (mine.td && mine.td !== 'none' && mine.td !== base.td) st.push('text-decoration:' + mine.td);
      var href = n.tagName === 'A' ? n.getAttribute('href') : '';
      if (st.length) inner = '<span style="' + st.join(';') + '">' + inner + '</span>';
      if (href && /^https?:/i.test(href)) inner = '<a href="' + esc(href).replace(/"/g, '&quot;') + '">' + inner + '</a>';
      return gap(ctx, px(cs.marginLeft) + px(cs.paddingLeft), ps) + inner + gap(ctx, px(cs.marginRight) + px(cs.paddingRight), ps);
    }).join('');
  }
  function textStyle(ctx, el) {
    var cs = ctx.win.getComputedStyle(el), fs = px(cs.fontSize), lh = px(cs.lineHeight) || fs * 1.2;
    var align = cs.textAlign === 'center' ? 'center' : /right|end/.test(cs.textAlign) ? 'right' : cs.textAlign === 'justify' ? 'justify' : 'left';
    return { cs: cs, fs: fs, lh: lh, align: align, color: (color(cs.color) || { hex: '#000000' }).hex, fw: weight(cs.fontWeight),
      fi: cs.fontStyle === 'italic', td: cs.textDecorationLine, ls: px(cs.letterSpacing) / (fs || 1) };
  }
  // 글자가 놓인 범위. 줄 높이에 맞춰 상자의 위와 높이를 정한다
  function lineBox(ctx, node, lh) {
    var r = ctx.doc.createRange();
    r.selectNodeContents(node);
    var list = Array.prototype.filter.call(r.getClientRects(), function (x) { return x.width > 0 && x.height > 0; });
    if (!list.length) return null;
    var box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }, glyph = 0;
    list.forEach(function (x) {
      box.left = Math.min(box.left, x.left); box.top = Math.min(box.top, x.top); box.right = Math.max(box.right, x.right); box.bottom = Math.max(box.bottom, x.bottom);
      // 글자 크기가 섞이면 가장 큰 글자가 줄의 높이를 정한다
      if (node.nodeType === 3 || x.height < lh * 2) glyph = Math.max(glyph, x.height);
    });
    glyph = glyph || list[0].height;
    var lines = Math.max(1, Math.round((box.bottom - box.top - glyph) / lh) + 1);
    return { left: box.left, width: box.right - box.left, top: box.top - (lh - glyph) / 2, height: lines * lh };
  }
  function addText(ctx, t, x, y, w, h, html, order) {
    var slack = 6;
    if (t.align === 'right') x -= slack; else if (t.align === 'center') x -= slack / 2;
    var e = Model.textEl(ctx.x(x), ctx.y(y), round((w + slack) * ctx.k), round(h * ctx.k), {
      html: html, fs: round(t.fs * ctx.k), fw: t.fw, color: t.color, align: t.align,
      lh: Math.max(0.8, Math.min(3, Math.round(t.lh / t.fs * 100) / 100)), ls: Math.round(t.ls * 1000) / 1000, pad: 0 });
    e.s.fi = t.fi;
    ctx.add(e, order);
  }
  function textBlock(ctx, el, order) {
    var list = isList(ctx, el);
    var t = textStyle(ctx, list ? el.children[0] : el), cs = ctx.win.getComputedStyle(el), r = el.getBoundingClientRect();
    var box = lineBox(ctx, el, t.lh);
    if (!box) return;
    var left = r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft), width = r.width - px(cs.borderLeftWidth) - px(cs.borderRightWidth) - px(cs.paddingLeft) - px(cs.paddingRight);
    var html;
    if (list) {
      var tag = el.tagName.toLowerCase(), indent = 1.25 * t.fs;   // 앱 목록의 들여쓰기만큼 왼쪽에서 시작한다
      html = '<' + tag + '>' + Array.prototype.map.call(el.children, function (li) { return '<li>' + inlineHTML(ctx, li, t, softBreaks(charLines(ctx, li))).trim() + '</li>'; }).join('') + '</' + tag + '>';
      width += indent - px(cs.paddingLeft);
      left += px(-cs.paddingLeft) + px(cs.paddingLeft) - indent;
    } else {
      html = inlineHTML(ctx, el, t, softBreaks(charLines(ctx, el))).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, '');
    }
    if (!Model.plain(html)) return;
    // 내용 폭에 맞춰 늘어나는 상자(가운데 모음 등)는 글자 폭이 기준
    if (width < box.width) { left = box.left; width = box.width; }
    addText(ctx, t, left, box.top, width, box.height, html, order);
  }
  // 다른 것과 섞인 글은 보이는 줄마다 상자를 따로 만든다(사이의 그림과 겹치지 않게)
  function textRun(ctx, node, order) {
    var t = textStyle(ctx, node.parentElement), lines = charLines(ctx, node);
    t.align = 'left';
    lines.forEach(function (l, i) {
      var text = node.nodeValue.slice(l.at, l.end).replace(/\s+/g, ' ').trim();
      if (text) addText(ctx, t, l.left, l.top - (t.lh - l.glyph) / 2, l.right - l.left, t.lh, esc(text), order + i / 100000);
    });
  }

  function rectShape(ctx, x, y, w, h, fill, order, o) {
    o = o || {};
    if (w < 0.5 || h < 0.5) return;
    var e = Model.shapeEl(o.kind || 'rect', ctx.x(x), ctx.y(y), Math.max(1, round(w * ctx.k)), Math.max(1, round(h * ctx.k)),
      { fill: fill ? fill.hex : 'none', stroke: o.stroke || 'none', sw: o.sw || 0, r: o.r || 0 });
    e.fill = fill ? fill.hex : 'none';
    if (fill && fill.op < 1) e.op = fill.op;
    if (o.dash) e.dash = o.dash;
    ctx.add(e, order);
  }
  // 쉼표로 나눈 CSS 겹(괄호 안의 쉼표는 그대로)
  function layers(v) {
    var out = [], depth = 0, from = 0;
    for (var i = 0; i < v.length; i++) {
      var c = v.charAt(i);
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && !depth) { out.push(v.slice(from, i)); from = i + 1; }
    }
    out.push(v.slice(from));
    return out.map(function (s) { return s.trim(); });
  }
  function rgba(v) {
    var c = color(v);
    return c ? { r: parseInt(c.hex.slice(1, 3), 16), g: parseInt(c.hex.slice(3, 5), 16), b: parseInt(c.hex.slice(5, 7), 16), a: c.op } : { r: 0, g: 0, b: 0, a: 0 };
  }
  function over(top, under) {
    if (!top) return under;
    if (!under) return top;
    var a = top.a + under.a * (1 - top.a);
    if (!a) return under;
    var mix = function (k) { return (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a; };
    return { r: mix('r'), g: mix('g'), b: mix('b'), a: a };
  }
  function asColor(c) {
    if (!c || c.a < 0.01) return null;
    return { hex: '#' + [c.r, c.g, c.b].map(function (n) { n = Math.round(n); return (n < 16 ? '0' : '') + n.toString(16); }).join(''), op: Math.round(c.a * 100) / 100 };
  }
  // 그라데이션은 그 색들의 평균 한 색으로
  function average(layer) {
    var found = layer.match(/(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi);
    if (!found) return null;
    var sum = { r: 0, g: 0, b: 0, a: 0 };
    found.forEach(function (v) { var c = rgba(v); sum.r += c.r * c.a; sum.g += c.g * c.a; sum.b += c.b * c.a; sum.a += c.a; });
    return sum.a ? { r: sum.r / sum.a, g: sum.g / sum.a, b: sum.b / sum.a, a: sum.a / found.length } : null;
  }
  /* 요소의 바탕. fill: 바탕색, image: 파일 안에 든 바탕 그림, shade: 그 그림 위에 덮인 색, remote: 옮기지 못하는 바깥 그림 */
  function paint(cs) {
    var out = { fill: null, image: '', shade: null, remote: false };
    if ((cs.backgroundClip || cs.webkitBackgroundClip) === 'text') return out;   // 글자 모양으로만 칠하는 바탕
    var under = color(cs.backgroundColor) ? rgba(cs.backgroundColor) : null, v = cs.backgroundImage;
    if (v && v !== 'none') {
      var list = layers(v), sizes = layers(cs.backgroundSize || 'auto');
      // 뒤에 적은 것이 아래에 깔린다
      for (var i = list.length - 1; i >= 0; i--) {
        var l = list[i], u = /^url\("?([\s\S]*?)"?\)$/.exec(l);
        if (u) {
          var src = u[1].replace(/\s+/g, '');
          if (Model.IMG_SRC.test(src)) { out.image = src; out.shade = null; }
          else if (!/^#/.test(u[1])) out.remote = true;
        } else if (/gradient\(/.test(l) && !/\dpx/.test(sizes[i % sizes.length])) {   // 잘게 반복하는 무늬는 칠하지 않는다
          var c = average(l);
          if (out.image) out.shade = over(c, out.shade); else under = over(c, under);
        }
      }
    }
    out.fill = asColor(under);
    out.shade = asColor(out.shade);
    return out;
  }
  function fitOf(cs) { var v = layers(cs.backgroundSize || '')[0]; return v === 'contain' || v === 'cover' ? v : 'fill'; }

  // 바탕과 테두리를 도형·그림으로
  function boxShapes(ctx, cs, x, y, w, h, order) {
    var look = paint(cs), bg = look.fill;
    if (look.remote) ctx.fail();
    var sides = ['Top', 'Right', 'Bottom', 'Left'].map(function (s) {
      var wd = px(cs['border' + s + 'Width']), st = cs['border' + s + 'Style'];
      return { w: st === 'none' || st === 'hidden' ? 0 : wd, c: color(cs['border' + s + 'Color']), dash: st === 'dashed' ? true : st === 'dotted' ? 'dot' : false };
    }).map(function (s) { return s.c && s.w ? s : { w: 0, c: null, dash: false }; });
    var all = sides[0].w && sides.every(function (s) { return s.w === sides[0].w && s.c && s.c.hex === sides[0].c.hex; });
    var radius = px(cs.borderTopLeftRadius);
    if (/%$/.test(cs.borderTopLeftRadius)) radius = radius / 100 * Math.min(w, h);
    var kind = radius >= Math.min(w, h) / 2 - 0.5 && Math.abs(w - h) < 1 && radius > 0 ? 'ellipse' : radius > 0 ? 'round' : 'rect';
    if (bg || all) rectShape(ctx, x, y, w, h, bg, order, { kind: kind, r: round(radius * ctx.k), stroke: all ? sides[0].c.hex : 'none', sw: all ? round(sides[0].w * ctx.k) : 0, dash: all && sides[0].dash });
    if (look.image && w >= 2 && h >= 2) addImage(ctx, look.image, { left: x, top: y, width: w, height: h }, fitOf(cs), '', order);
    if (look.shade) rectShape(ctx, x, y, w, h, look.shade, order, { kind: kind, r: round(radius * ctx.k) });
    if (!all) {
      if (sides[0].w) rectShape(ctx, x, y, w, sides[0].w, sides[0].c, order);
      if (sides[1].w) rectShape(ctx, x + w - sides[1].w, y, sides[1].w, h, sides[1].c, order);
      if (sides[2].w) rectShape(ctx, x, y + h - sides[2].w, w, sides[2].w, sides[2].c, order);
      if (sides[3].w) rectShape(ctx, x, y, sides[3].w, h, sides[3].c, order);
    }
    // 바깥선(outline): 앱 도형의 선은 안쪽에 그려지므로 선의 바깥 가장자리를 상자로 잡는다
    var ow = px(cs.outlineWidth), st = cs.outlineStyle, oc = ow && st !== 'none' && st !== 'hidden' ? color(cs.outlineColor) : null;
    if (oc) {
      var out = px(cs.outlineOffset) + ow;
      rectShape(ctx, x - out, y - out, w + out * 2, h + out * 2, null, order, { kind: kind, r: round(radius * ctx.k), stroke: oc.hex, sw: round(ow * ctx.k),
        dash: st === 'dashed' ? true : st === 'dotted' ? 'dot' : false });
    }
  }
  // ::before·::after 로 그린 칸 선처럼 자리를 잡아 놓은 것
  function pseudo(ctx, el, which, order) {
    var p = ctx.win.getComputedStyle(el, which);
    if (p.content === 'none' || p.content === 'normal' || p.display === 'none' || p.position !== 'absolute' || p.visibility === 'hidden') return;
    var cs = ctx.win.getComputedStyle(el);
    if (cs.position === 'static') return;
    var r = el.getBoundingClientRect();
    var w = px(p.width) + px(p.borderLeftWidth) + px(p.borderRightWidth) + px(p.paddingLeft) + px(p.paddingRight);
    var h = px(p.height) + px(p.borderTopWidth) + px(p.borderBottomWidth) + px(p.paddingTop) + px(p.paddingBottom);
    boxShapes(ctx, p, r.left + px(cs.borderLeftWidth) + px(p.left), r.top + px(cs.borderTopWidth) + px(p.top), w, h, order);
  }

  function addImage(ctx, src, r, fit, alt, order) {
    var e = Model.imageEl(src, ctx.x(r.left), ctx.y(r.top), round(r.width * ctx.k), round(r.height * ctx.k), { fit: fit, alt: String(alt || '').slice(0, 200) });
    ctx.add(e, order);
  }
  function contentRect(ctx, el) {
    var r = el.getBoundingClientRect(), cs = ctx.win.getComputedStyle(el);
    var side = function (s) { return px(cs['border' + s + 'Width']) + px(cs['padding' + s]); };
    return { left: r.left + side('Left'), top: r.top + side('Top'), width: r.width - side('Left') - side('Right'), height: r.height - side('Top') - side('Bottom') };
  }
  function image(ctx, el, order) {
    var r = contentRect(ctx, el);
    if (r.width < 2 || r.height < 2) return;
    if (el.tagName === 'IMG') {
      var src = el.getAttribute('src') || '', fit = ctx.win.getComputedStyle(el).objectFit;
      fit = fit === 'contain' || fit === 'cover' ? fit : 'fill';
      var flat = IMG_OK.test(src) ? src.replace(/\s+/g, '') : '';
      if (Model.IMG_SRC.test(flat)) { addImage(ctx, flat, r, fit, el.alt, order); return; }
      ctx.jobs.push(function () {
        return loadImg(el.src).then(function (im) { addImage(ctx, toPNG(im, im.naturalWidth || r.width, im.naturalHeight || r.height), r, fit, el.alt, order); });
      });
      return;
    }
    ctx.jobs.push(function () {
      return rasterSVG(ctx, el, r.width, r.height).then(function (url) { addImage(ctx, url, r, 'fill', el.getAttribute('aria-label'), order); });
    });
  }

  // 글만 든 단순한 표만 앱의 표로 만든다. 그림이나 여러 덩어리가 든 표는 보이는 대로 옮긴다
  function plainTable(ctx, el) {
    // 앱의 표는 30줄 12칸까지(f-table.js). 넘으면 잘리므로 보이는 대로 옮긴다
    if (el.querySelector('svg,img,canvas,video,table') || !el.rows.length || el.rows.length > 30 || el.textContent.length > 20000) return false;
    var wide = Array.prototype.some.call(el.rows, function (tr) {
      return Array.prototype.reduce.call(tr.cells, function (n, td) { return n + Math.max(1, td.colSpan); }, 0) > 12;
    });
    if (wide) return false;
    return Array.prototype.every.call(el.rows, function (tr) {
      return Array.prototype.every.call(tr.cells, function (td) { return $$('*', td).every(function (c) { return inline(ctx, c); }); });
    });
  }
  // 표의 선: 칸들의 테두리를 보고 모양·색·굵기를 정한다
  function tableLines(ctx, el) {
    var across = null, down = false;
    $$('td,th', el).forEach(function (td) {
      var cs = ctx.win.getComputedStyle(td);
      ['Top', 'Right', 'Bottom', 'Left'].forEach(function (s) {
        var w = px(cs['border' + s + 'Width']), c = color(cs['border' + s + 'Color']), st = cs['border' + s + 'Style'];
        if (!w || !c || st === 'none' || st === 'hidden') return;
        if (!across) across = { w: w, c: c.hex };
        if (s === 'Left' || s === 'Right') down = true;
      });
    });
    return { lines: down ? 'grid' : across ? 'rows' : 'none', line: across ? across.c : '#888888', lw: across ? round(across.w * ctx.k) : 1 };
  }
  function table(ctx, el, order) {
    var rows = Array.prototype.slice.call(el.rows);
    if (!rows.length) return;
    var taken = [], cells = [], cols = 0, first = null;
    rows.forEach(function (tr, r) {
      cells[r] = cells[r] || []; taken[r] = taken[r] || [];
      var c = 0;
      Array.prototype.forEach.call(tr.cells, function (td) {
        while (taken[r][c]) c++;
        var cs = Math.max(1, td.colSpan), rs = Math.max(1, Math.min(td.rowSpan || 1, rows.length - r)), t = textStyle(ctx, td), bg = color(t.cs.backgroundColor) || color(ctx.win.getComputedStyle(tr).backgroundColor);
        if (!first) first = t;
        var html = inlineHTML(ctx, td, { color: t.color, fw: t.fw, fs: t.fs, fi: t.fi, td: t.td }).trim();
        if (t.color !== first.color && html) html = '<span style="color:' + t.color + '">' + html + '</span>';
        if (t.fw >= 600 && html) html = '<b>' + html + '</b>';
        cells[r][c] = { html: html, fill: bg ? bg.hex : '', align: t.align === 'justify' ? 'left' : t.align, valign: '', cs: cs, rs: rs };
        for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) { taken[r + i] = taken[r + i] || []; taken[r + i][c + j] = true; }
        c += cs;
      });
      cols = Math.max(cols, taken[r].length);
    });
    if (!first) return;
    var box = el.getBoundingClientRect(), line = tableLines(ctx, el);
    // 열 너비: 합치지 않은 칸의 폭에서 읽는다
    var cw = [];
    rows.forEach(function (tr) {
      var c = 0;
      Array.prototype.forEach.call(tr.cells, function (td) { if (td.colSpan === 1 && !cw[c]) cw[c] = td.getBoundingClientRect().width; c += td.colSpan; });
    });
    for (var i = 0; i < cols; i++) if (!cw[i]) cw[i] = box.width / cols;
    ctx.add({ id: Model.uid(), type: 'table', x: ctx.x(box.left), y: ctx.y(box.top), w: round(box.width * ctx.k), h: round(box.height * ctx.k), rot: 0,
      rows: rows.length, cols: cols, cw: cw.slice(0, cols), rh: rows.map(function (tr) { return tr.getBoundingClientRect().height; }), cells: cells,
      st: { fs: round(first.fs * ctx.k), color: first.color, lh: Math.round(first.lh / first.fs * 100) / 100, pad: round(px(first.cs.paddingLeft) * ctx.k), head: false, lines: line.lines,
        line: line.line, lw: line.lw } }, order);
  }

  function walk(ctx, el, root) {
    var tag = el.tagName.toUpperCase();
    if (/^(SCRIPT|STYLE|TEMPLATE|DEFS|SYMBOL|VIDEO|AUDIO|CANVAS|IFRAME)$/.test(tag) || (el !== root && isNote(el))) return;
    var cs = ctx.win.getComputedStyle(el);
    if (cs.display === 'none' || +cs.opacity === 0) return;
    var seen = cs.visibility !== 'hidden', order = +el.getAttribute('data-pt-n') || 0;
    if (tag === 'TABLE' && seen && plainTable(ctx, el)) { table(ctx, el, order); return; }
    var picture = tag === 'SVG' || tag === 'IMG';
    if (seen && el !== root) {
      var r = el.getBoundingClientRect();
      // 그림은 둘레에 바탕·테두리를 둘 수 있어 화면에서 inline이어도 그린다
      if (cs.display !== 'inline' || picture) boxShapes(ctx, cs, r.left, r.top, r.width, r.height, order);
      if (!picture) {
        pseudo(ctx, el, '::before', order);
        pseudo(ctx, el, '::after', order);
      }
    }
    if (picture) { if (seen) image(ctx, el, order); return; }
    // 줄 가운데 걸친 조각(inline)은 아래에서 줄마다 나눠 뽑는다
    if (el !== root && cs.display !== 'inline' && (isList(ctx, el) || isTextBlock(ctx, el))) { if (seen) textBlock(ctx, el, order); return; }
    var i = 0;
    Array.prototype.forEach.call(el.childNodes, function (n) {
      i++;
      if (n.nodeType === 1) walk(ctx, n, root);
      else if (n.nodeType === 3 && seen && n.nodeValue.trim()) textRun(ctx, n, order + i / 1000);
    });
  }

  function extract(base, slide, first) {
    var r = slide.getBoundingClientRect(), k = Math.min(1920 / (r.width || 1920), 1080 / (r.height || 1080));
    var found = [], jobs = [];
    var ctx = { doc: base.doc, win: base.win, font: base.font, css: base.css, k: k, jobs: jobs,
      x: function (v) { return round((v - r.left) * k + (1920 - r.width * k) / 2); },
      y: function (v) { return round((v - r.top) * k + (1080 - r.height * k) / 2); },
      add: function (e, order) { found.push({ e: e, order: order, seq: found.length }); },
      fail: function () { if (first) base.failed++; } };
    walk(ctx, slide, slide);
    // 그림 굽기는 차례대로(한꺼번에 하면 메모리를 많이 쓴다)
    return jobs.reduce(function (p, job) { return p.then(job).catch(function () { base.failed++; }); }, Promise.resolve()).then(function () {
      return found.sort(function (a, b) { return a.order - b.order || a.seq - b.seq; });
    });
  }

  // 단계별로 뽑은 것을 한 장으로: 늘 보이는 것은 그대로, 나머지는 누를 때 나타나고 사라진다
  function mergeSteps(steps) {
    var byKey = Object.create(null), list = [], n = steps.length;
    steps.forEach(function (items, k) {
      var count = Object.create(null);
      items.forEach(function (it) {
        var c = Model.copy(it.e); delete c.id;
        var key = it.order + '|' + JSON.stringify(c);
        count[key] = (count[key] || 0) + 1;
        key += '#' + count[key];
        if (!byKey[key]) { byKey[key] = { e: it.e, order: it.order, seq: it.seq, on: [] }; list.push(byKey[key]); }
        byKey[key].on[k] = true;
      });
    });
    list.sort(function (a, b) { return a.order - b.order || a.seq - b.seq; });
    var out = [];
    list.forEach(function (x) {
      for (var k = 0; k < n; k++) {
        if (!x.on[k] || x.on[k - 1]) continue;
        var end = k;
        while (x.on[end + 1]) end++;
        var e = Model.copy(x.e);
        e.id = Model.uid();
        if (k > 0) e.anim = { t: 'fade', step: k, d: 200, delay: 0 };
        if (end < n - 1) e.exit = { t: 'fade', step: end + 1, d: 200 };
        out.push(e);
      }
    });
    return out;
  }

  function noteText(note) {
    if (!note) return '';
    var lines = [];
    if (note.querySelector('li')) {
      $$('li', note).forEach(function (li) {
        var c = li.cloneNode(true);
        $$('ul,ol', c).forEach(function (x) { x.parentNode.removeChild(x); });
        var depth = 0;
        for (var p = li.parentElement; p && p !== note; p = p.parentElement) if (p.tagName === 'LI') depth++;
        var t = c.textContent.replace(/\s+/g, ' ').trim();
        if (t) lines.push(new Array(depth + 1).join('- ') + t);
      });
    } else {
      note.textContent.split('\n').forEach(function (l) { if (l.trim()) lines.push(l.trim()); });
    }
    return lines.join('\n');
  }

  // 장 바탕: 장에서 바깥으로 올라가며 처음 칠해진 것
  function background(win, el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var look = paint(win.getComputedStyle(e));
      if (look.fill || look.image) {
        var c = look.fill ? rgba(look.fill.hex) : null;
        if (c) c.a = look.fill.op;
        return { bg: asColor(over(c, rgba('#ffffff'))).hex, image: look.image, shade: look.shade, remote: look.remote };
      }
    }
    return { bg: '#ffffff', image: '', shade: null, remote: false };
  }

  // 오래 걸려도 화면이 멈추지 않게 사이사이 숨을 돌린다
  function breathe() { return new Promise(function (ok) { setTimeout(ok, 0); }); }
  var MAX_TEXT = 20000, MAX_STEPS = 30;

  /* src: HTML 문자열. kit: PtHtml이 주는 화면 사본 만들기·장 찾기 도구. progress(지금, 모두) */
  function convert(src, font, kit, progress) {
    var doc = kit.master(src), slides = kit.findSlides(doc);
    var frame = document.createElement('iframe');
    frame.setAttribute('sandbox', kit.sandbox);
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:0;top:0;width:1920px;height:1080px;border:0;opacity:0;pointer-events:none;z-index:-1';
    var done = function () { if (frame.parentNode) frame.parentNode.removeChild(frame); };
    frame.srcdoc = kit.editCopy(doc, font);
    document.body.appendChild(frame);
    return within(new Promise(function (ok) { kit.whenReady(frame, ok); }), 30000).then(function (fdoc) {
      var win = frame.contentWindow;
      var base = { doc: fdoc, win: win, font: font, failed: 0,
        css: $$('style', fdoc).map(function (s) { return s.textContent; }).filter(function (t) { return t.indexOf('[data-pt-slide]') < 0; }).join('\n') };
      var out = [], chain = within((fdoc.fonts && fdoc.fonts.ready) || Promise.resolve(), 5000).catch(function () {});
      slides.forEach(function (m, i) {
        chain = chain.then(function () {
          if (progress(i + 1, slides.length) === false) throw new Error('그만두었습니다');
          var s = kit.showSlide(fdoc, slides, i);
          if (!s) return;
          var shown = s.cloneNode(true);
          $$('script,style,template,noscript', shown).forEach(function (x) { x.parentNode.removeChild(x); });
          if (shown.textContent.replace(/\s+/g, ' ').length > MAX_TEXT) throw new Error((i + 1) + '장에 글이 너무 많아 바꿀 수 없습니다');
          var n = kit.nSteps(s), states = [];
          if (n > MAX_STEPS) throw new Error((i + 1) + '장에 단계가 너무 많아 바꿀 수 없습니다');
          var one = function (k) {
            return breathe().then(function () {
              if (progress(i + 1, slides.length) === false) throw new Error('그만두었습니다');
              kit.showStep(s, k);
              return Promise.all($$('img', s).map(function (im) { return im.decode ? within(im.decode(), 3000).catch(function () {}) : null; }));
            }).then(function () { return extract(base, s, k === 1); }).then(function (got) { states.push(got); if (k < n) return one(k + 1); });
          };
          var back = background(win, s);
          if (back.remote) base.failed++;
          return one(1).then(function () {
            var els = mergeSteps(states);
            if (back.shade) {
              var veil = Model.shapeEl('rect', 0, 0, 1920, 1080, { fill: back.shade.hex, stroke: 'none', sw: 0 });
              veil.fill = back.shade.hex; veil.op = back.shade.op;
              els.unshift(veil);
            }
            var slide = Model.newSlide(els);
            slide.bg = back.bg;
            slide.bgImage = back.image;
            slide.notes = noteText(kit.noteOf(s));
            var clean = Model.cleanSlide(slide);
            // 옮기지 못한 그림의 빈 상자는 남기지 않고 개수에 넣는다
            clean.els = clean.els.filter(function (e) { if (e.type !== 'image' || e.src) return true; base.failed++; return false; });
            out.push(clean);
          });
        });
      });
      return chain.then(function () {
        if (!out.length) throw new Error('바꿀 장을 찾지 못했습니다');
        done();
        return { slides: out, failed: base.failed };
      });
    }).catch(function (e) { done(); throw e; });
  }

  return { convert: convert };
})();
