# 기능 파일 만들기 (확장 지점 안내)

새 기능은 `js/f-*.js` 파일 하나에 만든다. 핵심 파일(`model.js`, `render.js`, `editor.js`, `app.js`)은 되도록 고치지 않는다.
여러 사람이 동시에 일해도 같은 줄을 고치지 않도록, 핵심 파일에는 "붙이는 자리"만 있고 기능은 각자의 파일에서 붙인다.

## 1. 파일 구조와 읽히는 순서

```
index.html        스크립트를 아래 순서로 읽는다
js/model.js       자료 형식, 정리(clean), 확장: Model.defType / defField
js/render.js      슬라이드 그리기, 확장: Render.defType / addCSS / hook
js/store.js       기기 저장(IndexedDB)
js/github.js      GitHub 저장
js/player.js      발표 재생기(PtPlayer)
js/recorder.js    화면 녹화
js/editor.js      편집 화면, 확장: Editor.use
js/f-*.js         기능 파일(아래 목록). 위 파일이 모두 읽힌 뒤에 읽힌다
js/app.js         화면 전환, 목록, 발표 화면, 내보내기. 맨 마지막에 읽히고 route()를 시작한다
sw.js             오프라인 파일 목록(FILES). 새 파일을 만들면 여기에도 넣는다
tests/            자동 시험(서비스 워커 목록에는 넣지 않는다)
```

기능 파일 자리: `f-table`(표), `f-chart`(차트), `f-arrange`(그룹·잠금·선택 창·서식 복사), `f-shapes`(도형 추가·선 모양·색 창), `f-picture`(그림 자르기·보정),
`f-text`(링크·찾기 바꾸기), `f-design`(색 조합·바닥글·배경), `f-slides`(숨기기·여러 슬라이드 보기·확대 축소),
`f-show`(발표 설정·효과 추가), `f-pptx`(PPT 내보내기), `f-pptx-in`(PPT 가져오기), `f-print`(인쇄 옵션), `f-master`(공통 요소), `f-html`(HTML 파일 다시 열기·고치기), `f-html-conv`(HTML 발표를 앱 상자로 바꾸기).
자기 자리가 정해져 있으니 `index.html`과 `sw.js`는 고칠 필요가 없다.

기능 파일은 이렇게 시작한다(다른 파일과 이름이 겹치지 않게 전체를 함수로 감싼다).

```js
/* 표: 설명 한 줄 */
(function () {
  'use strict';
  Model.defType('table', { ... });
  Render.defType('table', { ... });
  Editor.use(function (api) { ... });
})();
```

## 2. 지킬 규칙

- `var`와 `function`만 쓴다(화살표 함수, class, 모듈, 템플릿 문자열 없음). 세미콜론을 쓴다. 한국어 주석은 "왜"만 짧게.
- 외부 라이브러리, 빌드 도구, 네트워크 요청을 더하지 않는다. 오프라인에서 동작해야 한다.
- 저장 형식(버전 2)을 깨지 않는다. 예전 발표가 그대로 열려야 하고, 새 항목은 있어도 되고 없어도 되게 만든다.
- 화면 문구는 쉬운 우리말("넣기", "고르기", "~했습니다"). 이모지를 쓰지 않는다.
- 공개 저장소다. 기관 이름, 사람 이름, 업무 내용을 코드·문서·시험에 넣지 않는다.
- 파일에서 읽은 값은 믿지 않는다. 새 종류의 `clean`에서 숫자 범위, 글자 길이, 허용 목록을 꼭 검사한다. 글은 `Model.sanitize`를 거친다.
- 핵심 파일을 고쳐야 할 때는 한 줄짜리 "붙이는 자리"만 더하고, 그 사실을 문서(이 파일)에 적는다.
- `sw.js`의 `VERSION`, `app.js`의 `APP_VERSION`은 고치지 않는다(합치는 사람이 올린다).
- 확장 함수가 오류를 내도 편집기는 멈추지 않는다(콘솔에 오류가 남는다). 그래도 시험은 콘솔 오류 0건이어야 통과한다.

## 3. 자료 확장 (`model.js`)

### `Model.defType(name, def)` : 새 요소 종류

`name`은 소문자·숫자·`-`(예: `table`). `text`, `shape`, `image`, `media`는 쓸 수 없다.

| 항목 | 설명 |
|---|---|
| `def.clean(e, base)` | 파일에서 읽은 요소 `e`를 정리해 **새 객체**로 돌려준다. `base`는 `id, x, y, w, h, rot`가 이미 정리된 객체. 받아들일 수 없으면 `null`. `type`은 자동으로 붙는다 |
| `def.plain(e)` (선택) | 그 요소의 글(찾기, 슬라이드 제목, 요소 이름용) |
| `def.name` (선택) | 효과 순서 목록 등에 보일 이름 |

`clean`이 돌려준 뒤에 공통 처리(투명도 `op`, `shadow`, `anim`, `exit`, `emph`, `t3d`, `act`, `hide`)가 그대로 적용된다.
등록하지 않은 종류의 요소는 파일을 읽을 때 지워진다.

```js
Model.defType('table', {
  clean: function (e, base) {
    var rows = Array.isArray(e.rows) ? e.rows.slice(0, 50) : [];
    return { rows: rows.map(function (r) { return Array.isArray(r) ? r.slice(0, 20).map(function (c) { return String(c).slice(0, 500); }) : []; }) };
  },
  plain: function (e) { return e.rows.map(function (r) { return r.join(' '); }).join(' '); },
  name: '표'
});
```

### `Model.defField(scope, name, cleanFn)` : 요소·장·발표에 붙는 새 항목

- `scope`: `'el'`(요소), `'slide'`(장), `'deck'`(발표 전체)
- `cleanFn(value, owner)`: `value`는 파일에서 읽은 값, `owner`는 그 값이 든 객체(원본). `undefined`가 아닌 값을 돌려주면 정리된 결과에 남고, `undefined`면 지워진다.
- 같은 이름으로 다시 등록하면 바뀐다.

```js
Model.defField('el', 'lock', function (v) { return v === true ? true : undefined; });
Model.defField('slide', 'hidden', function (v) { return v === true ? true : undefined; });
Model.defField('deck', 'footer', function (v) {
  return v && typeof v === 'object' ? { text: String(v.text || '').slice(0, 100), on: !!v.on } : undefined;
});
```

발표 전체(`deck`) 항목은 다음 길에서 자동으로 함께 다뤄진다. 따로 처리하지 않아도 된다.

- 파일 가져오기, GitHub에서 받아 합치기: `app.js`의 `cleanDeck`이 `Model.cleanDeckFields(src, dst)`를 부른다.
- 백업 내보내기, GitHub 올리기: `plainDeck`이 `Model.deckFields()`에 등록된 이름을 모두 싣는다.
- 실행 취소·다시 실행: 편집기의 `snapshot/restore`가 `Model.copy`로 저장·복원한다.
- 발표 복제, 기기 저장: 발표 객체를 통째로 저장하므로 그대로 남는다.

> `deck.xxx`를 바꾼 뒤에는 `api.push(label)`을 **바꾸기 전에**, `api.changed(true)`를 바꾼 뒤에 부른다(저장 표시와 실행 취소 때문).

### 그 밖의 확장

- `Model.SHAPES`, `TRANS`, `ANIMS`, `EXITS`, `EMPHS`는 배열이다. 다른 파일에서 `push`로 늘리면 정리 검사가 그때그때 읽어 바로 인정한다.
  넘김 효과·나타나기 등을 늘리면 재생기(`player.js`)가 그 이름을 알아야 하므로 4절의 `PtPlayer` 주의를 본다.
- `Model.elText(e)`: 어떤 요소든 그 안의 글을 돌려준다.
- `Model.copy(o)`: 문자열은 그대로 두고 객체·배열만 새로 만드는 복사(실행 취소용).

## 4. 그리기 확장 (`render.js`)

### `Render.defType(name, def)`

`def.html(e, edit, play)`가 요소 안쪽 HTML 문자열을 돌려준다. 빈 문자열이면 그 요소는 그리지 않는다.
바깥 `<div class="el el-<종류>" data-id=… style=…>`(위치·크기·회전·투명도·그림자·효과 속성)는 `Render`가 만든다.

- `edit`: 편집 화면, `play`: 발표 화면·내보낸 HTML. 둘 다 아니면 작은 그림·인쇄.
- 글을 넣을 때는 `Render.esc(글)`로 감싼다. 안쪽 요소는 `position:absolute; inset:0` 같이 바깥 틀을 채우게 한다.

### `Render.addCSS(css)`

슬라이드 그리기용 CSS를 덧붙인다. 내보낸 HTML(`Render.CSS`)과 앱의 `<style id="slide-css">`에 함께 들어간다.
선택자는 `.slide .el-table …`처럼 `.slide` 아래로 쓴다. 외부 파일·글꼴·`url()`을 쓰지 않는다.

### `Render.hook(name, fn)` : 그리기에 끼어들기

`fn`은 필요한 것만 담은 객체(또는 아무것도 없음)를 돌려준다. 문자열은 직접 이스케이프한다.

| name | 호출 | 돌려줄 수 있는 것 |
|---|---|---|
| `'el'` | `fn(e, ctx)` | `{ style, cls, attrs, skip, inner }`: 바깥 div의 style·class·속성에 덧붙임, `skip:true`면 그리지 않음, `inner`(문자열)가 있으면 안쪽 HTML을 바꿈 |
| `'slide'` | `fn(s, ctx)` | `{ before, after, style, cls, attrs }`: 요소들 앞/뒤에 HTML, `.slide`의 style·class·속성에 덧붙임 |

`ctx = { edit, play, deck, index }`. `deck`과 `index`(0부터 시작하는 장 번호)는 호출한 쪽이 넘겨 줄 때만 있다.
편집·목록·발표·발표자 화면·내보내기·인쇄가 모두 넘기지만, 직접 `Render.slideHTML(s, theme)`만 부르면 `undefined`이므로 없을 때도 동작하게 쓴다.
비어 있는 글상자처럼 원래 그려지지 않는 요소에는 `'el'` 끼어들기가 불리지 않는다.

```js
Render.hook('el', function (e, ctx) {
  return e.lock ? { attrs: 'data-lock="1"' } : null;
});
Render.hook('slide', function (s, ctx) {
  if (!ctx.deck || !ctx.deck.footer || !ctx.deck.footer.on) return null;
  return { after: '<div class="ft">' + Render.esc(ctx.deck.footer.text) + '</div>' };
});
```

### `Render.slideHTML(s, theme, opts)`

`opts = { edit, play, label, deck, index }`. 새로 슬라이드를 그리는 곳을 만들면 `deck`과 `index`를 꼭 넘긴다.

### 발표 재생기 `PtPlayer` 주의

`PtPlayer`(`player.js`)는 `PtPlayer.toString()`으로 **내보낸 HTML 안에 글자 그대로** 들어간다. 그래서

- 재생기는 함수 하나 안에서 스스로 완결돼야 한다. 바깥 변수·함수(`Model`, `Render` 등)를 쓰면 내보낸 파일에서 오류가 난다.
- 발표 화면과 내보낸 HTML에서 "움직이는" 기능(누르면 바뀌는 차트 등)은 `Render`가 만든 **정적인 HTML 문자열**과 `data-*` 속성으로만 전달된다. 편집 화면에서 쓰는 코드는 내보낸 파일에 없다.
- 재생기에 새 동작이 필요하면 `player.js`를 고쳐야 하므로 담당과 먼저 의논한다.

## 5. 편집기 확장 (`editor.js`)

### `Editor.use(fn)`

스크립트가 읽힐 때 등록해 두면, 편집 화면이 열릴 때마다 핵심 화면이 만들어진 뒤 첫 `redrawAll()` 전에 `fn(api)`가 불린다.
화면이 열릴 때마다 새 `api`가 만들어지므로 등록한 것은 화면을 떠나면 사라진다(`teardown` 훅에서 직접 단 이벤트만 직접 뗀다).
`fn`이 오류를 내면 콘솔에만 남고 다음 `fn`이 이어서 불린다.

### `api`가 내놓는 것

이름은 `editor.js` 안의 함수 이름과 같다. 자료는 함수로 읽는다(값이 바뀌므로).

| 분류 | 이름 |
|---|---|
| 자료 | `deck`, `h`(화면 공용 도구: `toast`, `menu`, `ask`, `Store`, `GH`, `loadImage`, `goPresent`…), `cur()`, `setCur(i)`, `slide()`, `els()`, `byId(id)`, `sel()`, `setSel(ids)`, `selEls()`, `editingId()`, `maxStep()`, `elName(e)` |
| 화면 요소 | `canvas`, `panel`, `rb`(도구 줄 전체), `thumbs`, `node(id)`, `$`, `$$`, `esc` |
| 저장·되돌리기 | `push(label)`(바꾸기 **전에**), `changed(noThumb)`(바꾼 **뒤에**), `undo`, `redo` |
| 다시 그리기 | `redrawEl(e)`, `redrawAll`, `drawCanvas`, `drawPanel`, `drawOverlay`, `drawThumbs`, `drawThumb(i)`, `syncToolbar` |
| 요소 다루기 | `insert(e, edit)`, `setProp(list, fn, label)`, `delSel`, `copySel`, `pasteClip`, `duplicate`, `arrange(how)`, `align(how)`, `distribute(axis)`, `bbox(list)`, `placeFree(e)`, `fitHeight(e)` |
| 글 | `beginEdit(id)`, `endEdit`, `textCmd(c, val)`, `isLine(e)`, `hasText(e)` |
| 슬라이드 | `addSlide(layoutId)`, `dupSlide`, `delSlide`, `moveSlide(d)` |
| 그림 | `pickImage(target)`, `addImageFile(file, target)` |
| 좌표·끌기 | `G()`(`{ s, ox, oy }`: 슬라이드→화면 배율·이동), `toSlide(clientX, clientY)`, `rotPt`, `round`, `track(onMove, onUp)`, `snap` |
| 팝업·색 | `pop(anchor, html, onClick, cls)`, `closePop`, `colorPop(anchor, { none: '문구' }, onPick)`, `themeColor(key)` |
| 서식 칸 부품 | `ui.sw(id, color, label)`, `ui.numIn(id, label, value, step, unit)`, `ui.chk(id, label, on)`, `ui.seg(id, [[값, 이름]…], 지금값)` |
| 아이콘 | `icon(name)`(모르는 이름이면 빈 그림), `addIcon(name, svg안쪽경로)`(20×20, 선만, `currentColor`) |

`setProp(list, fn, label)`은 `push` → 각 요소에 `fn` → 다시 그리기 → `changed`까지 한 번에 한다. 값만 바꾸는 일은 이것을 쓰면 된다.
같은 `label`로 1초 안에 거듭 부르면 실행 취소 한 번으로 묶인다.

### 새 요소 종류도 기존 요소와 똑같이 다뤄진다

고르기, 끌어 옮기기, 모서리 크기 바꾸기, 돌리기, 복사·붙여넣기, 복제, 삭제, 순서 바꾸기, 정렬, 효과(나타나기 등), 실행 취소가
요소 종류와 상관없이 `x, y, w, h, rot`로 동작한다. 새 종류가 이 값 말고 다른 크기 개념을 쓰면(예: 표 칸 크기) `clean`과 서식 칸에서 직접 맞춘다.
글 고치기(`beginEdit`)는 `text`와 `shape`만 된다. 새 종류의 안쪽 글은 `dblclick` 훅으로 직접 처리한다.

### 도구 줄: `api.ribbon.add(tab, html, handlers, sync)`

- `tab`: `'home' | 'insert' | 'design' | 'show' | 'view'`
- `html`: `<div class="rg">…</div>` 한 묶음(또는 여러 묶음). 단추는 `<button class="tb wide" data-c="명령이름">` + `api.icon(…)` + `<span>글</span>`.
- `handlers`: `{ 명령이름: function (button) {} }`. 명령 이름은 **기능 이름을 앞에 붙여**(`table-insert`) 다른 파일과 겹치지 않게 한다.
  핵심 명령 이름과 같으면 확장이 먼저 불린다.
- `sync`(선택): `syncToolbar`가 불릴 때마다(그리고 등록 직후 한 번) 불려 단추의 `disabled`, `aria-pressed`를 맞춘다.
  **확장이 더한 묶음에는 핵심의 "글을 고르지 않으면 단추를 끈다" 규칙이 적용되지 않는다.** 단추 상태는 자기 `sync`가 관리한다.
- `api.ribbon.show(tab)`: 그 탭을 보여 준다.
- 홈 탭 말고는 단추 글이 항상 보인다. 홈 탭은 좁은 화면에서 글이 줄어든다.

```js
api.ribbon.add('insert',
  '<div class="rg"><button class="tb wide" data-c="table-insert" aria-haspopup="menu">' + api.icon('table') + '<span>표</span></button></div>',
  { 'table-insert': function (b) { api.h.menu(b, [{ label: '3 × 3', run: function () { insertTable(3, 3); } }]); } },
  function () { /* 필요하면 단추 상태 맞추기 */ });
```

탭 구조: `#rb` 안에 `.rtabs`(`role=tablist`)와 탭마다 `.ribbon[role=tabpanel][data-panel=…]`가 있다. 고른 탭 하나만 보인다.
도구 줄 단추 위에서는 `pointerdown`을 막아 글 선택을 잃지 않게 해 두었으므로, 단추 안에서 입력 칸이 필요하면 팝업(`api.pop`)이나 `h.ask`를 쓴다.

### 오른쪽 서식 칸

- `api.panel.add(fn, order)`: `fn(list, e)`는 고른 요소 목록(없으면 `[]`)과 첫 요소를 받아 `<div class="pgroup"><h3>제목</h3>…</div>` 문자열(없으면 `''`)을 돌려준다.
  `order`가 작을수록 위. `order < 0`이면 핵심 묶음들 위, 그 밖(기본 0)은 핵심의 종류별 묶음 뒤·`효과`(나타나기 등) 묶음 앞.
  아무것도 안 골랐을 때는 슬라이드 묶음들 뒤에 붙는다.
- `api.panel.on(type, fn)`: `type`은 `'click' | 'change' | 'input'`. `fn(ev, list)`가 `true`를 돌려주면 핵심 처리를 건너뛴다.
  서식 칸이 다시 그려질 때마다 요소가 새로 만들어지므로 **이벤트는 서식 칸 전체에서 이 함수로 받는다**(칸마다 직접 달지 않는다).
  자기 입력 칸에는 `data-<기능이름>="…"` 속성을 달아 구별한다.
- `api.panel`은 서식 칸 요소(`aside#panel`)이면서 `add`, `on` 메서드를 가진다.

```js
api.panel.add(function (list, e) {
  if (!e || e.type !== 'table') return '';
  return '<div class="pgroup"><h3>표</h3>' + api.ui.numIn('table-cols', '열', e.rows[0].length) + '</div>';
}, 5);
api.panel.on('change', function (ev, list) {
  var t = ev.target; if (t.dataset.n !== 'table-cols') return false;
  api.setProp(list, function (x) { /* 열 수 바꾸기 */ }, 'table-cols');
  return true;
});
```

`ui.numIn`의 `data-n` 이름을 새로 쓰면 핵심 처리기가 `x[이름] = 값`으로 바꾸려 하므로, 반드시 `panel.on('change')`에서 `true`를 돌려 막는다.

### 오른쪽 누름 메뉴, 단축키, 내보내기 메뉴

- `api.ctx.add(fn)`: `fn(selList, ev)` → `h.menu` 형식 항목 배열(`[{ label, run, danger }]`, `'-'`은 구분선). 없으면 `[]`. 핵심 항목 뒤에 구분선과 함께 붙는다.
- `api.keys.add(fn)`: `fn(e, state)`가 `true`를 돌려주면 처리된 것으로 보고 핵심 단축키를 건너뛴다. `state = { editing, busy }`
  (`editing`: 글 고치는 중, `busy`: 입력 칸 안). 대화상자가 열려 있을 때는 불리지 않는다.
  핵심의 "글 고치는 중이면 기본 동작" 검사보다 **먼저** 불리므로, 글 고치는 중에도 반응할지 입력 칸 안에서도 반응할지는 `state`를 보고 스스로 정한다.
  처리했으면 `e.preventDefault()`도 직접 부른다.
- `api.exportMenu.add(fn)`: `fn()` → 항목 배열. 「내보내기」 메뉴의 핵심 항목 뒤에 구분선과 함께 붙는다.

### 훅: `api.hook(name, fn)`

| name | 호출 | 설명 |
|---|---|---|
| `'sel'` | `fn(ids)` → ids | 선택 목록이 정해질 때마다(`setSel`, 범위 끌기, 누름 선택) 최종 목록을 바꿀 수 있다(그룹 선택). 배열이 아니면 무시. 붙여넣기·새로 넣기 뒤의 선택은 거치지 않는다 |
| `'overlay'` | `fn(g)` → HTML | 선택 표시 층(`#ov`)에 덧붙일 HTML. `g = api.G()`. 이 층은 `pointer-events:none`이다 |
| `'pointerdown'` | `fn(ev)` → true면 기본 누름 처리(선택·이동) 안 함 | 캔버스에서 가장 먼저 불린다. 오른쪽 누름도 오므로 `ev.button`을 본다 |
| `'dblclick'` | `fn(e, ev)` → true면 기본 두 번 누름 처리 안 함 | `e`는 두 번 누른 요소 |
| `'draw'` | `fn()` | `drawCanvas()`가 끝날 때마다(장을 옮기거나 다시 그릴 때) |
| `'teardown'` | `fn()` | 편집 화면을 떠날 때. `document`·`window`에 직접 단 이벤트는 여기서 뗀다 |

`canMove`, `canEdit` 같은 훅은 없다. 필요하면 만드는 사람이 `editor.js`에 한 줄 붙이고 이 문서에 적는다.

### 기능 묶음이 더한 갈고리

| 갈고리 | 설명 | 만든 묶음(자세한 것) |
|---|---|---|
| `api.arrangeMenu.add(fn)` | `fn(selList)` → `h.menu` 형식 항목 배열. 「정렬」 메뉴의 핵심 항목 뒤에 구분선과 함께 붙는다 | 개체 다루기(`docs/f-arrange.md`) |
| `api.textHost = { cmd(c, val), state() }` | 홈 탭 글 서식 단추를 다른 요소(표 칸)가 받는 통로. `cmd`가 `true`를 돌려주면 핵심 `textCmd`는 건너뛴다. `state()`는 `{ editing, pt, bold, italic, underline, strikeThrough, color }` 또는 `null`. **하나뿐이므로 덮어쓰지 않는다** | 표(`docs/f-table.md`) |
| `api.panel.themeBox(fn)` | 서식 칸 「발표 전체 색」 묶음 안쪽을 `fn()`이 돌려주는 HTML로 바꾼다 | 디자인(`docs/f-design.md`) |
| `colorPop(anchor, { none, sw }, onPick)` | `sw: function (두께)`를 주면 색 창 아래에 두께 고르기(없음·2·4·8)가 나온다 | 도형·선·색(`docs/f-shapes.md`) |
| 요소 공통 항목 `lock` | 핵심의 끌기·손잡이·지우기·정렬·방향키가 잠긴 요소를 건너뛴다 | 개체 다루기 |
| `PtPlayer` 옵션 `hidden`·`auto`·`autoEach`·`loop`, 메서드 `pos()`·`setAuto()`·`hasAuto()` | 숨긴 장 건너뛰기, 자동 넘김, 반복. 옵션을 안 넘기면 예전과 같다 | 발표·효과(`docs/f-show.md`) |

각 묶음의 자료 형식(항목 이름·값 범위·예시)은 `docs/f-*.md`에 있다.

## 6. 처음부터 끝까지: 새 요소 종류 "메모 상자"

```js
/* 메모 상자: 예제 */
(function () {
  'use strict';

  // 1. 자료: 파일에서 읽을 때 정리
  Model.defType('memo', {
    clean: function (e, base) { return { txt: String(e.txt || '').slice(0, 300) }; },
    plain: function (e) { return e.txt; },
    name: '메모 상자'
  });

  // 2. 그리기
  Render.defType('memo', {
    html: function (e, edit, play) {
      return '<div class="memo-in">' + Render.esc(e.txt || (edit ? '메모' : '')) + '</div>';
    }
  });
  Render.addCSS('.slide .memo-in{position:absolute;inset:0;padding:24px;background:var(--soft);border-left:8px solid var(--accent);font-size:36px;overflow:hidden}');

  // 3. 편집 화면: 삽입 단추와 서식 칸
  Editor.use(function (api) {
    api.ribbon.add('insert',
      '<div class="rg"><button class="tb wide" data-c="memo-add">' + api.icon('text') + '<span>메모 상자</span></button></div>',
      { 'memo-add': function () {
          api.insert({ id: Model.uid(), type: 'memo', x: 560, y: 400, w: 800, h: 240, rot: 0, txt: '' });
        } });

    api.panel.add(function (list, e) {
      if (!e || e.type !== 'memo') return '';
      return '<div class="pgroup"><h3>메모 상자</h3><label class="lbl">내용' +
        '<textarea class="input" rows="4" data-memo="txt">' + api.esc(e.txt) + '</textarea></label></div>';
    }, 5);
    api.panel.on('change', function (ev, list) {
      if (ev.target.dataset.memo !== 'txt') return false;
      var v = ev.target.value;
      api.setProp(list, function (x) { x.txt = v; }, 'memo-txt');
      return true;
    });
  });
})();
```

이것만으로 넣기, 고르기, 끌기, 크기, 복사, 삭제, 순서, 실행 취소, 저장, GitHub·백업, 내보낸 HTML·인쇄가 모두 동작한다.
`Model.defType` 이름과 `Render.defType` 이름, 요소의 `type` 값은 같아야 한다.

## 7. 편집 화면용 CSS

슬라이드 안에 그려지는 것은 `Render.addCSS`. **편집 화면의 도구 줄·서식 칸·팝업**용 CSS는 `css/app.css` **맨 끝**에 자기 구역을 만들어 덧붙인다.

```css
/* ---------- 표 (f-table) ---------- */
.tbl-picker { ... }
```

- 구역 주석으로 시작해 다른 구역과 섞이지 않게 한다. 기존 규칙은 고치지 않는다.
- 색·테두리는 `var(--primary)`, `var(--line)`, `var(--ink)` 같은 기존 변수를 쓴다. 이모지, 장식 그라데이션을 쓰지 않는다.
- 누르는 대상은 44px 이상, 포커스 테두리가 보이게 한다. 좁은 화면(`max-width: 860px`)에서도 깨지지 않게 한다.
- 구역을 맨 끝에 두는 이유: 여러 사람이 같은 파일 끝에 덧붙여도 서로 다른 줄이라 합치기가 쉽다.

## 8. 시험

시험은 Playwright(`require('playwright')`, 미리 설치되어 있어야 함)로 실제 브라우저를 열어 돌린다. 새로 설치하지 않는다.

```
node tests/run.js          # tests/t-*.js 전부
node tests/run.js core     # tests/t-core.js 하나만
```

통과·실패 수가 찍히고, 실패가 하나라도 있으면 종료 코드가 1이다. 실패하면 그때 화면을 임시 폴더(또는 `PT_TEST_OUT` 폴더)에 `fail-*.png`로 남긴다.

### 시험 파일 쓰기

`tests/t-<이름>.js`를 만든다. 시험마다 처음 화면(목록)에서 시작하고, 콘솔 오류가 하나라도 나오면 그 시험은 실패한다.

```js
'use strict';
module.exports = function (t, lib) {
  t.test('표 넣기', async function (env) {
    var p = env.page;                       // Playwright 쪽
    await lib.newDeck(p, '표 시험');         // 목록 → 새 발표 → 편집 화면
    await p.click('#rtab-insert');
    await p.click('#rpanel-insert [data-c=table-insert]');
    lib.assert(await p.locator('#canvas .el-table').count() === 1, '표가 보여야 함');
  });
};
```

`lib` 도우미: `launch`(runner가 부름), `newDeck(page, 제목)`, `storedDeck(page)`(저장된 발표 읽기. 저장은 0.5초 뒤에 되므로 `waitForTimeout(900)` 뒤에 읽는다),
`assert(조건, 메시지)`, `eq(받은 값, 기대한 값, 메시지)`(JSON으로 비교).
`env`: `page`, `context`, `errors`(모은 콘솔·페이지 오류), `goto(hash)`, `server.url`.

- 화면 안쪽 기능은 `window.__api` 같은 것을 시험에서 만들지 말고, `page.evaluate` 안에서 `Editor.use(function (api) { window.__api = api; })`를 **편집 화면을 열기 전에** 등록해 얻는다.
- 서비스 워커는 시험에서 막아 둔다(`serviceWorkers: 'block'`).
- 일부러 오류를 내는 시험은 끝에 `env.errors.length = 0`으로 비운다.
- 기능 파일이 아직 없는 환경을 시험하려고 `page.route('**/js/f-table.js', …)`로 가짜 기능 파일을 끼워 넣는 방법이 `tests/t-ext.js`에 있다.
- 기능 파일마다 자기 시험 파일(`t-table.js` 등)을 만든다. 다른 사람의 시험 파일은 고치지 않는다.

### 시험할 때 확인할 것

새 요소 종류는 최소한 다음을 시험한다: 넣기, 고르기, 서식 칸 값 바꾸기, 복제(Ctrl+D), 실행 취소·다시 실행,
저장 뒤 새로 고침해도 남는지, `Model.cleanEl`에 이상한 값을 넣어도 안전한지(길이·범위), 콘솔 오류 0건.
