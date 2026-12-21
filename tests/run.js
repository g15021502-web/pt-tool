/* 자동 시험 실행: node tests/run.js [이름]
   tests/t-*.js 를 차례로 돌린다. 이름을 주면 그 파일만(예: node tests/run.js core). 실패가 있으면 종료 코드 1. */
'use strict';
var fs = require('fs');
var path = require('path');
var lib = require('./lib');

var want = process.argv[2];
var files = fs.readdirSync(__dirname).filter(function (f) { return /^t-.*\.js$/.test(f); }).sort();
if (want) files = files.filter(function (f) { return f === 't-' + want + '.js' || f === want || f === want + '.js'; });
if (!files.length) { console.error('시험 파일이 없습니다: ' + (want || '')); process.exit(1); }

(async function () {
  var pass = 0, fail = 0;
  for (var fi = 0; fi < files.length; fi++) {
    var tests = [];
    require(path.join(__dirname, files[fi]))({ test: function (name, fn) { tests.push({ name: name, fn: fn }); } }, lib);
    var env = await lib.launch();
    console.log('\n[' + files[fi] + ']');
    try {
      for (var i = 0; i < tests.length; i++) {
        var before = env.errors.length;
        try {
          await env.goto('');   // 시험마다 처음 화면에서 시작(저장된 발표는 남아 있음)
          await tests[i].fn(env);
          if (env.errors.length > before) throw new Error('콘솔 오류: ' + env.errors.slice(before).join(' | '));
          pass++; console.log('  통과  ' + tests[i].name);
        } catch (e) {
          fail++; console.log('  실패  ' + tests[i].name + '\n        ' + (e && e.message || e).toString().split('\n').slice(0, 4).join('\n        '));
          try { await env.page.screenshot({ path: path.join(process.env.PT_TEST_OUT || require('os').tmpdir(), 'fail-' + files[fi] + '-' + i + '.png') }); } catch (x) {}
        }
      }
    } finally { await env.close(); }
  }
  console.log('\n통과 ' + pass + ', 실패 ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
