/* 도형·선·색 도구: 선 모양(실선·점선·짧은 점·긴 점선), 화살표 머리 모양
   도형 그리기는 render.js의 shapeSVG, 도형 고르기·색 고르기 창은 editor.js의 shapeMenu·colorPop에 있다. */
(function () {
  'use strict';

  var HEADS = ['tri', 'open', 'dot'];
  var DASHES = [['false', '실선'], ['true', '점선'], ['dot', '짧은 점'], ['long', '긴 점선']];
  var HEAD_NAMES = { tri: '삼각형', open: '열린 화살표', dot: '둥근 점' };

  // 화살표 머리: 기본(삼각형)이면 저장하지 않아 예전 발표와 같은 모양을 유지한다
  Model.defField('el', 'ah', function (v, o) {
    return o && o.type === 'shape' && (v === 'open' || v === 'dot') ? v : undefined;
  });

  function dashKey(d) { return d === 'dot' || d === 'long' ? d : d ? 'true' : 'false'; }
  function arrowKind(e) { return e.kind === 'line' || e.kind === 'arrowLine' || e.kind === 'elbow' || e.kind === 'elbowArrow'; }

  Editor.use(function (api) {
    api.panel.add(function (list, e) {
      if (!e || e.type !== 'shape' || list.length !== 1) return '';
      var dk = dashKey(e.dash);
      var out = '<div class="pgroup"><h3>선 모양</h3><label class="lbl">모양<select class="input" data-shapes="dash">' +
        DASHES.map(function (d) { return '<option value="' + d[0] + '"' + (dk === d[0] ? ' selected' : '') + '>' + d[1] + '</option>'; }).join('') + '</select></label>';
      if (dk !== 'false' && (e.stroke === 'none' || !e.sw) && !Model.strokeOnly(e.kind)) out += '<p class="hint">윤곽선을 넣으면 보입니다.</p>';
      if (arrowKind(e) && (e.arrowS || e.arrowE)) {
        out += '<label class="lbl">화살표 머리<select class="input" data-shapes="ah">' +
          HEADS.map(function (k) { return '<option value="' + k + '"' + ((e.ah || 'tri') === k ? ' selected' : '') + '>' + HEAD_NAMES[k] + '</option>'; }).join('') + '</select></label>';
      }
      return out + '</div>';
    }, 1);

    api.panel.on('change', function (ev, list) {
      var t = ev.target, k = t.dataset && t.dataset.shapes;
      if (!k) return false;
      var v = t.value, shapes = list.filter(function (x) { return x.type === 'shape'; });
      if (k === 'dash') {
        var d = v === 'dot' || v === 'long' ? v : v === 'true';
        api.setProp(shapes, function (x) { x.dash = d; }, 'shape-dash');
      } else if (k === 'ah') {
        if (HEADS.indexOf(v) < 0) return true;
        api.setProp(shapes, function (x) { if (v === 'tri') delete x.ah; else x.ah = v; }, 'shape-ah');
      }
      return true;
    });
  });
})();
