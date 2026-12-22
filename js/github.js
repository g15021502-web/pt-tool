/* GitHub 저장소에 발표 파일을 올리고 받는 부분.
   설정(저장소, 브랜치, 폴더, 토큰)은 이 기기의 브라우저 안(localStorage)에만 둔다. 다른 곳으로 보내지 않는다. */
var GH = (function () {
  'use strict';
  var KEY = 'pt-gh', DEL = 'pt-gh-deleted', API = 'https://api.github.com';

  function cfg() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function setCfg(c) { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); }
  function ready() { var c = cfg(); return !!(c && c.repo && c.token); }
  function folder() { return ((cfg() || {}).folder || '발표자료').replace(/^\/+|\/+$/g, ''); }
  function branch() { return (cfg() || {}).branch || 'main'; }
  // 지금 설정이 가리키는 저장 위치. 올린 기록에 함께 적어, 위치를 바꾼 것과 다른 기기에서 지운 것을 가린다
  function target() { return String((cfg() || {}).repo || '').toLowerCase() + '@' + branch() + ':' + folder(); }
  function enc(p) { return p.split('/').map(encodeURIComponent).join('/'); }

  function err(status) {
    var m = status === 401 ? '토큰이 맞지 않거나 기간이 끝났습니다. 설정에서 새 토큰을 넣어 주세요.'
      : status === 403 ? '토큰에 이 저장소 쓰기 권한이 없습니다. 토큰 권한(Contents: Read and write)을 확인해 주세요.'
      : status === 404 ? '저장소나 브랜치를 찾을 수 없습니다. 저장소 이름과 토큰의 저장소 범위를 확인해 주세요.'
      : status === 409 || status === 422 ? '다른 기기에서 먼저 고친 내용이 있습니다. 동기화를 다시 해 주세요.'
      : 'GitHub에 연결하지 못했습니다(' + status + ').';
    var e = new Error(m); e.status = status; return e;
  }

  function api(path, opt, c) {
    c = c || cfg(); opt = opt || {};
    var h = {
      Authorization: 'Bearer ' + c.token,
      Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opt.body) h['Content-Type'] = 'application/json';
    return fetch(API + '/repos/' + c.repo + path, {
      method: opt.method || 'GET', headers: h, cache: 'no-store',
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).catch(function () {
      throw new Error('인터넷에 연결되어 있지 않거나 GitHub에 닿지 않습니다.');
    }).then(function (r) {
      if (r.status === 404 && opt.allow404) return null;
      if (!r.ok) throw err(r.status);
      if (r.status === 204) return null;
      return opt.raw ? r.text() : r.json();
    });
  }

  // UTF-8 글을 base64로 (한글·큰 그림 데이터도 안전하게)
  function b64(str) {
    var bytes = new TextEncoder().encode(str), bin = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }

  // 연결 확인: 저장소가 열리고 쓰기 권한이 있는지, 브랜치가 무엇인지
  function test(c) {
    return api('', {}, c).then(function (r) {
      if (r.permissions && r.permissions.push === false) throw err(403);
      var b = c.branch || r.default_branch || 'main';
      return api('/branches/' + encodeURIComponent(b), {}, c).then(function () {
        return { branch: b, isPrivate: !!r.private };
      });
    });
  }

  function list() {
    return api('/contents/' + enc(folder()) + '?ref=' + encodeURIComponent(branch()), { allow404: true })
      .then(function (r) {
        if (r !== null) return r;
        // 404는 폴더가 비어 있을 때도, 토큰이 저장소에 닿지 않을 때도 난다. 뒤의 경우는 오류로 알려 '비어 있음'으로 보지 않게 한다
        return api('/branches/' + encodeURIComponent(branch())).then(function () { return []; });
      }).then(function (r) {
        return (Array.isArray(r) ? r : []).filter(function (f) { return f.type === 'file' && /\.json$/i.test(f.name); });
      });
  }
  function read(path) {
    return api('/contents/' + enc(path) + '?ref=' + encodeURIComponent(branch()), { raw: true }).then(JSON.parse);
  }
  function write(path, text, sha, message) {
    return api('/contents/' + enc(path), { method: 'PUT', body: { message: message, content: b64(text), branch: branch(), sha: sha || undefined } })
      .then(function (r) { return r.content.sha; });
  }
  function remove(path, sha, message) {
    return api('/contents/' + enc(path), { method: 'DELETE', body: { message: message, sha: sha, branch: branch() } });
  }

  // 이 기기에서 지운 발표 목록(다음 동기화 때 저장소에서도 지운다)
  function deleted() { try { return JSON.parse(localStorage.getItem(DEL) || '[]'); } catch (e) { return []; } }
  function markDeleted(id, on) {
    var l = deleted().filter(function (x) { return x !== id; });
    if (on) l.push(id);
    localStorage.setItem(DEL, JSON.stringify(l));
  }

  return { cfg: cfg, setCfg: setCfg, ready: ready, folder: folder, target: target, test: test, list: list, read: read, write: write, remove: remove, deleted: deleted, markDeleted: markDeleted };
})();
