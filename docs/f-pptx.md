# PowerPoint 내보내기와 인쇄 옵션 (f-pptx.js, f-print.js)

## 하는 일
- 내보내기 메뉴에 「PowerPoint 파일(.pptx)」가 생긴다. 누르면 안내 창이 열리고, 「파일 만들기」를 누르면 장마다 진행을 알리며 파일을 만들어 내려받는다. 파일 이름은 발표 제목.
- 인쇄 단추는 고르기 창(`PtPrint.open`)을 연다: 슬라이드만 / 유인물(한 쪽에 2·3·4·6장) / 발표 메모 쪽 / 개요. 더하기 옵션은 숨긴 장 넣기, 쪽 번호, 흑백. 고른 값은 localStorage `pt-print-opt`에 기억한다.

## 내보내기 대응표
| 앱 | pptx |
|---|---|
| 글 | 문단·글자 모양(굵게·기울임·밑줄·취소선·위·아래 첨자·색·형광펜·크기·링크), 목록(글머리표·번호, 중첩 0.84배) |
| 도형 29종 | 같은 모양의 기본 도형(prstGeom)과 조절값. 뒤집기·회전·채움·선(점선, 두께) 반영 |
| 선·화살표 | 연결선(직선·꺾인선), 양 끝 모양, 점선 |
| 그림 | 자르기(srcRect), 맞춤(cover/contain), 둥근 모서리, 테두리, 밝기·대비·흑백·투명도, webp는 PNG로 바꿈. 같은 그림은 한 번만 담음 |
| 표 | 표(a:tbl), 칸 합치기, 채우기·선·정렬 |
| 차트 | 그림(PNG, 2배)으로 바뀜 |
| 영상·소리 | 안내 상자(주소 링크 포함)로 바뀜 |
| 그룹 | 그룹(p:grpSp) |
| 숨긴 개체(off) | hidden 개체 |
| 바닥글 | 글상자 3개(쪽 번호는 필드) |
| 숨긴 장 | show="0" |
| 넘김 효과 | 페이드·밀기·닦기·확대·덮기·벗기기. 큐브·뒤집기는 페이드로 |
| 발표 메모 | 메모 쪽(notesSlide) |
| 공통 요소 deck.master.els | noMaster가 아닌 모든 장에 일반 개체로 그려 넣음 |
| 색 | 8가지 색 테마를 화면 CSS 변수에서 읽고, deck.colors로 바꾼 값을 반영 |

나타나기 효과(페이드)는 기본으로 끈다. 창의 확인란을 켜면 p:timing을 넣는다(실제 PowerPoint 확인 전이라 선택 기능).

## 단위
- 1px = 6350 EMU, 1920x1080px = 12192000x6858000 EMU.
- 글자 크기 px를 pt로 바꿀 때는 x0.5(sz = px x 50). 지시문의 0.375는 LibreOffice 화면과 대조해 맞지 않아 0.5를 썼다.

## PtZip (가져오기 개발용)
- `PtZip.make({ '이름': 문자열 또는 Uint8Array, ... }, mime)` -> `Promise<Blob>`. 한글 이름 가능(UTF-8 표시), 압축은 CompressionStream, 없으면 저장만.
- `PtZip.read(Blob | ArrayBuffer | Uint8Array)` -> `Promise<{ 이름: Uint8Array }>`. 중앙 디렉터리를 읽고 DecompressionStream으로 풀며 CRC를 확인한다.
- ZIP64는 지원하지 않는다. `PtZip.crc32(bytes)`도 쓸 수 있다.

## 핵심 파일 손댄 곳
- `js/app.js` printDeck 맨 위 한 줄: `if (window.PtPrint) return window.PtPrint.open(deck);`
- `css/app.css` 맨 끝 「인쇄 옵션·PowerPoint 내보내기」 구역.
- 새 훅은 없고 기존 `api.exportMenu.add`만 쓴다.

## 정확히 옮겨지지 않는 것
- 3D 효과(t3d), 주소가 아닌 누르면 하는 일, 사진 보정 중 채도.
- 차트는 그림이라 PowerPoint에서 값을 고칠 수 없다. 영상·소리는 재생되지 않는다.
- 큐브·뒤집기 넘김은 페이드로, 나타나기 효과는 페이드 하나만.
- 화살표(chevron) 안 글 줄바꿈, 원통(can) 윗면 음영, 밝기·대비는 PowerPoint 쪽 계산이 달라 근사값이다.
- 위아래 뒤집은 도형의 글, 회전한 표.
- 자른 그림을 좌우 뒤집으면 내보내기는 뒤집고, 앱 화면은 뒤집지 않는다(앱 쪽 차이).
- 맞춤 contain에 테두리·둥근 모서리가 있으면 내보내기는 그림 부분에만 입힌다(앱은 상자 전체).
- 개체의 e.hide는 무시한다.
- 글꼴 Pretendard가 없는 컴퓨터는 다른 글꼴로 보인다.
- 실제 Microsoft PowerPoint에서는 열어 보지 못했다(python-pptx, LibreOffice로만 확인).

## 인쇄 쪽 모양
- `#print-root`에 쪽을 만들고 `<style id="print-style">`로 `@page`를 정한다: 슬라이드 16in x 9in, 유인물 4장은 A4 가로, 나머지 A4 세로, 개요는 여백 14mm. 끝나면(afterprint, 없으면 1초 뒤) 정리한다.
- 흑백은 `body.pr-gray`. 메모가 아주 길면 한 쪽에서 잘릴 수 있다.

## 시험
`node tests/run.js pptx`, `node tests/run.js print`. python3·python-pptx·soffice가 없으면 해당 항목은 건너뛴다. 내려받기 이름은 헤드리스 브라우저가 한글 이름을 'download'로 줄여서, 눌리는 링크의 download 값으로 확인한다.
