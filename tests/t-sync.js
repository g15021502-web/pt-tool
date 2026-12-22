/* GitHub 동기화: 저장 위치(저장소·브랜치·폴더)를 바꿔도 이 기기의 발표를 지우지 않는다 */
'use strict';

module.exports = function (t, lib) {
  // 가짜 GitHub. 저장소 이름마다 파일 묶음이 따로 있다. 폴더가 비면 진짜처럼 404
  async function mockGitHub(env) {
    var p = env.page;
    var gh = { repos: { 'a/b': {}, 'a/c': {} }, n: 0, closed: false };
    await p.route('https://api.github.com/**', async function (route) {
      var req = route.request(), u = new URL(req.url());
      var cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS' };
      var json = function (o) { return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(o) }); };
      var missing = function () { return route.fulfill({ status: 404, headers: cors }); };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      var m = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(u.pathname), files = gh.repos[m[1]], rest = m[2] || '';
      if (!files || gh.closed) return missing();   // 토큰이 닿지 않는 저장소는 404
      if (!rest) return json({ private: true, default_branch: 'main', permissions: { push: true } });
      if (rest.indexOf('/branches/') === 0) return json({ name: 'main' });
      var path = decodeURIComponent(rest.slice('/contents/'.length));
      if (req.method() === 'GET') {
        if (files[path]) return route.fulfill({ status: 200, headers: cors, body: files[path].text });
        var list = Object.keys(files).filter(function (k) { return k.indexOf(path + '/') === 0; });
        return list.length ? json(list.map(function (k) { return { type: 'file', name: k.split('/').pop(), path: k, sha: files[k].sha }; })) : missing();
      }
      var body = JSON.parse(req.postData() || '{}');
      if (req.method() === 'PUT') {
        files[path] = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: 'sha' + (++gh.n) };
        return json({ content: { sha: files[path].sha } });
      }
      delete files[path];
      return json({});
    });
    return gh;
  }

  function setCfg(p, repo, folder) {
    return p.evaluate(function (c) { localStorage.setItem('pt-gh', JSON.stringify({ repo: c.repo, token: 't', folder: c.folder, branch: 'main' })); }, { repo: repo, folder: folder });
  }
  function decks(p) { return p.evaluate(async function () { return (await Store.all()).map(function (d) { return { id: d.id, title: d.title, to: d.gh && d.gh.to, path: d.gh && d.gh.path }; }); }); }
  async function reload(p) {
    // 저절로 맞추기는 막고 단추로만 맞춘다
    await p.evaluate(function () { localStorage.setItem('pt-gh-last', String(Date.now())); });
    await p.reload();
    await p.waitForSelector('#sync:not([hidden])');
  }
  async function syncNow(p) {
    await p.click('#sync');
    await p.waitForTimeout(200);
    await p.waitForSelector('#sync:not([disabled])');
    await p.waitForTimeout(200);
  }
  // 발표 하나를 a/b 저장소의 one 폴더에 올려 둔 상태
  async function synced(env, body) {
    var p = env.page, gh = await mockGitHub(env);
    try {
      await p.waitForSelector('#new');
      await p.evaluate(async function () {
        localStorage.setItem('pt-seeded', '1');
        var all = await Store.all();
        for (var i = 0; i < all.length; i++) await Store.remove(all[i].id);
        await Store.put({ version: 2, id: 'deck0001', title: '맞춘 발표', theme: 'light', createdAt: 10, updatedAt: 20, slides: [{ id: 'aaaaaaaa', els: [], notes: '', bg: '', bgImage: '' }] });
      });
      await setCfg(p, 'a/b', 'one');
      await reload(p);
      await syncNow(p);
      lib.eq(Object.keys(gh.repos['a/b']).length, 1);
      await body(p, gh);
    } finally {
      await p.evaluate(function () { ['pt-gh', 'pt-gh-deleted', 'pt-gh-last'].forEach(function (k) { localStorage.removeItem(k); }); });
      await p.unroute('https://api.github.com/**');
      // 빈 폴더와 닿지 않는 저장소의 404는 시험에서 일부러 만든 것
      env.errors.splice(0, env.errors.length, ...env.errors.filter(function (e) { return e.indexOf('404') < 0; }));
    }
  }
  // 17~19판이 남긴 기록처럼 올린 위치를 지운다
  function forgetTarget(p) {
    return p.evaluate(async function () { var d = await Store.get('deck0001'); delete d.gh.to; await Store.put(d); });
  }

  t.test('폴더를 빈 곳으로 바꿔도 발표가 남고 새 폴더에 올라간다', async function (env) {
    await synced(env, async function (p, gh) {
      await setCfg(p, 'a/b', 'two');
      await reload(p); await syncNow(p);
      var list = await decks(p);
      lib.eq(list.length, 1);
      lib.eq(list[0].path.split('/')[0], 'two');
      lib.eq(Object.keys(gh.repos['a/b']).map(function (k) { return k.split('/')[0]; }).sort(), ['one', 'two']);
    });
  });

  t.test('같은 폴더 이름의 다른 저장소로 바꿔도 발표가 남는다', async function (env) {
    await synced(env, async function (p, gh) {
      await setCfg(p, 'a/c', 'one');
      await reload(p); await syncNow(p);
      lib.eq((await decks(p)).length, 1);
      lib.eq(Object.keys(gh.repos['a/c']).length, 1);
    });
  });

  t.test('바꿨던 폴더로 되돌려도 발표는 하나이고, 그 위치에서 지우면 지워진다', async function (env) {
    await synced(env, async function (p, gh) {
      await setCfg(p, 'a/b', 'two');
      await reload(p); await syncNow(p);
      await setCfg(p, 'a/b', 'one');
      await reload(p); await syncNow(p);
      var list = await decks(p);
      lib.eq(list.length, 1);
      lib.eq(list[0].path.split('/')[0], 'one');
      Object.keys(gh.repos['a/b']).forEach(function (k) { if (k.indexOf('one/') === 0) delete gh.repos['a/b'][k]; });
      await syncNow(p);
      lib.eq((await decks(p)).length, 0, '같은 위치에서 다른 기기가 지운 것');
    });
  });

  t.test('같은 위치에서 다른 기기가 지운 발표는 여기서도 지워진다', async function (env) {
    await synced(env, async function (p, gh) {
      gh.repos['a/b'] = {};
      await syncNow(p);
      lib.eq((await decks(p)).length, 0);
    });
  });

  t.test('이전 판의 기록도 같은 위치면 지운 것이 그대로 전해진다', async function (env) {
    await synced(env, async function (p, gh) {
      await forgetTarget(p);
      gh.repos['a/b'] = {};
      await syncNow(p);
      lib.eq((await decks(p)).length, 0);
    });
  });

  t.test('이전 판의 기록은 폴더가 다르면 지우지 않는다', async function (env) {
    await synced(env, async function (p) {
      await forgetTarget(p);
      await setCfg(p, 'a/b', 'two');
      await reload(p); await syncNow(p);
      lib.eq((await decks(p)).length, 1);
    });
  });

  t.test('설정 화면에서 저장소를 바꿔도 이전 판에서 맞춘 발표가 남는다', async function (env) {
    await synced(env, async function (p, gh) {
      await forgetTarget(p);
      await p.click('#more');
      await p.click('text=GitHub 저장 설정 바꾸기');
      await p.fill('#ghf input[name=repo]', 'a/c');
      await p.click('#ghok');
      await p.waitForSelector('#ghf', { state: 'detached' });
      await p.waitForTimeout(1000);
      await p.waitForSelector('#sync:not([disabled])');
      await syncNow(p);
      lib.eq((await decks(p)).length, 1);
      lib.eq(Object.keys(gh.repos['a/c']).length, 1);
    });
  });

  t.test('이전 판에서 연결을 끊은 뒤 다른 저장소를 연결해도 발표가 남는다', async function (env) {
    await synced(env, async function (p, gh) {
      await forgetTarget(p);
      await p.evaluate(function () { localStorage.removeItem('pt-gh'); });
      await p.reload();
      await p.waitForSelector('#more');
      await p.click('#more');
      await p.click('text=GitHub 저장소에 저장하기');
      await p.fill('#ghf input[name=repo]', 'a/c');
      await p.fill('#ghf input[name=folder]', 'one');
      await p.fill('#ghf input[name=token]', 't');
      await p.click('#ghok');
      await p.waitForSelector('#ghf', { state: 'detached' });
      await p.waitForTimeout(1000);
      await p.waitForSelector('#sync:not([disabled])');
      await syncNow(p);
      lib.eq((await decks(p)).length, 1);
      lib.eq(Object.keys(gh.repos['a/c']).length, 1);
    });
  });

  t.test('저장소에 닿지 않게 되면 발표를 지우지 않고 알린다', async function (env) {
    await synced(env, async function (p, gh) {
      gh.closed = true;
      await p.click('#sync');
      await p.waitForSelector('.toast.show:has-text("찾을 수 없습니다")');
      lib.eq((await decks(p)).length, 1);
    });
  });
};
