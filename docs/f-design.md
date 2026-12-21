# 디자인 묶음 (js/f-design.js)

PowerPoint의 「디자인」 탭(색 조합·색 바꾸기·배경)과 「삽입 > 머리글/바닥글」에 해당한다.

## 넣은 기능

1. **색 조합 8종.** 기존 3종(`light` 밝게, `dark` 어둡게, `paper` 종이)에 5종(`public` 공공 기본, `navy` 짙은 남색, `gov` 정책 보고, `data` 데이터, `calm` 차분한 업무)을 `Render.THEMES`와 CSS 변수로 더했다. `app.js`의 `cleanDeck`은 `Render.THEMES`를 보므로 새 id가 그대로 통과한다.
2. **색 조합 고르기 창.** 「디자인」 탭의 「발표 전체 색」 단추(명령 이름 `themeMenu`를 확장이 덮어씀)와 오른쪽 서식 칸의 「발표 전체 색」 묶음이 작은 미리 보기가 붙은 고르기 창(`api.pop`)을 연다.
3. **색 바꾸기.** 「디자인」 탭 「색 바꾸기」 단추와 서식 칸 「색 바꾸기」. 7가지 색을 각각 바꾸는 대화상자(미리 보기, 글자·바탕 대비 안내, 「테마 색으로 되돌리기」). 바꾼 키만 `deck.colors`에 저장하고 `Render.hook('slide')`가 `.slide`의 style로 CSS 변수를 덮어쓴다. 서식 칸에는 「테마 색으로 되돌리기」도 있다.
4. **배경 모든 장에 적용.** 「디자인」 탭 「배경 모든 장에」, 서식 칸(아무것도 안 골랐을 때) 「배경을 모든 장에 적용」. 지금 장의 `bg`·`bgImage`를 모든 장에 복사한다. 실행 취소 한 번으로 되돌아간다.
5. **바닥글.** 「디자인」·「삽입」 탭 「바닥글」 대화상자(쪽 번호, 날짜 글, 바닥글 글, 첫 장 제외, 오늘 날짜 넣기, 모두 지우기). 서식 칸(아무것도 안 골랐을 때)에 「이 장에는 바닥글 숨기기」.

## 자료 형식

| 자리 | 항목 | 값 | 기본 |
|---|---|---|---|
| 발표 전체 | `colors` | `{ ink, muted, primary, accent, bg, soft, line }` 중 바꾼 것만. 값은 `#rrggbb`(대소문자 무관, 저장은 소문자). 올바른 키가 하나도 없으면 항목 자체가 지워짐 | 없음(테마 값) |
| 발표 전체 | `footer` | `{ num: true/false, text: 120자, date: 40자, skipFirst: true/false }`. `num`도 `text`도 `date`도 비어 있으면 항목이 지워짐. 글의 제어 문자는 공백으로 바뀜 | 없음 |
| 장 | `noFooter` | `true`만 허용(아니면 지워짐) | 없음 |

```json
{ "theme": "gov",
  "colors": { "accent": "#aa3300" },
  "footer": { "num": true, "text": "바닥글", "date": "2026. 12. 21.", "skipFirst": true },
  "slides": [ { "id": "…", "noFooter": true, "els": [] } ] }
```

- `colors`·`footer`는 `Model.defField('deck', …)`로 등록돼 가져오기·GitHub 합치기(`cleanDeck`)·백업·실행 취소·기기 저장에 저절로 들어간다.
- 날짜는 사용자가 적은 글 그대로다(자동으로 바뀌지 않음). 「오늘 날짜 넣기」는 누른 날의 `2026. 12. 21.` 형식 글자를 넣는다.
- 색 조합을 바꿔도 `colors`는 남는다(사용자가 정한 색이므로). 서식 칸에 "직접 바꾼 색 N가지"가 보이고 되돌리기 단추가 있다.

## 그리기 (편집·작은 그림·발표·내보낸 HTML·인쇄 공통)

`Render.hook('slide')` 하나가 `ctx.deck`을 보고 다음을 돌려준다(`deck`이 없으면 아무것도 안 함, 항목이 없으면 `null`이라 HTML이 예전과 한 글자도 같음).

- `style`: `--ink:#…;--accent:#…` 같은 바꾼 색 변수(`.slide`의 style 속성에 들어감).
- `after`: 바닥글 `<div class="ft-bar" data-ft="1"><span class="ft-l">글</span><span class="ft-c">날짜</span><span class="ft-r">번호</span></div>`.
  - 번호는 `ctx.index + 1`. `index`를 넘기지 않은 호출에서는 번호가 비어 있다.
  - `skipFirst`면 `index === 0`(index가 없으면 `deck.slides[0] === s`)인 장에서 그리지 않는다. 장의 `noFooter`가 true면 그리지 않는다.
  - CSS(`Render.addCSS`): 슬라이드 1920×1080 기준 왼쪽·오른쪽 96px(가장자리 5%), 아래에서 54px 위, 글자 28px, 색 `var(--muted)`, `pointer-events:none`(눌러도 선택되지 않음).

## 색 조합 표와 대비 값

바탕(`bg`)과의 WCAG 대비(숫자 : 1). 모두 4.5 이상이다(시험이 8종 모두 계산해서 확인).

| id | 이름 | bg | ink | muted | primary | accent | soft | line | ink 대비 | muted 대비 | primary 대비 | accent 대비 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| light | 밝게 | #ffffff | #16202a | #55606b | #1f5fad | #c2410c | #eef1f4 | #d5dbe1 | 16.48 | 6.42 | 6.37 | 5.18 |
| dark | 어둡게 | #0f1a26 | #f2f4f6 | #a9b4bf | #7db3f0 | #ff8a47 | #172433 | #2b3a4a | 15.92 | 8.33 | 8.01 | 7.51 |
| paper | 종이 | #f6f3ec | #1d1b17 | #5f594f | #24548f | #b34100 | #ece7dc | #d9d2c3 | 15.52 | 6.26 | 6.92 | 5.16 |
| public | 공공 기본 | #f8fafc | #020617 | #334155 | #0369a1 | #c2410c | #eef2f7 | #cbd5e1 | 19.28 | 9.90 | 5.67 | 4.95 |
| navy | 짙은 남색 | #f2f3f4 | #041e42 | #4a5565 | #0b2c5e | #c2410c | #e4e7eb | #cfd4da | 14.89 | 6.80 | 12.30 | 4.66 |
| gov | 정책 보고 | #ffffff | #0b2239 | #5c6869 | #1b4f72 | #c2410c | #eef2f5 | #d6dce0 | 16.13 | 5.77 | 8.72 | 5.18 |
| data | 데이터 | #1a237e | #ffffff | #c5cae9 | #81d4fa | #ff9800 | #243090 | #3949ab | 13.24 | 8.20 | 8.03 | 6.14 |
| calm | 차분한 업무 | #ffffff | #0f2c59 | #4b5563 | #0f2c59 | #c2410c | #f5f5f5 | #e0e3e8 | 13.77 | 7.56 | 13.77 | 5.18 |

강조색은 주황 계열이다(빨강은 위험·금지 표시용). `navy`의 주색은 요청한 `#041e42` 계열(`#0b2c5e`)이다.
값의 원본은 `js/f-design.js`의 표 `T`이며 `Render.themeColors`로 읽을 수 있다. `Render.contrast(a, b)`는 두 `#rrggbb`의 대비를 돌려준다.

## 단축키

없음(모두 도구 줄·서식 칸 단추). 대화상자는 Esc로 닫고, 입력 칸에서 Enter를 누르면 확인된다.

## 핵심에 더한 갈고리

- `js/editor.js`: `api.panel.themeBox(fn)`. 서식 칸의 「발표 전체 색」 묶음 안쪽을 `fn()`이 돌려주는 HTML로 바꾼다(없으면 예전의 단추 줄). 두 곳을 고쳤다: `panel.themeBox` 정의 한 줄(`panel.on` 위), `drawPanel`의 「발표 전체 색」 묶음 한 줄.
- 도구 줄 `themeMenu` 명령은 `ribbon.add('design', …, { themeMenu: … })`로 덮어쓴다(기존 갈고리 사용).
- `css/app.css` 맨 끝: 「디자인: 색 조합·색 바꾸기·바닥글 (f-design)」 구역.
- 기존 시험 두 곳을 고쳤다: `tests/t-core.js`(색 조합 고르기가 메뉴에서 고르기 창으로 바뀌어 `.menu button` → `.pop button`, 그리고 `Model.deckFields()`가 기능 파일의 항목도 돌려주므로 `memox`만 걸러 비교).

## 알려진 한계

- 배경 그림을 모든 장에 적용하면 같은 그림 글자(data 주소)가 장마다 저장돼 파일이 커진다.
- 색 조합을 바꿔도 직접 바꾼 색(`colors`)은 그대로 남는다.
- 첫 장 제외는 장 순서 기준이다(장을 옮기면 새 첫 장 기준으로 바뀜).
- 바닥글 위치는 고정이다(요소가 아니므로 끌어서 옮길 수 없음). 장 안 요소가 바닥글과 겹치는 것은 막지 않는다.
- 바꾼 색 위에서 「직접 고르기」로 고르는 표준 색(`#rrggbb`)은 색 조합이 바뀌어도 그대로다(요구한 동작).
- PPT 내보내기·검사 도구가 알아야 할 것: `deck.colors`는 7키 중 일부만 있을 수 있고, 없는 키는 `deck.theme`의 값이다. `footer`·`noFooter`는 장마다 직접 그려 넣어야 한다.
