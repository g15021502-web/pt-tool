/* 발표 재생기: 슬라이드 넘김 효과, 클릭마다 나타나기, 누르면 하는 일(이동·웹 주소·펼치기).
   앱의 발표 화면과 내보낸 HTML 파일이 같이 쓴다. 내보낼 때 이 함수의 글자를 그대로 넣으므로
   바깥 변수를 쓰지 않는다.
   opt = { n, html(i), ids[], reduce, onchange(i, step), toast(msg) } */
function PtPlayer(stage, opt) {
  'use strict';
  var EASE = 'cubic-bezier(.2,0,0,1)', EASE_IO = 'cubic-bezier(.4,0,.2,1)';
  var TRD = { none: 0, fade: 300, push: 350, wipe: 500, zoom: 350, cube: 700, flip: 500 };
  var cur = -1, step = 0, max = 0, wrap = null, running = [], hist = [];
  var canAnim = typeof Element !== 'undefined' && !!Element.prototype.animate;

  function all(root, sel) { return [].slice.call(root.querySelectorAll(sel)); }
  function data(el, k) { try { return JSON.parse(el.getAttribute(k)); } catch (e) { return null; } }
  function play(el, frames, o) {
    if (!canAnim) return null;
    var a = el.animate(frames, o); running.push(a);
    a.onfinish = a.oncancel = function () { var k = running.indexOf(a); if (k > -1) running.splice(k, 1); };
    return a;
  }
  function settle() { running.slice().forEach(function (a) { try { a.finish(); } catch (e) {} }); running = []; }

  /* ---------- 요소 보이기 ---------- */
  // 지금 단계에서 이 요소가 어떤 모습인지: 보임, 흐림, 강조
  function state(el) {
    var x = data(el, 'data-exit'), m = data(el, 'data-emph');
    var vis = el.hasAttribute('data-hide') ? !!el._on : (+el.getAttribute('data-step') || 0) <= step; // 누르면 보이는 요소는 클릭 순서와 상관없음
    if (x && x.t !== 'dim' && step >= x.step) vis = false;
    return { vis: vis, dim: !!(x && x.t === 'dim' && step >= x.step), emph: m && step >= m.step ? m : null, x: x };
  }
  function shown(el) { return state(el).vis; }
  function refresh(animStep) {
    all(wrap, '[data-step],[data-hide],[data-exit],[data-emph]').forEach(function (el) {
      if (el._nb) return;
      var st = state(el), was = el.style.visibility !== 'hidden';
      if (st.vis && !was) {
        el.style.visibility = 'visible';
        if (animStep != null && (+el.getAttribute('data-step') || 0) === animStep) build(el);
      } else if (!st.vis && was) {
        if (animStep != null && st.x && st.x.step === animStep) leave(el, st.x);
        else el.style.visibility = 'hidden';
      } else el.style.visibility = st.vis ? 'visible' : 'hidden';
      el.classList.toggle('dim', st.dim);
      el.classList.toggle('emph-c', !!(st.emph && st.emph.t === 'color'));
      el.classList.toggle('emph-g', !!(st.emph && st.emph.t === 'grow'));
      var d = (st.emph || st.x || {}).d; if (d) el.style.setProperty('--ed', (opt.reduce ? 150 : d) + 'ms');
    });
  }
  // 사라지기: 움직임이 끝나면 감춘다
  function leave(el, x) {
    var base = el.style.transform || '', d = opt.reduce ? 150 : (x.d || 200);
    var end = function () { el.style.visibility = shown(el) ? 'visible' : 'hidden'; };
    var f = x.t === 'down' && !opt.reduce
      ? [{ opacity: getComputedStyle(el).opacity, transform: base || 'none' }, { opacity: 0, transform: ('translate(0,32px) ' + base).trim() }]
      : [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }];
    var a = play(el, f, { duration: d, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' });
    if (!a) return end();
    a.onfinish = function () { var k = running.indexOf(a); if (k > -1) running.splice(k, 1); end(); a.cancel(); };
  }
  function build(el, a) {
    a = a || data(el, 'data-anim') || { t: 'fade', d: 300, delay: 0 };
    var base = el.style.transform || '', d = a.d || 300, delay = a.delay || 0, f;
    if (opt.reduce) { play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, fill: 'backwards' }); return; }
    var tf = function (pre) { return (pre + ' ' + base).trim() || 'none'; };
    var op0 = { opacity: 0 }, op1 = { opacity: getComputedStyle(el).opacity };
    switch (a.t) {
      case 'up': f = [{ opacity: 0, transform: tf('translate(0,32px)') }, { opacity: op1.opacity, transform: tf('translate(0,0)') }]; break;
      case 'left': f = [{ opacity: 0, transform: tf('translate(-48px,0)') }, { opacity: op1.opacity, transform: tf('translate(0,0)') }]; break;
      case 'right': f = [{ opacity: 0, transform: tf('translate(48px,0)') }, { opacity: op1.opacity, transform: tf('translate(0,0)') }]; break;
      case 'zoom': f = [{ opacity: 0, transform: tf('scale(.95)') }, { opacity: op1.opacity, transform: tf('scale(1)') }]; break;
      case 'wipe': f = [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }]; break;
      case 'flip':
        var p = /perspective\(/.test(base) ? '' : 'perspective(1600px) ';
        f = [{ opacity: 0, transform: (p + base + ' rotateX(-75deg)').trim() }, { opacity: op1.opacity, transform: (p + base + ' rotateX(0deg)').trim() }]; break;
      default: f = [op0, op1];
    }
    play(el, f, { duration: d, delay: delay, easing: EASE, fill: 'backwards' });
  }

  /* ---------- 장 바꾸기 ---------- */
  function make(i) {
    var w = document.createElement('div');
    w.className = 'pw';
    w.style.cssText = 'position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden';
    w.innerHTML = opt.html(i);
    return w;
  }
  function show(i, s, dir) {
    settle();
    var old = wrap, nw = make(i), sl = nw.firstElementChild;
    stage.appendChild(nw);
    wrap = nw; cur = i;
    max = all(nw, '[data-step],[data-exit],[data-emph]').reduce(function (m, el) {
      var k = el.hasAttribute('data-hide') ? 0 : +el.getAttribute('data-step') || 0, x = data(el, 'data-exit'), e = data(el, 'data-emph');
      return Math.max(m, k, x ? x.step : 0, e ? e.step : 0);
    }, 0);
    step = s === 'end' ? max : Math.min(s || 0, max);
    all(nw, '[data-hide]').forEach(function (el) { el.classList.remove('hid'); });
    // 돌아가기 단추는 다른 장에서 이동해 왔을 때만 보인다
    all(nw, '[data-click]').forEach(function (el) { var a = data(el, 'data-click'); if (a && a.t === 'back' && !hist.length) { el._nb = true; el.style.visibility = 'hidden'; } });
    refresh(null);
    transition(old, nw, dir, (sl && data(sl, 'data-tr')) || { t: 'fade', d: 300 });
    if (opt.onchange) opt.onchange(cur, step, max);
  }
  function transition(old, nw, dir, tr) {
    var t = tr.t, d = tr.d != null ? tr.d : (TRD[t] || 300);
    var done = function () { if (old && old.parentNode) old.parentNode.removeChild(old); stage.style.perspective = ''; };
    if (!old || !dir || t === 'none' || !d || !canAnim) return done();
    if (opt.reduce) { t = 'fade'; d = 150; }
    var W = stage.clientWidth, o = { duration: d, easing: EASE_IO }, a;
    switch (t) {
      case 'push':
        play(old, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-dir * 100) + '%)' }], o);
        a = play(nw, [{ transform: 'translateX(' + (dir * 100) + '%)' }, { transform: 'translateX(0)' }], o); break;
      case 'wipe':
        a = play(nw, [{ clipPath: dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], o); break;
      case 'zoom':
        play(old, [{ opacity: 1 }, { opacity: 0 }], o);
        a = play(nw, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: d, easing: EASE }); break;
      case 'cube':
        stage.style.perspective = (W * 2) + 'px';
        var c = function (deg) { return 'translateZ(' + (-W / 2) + 'px) rotateY(' + deg + 'deg) translateZ(' + (W / 2) + 'px)'; };
        play(old, [{ transform: c(0) }, { transform: c(-dir * 90) }], o);
        a = play(nw, [{ transform: c(dir * 90) }, { transform: c(0) }], o); break;
      case 'flip':
        stage.style.perspective = (W * 2) + 'px';
        play(old, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(' + (-dir * 90) + 'deg)' }], { duration: d / 2, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
        a = play(nw, [{ transform: 'rotateY(' + (dir * 90) + 'deg)' }, { transform: 'rotateY(0deg)' }], { duration: d / 2, delay: d / 2, easing: EASE, fill: 'backwards' }); break;
      default:
        a = play(nw, [{ opacity: 0 }, { opacity: 1 }], o);
    }
    if (a) { a.onfinish = done; a.oncancel = done; var f = a.finish; a.finish = function () { f.call(a); done(); }; }
    else done();
  }

  /* ---------- 앞뒤로 ---------- */
  function next() {
    if (step < max) { settle(); step++; refresh(step); if (opt.onchange) opt.onchange(cur, step, max); return true; }
    if (cur < opt.n - 1) { hist = []; show(cur + 1, 0, 1); return true; }
    return false;
  }
  function prev() {
    if (step > 0) { settle(); step--; refresh(null); if (opt.onchange) opt.onchange(cur, step, max); return true; }
    if (cur > 0) { hist = []; show(cur - 1, 'end', -1); return true; }
    return false;
  }
  function go(i, s, keep) {
    i = Math.max(0, Math.min(opt.n - 1, i | 0));
    if (!keep && i !== cur) hist = [];
    if (i === cur) { if (s != null && s !== step) { settle(); var up = s > step; step = Math.max(0, Math.min(max, s)); refresh(up ? step : null); if (opt.onchange) opt.onchange(cur, step, max); } return; }
    show(i, s || 0, cur < 0 ? 0 : (i > cur ? 1 : -1));
  }

  /* ---------- 누르면 하는 일 ---------- */
  function act(el) {
    var a = data(el, 'data-click'); if (!a) return false;
    if (a.t === 'next') { if (!next()) return true; }
    else if (a.t === 'prev') prev();
    else if (a.t === 'first') go(0);
    else if (a.t === 'last') go(opt.n - 1);
    else if (a.t === 'back') { if (hist.length) { var h = hist.pop(); show(h[0], h[1], -1); } }
    else if (a.t === 'go') { var k = (opt.ids || []).indexOf(a.to); if (k > -1) { hist.push([cur, step]); go(k, 0, true); } else if (opt.toast) opt.toast('연결된 장을 찾을 수 없습니다.'); }
    else if (a.t === 'url') { if (/^https?:\/\//i.test(a.href)) window.open(a.href, '_blank', 'noopener'); }
    else if (a.t === 'toggle') {
      (a.ids || []).forEach(function (id) {
        var t = wrap.querySelector('.el[data-id="' + id + '"]'); if (!t) return;
        t._on = !t._on;
        if (!t.hasAttribute('data-hide')) { t.setAttribute('data-hide', ''); t._on = false; }
        var on = shown(t); t.style.visibility = on ? 'visible' : 'hidden';
        if (on) build(t);
      });
    }
    return true;
  }
  function target(e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-click]') : null;
    return el && wrap && wrap.contains(el) ? el : null;
  }
  stage.addEventListener('click', function (e) { var el = target(e); if (el) { e.stopPropagation(); act(el); } });
  stage.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = target(e); if (el) { e.preventDefault(); e.stopPropagation(); act(el); }
  });

  return {
    next: next, prev: prev, go: go, act: act, target: target, build: build,
    get i() { return cur; }, get step() { return step; }, get max() { return max; }
  };
}
