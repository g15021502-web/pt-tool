/* 저장: 기기 안의 IndexedDB에 발표를 저장한다. 쓸 수 없는 브라우저에서는 localStorage로 대신한다. */
var Store = (function () {
  'use strict';
  var DB = 'pt-tool', VER = 1, NAME = 'decks', LS = 'pt-tool-decks';
  var dbp = null, useLS = false;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no idb')); return; }
      var r = indexedDB.open(DB, VER);
      r.onupgradeneeded = function () { r.result.createObjectStore(NAME, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    }).catch(function () { useLS = true; return null; });
    return dbp;
  }

  function lsAll() { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) { return []; } }
  function lsSave(list) { localStorage.setItem(LS, JSON.stringify(list)); }

  function req(mode, fn) {
    return open().then(function (db) {
      if (!db) { var out = fn(null); return out && typeof out === 'object' && 'result' in out ? out.result : out; }
      return new Promise(function (res, rej) {
        var t = db.transaction(NAME, mode), s = t.objectStore(NAME), r = fn(s);
        t.oncomplete = function () { res(r && 'result' in r ? r.result : undefined); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error || new Error('저장 공간이 부족합니다')); };
      });
    });
  }

  function all() {
    return req('readonly', function (s) { return s ? s.getAll() : { result: lsAll() }; });
  }
  function get(id) {
    return req('readonly', function (s) {
      return s ? s.get(id) : { result: lsAll().filter(function (d) { return d.id === id; })[0] };
    });
  }
  function put(deck) {
    return req('readwrite', function (s) {
      if (s) return s.put(deck);
      var l = lsAll().filter(function (d) { return d.id !== deck.id; }); l.push(deck); lsSave(l);
    });
  }
  // 읽고 고쳐 쓰기를 한 번에 해서 그 사이에 다른 저장이 끼어들지 않게 한다.
  // fn(저장된 것 또는 undefined)이 돌려준 것을 쓴다(없으면 안 씀)
  function update(id, fn) {
    return req('readwrite', function (s) {
      var out = { result: null };
      if (!s) {
        var next = fn(lsAll().filter(function (d) { return d.id === id; })[0]);
        if (next) { lsSave(lsAll().filter(function (d) { return d.id !== id; }).concat([next])); out.result = next; }
        return out;
      }
      var got = s.get(id);
      got.onsuccess = function () {
        try {
          var next = fn(got.result);
          if (next) { s.put(next); out.result = next; }
        } catch (e) { s.transaction.abort(); }   // 쓰지 못하면 실패로 알린다(req의 onabort)
      };
      return out;
    });
  }
  function remove(id) {
    return req('readwrite', function (s) {
      if (s) return s.delete(id);
      lsSave(lsAll().filter(function (d) { return d.id !== id; }));
    });
  }

  // 브라우저가 저장 공간을 임의로 비우지 않게 요청
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then(function (p) { if (!p) navigator.storage.persist(); }).catch(function () {});
  }

  return { all: all, get: get, put: put, update: update, remove: remove };
})();
