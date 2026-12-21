"""t-pptx.js가 부르는 .pptx 검사기. 사용: python3 check_pptx.py 파일.pptx → 표준 출력에 JSON 한 줄.
ZIP·XML·관계(rels)·내용 형식을 보고, python-pptx가 있으면 장·도형·표·그림·메모 수를 센다."""
import sys, json, zipfile, posixpath
import xml.dom.minidom as md

out = {'ok': True, 'problems': []}
def bad(msg):
    out['ok'] = False
    out['problems'].append(msg)

path = sys.argv[1]
z = zipfile.ZipFile(path)
names = z.namelist()
out['names'] = names
if z.testzip() is not None:
    bad('zip crc')

for need in ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/theme/theme1.xml',
             'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/notesMasters/notesMaster1.xml',
             'docProps/app.xml', 'docProps/core.xml']:
    if need not in names:
        bad('missing ' + need)

# 모든 XML이 열려야 한다
for n in names:
    if n.endswith('.xml') or n.endswith('.rels'):
        try:
            md.parseString(z.read(n))
        except Exception as e:
            bad('xml ' + n + ': ' + str(e))

# rels의 대상이 실제로 있는지
for n in names:
    if not n.endswith('.rels'):
        continue
    base = posixpath.dirname(posixpath.dirname(n))
    dom = md.parseString(z.read(n))
    ids = set()
    for r in dom.getElementsByTagName('Relationship'):
        rid = r.getAttribute('Id')
        if rid in ids:
            bad('dup rel id ' + n + ' ' + rid)
        ids.add(rid)
        if r.getAttribute('TargetMode') == 'External':
            continue
        t = r.getAttribute('Target')
        full = t[1:] if t.startswith('/') else posixpath.normpath(posixpath.join(base, t))
        if full not in names:
            bad('rel target missing: ' + n + ' -> ' + t)

# 내용 형식: 모든 부품이 Default 또는 Override에 있어야 한다
ct = md.parseString(z.read('[Content_Types].xml'))
defaults = set(d.getAttribute('Extension').lower() for d in ct.getElementsByTagName('Default'))
overrides = set(o.getAttribute('PartName') for o in ct.getElementsByTagName('Override'))
for n in names:
    if n == '[Content_Types].xml':
        continue
    ext = n.rsplit('.', 1)[-1].lower()
    if ('/' + n) not in overrides and ext not in defaults:
        bad('content type missing: ' + n)
for o in overrides:
    if o[1:] not in names:
        bad('override without part: ' + o)

# 슬라이드 안 id 중복, 관계 번호(r:id) 존재
import re
for n in names:
    if re.match(r'ppt/slides/slide\d+\.xml$', n):
        x = z.read(n).decode('utf-8')
        ids = re.findall(r'<p:cNvPr id="(\d+)"', x)
        if len(ids) != len(set(ids)):
            bad('dup shape id ' + n)
        rels = z.read(n.replace('slides/', 'slides/_rels/') + '.rels').decode('utf-8')
        for rid in set(re.findall(r'r:(?:embed|id)="(rId\d+)"', x)):
            if 'Id="' + rid + '"' not in rels:
                bad('rel id missing ' + n + ' ' + rid)

out['xml'] = {'timing': any('<p:timing' in z.read(n).decode('utf-8') for n in names if re.match(r'ppt/slides/slide\d+\.xml$', n)),
              'media': [n for n in names if n.startswith('ppt/media/')]}
out['slideXml'] = {n: z.read(n).decode('utf-8') for n in names if re.match(r'ppt/slides/slide\d+\.xml$', n)}

try:
    from pptx import Presentation
    from pptx.util import Emu
    p = Presentation(path)
    out['pptx'] = True
    out['size'] = [p.slide_width, p.slide_height]
    sl = []
    for s in p.slides:
        d = {'shapes': len(s.shapes), 'types': [str(sh.shape_type).split('.')[-1].split(':')[0] for sh in s.shapes],
             'text': ' | '.join(sh.text_frame.text.replace('\n', '/') for sh in s.shapes if sh.has_text_frame and sh.text_frame.text),
             'pics': 0, 'tables': 0, 'groups': 0, 'tablecells': [], 'merge': [], 'notes': s.notes_slide.notes_text_frame.text if s.has_notes_slide else None,
             'show': s._element.get('show')}
        def walk(shapes):
            for sh in shapes:
                t = str(sh.shape_type)
                if 'PICTURE' in t:
                    d['pics'] += 1
                if sh.has_table if hasattr(sh, 'has_table') else False:
                    d['tables'] += 1
                    for r in sh.table.rows:
                        d['tablecells'].append([c.text for c in r.cells])
                    for r in sh.table.rows:
                        for c in r.cells:
                            if c.is_merge_origin:
                                d['merge'].append([c.span_height, c.span_width])
                if 'GROUP' in t:
                    d['groups'] += 1
                    walk(sh.shapes)
        walk(s.shapes)
        sl.append(d)
    out['slides'] = sl
except ImportError:
    out['pptx'] = False
except Exception as e:
    bad('python-pptx: ' + str(e))

print(json.dumps(out, ensure_ascii=False))
