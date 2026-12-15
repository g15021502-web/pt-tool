/* 화면 녹화: 화면·창·탭을 녹화한 뒤, 필요한 시간 구간과 화면 범위만 골라 영상 파일로 돌려준다.
   Recorder.run(h) → Promise<File|null>. 만든 파일은 편집 화면이 영상 파일 넣기와 같은 길로 넣는다.
   브라우저 기본 기능(getDisplayMedia, MediaRecorder, canvas)만 쓴다. 컴퓨터의 크롬·엣지·파이어폭스·사파리에서 동작. */
var Recorder = (function () {
  'use strict';

  var RAW_MAX_SEC = 600;          // 원본 녹화는 10분까지
  var OUT_VBR = 2000000;          // 넣을 영상의 화질(초당 비트)
  var OUT_ABR = 128000;
  var OUT_W = 1280, OUT_H = 720;  // 넣을 영상의 최대 크기

  function supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  }
  function pickType() {
    var c = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
      'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported(c[i])) return c[i];
    return '';
  }
  function baseType(t) { return /mp4/.test(t) ? 'video/mp4' : 'video/webm'; }
  function fmt(s) {
    s = Math.max(0, s || 0);
    var m = Math.floor(s / 60), r = s - m * 60;
    return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }
  function mbs(n) { return (n / 1048576).toFixed(1) + ' MB'; }

  // 대화상자 하나 띄우기. Esc로 닫히지 않게 하고, 닫을 때 정리한다.
  function dialog(h, cls, html) {
    var d = document.createElement('dialog');
    d.className = 'dlg ' + (cls || '');
    d.innerHTML = html;
    d.addEventListener('cancel', function (e) { e.preventDefault(); });
    document.body.appendChild(d);
    d.showModal();
    return d;
  }

  /* ---------- 1. 안내 ---------- */
  function intro(h) {
    return new Promise(function (res) {
      var d = dialog(h, 'wide',
        '<h2>화면 녹화해서 넣기</h2>' +
        '<p>녹화할 화면, 창 또는 브라우저 탭을 고르면 녹화가 시작됩니다. 끝나면 필요한 시간 구간과 화면 범위만 골라 넣습니다.</p>' +
        '<ul class="rec-help"><li>소리도 넣으려면 <b>탭</b>을 고르고 <b>탭 오디오 공유</b>를 켜세요.</li>' +
        '<li>녹화를 끝내려면 브라우저의 <b>공유 중지</b>를 누르거나 이 앱으로 돌아와 <b>녹화 끝내기</b>를 누르세요.</li>' +
        '<li>원본 녹화는 10분까지, 넣는 영상은 ' + mbs(Model.MEDIA_MAX) + '(약 50초)까지입니다.</li></ul>' +
        '<p class="warn">다른 사람이 만든 영상(유튜브 등)을 녹화해 쓸 때는 저작권과 그 사이트의 이용약관을 먼저 확인하고, 출처를 발표 메모에 적어 주세요.</p>' +
        '<div class="dlg-act"><button type="button" class="btn ghost" data-v="no">취소</button><button type="button" class="btn primary" data-v="ok">녹화 시작</button></div>');
      d.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-v]'); if (!b) return;
        d.close(); d.remove(); res(b.dataset.v === 'ok');
      });
    });
  }

  /* ---------- 2. 녹화 ---------- */
  function capture(h) {
    return navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 30 } }, audio: true,
      selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include'
    }).then(function (stream) {
      return new Promise(function (res) {
        var type = pickType();
        var rec;
        try { rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 5000000 } : {}); }
        catch (err) { stream.getTracks().forEach(function (t) { t.stop(); }); h.toast('이 브라우저에서는 녹화를 시작하지 못했습니다'); return res(null); }
        var chunks = [], t0 = Date.now(), timer, cancelled = false;
        var hasAudio = stream.getAudioTracks().length > 0;
        var d = dialog(h, 'rec-live',
          '<p class="rec-now"><span class="rec-dot" aria-hidden="true"></span><b>녹화 중</b> <span class="rec-time">0:00.0</span></p>' +
          '<p class="rec-sub">' + (hasAudio ? '소리도 함께 녹화하고 있습니다.' : '소리 없이 녹화하고 있습니다.') + '</p>' +
          '<div class="dlg-act"><button type="button" class="btn ghost" data-v="no">녹화 취소</button><button type="button" class="btn primary" data-v="stop">녹화 끝내기</button></div>');
        var tEl = d.querySelector('.rec-time');
        function stop() { clearInterval(timer); if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach(function (t) { t.stop(); }); }
        d.addEventListener('click', function (e) {
          var b = e.target.closest('button[data-v]'); if (!b) return;
          cancelled = b.dataset.v === 'no'; stop();
        });
        stream.getVideoTracks()[0].addEventListener('ended', stop);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          d.close(); d.remove();
          if (cancelled || !chunks.length) return res(null);
          res({ blob: new Blob(chunks, { type: baseType(rec.mimeType || type) }), audio: hasAudio });
        };
        timer = setInterval(function () {
          var s = (Date.now() - t0) / 1000;
          tEl.textContent = fmt(s);
          if (s >= RAW_MAX_SEC) { h.toast('10분이 되어 녹화를 끝냈습니다'); stop(); }
        }, 200);
        rec.start(1000);
      });
    }, function (err) {
      if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') h.toast('화면을 녹화할 수 없습니다(' + (err.message || err.name) + ')');
      return null;
    });
  }

  // 녹화 파일은 길이가 비어 있는 경우가 있어(webm) 끝으로 한 번 옮겨 길이를 알아낸다.
  function loadMeta(v) {
    return new Promise(function (res, rej) {
      v.onerror = function () { rej(new Error('녹화한 영상을 읽지 못했습니다')); };
      v.onloadedmetadata = function () {
        if (isFinite(v.duration) && v.duration > 0) return res();
        v.ontimeupdate = function () {
          v.ontimeupdate = null;
          v.currentTime = 0;
          res();
        };
        v.currentTime = 1e7;
      };
    });
  }

  /* ---------- 3. 구간·범위 고르기 ---------- */
  function trim(h, raw) {
    return new Promise(function (res) {
      var url = URL.createObjectURL(raw.blob);
      var d = dialog(h, 'rec-trim',
        '<h2>넣을 부분 고르기</h2>' +
        '<div class="rec-stage"><video class="rec-v" playsinline preload="auto"></video>' +
        '<div class="rec-crop" tabindex="0" aria-label="넣을 화면 범위. 끌어서 옮기고 모서리로 크기를 바꿉니다">' +
        '<span data-k="nw"></span><span data-k="ne"></span><span data-k="sw"></span><span data-k="se"></span></div></div>' +
        '<p class="rec-tip">밝은 네모가 넣을 화면 범위입니다. 끌어서 옮기고, 모서리를 끌어 크기를 바꿉니다.</p>' +
        '<div class="rec-range"><label>시작 <span class="rec-a">0:00.0</span><input type="range" class="rec-s" min="0" step="0.1" value="0"></label>' +
        '<label>끝 <span class="rec-b">0:00.0</span><input type="range" class="rec-e" min="0" step="0.1" value="0"></label></div>' +
        '<p class="rec-info" aria-live="polite"></p><p class="err rec-err"></p>' +
        '<div class="dlg-act"><button type="button" class="btn ghost" data-v="play">구간 미리 보기</button><button type="button" class="btn ghost" data-v="full">화면 전체</button><span class="grow"></span>' +
        '<button type="button" class="btn ghost" data-v="no">취소</button><button type="button" class="btn ghost" data-v="again">다시 녹화</button><button type="button" class="btn primary" data-v="ok">넣기</button></div>');
      var $ = function (s) { return d.querySelector(s); };
      var v = $('.rec-v'), box = $('.rec-crop'), sIn = $('.rec-s'), eIn = $('.rec-e'), info = $('.rec-info'), errEl = $('.rec-err'), okB = $('[data-v="ok"]');
      var crop = { x: 0, y: 0, w: 1, h: 1 };   // 0~1 비율
      var dur = 0, busy = false, stopAt = null;
      v.src = url;
      loadMeta(v).then(function () {
        dur = v.duration;
        sIn.max = eIn.max = dur.toFixed(1);
        eIn.value = dur.toFixed(1);
        update();
      }).catch(function (e) { errEl.textContent = e.message; okB.disabled = true; });

      function times() {
        var a = +sIn.value, b = +eIn.value;
        return { a: Math.min(a, b), b: Math.max(a, b) };
      }
      function outSize() {
        var cw = (v.videoWidth || 16) * crop.w, ch = (v.videoHeight || 9) * crop.h;
        var k = Math.min(1, OUT_W / cw, OUT_H / ch);
        return { w: Math.max(2, Math.round(cw * k / 2) * 2), h: Math.max(2, Math.round(ch * k / 2) * 2) };
      }
      function estimate() {
        var t = times();
        return (t.b - t.a) * (OUT_VBR + (raw.audio ? OUT_ABR : 0)) / 8 * 1.05;
      }
      function update() {
        var t = times(), o = outSize(), est = estimate();
        $('.rec-a').textContent = fmt(+sIn.value); $('.rec-b').textContent = fmt(+eIn.value);
        box.style.left = crop.x * 100 + '%'; box.style.top = crop.y * 100 + '%';
        box.style.width = crop.w * 100 + '%'; box.style.height = crop.h * 100 + '%';
        info.textContent = '넣을 영상: 길이 ' + fmt(t.b - t.a) + ', ' + o.w + '×' + o.h + ', 약 ' + mbs(est) + (raw.audio ? ', 소리 있음' : ', 소리 없음');
        var bad = t.b - t.a < 0.5 ? '구간이 너무 짧습니다' : est > Model.MEDIA_MAX * 0.95 ? mbs(Model.MEDIA_MAX) + '를 넘습니다. 구간을 줄여 주세요' : '';
        errEl.textContent = bad; okB.disabled = !!bad || busy;
      }
      sIn.oninput = function () { v.pause(); v.currentTime = +sIn.value; update(); };
      eIn.oninput = function () { v.pause(); v.currentTime = +eIn.value; update(); };
      v.ontimeupdate = function () { if (stopAt != null && v.currentTime >= stopAt) { v.pause(); stopAt = null; } };

      // 범위 상자 끌기
      var drag = null;
      box.addEventListener('pointerdown', function (e) {
        e.preventDefault(); box.setPointerCapture(e.pointerId);
        drag = { k: e.target.dataset.k || 'move', x: e.clientX, y: e.clientY, c: { x: crop.x, y: crop.y, w: crop.w, h: crop.h } };
      });
      box.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var r = v.getBoundingClientRect(), dx = (e.clientX - drag.x) / r.width, dy = (e.clientY - drag.y) / r.height, c = drag.c, M = 0.08;
        var x0 = c.x, y0 = c.y, x1 = c.x + c.w, y1 = c.y + c.h;
        if (drag.k === 'move') {
          crop.x = Math.min(Math.max(0, c.x + dx), 1 - c.w); crop.y = Math.min(Math.max(0, c.y + dy), 1 - c.h);
          crop.w = c.w; crop.h = c.h;
        } else {
          if (/w/.test(drag.k)) x0 = Math.min(Math.max(0, x0 + dx), x1 - M);
          if (/e/.test(drag.k)) x1 = Math.max(Math.min(1, x1 + dx), x0 + M);
          if (/n/.test(drag.k)) y0 = Math.min(Math.max(0, y0 + dy), y1 - M);
          if (/s/.test(drag.k)) y1 = Math.max(Math.min(1, y1 + dy), y0 + M);
          crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        }
        update();
      });
      box.addEventListener('pointerup', function () { drag = null; });
      box.addEventListener('keydown', function (e) {
        var st = e.shiftKey ? 0.1 : 0.01, k = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
        if (!k) return; e.preventDefault();
        crop.x = Math.min(Math.max(0, crop.x + k[0]), 1 - crop.w); crop.y = Math.min(Math.max(0, crop.y + k[1]), 1 - crop.h); update();
      });

      function finish(val) { v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); d.close(); d.remove(); res(val); }
      d.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-v]'); if (!b || b.disabled) return;
        var c = b.dataset.v, t = times();
        if (busy && c !== 'no') return;
        if (c === 'play') { v.currentTime = t.a; stopAt = t.b; v.play(); }
        else if (c === 'full') { crop = { x: 0, y: 0, w: 1, h: 1 }; update(); }
        else if (c === 'no') { if (busy) { busy.cancel(); return; } finish(null); }
        else if (c === 'again') finish('again');
        else if (c === 'ok') {
          v.pause();
          var sw = v.videoWidth, sh = v.videoHeight, o = outSize();
          var src = { x: Math.round(crop.x * sw), y: Math.round(crop.y * sh), w: Math.round(crop.w * sw), h: Math.round(crop.h * sh) };
          d.classList.add('busy'); okB.textContent = '만드는 중…';
          busy = encode(raw, t.a, t.b, src, o, function (p) { info.textContent = '영상을 만드는 중입니다 ' + Math.round(p * 100) + '%. 이 화면을 그대로 두세요.'; });
          update();
          busy.promise.then(function (blob) {
            busy = false; d.classList.remove('busy'); okB.textContent = '넣기';
            if (!blob) return update();
            if (blob.size > Model.MEDIA_MAX) { update(); errEl.textContent = '만든 영상이 ' + mbs(blob.size) + '입니다. 구간을 줄이거나 범위를 좁혀 주세요'; return; }
            finish(blob);
          }, function (err) {
            busy = false; d.classList.remove('busy'); okB.textContent = '넣기'; update();
            errEl.textContent = err.message || '영상을 만들지 못했습니다';
          });
        }
      });
    });
  }

  /* ---------- 4. 고른 부분만 다시 녹화해 파일로 만들기 ---------- */
  function encode(raw, a, b, src, out, onProg) {
    var cancelled = false, cleanup = function () {}, done = null;
    var p = new Promise(function (res, rej) {
      done = res;
      var url = URL.createObjectURL(raw.blob);
      var v = document.createElement('video');
      v.playsInline = true; v.preload = 'auto'; v.src = url;
      var cv = document.createElement('canvas'); cv.width = out.w; cv.height = out.h;
      var g = cv.getContext('2d');
      var ac = null, stream = cv.captureStream(30), rec = null, chunks = [], raf = 0, type = pickType();
      if (raw.audio && window.AudioContext) {
        ac = new AudioContext();
        var dest = ac.createMediaStreamDestination();
        ac.createMediaElementSource(v).connect(dest);   // 스피커로는 내보내지 않는다
        dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
      } else v.muted = true;
      var cleaned = false;
      cleanup = function () {
        if (cleaned) return; cleaned = true;
        cancelAnimationFrame(raf); v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
        stream.getTracks().forEach(function (t) { t.stop(); }); if (ac) ac.close();
      };
      function draw() { g.drawImage(v, src.x, src.y, src.w, src.h, 0, 0, out.w, out.h); }
      function tick() {
        if (cancelled) return;
        draw();
        onProg(Math.min(1, (v.currentTime - a) / Math.max(0.1, b - a)));
        if (v.currentTime >= b || v.ended) { v.pause(); if (rec.state !== 'inactive') rec.stop(); return; }
        raf = requestAnimationFrame(tick);
      }
      loadMeta(v).then(function () {
        return new Promise(function (ok) { v.onseeked = function () { v.onseeked = null; ok(); }; v.currentTime = a; });
      }).then(function () {
        draw();
        var opt = { videoBitsPerSecond: OUT_VBR, audioBitsPerSecond: OUT_ABR };
        if (type) opt.mimeType = type;
        rec = new MediaRecorder(stream, opt);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          cleanup();
          if (cancelled) return res(null);
          res(new Blob(chunks, { type: baseType(rec.mimeType || type) }));
        };
        rec.start(1000);
        if (ac) ac.resume();
        return v.play().then(function () { raf = requestAnimationFrame(tick); });
      }).catch(function (e) { cleanup(); rej(e instanceof Error ? e : new Error('영상을 만들지 못했습니다')); });
    });
    return { promise: p, cancel: function () { cancelled = true; cleanup(); done(null); } };
  }

  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + p(d.getHours()) + '시 ' + p(d.getMinutes()) + '분';
  }

  function run(h) {
    if (!supported()) { h.toast('이 기기의 브라우저는 화면 녹화를 지원하지 않습니다. 컴퓨터의 크롬·엣지에서 녹화해 주세요'); return Promise.resolve(null); }
    return intro(h).then(function (ok) {
      if (!ok) return null;
      return (function again() {
        return capture(h).then(function (raw) {
          if (!raw) return null;
          return trim(h, raw).then(function (r) {
            if (r === 'again') return again();
            if (!r) return null;
            var t = r.type || 'video/webm';
            return new File([r], '화면 녹화 ' + stamp() + (t === 'video/mp4' ? '.mp4' : '.webm'), { type: t });
          });
        });
      })();
    });
  }

  return { run: run, supported: supported };
})();
