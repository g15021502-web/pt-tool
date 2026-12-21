/* 발표 재생기: 슬라이드 넘김 효과, 클릭마다 나타나기, 누르면 하는 일(이동·웹 주소·펼치기).
   앱의 발표 화면과 내보낸 HTML 파일이 같이 쓴다. 내보낼 때 이 함수의 글자를 그대로 넣으므로
   바깥 변수를 쓰지 않는다.
   영상·소리: 장이 열리면 / 클릭 순서에 맞춰 / 직접 눌러 재생. 다른 장으로 가면 멈춘다(이어 틀기 소리는 계속).
   문단별 나타나기(anim.by = 'p'): 글상자의 문단마다 클릭 한 번씩 쓰고, 뒤 효과의 단계는 그만큼 밀린다.
   opt = { n, html(i), ids[], reduce, silent(발표자 화면: 소리 없이), onchange(i, step), toast(msg),
           hidden[](장마다 숨김 여부, 다음·이전에서 건너뜀), auto(모든 장 자동 넘김 초), autoEach[](장마다 초), loop(끝에서 처음으로) } */
function PtPlayer(stage, opt) {
  'use strict';
  var EASE = 'cubic-bezier(.2,0,0,1)', EASE_IO = 'cubic-bezier(.4,0,.2,1)';
  var TRD = { none: 0, fade: 300, push: 350, wipe: 500, zoom: 350, cube: 700, flip: 500, cover: 450, uncover: 450 };
  var cur = -1, step = 0, max = 0, wrap = null, running = [], hist = [];
  var bg = null; // 다음 장에서도 이어 트는 소리 { id, a }
  var tm = null, autoOn = true; // 자동 넘김 시계, 멈춤 여부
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
    if (wrap && !opt.silent) all(wrap, '[data-media]').forEach(function (el) {
      var m = data(el, 'data-media'); if (!m || m.play !== 'step') return;
      if (animStep != null && m.pstep === animStep) mplay(el);
      else if (step < m.pstep) { if (m.bg && bg && bg.id === el.getAttribute('data-id')) stopBg(); else mpause(el, true); }
    });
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
      if (st.emph && st.emph.t === 'pulse' && animStep != null && st.emph.step === animStep) pulse(el, st.emph.d);
      var d = (st.emph || st.x || {}).d; if (d) el.style.setProperty('--ed', (opt.reduce ? 150 : d) + 'ms');
    });
    // 문단별 나타나기: 문단마다 자기 단계에 보인다
    all(wrap, '[data-pstep]').forEach(function (u) {
      var ps = +u.getAttribute('data-pstep'), on = ps <= step, was = u.style.visibility !== 'hidden';
      u.style.visibility = on ? 'visible' : 'hidden';
      if (on && !was && animStep != null && ps === animStep) build(u, data(u.closest('.el'), 'data-anim') || undefined);
    });
  }
  // 강조 「한 번 깜빡」: 켜 두는 모양이 아니라 그 단계에 한 번만 움직인다
  function pulse(el, d) {
    var o = getComputedStyle(el).opacity;
    play(el, [{ opacity: o }, { opacity: '.25', offset: .4 }, { opacity: o }], { duration: opt.reduce ? 150 : Math.max(500, (d || 200) * 2), easing: EASE_IO });
  }
  // 사라지기: 움직임이 끝나면 감춘다
  function leave(el, x) {
    var base = el.style.transform || '', d = opt.reduce ? 150 : (x.d || 200);
    var end = function () { el.style.visibility = shown(el) ? 'visible' : 'hidden'; };
    var f = (x.t === 'down' || x.t === 'up') && !opt.reduce
      ? [{ opacity: getComputedStyle(el).opacity, transform: base || 'none' }, { opacity: 0, transform: ('translate(0,' + (x.t === 'up' ? -32 : 32) + 'px) ' + base).trim() }]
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
      case 'down': f = [{ opacity: 0, transform: tf('translate(0,-32px)') }, { opacity: op1.opacity, transform: tf('translate(0,0)') }]; break;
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

  /* ---------- 영상·소리 ---------- */
  function mediaOf(el) { return el.querySelector('video,audio,iframe'); }
  function ytCmd(f, fn) { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: fn, args: [] }), '*'); } catch (e) {} }
  function mplay(el) {
    var m = data(el, 'data-media'), v = mediaOf(el); if (!m || !v) return;
    if (m.bg && m.kind === 'audio') { startBg(el, v); mark(el, true); return; }
    if (v.tagName === 'IFRAME') return ytCmd(v, 'playVideo');
    var p = v.play(); if (p && p.catch) p.catch(function () { if (opt.toast) opt.toast('브라우저가 자동 재생을 막았습니다. 영상·소리를 한 번 눌러 주세요.'); });
    mark(el, true);
  }
  function mpause(el, rewind) {
    var v = mediaOf(el); if (!v) return;
    if (v.tagName === 'IFRAME') return ytCmd(v, 'pauseVideo');
    v.pause(); if (rewind) { try { v.currentTime = 0; } catch (e) {} }
    mark(el, false);
  }
  function mark(el, on) { var ic = el.querySelector('.md-ic'); if (ic) ic.classList.toggle('on', on); }
  function startBg(el, v) {
    var id = el.getAttribute('data-id');
    if (bg && bg.id === id && !bg.a.paused) return;
    stopBg();
    stage.appendChild(v); // 장을 바꿔도 남도록 장 바깥(무대)으로 옮긴다. 문서에서 빼면 브라우저가 멈춤
    bg = { id: id, a: v };
    v.addEventListener('ended', function () { if (bg && bg.a === v) bg = null; });
    var p = v.play(); if (p && p.catch) p.catch(function () { if (opt.toast) opt.toast('브라우저가 자동 재생을 막았습니다. 소리 아이콘을 눌러 주세요.'); });
  }
  function stopBg() { if (bg) { bg.a.pause(); if (bg.a.parentNode) bg.a.parentNode.removeChild(bg.a); bg = null; } }
  function toggle(el) {
    var m = data(el, 'data-media'), v = mediaOf(el);
    if (m && m.bg && m.kind === 'audio' && bg && bg.id === el.getAttribute('data-id')) { if (bg.a.paused) bg.a.play(); else bg.a.pause(); mark(el, !bg.a.paused); return; }
    if (!v || v.tagName === 'IFRAME') return;
    if (v.paused) mplay(el); else mpause(el);
  }
  function quiet(w) {
    all(w, '[data-media]').forEach(function (el) {
      var v = mediaOf(el); if (!v) return;
      if (v.tagName === 'AUDIO') v.parentNode.removeChild(v);
      else if (v.tagName === 'VIDEO') v.muted = true;
      else v.src = v.src.replace('autoplay=1', 'autoplay=0') + '&mute=1';
    });
  }
  function enter(w, s) {
    all(w, '[data-media]').forEach(function (el) {
      var m = data(el, 'data-media'), v = mediaOf(el);
      if (v && v.tagName !== 'IFRAME') v.addEventListener('ended', function () { mark(el, false); });
      if (m.bg && bg && bg.id === el.getAttribute('data-id')) { mark(el, !bg.a.paused); var a = mediaOf(el); if (a) a.parentNode.removeChild(a); return; }
      if (opt.silent) return;
      if (m.play === 'auto' && !m.yt) mplay(el); // 유튜브는 주소에 넣은 자동 재생으로 시작
    });
  }
  function leaveMedia(w) {
    if (!w) return;
    all(w, '[data-media]').forEach(function (el) { var v = mediaOf(el); if (v && v.tagName !== 'IFRAME') v.pause(); });
  }

  /* ---------- 장 바꾸기 ---------- */
  function make(i) {
    var w = document.createElement('div');
    w.className = 'pw';
    w.style.cssText = 'position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden';
    w.innerHTML = opt.html(i);
    if (opt.silent) quiet(w);
    return w;
  }
  // 글상자의 맨 위 단계 문단(줄·목록 항목)들. 줄바꿈 없이 이어진 글은 하나로 묶는다. 빈 줄은 세지 않는다
  function units(el) {
    var tc = el.querySelector('.tc'), out = [], run = null;
    if (!tc) return out;
    [].slice.call(tc.childNodes).forEach(function (n) {
      var tag = n.nodeType === 1 ? n.tagName : '';
      if (tag === 'UL' || tag === 'OL') {
        run = null;
        var last = null;
        [].slice.call(n.childNodes).forEach(function (c) {
          if (c.nodeType !== 1) return;
          if (c.tagName === 'LI') { if (c.textContent.trim()) { out.push(c); last = c; } }
          else if (last) last.appendChild(c); // 목록 안의 목록은 앞 항목에 딸림
          else if (c.textContent.trim()) { out.push(c); last = c; }
        });
      } else if (tag === 'BR') run = null;
      else if (tag === 'DIV') { run = null; if (n.textContent.trim()) out.push(n); }
      else if (n.nodeType === 3 && !n.nodeValue.trim()) return;
      else if (n.nodeType === 1 || n.nodeType === 3) {
        if (!run) { run = document.createElement('div'); tc.insertBefore(run, n); out.push(run); }
        run.appendChild(n);
      }
    });
    return out;
  }
  // 문단별 글상자가 n문단이면 클릭을 n번 쓰므로, 이 장의 뒤쪽 단계 번호를 그만큼 민다(그린 장 안에서만 고친다)
  function bpRemap(w) {
    var bps = [];
    all(w, '[data-step]').forEach(function (el) {
      var a = data(el, 'data-anim');
      if (!a || a.by !== 'p' || el.hasAttribute('data-hide')) return;
      var u = units(el);
      if (u.length > 1) bps.push({ el: el, s: +el.getAttribute('data-step') || 0, u: u });
    });
    if (!bps.length) return;
    // 같은 단계에서 함께 시작하는 문단별 상자들은 문단이 가장 많은 쪽만큼만 단계를 쓴다
    var ex = {};
    bps.forEach(function (b) { ex[b.s] = Math.max(ex[b.s] || 0, b.u.length - 1); });
    var sh = function (v) { var k = 0; Object.keys(ex).forEach(function (s0) { if (+s0 < v) k += ex[s0]; }); return k; };
    var setj = function (el, k, f) { var o = data(el, k); if (o) { f(o); el.setAttribute(k, JSON.stringify(o)); } };
    all(w, '[data-step],[data-exit],[data-emph],[data-media]').forEach(function (el) {
      var v = el.getAttribute('data-step');
      if (v != null) { var nv = (+v || 0) + sh(+v || 0); el.setAttribute('data-step', nv); setj(el, 'data-anim', function (o) { o.step = nv; }); }
      setj(el, 'data-exit', function (o) { o.step += sh(o.step); });
      setj(el, 'data-emph', function (o) { o.step += sh(o.step); });
      setj(el, 'data-media', function (o) { if (o.pstep) o.pstep += sh(o.pstep); });
    });
    bps.forEach(function (b) {
      var first = +b.el.getAttribute('data-step') || 0;
      b.el.removeAttribute('data-step'); // 바깥 상자는 처음부터 보이고, 문단이 하나씩 나타난다
      b.u.forEach(function (u, k) { u.setAttribute('data-pstep', first + k); u.style.visibility = 'hidden'; });
    });
  }
  function show(i, s, dir) {
    settle();
    var old = wrap, nw = make(i), sl = nw.firstElementChild;
    stage.appendChild(nw);
    wrap = nw; cur = i;
    bpRemap(nw);
    max = all(nw, '[data-step],[data-exit],[data-emph],[data-pstep]').reduce(function (m, el) {
      var k = el.hasAttribute('data-hide') ? 0 : +el.getAttribute('data-step') || +el.getAttribute('data-pstep') || 0, x = data(el, 'data-exit'), e = data(el, 'data-emph');
      return Math.max(m, k, x ? x.step : 0, e ? e.step : 0);
    }, 0);
    all(nw, '[data-media]').forEach(function (el) { var md = data(el, 'data-media'); if (md && md.play === 'step') max = Math.max(max, md.pstep); });
    step = s === 'end' ? max : Math.min(s || 0, max);
    all(nw, '[data-hide]').forEach(function (el) { el.classList.remove('hid'); });
    // 돌아가기 단추는 다른 장에서 이동해 왔을 때만 보인다
    all(nw, '[data-click]').forEach(function (el) { var a = data(el, 'data-click'); if (a && a.t === 'back' && !hist.length) { el._nb = true; el.style.visibility = 'hidden'; } });
    refresh(null);
    leaveMedia(old);
    enter(nw);
    transition(old, nw, dir, (sl && data(sl, 'data-tr')) || { t: 'fade', d: 300 });
    notify();
  }
  function transition(old, nw, dir, tr) {
    var t = tr.t, d = tr.d != null ? tr.d : (Object.prototype.hasOwnProperty.call(TRD, t) && TRD[t] ? TRD[t] : 300);
    var done = function () { if (old && old.parentNode) old.parentNode.removeChild(old); stage.style.perspective = ''; nw.style.zIndex = ''; };
    if (!old || !dir || t === 'none' || !d || !canAnim) return done();
    if (opt.reduce) { t = 'fade'; d = 150; }
    var W = stage.clientWidth, o = { duration: d, easing: EASE_IO }, a;
    switch (t) {
      case 'push':
        play(old, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-dir * 100) + '%)' }], o);
        a = play(nw, [{ transform: 'translateX(' + (dir * 100) + '%)' }, { transform: 'translateX(0)' }], o); break;
      case 'wipe':
        a = play(nw, [{ clipPath: dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], o); break;
      case 'cover': // 새 장이 옛 장 위를 덮는다
        a = play(nw, [{ transform: 'translateX(' + (dir * 100) + '%)' }, { transform: 'translateX(0)' }], o); break;
      case 'uncover': // 옛 장이 걷혀 나가며 아래의 새 장이 드러난다
        old.style.zIndex = 2; nw.style.zIndex = 1;
        a = play(old, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-dir * 100) + '%)' }], { duration: d, easing: EASE_IO, fill: 'forwards' }); break;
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
  function vis(i) { return !(opt.hidden && opt.hidden[i]); }
  function nextIdx() { for (var j = cur + 1; j < opt.n; j++) if (vis(j)) return j; return -1; }
  function prevIdx() { for (var j = cur - 1; j >= 0; j--) if (vis(j)) return j; return -1; }
  function next() {
    if (step < max) { settle(); step++; refresh(step); notify(); return true; }
    var j = nextIdx();
    if (j > -1) { hist = []; show(j, 0, 1); return true; }
    if (opt.loop) {
      for (j = 0; j < opt.n && !vis(j); j++);
      if (j >= opt.n) return false;
      hist = [];
      if (j === cur) { settle(); step = 0; refresh(null); notify(); } else show(j, 0, 1);
      return true;
    }
    return false;
  }
  function prev() {
    if (step > 0) { settle(); step--; refresh(null); notify(); return true; }
    var j = prevIdx();
    if (j > -1) { hist = []; show(j, 'end', -1); return true; }
    return false;
  }
  // 알림과 자동 넘김 시계: 바뀔 때마다 그 장의 시간을 다시 잰다
  function notify() { if (opt.onchange) opt.onchange(cur, step, max); arm(); }
  function secs() { return opt.autoEach && opt.autoEach[cur] > 0 ? opt.autoEach[cur] : (opt.auto > 0 ? opt.auto : 0); }
  function hasAuto() { return opt.auto > 0 || (opt.autoEach || []).some(function (v) { return v > 0; }); }
  function arm() {
    clearTimeout(tm); tm = null;
    var sec = autoOn && cur > -1 ? secs() : 0;
    if (!sec || (step >= max && nextIdx() < 0 && !opt.loop)) return;
    tm = setTimeout(function () { tm = null; next(); }, sec * 1000);
  }
  function setAuto(v) { autoOn = v == null ? !autoOn : !!v; arm(); return autoOn; }
  // 숨긴 장을 뺀 쪽 번호: { k: 지금 쪽, n: 전체 쪽, hidden: 지금 장이 숨긴 장인지 }
  function pos() {
    var k = 0, n = 0;
    for (var j = 0; j < opt.n; j++) if (vis(j)) { n++; if (j <= cur) k++; }
    return { k: k, n: n, hidden: !vis(cur) };
  }
  function go(i, s, keep) {
    i = Math.max(0, Math.min(opt.n - 1, i | 0));
    if (!keep && i !== cur) hist = [];
    if (i === cur) { if (s != null && s !== step) { settle(); var up = s > step; step = Math.max(0, Math.min(max, s)); refresh(up ? step : null); notify(); } return; }
    show(i, s || 0, cur < 0 ? 0 : (i > cur ? 1 : -1));
  }

  /* ---------- 누르면 하는 일 ---------- */
  function act(el) {
    if (el.tagName === 'A') { var lk = el.getAttribute('href') || ''; if (/^https?:\/\//i.test(lk)) window.open(lk, '_blank', 'noopener'); return true; }   // 글 속 링크
    var a = data(el, 'data-click');
    if (!a && el.hasAttribute('data-media')) {
      var m = data(el, 'data-media');
      if (!(m.kind === 'video' && m.play === 'manual')) toggle(el); // 직접 누르기 영상은 영상 자체의 조작 단추를 쓴다
      return true;
    }
    if (!a) return false;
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
    var lk = e.target && e.target.closest ? e.target.closest('a[href]') : null;   // 글 속 링크는 장을 넘기지 않고 새 창으로
    if (lk && !lk.target && wrap && wrap.contains(lk)) return lk;
    var el = e.target && e.target.closest ? e.target.closest('[data-click],[data-media]') : null;
    return el && wrap && wrap.contains(el) ? el : null;
  }
  stage.addEventListener('click', function (e) { var el = target(e); if (el) { e.stopPropagation(); if (el.tagName === 'A') e.preventDefault(); act(el); } });
  stage.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = target(e); if (el) { e.preventDefault(); e.stopPropagation(); act(el); }
  });

  return {
    next: next, prev: prev, go: go, act: act, target: target, build: build,
    pos: pos, setAuto: setAuto, hasAuto: hasAuto, get autoOn() { return autoOn; },
    stop: function () { clearTimeout(tm); tm = null; stopBg(); if (wrap) all(wrap, '[data-media]').forEach(function (el) { mpause(el); }); },
    get i() { return cur; }, get step() { return step; }, get max() { return max; }
  };
}
