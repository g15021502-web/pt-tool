"""PowerPoint 가져오기 시험용 파일 만들기(python-pptx). 사용: python3 -I fx-pptx-in.py 폴더
폴더 안에 wide.pptx(16:9, 여러 종류), four3.pptx(4:3), nolayout.pptx(색·자리 표시자 기본값)를 만든다."""
import sys, os, io, copy
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.oxml.ns import qn
from lxml import etree
from PIL import Image

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
PX = 6350  # 1px = 6350 EMU (16:9에서)


def px(v):
    return Emu(int(v * PX))


def png_bytes(w, h):
    im = Image.new('RGB', (w, h), (220, 60, 60))
    for x in range(w // 2, w):
        for y in range(h):
            im.putpixel((x, y), (50, 100, 200))
    for x in range(0, w // 5):
        for y in range(0, h // 3):
            im.putpixel((x, y), (50, 170, 60))
    b = io.BytesIO()
    im.save(b, 'PNG')
    return b.getvalue()


def set_ext(grp, k):
    """묶음의 크기를 자식 좌표계(chExt)의 k배로 바꿔 좌표 변환을 시험한다"""
    xfrm = grp._element.grpSpPr.find(qn('a:xfrm'))
    ext, chext = xfrm.find(qn('a:ext')), xfrm.find(qn('a:chExt'))
    ext.set('cx', str(int(int(chext.get('cx')) * k)))
    ext.set('cy', str(int(int(chext.get('cy')) * k)))


# ---------------- wide.pptx ----------------
prs = Presentation()
prs.slide_width = Emu(12192000)
prs.slide_height = Emu(6858000)
L = prs.slide_layouts

# 1장: 제목 슬라이드(자리 표시자)
s = prs.slides.add_slide(L[0])
s.shapes.title.text = '발표 제목입니다'
s.placeholders[1].text = '부제목 한 줄'

# 2장: 제목 및 내용(글머리, 하위 단계), 메모
s = prs.slides.add_slide(L[1])
s.shapes.title.text = '내용 제목'
tf = s.placeholders[1].text_frame
tf.text = '첫째 항목'
p = tf.add_paragraph(); p.text = '둘째 항목'
p = tf.add_paragraph(); p.text = '하위 항목'; p.level = 1
p = tf.add_paragraph(); p.text = '셋째 항목'
s.notes_slide.notes_text_frame.text = '메모 첫 줄\n메모 둘째 줄'

# 3장: 빈 화면. 글상자(굵게·색·크기·정렬), 번호 목록, 도형 6종, 선
s = prs.slides.add_slide(L[6])
tb = s.shapes.add_textbox(px(100), px(60), px(900), px(120))
tb.name = '글상자 하나'
tf = tb.text_frame; tf.word_wrap = True
p = tf.paragraphs[0]
r = p.add_run(); r.text = '굵게 '; r.font.bold = True; r.font.size = Pt(28)
r = p.add_run(); r.text = '붉은색 '; r.font.size = Pt(28); r.font.color.rgb = RGBColor(0xC0, 0x20, 0x20)
r = p.add_run(); r.text = '기울임'; r.font.italic = True; r.font.size = Pt(28)
p2 = tf.add_paragraph(); p2.alignment = PP_ALIGN.CENTER
r = p2.add_run(); r.text = '가운데 정렬 글'; r.font.size = Pt(28)
# 번호 목록(글머리 번호): 수동 XML
tb2 = s.shapes.add_textbox(px(100), px(220), px(600), px(200))
tb2.text_frame.word_wrap = True
tf2 = tb2.text_frame
for i, t in enumerate(['가 항목', '나 항목']):
    p = tf2.paragraphs[0] if i == 0 else tf2.add_paragraph()
    r = p.add_run(); r.text = t; r.font.size = Pt(24)
    ppr = p._p.get_or_add_pPr()
    ppr.set('marL', '342900'); ppr.set('indent', '-342900')
    bu = etree.SubElement(ppr, qn('a:buAutoNum')); bu.set('type', 'arabicPeriod')
specs = [
    (MSO_SHAPE.RECTANGLE, 760, 60, RGBColor(0x1F, 0x5F, 0xAD), None, 0),
    (MSO_SHAPE.ROUNDED_RECTANGLE, 1000, 60, RGBColor(0xF5, 0x9E, 0x0B), RGBColor(0x33, 0x33, 0x33), 3),
    (MSO_SHAPE.OVAL, 1240, 60, RGBColor(0x2E, 0x9E, 0x5B), None, 0),
    (MSO_SHAPE.ISOSCELES_TRIANGLE, 760, 260, RGBColor(0x8B, 0x5C, 0xF6), None, 0),
    (MSO_SHAPE.RIGHT_ARROW, 1000, 260, RGBColor(0xE1, 0x1D, 0x48), None, 0),
    (MSO_SHAPE.DIAMOND, 1240, 260, RGBColor(0x0E, 0x74, 0x90), None, 0),
]
for kind, x, y, fill, line, lw in specs:
    sh = s.shapes.add_shape(kind, px(x), px(y), px(200), px(150))
    sh.fill.solid(); sh.fill.fore_color.rgb = fill
    if line is None:
        sh.line.fill.background()
    else:
        sh.line.color.rgb = line; sh.line.width = Pt(lw)
    sh.text_frame.text = '상자'
# 테마 색 + 밝기
sh = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, px(760), px(460), px(200), px(100))
sh.fill.solid(); sh.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_2; sh.fill.fore_color.brightness = 0.4
sh.line.fill.background()
# 선(화살표 끝)
cn = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, px(100), px(560), px(700), px(560))
cn.line.color.rgb = RGBColor(0x22, 0x22, 0x22); cn.line.width = Pt(3)
ln = cn.line._get_or_add_ln()
te = etree.SubElement(ln, qn('a:tailEnd')); te.set('type', 'triangle')
# 비스듬한 선
cn2 = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, px(100), px(600), px(400), px(750))
cn2.line.color.rgb = RGBColor(0x99, 0x22, 0x22); cn2.line.width = Pt(2)

# 4장: 그림(자른 것 포함), 표(병합), 묶음
s = prs.slides.add_slide(L[6])
pic = s.shapes.add_picture(io.BytesIO(png_bytes(200, 100)), px(100), px(100), px(500), px(250))
pic2 = s.shapes.add_picture(io.BytesIO(png_bytes(200, 100)), px(100), px(420), px(400), px(200))
pic2.crop_left = 0.25; pic2.crop_right = 0.25
gt = s.shapes.add_table(3, 3, px(700), px(100), px(900), px(300))
t = gt.table
t.cell(0, 0).merge(t.cell(0, 1))
t.cell(0, 0).text = '제목 칸'
t.cell(0, 2).text = '구분'
t.cell(1, 0).text = '가'; t.cell(1, 1).text = '나'; t.cell(1, 2).text = '다'
t.cell(2, 0).text = '라'; t.cell(2, 1).text = '마'; t.cell(2, 2).text = '바'
t.cell(1, 0).fill.solid(); t.cell(1, 0).fill.fore_color.rgb = RGBColor(0xEE, 0xF1, 0xF4)
grp = s.shapes.add_group_shape()
g1 = grp.shapes.add_shape(MSO_SHAPE.RECTANGLE, px(900), px(500), px(100), px(80))
g1.fill.solid(); g1.fill.fore_color.rgb = RGBColor(0x1F, 0x5F, 0xAD); g1.line.fill.background()
g2 = grp.shapes.add_shape(MSO_SHAPE.OVAL, px(1050), px(560), px(100), px(80))
g2.fill.solid(); g2.fill.fore_color.rgb = RGBColor(0xC2, 0x41, 0x0C); g2.line.fill.background()
set_ext(grp, 2)

# 5장: 막대 차트
s = prs.slides.add_slide(L[5])
s.shapes.title.text = '차트 제목'
cd = CategoryChartData()
cd.categories = ['가', '나', '다']
cd.add_series('계열 1', (40, 70, 55))
cd.add_series('계열 2', (30, 20, 80))
gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, px(200), px(220), px(1200), px(600), cd)
gf.chart.has_legend = True
gf.chart.plots[0].has_data_labels = True
cd2 = CategoryChartData()
cd2.categories = ['하나', '둘', '셋']
cd2.add_series('값', (10, 20, 30))
s.shapes.add_chart(XL_CHART_TYPE.PIE, px(1450), px(220), px(400), px(400), cd2)

# 6장: 숨긴 장
s = prs.slides.add_slide(L[5])
s.shapes.title.text = '숨긴 장'
s._element.set('show', '0')
# 넘김 효과
tr = etree.SubElement(s._element, qn('p:transition')); tr.set('spd', 'med')
etree.SubElement(tr, qn('p:push')).set('dir', 'l')
# 장 크기가 작은 글 한 줄(줄바꿈 없음 글상자)
s2 = prs.slides.add_slide(L[6])
nb = s2.shapes.add_textbox(px(200), px(300), px(100), px(60))
nb.text_frame.word_wrap = False
nb.text_frame.text = '줄바꿈 없는 긴 글상자 한 줄'
nb.text_frame.paragraphs[0].runs[0].font.size = Pt(24)

prs.save(os.path.join(out, 'wide.pptx'))

# ---------------- four3.pptx (4:3, 기본 크기) ----------------
prs = Presentation()
s = prs.slides.add_slide(prs.slide_layouts[6])
tb = s.shapes.add_textbox(Emu(914400), Emu(914400), Emu(3657600), Emu(914400))  # 1in,1in, 4in x 1in
tb.text_frame.text = '네 대 삼 글'
tb.text_frame.paragraphs[0].runs[0].font.size = Pt(32)
sh = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(0), Emu(0), Emu(9144000), Emu(6858000))  # 전체
sh.fill.background(); sh.line.color.rgb = RGBColor(0xFF, 0, 0); sh.line.width = Pt(2)
prs.save(os.path.join(out, 'four3.pptx'))

# ---------------- plain.pptx: 스타일 기본값(도형 스타일 참조) ----------------
prs = Presentation()
prs.slide_width = Emu(12192000); prs.slide_height = Emu(6858000)
s = prs.slides.add_slide(prs.slide_layouts[6])
sh = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, px(300), px(300), px(400), px(200))   # 채우기·선을 지정하지 않음(스타일 참조)
sh.text_frame.text = '스타일 기본'
prs.save(os.path.join(out, 'plain.pptx'))
print('ok')
