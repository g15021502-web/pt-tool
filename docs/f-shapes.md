# 도형·선·색 도구 (f-shapes)

파일: `js/f-shapes.js`(선 모양·화살표 머리 서식 칸, `ah` 항목 등록), `js/render.js`(`shapeSVG`·`dashAttr`), `js/model.js`(도형 목록·정리), `js/editor.js`(`shapeMenu`·`colorPop`), 시험 `tests/t-shapes.js`.

## 넣은 기능

1. 도형 15종 추가: `pill`(알약), `pentagon`(오각형), `octagon`(팔각형), `plus`(더하기), `parallelogram`(평행사변형), `trapezoid`(사다리꼴), `arrowU`·`arrowD`·`arrowLR`(위·아래·양쪽 화살표), `ring`(고리), `cylinder`(원통), `bracketL`·`bracketR`(대괄호), `elbow`·`elbowArrow`(꺾인 선, 꺾인 화살표 선).
2. 도형 고르기 창을 「기본 도형 / 화살표 / 선·괄호」 세 구역으로 나눔. 방향키(좌우 1칸, 위아래 7칸)로 옮기고 Enter로 넣는다.
3. 선 모양: 실선·점선·짧은 점·긴 점선.
4. 화살표 머리 모양: 삼각형(기본)·열린 화살표·둥근 점. 선·화살표 선·꺾인 선에 적용.
5. 꺾인 선: 상자의 왼쪽 위에서 오른쪽 아래로 가로-세로-가로.
6. 색 고르기 창: 최근 쓴 색 8개, 색 번호 입력(Enter), 화면에서 색 뽑기(`window.EyeDropper`가 있을 때만), 기존 테마 색·표준 색·직접 고르기 유지.
7. 윤곽선 두께 빠른 고르기: 「홈」 탭 윤곽선 단추의 창 아래 「두께」(없음·2·4·8).

## 자료 형식 (도형 요소 `type: "shape"`)

| 항목 | 값 | 기본 | 설명 |
|---|---|---|---|
| `kind` | `Model.SHAPES`의 id. 모르는 값은 `rect` | `rect` | 위 15종과 기존 14종 |
| `dash` | `false` / `true` / `'dot'` / `'long'`. 그 밖의 값은 참·거짓으로 바뀜 | `false` | `true`는 예전 점선 그대로(선 굵기의 3배 그리고 2배 쉼). `'dot'`은 둥근 점(길이 0.1, 쉼 2배, 둥근 끝). `'long'`은 6배 그리고 3배 쉼 |
| `ah` | `'open'` / `'dot'`. 없으면 삼각형 | 없음 | 도형(`type: "shape"`)에만. `'tri'`와 모르는 값은 저장하지 않고 지움(예전 발표 자료가 달라지지 않게) |
| `arrowS`·`arrowE` | 참·거짓 | `elbowArrow`와 `arrowLine`의 `arrowE`만 참 | 시작·끝 화살표 |

예시:
```json
{ "type": "shape", "kind": "elbowArrow", "x": 710, "y": 420, "w": 500, "h": 240, "rot": 0,
  "fill": "none", "stroke": "theme:ink", "sw": 6, "dash": "long", "ah": "open", "arrowS": false, "arrowE": true }
```

- 선으로만 그리는 도형(`Model.strokeOnly(kind)`): `line`, `arrowLine`, `elbow`, `elbowArrow`, `bracketL`, `bracketR`. 새로 넣으면 채우기 `none`, 선 `theme:ink`, 두께 6이 기본이다. 대괄호는 채우기 값과 상관없이 채우기 없이 그린다.
- 꺾인 선(`elbow`, `elbowArrow`)에는 도형 안 글이 없다(`hasText`가 거짓). 상자 모서리 8개를 모두 끌 수 있다.
- 꺾인 선 경로: `M 시작x 위 H 가운데x V 아래 H 끝x`(위·아래는 선 굵기의 절반만큼 안쪽). 시작·끝 화살표가 있으면 머리 길이만큼 선을 줄인다.
- 최근 쓴 색: `localStorage`의 `pt-recent-colors`에 `["#rrggbb", …]`(최대 8개, 새 것이 앞). 테마 색·`none`·두께 고르기는 기억하지 않는다. 발표 자료에는 들어가지 않는다.

## 단축키

도형 고르기 창: 방향키(칸 옮기기), Enter(넣기), Esc(닫기). 색 번호 칸: Enter(적용). 새 단축키는 없다.

## 핵심 파일에서 고친 곳

- `js/model.js`: `SHAPES`에 15종 추가, `STROKE_ONLY`·`strokeOnly()`(`Model.strokeOnly`로 내보냄), `shapeEl`의 선 판정과 `elbowArrow`의 끝 화살표, `cleanEl`의 `dash` 값 범위.
- `js/render.js`: `shapeSVG`에 새 도형·꺾인 선·화살표 머리, `dashAttr` 함수, `elHTML`의 글 없는 도형 판정에 꺾인 선 추가.
- `js/editor.js`: `hasText`(꺾인 선 제외), `addShape`(꺾인 선·대괄호의 처음 크기), `colorPop`(최근 색·색 번호·색 뽑기·두께), `shapeMenu`(구역·방향키), 윤곽선 단추의 두께, 도형 서식 칸(점선 체크 삭제, 선·괄호는 채우기 칸 없음, 꺾인 선에도 시작·끝 화살표). 점선 고르기는 `f-shapes.js`의 「선 모양」 묶음으로 옮겼다.
- `css/app.css` 맨 끝에 구역 하나.

## 더한 갈고리

없음(`Editor.use`의 `panel.add`·`panel.on`만 썼다). `colorPop(anchor, opts, onPick)`의 `opts`에 `sw: function (두께)`를 주면 색 창 아래에 두께 고르기가 붙는다.

## 알려진 한계

- 좌우·상하 뒤집기(`flipH`·`flipV`)는 이 묶음이 읽지 않는다. 꺾인 선과 화살표를 요소 전체 뒤집기로 처리하면 모양이 따라 뒤집힌다(뒤집기를 만든 묶음이 요소 바깥에서 처리하는 경우). 요소 안에서 처리하려면 `shapeSVG`에 `e.flipH`·`e.flipV`를 읽는 줄을 더해야 한다.
- 꺾인 선은 가운데에서 꺾이고, 꺾이는 자리를 끌어 옮기는 손잡이는 없다.
- 짧은 점(`'dot'`)의 점 크기는 선 굵기와 같다(굵기 1이면 아주 작다).
- 화면에서 색 뽑기는 `EyeDropper`를 지원하는 브라우저에서만 보인다(시험에서는 지원 여부와 상관없이 단추 없이 통과).
- 내보낸 PPT 변환(`f-pptx`)은 새 도형·선 모양·머리를 아직 다루지 않는다.
