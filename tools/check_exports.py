# Independent check of the files the page downloads. Nothing here shares code with the app: it has its
# own DXF and SVG readers and its own arc math, so an error in the app's exporters cannot hide itself.
#
#   node test/interact.mjs                         (saves real downloads to test-output/downloads)
#   python3 tools/check_exports.py                 (reads them back and measures them)
#
# It checks the zip, that holes are true circles at their stated diameters, that openings match the
# published cavity sizes, that the neck pocket walls are one heel width apart, that the SVG and DXF
# trace the same curves, and (when poppler's pdfinfo is installed) the PDF page count and paper size.
# For the 3D model it reads the STEP text with its own reader: units, one closed solid, the back at
# height 0 and the top at the body thickness, a true cylinder for every through hole where the design
# puts it, the neck pocket's corner cylinders, and a flat floor at each pocket's depth. When the gmsh
# Python package is installed it also opens the file with gmsh's STEP importer and measures it.
# For the STL it reads the binary file itself: every facet edge has a partner (no gaps), the mesh is the
# outline's true size and the body's thickness, and its volume matches what gmsh measured in the STEP.
import sys, os, zipfile, json, math, re
D = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test-output', 'downloads')
IN = 25.4
def parse_dxf(text):
    L = text.replace('\r\n', '\n').split('\n')
    pairs = [(int(L[i].strip()), L[i + 1].strip()) for i in range(0, len(L) - 1, 2) if L[i].strip() != '']
    polys, cur, v, ent, circ = [], None, None, False, None
    head = {}
    for i, (c, val) in enumerate(pairs):
        if c == 9: head[val] = pairs[i + 1][1]
        if c == 2 and val == 'ENTITIES': ent = True
        if not ent: continue
        if c == 0:
            if v is not None and cur is not None: cur['v'].append(v)
            v = None
            circ = None
            if val == 'CIRCLE': circ = {'circle': True, 'closed': True, 'layer': '', 'c': [0.0, 0.0], 'r': 0.0, 'v': []}; polys.append(circ)
            elif val == 'POLYLINE': cur = {'v': [], 'closed': False, 'layer': ''}
            elif val == 'VERTEX': v = [0.0, 0.0, 0.0]
            elif val == 'SEQEND': polys.append(cur); cur = None
        elif circ is not None:
            if c == 10: circ['c'][0] = float(val)
            elif c == 20: circ['c'][1] = float(val)
            elif c == 40: circ['r'] = float(val)
            elif c == 8: circ['layer'] = val
        elif v is not None:
            if c == 10: v[0] = float(val)
            elif c == 20: v[1] = float(val)
            elif c == 42: v[2] = float(val)
        elif cur is not None:
            if c == 70: cur['closed'] = (int(val) & 1) == 1
            elif c == 8: cur['layer'] = val
    return head, polys
def bulge_pts(a, b, bulge, n=24):
    if abs(bulge) < 1e-12: return [b[:2]]
    th = 4 * math.atan(bulge); d = math.hypot(b[0] - a[0], b[1] - a[1])
    r = d / (2 * math.sin(abs(th) / 2))
    # center: left of chord for positive bulge
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    h = math.sqrt(max(0, r * r - d * d / 4)) * (1 if abs(th) < math.pi else -1)
    ux, uy = (b[0] - a[0]) / d, (b[1] - a[1]) / d
    sgn = 1 if bulge > 0 else -1
    cx, cy = mx - uy * h * sgn, my + ux * h * sgn
    a0 = math.atan2(a[1] - cy, a[0] - cx)
    return [(cx + r * math.cos(a0 + th * j / n), cy + r * math.sin(a0 + th * j / n)) for j in range(1, n + 1)]
def expand(p):
    if p.get('circle'): return [(p['c'][0] + p['r'] * math.cos(2 * math.pi * j / 96), p['c'][1] + p['r'] * math.sin(2 * math.pi * j / 96)) for j in range(96)]
    v = p['v']; out = [tuple(v[0][:2])]; m = len(v)
    for i in range(m if p['closed'] else m - 1): out += bulge_pts(v[i], v[(i + 1) % m], v[i][2])
    if p['closed']: out.pop()
    return out
def area(pts): return abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) / 2
def bbox(pts): xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; return min(xs), min(ys), max(xs), max(ys)
def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; l2 = dx * dx + dy * dy
    t = 0 if l2 == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
def dist_to_poly(p, pts, closed=True):
    n = len(pts); return min(seg_dist(p, pts[i], pts[(i + 1) % n]) for i in range(n if closed else n - 1))

ok = True
def check(cond, msg):
    global ok
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: ok = False

# ---------- zip ----------
import glob
zpath = [f for f in glob.glob(D + '/*template-pack-notch.zip')][0]
z = zipfile.ZipFile(zpath)
names = z.namelist()
print('ZIP', os.path.basename(zpath), names)
check(z.testzip() is None, 'zip passes its CRC test')
check(sorted(n.split('.')[-1] for n in names) == ['bcguitar', 'dxf', 'pdf', 'pdf', 'svg', 'txt'], 'pack holds README, DXF, SVG, two PDFs and the design file')
readme = z.read('README.txt').decode()
check('BEFORE YOU CUT WOOD' in readme and 'CUT_INSIDE' in readme and 'bearing-guided' in readme, 'read-me covers checks, layers and the routing setup')
design = json.loads(z.read([n for n in names if n.endswith(('.bcguitar', '.json'))][0]))
check(design['schema'] == 'blackchapel.guitar/v1', 'design file carries the schema')
dxf_text = z.read([n for n in names if n.endswith('.dxf')][0]).decode()
svg_text = z.read([n for n in names if n.endswith('.svg')][0]).decode()
check(dxf_text == open(glob.glob(D + '/*-templates.dxf')[0], newline='').read(), 'DXF in the pack equals the one downloaded alone')

# ---------- DXF ----------
head, polys = parse_dxf(dxf_text)
print('DXF', len(polys), 'polylines;', {k: sum(1 for p in polys if p['layer'] == k) for k in ('ENGRAVE', 'CUT_INSIDE', 'CUT_OUTSIDE')})
check(head.get('$ACADVER') == 'AC1009' and head.get('$INSUNITS') == '4', 'R12, millimeters')
closed = [p for p in polys if p['closed']]
check(all(p['layer'].startswith('CUT') for p in closed) and all(p['layer'] == 'ENGRAVE' for p in polys if not p['closed']), 'cuts are closed loops, engraving is open strokes')
ex = [(p, expand(p)) for p in closed]
outs = [e for p, e in ex if p['layer'] == 'CUT_OUTSIDE']
ins = [e for p, e in ex if p['layer'] == 'CUT_INSIDE']
check(len(outs) == 2, 'two template outlines (top and back)')
arcs = sum(1 for p in closed for v in p['v'] if abs(v[2]) > 1e-9); verts = sum(len(p['v']) for p in closed if not p.get('circle'))
print('  shaped cut loops use', verts, 'vertices,', arcs, 'of them arcs; the largest arc sweeps %.0f degrees' % max(abs(4 * math.degrees(math.atan(v[2]))) for p in closed for v in p['v']))
# round holes are CIRCLE entities: the diameter is whatever the file says, with no fitting in between
def is_circle(e): b = bbox(e); w, h = b[2] - b[0], b[3] - b[1]; return abs(w - h) < 0.05 and abs(area(e) - math.pi * (w / 2) ** 2) < 0.03 * math.pi * (w / 2) ** 2
circles = [round(2 * p['r'], 4) for p in closed if p.get('circle')]
check(all(p['layer'] == 'CUT_INSIDE' for p in closed if p.get('circle')) and len(circles) == sum(1 for e in ins if is_circle(e)), 'every round hole is a true CIRCLE entity on the cut-first layer (%d holes)' % len(circles))
from collections import Counter
cnt = Counter(circles); print('  holes by diameter (mm):', dict(sorted(cnt.items())))
nk = design['neck']
spots = design['tooling'].get('regHoles')
pins = 2 if spots is None else len(spots)  # None: the app chooses two
check(cnt.get(round(nk['screwBodyHole'], 4), 0) == 4, 'four neck screw holes at 3/16 in (4.763 mm): on the back sheet only, since the top sheet has the pocket notch there')
check(cnt.get(round(design['tooling']['regPin'], 4), 0) == 2 * pins, '%d dowel holes at 1/4 in on each of the two sheets' % pins)
check(cnt.get(3.18, 0) == 9, 'six string holes and three bridge screw marks at 3.18 mm')
check(cnt.get(round(5 / 16 * IN, 4), 0) == 6, 'six ferrule holes at 5/16 in on the back')
check(cnt.get(9.525, 0) == 2 and cnt.get(12.7, 0) == 1, 'two pot holes at 3/8 in and one toggle hole at 1/2 in')
openings = sorted([(round(bbox(e)[2] - bbox(e)[0], 2), round(bbox(e)[3] - bbox(e)[1], 2)) for e in ins if not is_circle(e)])
print('  openings (w x h mm):', openings)
check((round(3.38 * IN, 2), round(1.65 * IN, 2)) in openings, 'humbucker opening is 3.38 x 1.65 in')
check(openings.count((round(3.34 * IN, 2), round(1.02 * IN, 2))) == 2 or sum(1 for w, h in openings if abs(w - 3.34 * IN) < 0.02 and abs(h - 1.02 * IN) < 0.05) == 2, 'two single-coil openings are 3.34 x 1.02 in')
# the pocket notch in the top outline: two long straight vertical edges one heel-width apart
top = max(outs, key=lambda e: len(e))
def vertical_runs(e):
    runs = []
    n = len(e)
    for i in range(n):
        a, b = e[i], e[(i + 1) % n]
        if abs(a[0] - b[0]) < 1.5 and abs(a[1] - b[1]) > 30:
            lo, hi = (a, b) if a[1] < b[1] else (b, a)
            runs.append((lo, hi))
    return runs
# The pocket is a direct cutout of the neck: each wall is one straight line that leans by the neck's taper
# (worked out here from the neck's own numbers), and at their wide ends, where the heel's rounded corners
# begin, the walls are as far apart as the neck is wide there.
lean = (nk['heelWidth'] - nk['nutWidth']) / 2 / nk['nutToHeel']
NUT_START = 3.175  # the nut's thickness while the design has none of its own (1/8 in)
def lead_of(neck):
    '''How far past the nut line the headstock begins: the end of the fretboard, and any level stretch asked for.'''
    nt = neck.get('nut') or {}; hd = neck.get('head') or {}
    past = max(nt.get('boardPast', 0), nt.get('gap', 0) + nt['thickness']) if nt.get('thickness', 0) > 0 else NUT_START
    return past, past + (hd.get('levelMore', 0) if hd.get('on') else 0)
def taper_half(y): return (nk['nutWidth'] + (nk['heelWidth'] - nk['nutWidth']) * (nk['scale'] - y) / nk['nutToHeel']) / 2
pocket_R = nk['heelCornerR']; heel_y = nk['scale'] - nk['nutToHeel']
pocket_cx = taper_half(heel_y + pocket_R) - pocket_R * math.hypot(1, lean)   # center of a heel corner arc: R from the end wall and from the leaning side
wide = 2 * (pocket_cx + pocket_R / math.hypot(1, lean))                      # across the pocket where the arcs meet the sides
found = None
for e in outs:
    r = vertical_runs(e)
    if len(r) >= 2:
        r = sorted(r, key=lambda w: w[0][0]); L, Rr = r[0], r[-1]
        leans = [(w[1][0] - w[0][0]) / (w[1][1] - w[0][1]) for w in (L, Rr)]
        found = (Rr[0][0] - L[0][0], Rr[1][0] - L[1][0], leans)
check(found is not None and abs(found[0] - wide) < 0.02 and abs(found[2][0] - lean) < 2e-5 and abs(found[2][1] + lean) < 2e-5 and found[1] < found[0],
      'pocket notch walls follow the neck\'s taper: %.4f mm apart at the heel corners (the neck there is %.4f), each leaning %.5f toward the other per mm (the neck\'s taper is %.5f)' % (found[0] if found else -1, wide, abs(found[2][0]) if found else -1, lean))
# body size from the outline
b = bbox(outs[0]); print('  template outline size: %.2f x %.2f mm (%.3f x %.3f in)' % (b[2] - b[0], b[3] - b[1], (b[2] - b[0]) / IN, (b[3] - b[1]) / IN))
# scale bars: horizontal open strokes exactly 100 mm and 50.8 mm long
hl = [abs(p['v'][1][0] - p['v'][0][0]) for p in polys if not p['closed'] and len(p['v']) == 2 and abs(p['v'][0][1] - p['v'][1][1]) < 1e-9]
long_bars = sum(1 for l in hl if abs(l - 100) < 1e-6 or abs(l - 50) < 1e-6); inch_bars = sum(1 for l in hl if abs(l - 50.8) < 1e-6)
check(long_bars >= 2 and inch_bars == 2, 'each sheet has a metric bar (exactly 100 or 50 mm) and a 2 in bar (exactly 50.8 mm)')

# ---------- the set: cavities and outline on templates of their own ----------
sets = glob.glob(D + '/*template-pack-set.zip')
if sets:
    zs = zipfile.ZipFile(sets[0]); sn = zs.namelist()
    sd = json.loads(zs.read([n for n in sn if n.endswith(('.bcguitar', '.json'))][0]))
    _, sp = parse_dxf(zs.read([n for n in sn if n.endswith('.dxf')][0]).decode())
    sc = [(p, expand(p)) for p in sp if p['closed']]
    so = sorted([e for p, e in sc if p['layer'] == 'CUT_OUTSIDE'], key=lambda e: bbox(e)[0])
    check(len(so) == 3, 'the set has three template outlines: cavities, body outline, back')
    inside = lambda e, box: box[0] - 1 < bbox(e)[0] and bbox(e)[2] < box[2] + 1
    boxes = [bbox(e) for e in so]
    dow = [sorted([(p['c'][0] - bx[0], p['c'][1] - bx[1]) for p, e in sc if p.get('circle') and abs(2 * p['r'] - sd['tooling']['regPin']) < 1e-4 and inside(e, bx)], key=lambda q: q[1]) for bx in boxes]
    check(all(len(q) == 2 for q in dow), 'two dowel holes on each of the three')
    w = boxes[1][2] - boxes[1][0]
    check(max(abs(a - b) for p, q in zip(dow[0], dow[1]) for a, b in zip(p, q)) < 0.05 and max(max(abs(w - a[0] - b[0]), abs(a[1] - b[1])) for a, b in zip(dow[1], dow[2])) < 0.05, 'the dowels sit in the same place on the body on every template (turned over on the back one)')
    pk = max((e for p, e in sc if p['layer'] == 'CUT_INSIDE' and inside(e, boxes[0])), key=lambda e: bbox(e)[3] - bbox(e)[1]); pb = bbox(pk)
    far = min(pb[0] - boxes[0][0], boxes[0][2] - pb[2], boxes[0][3] - pb[3])
    check(far > 16.9 and pb[3] - pb[1] > 120, 'the neck pocket is a closed opening %.1f x %.1f mm, with %.1f mm of template or more round it' % (pb[2] - pb[0], pb[3] - pb[1], far))
    around = lambda e: sum(math.dist(e[i], e[(i + 1) % len(e)]) for i in range(len(e)))
    slot = lambda e, w=IN / 8: abs(area(e) - ((around(e) - math.pi * w) / 2 * w + math.pi * w * w / 4)) < 0.02 * area(e)  # a round-ended slot 1/8 in wide
    dashes = [e for p, e in sc if p['layer'] == 'CUT_INSIDE' and not p.get('circle') and inside(e, boxes[1])]
    check(all(slot(e) for e in dashes) and (len(dashes) > 0) == bool(sd['contours']['arm']['on']), 'the outline template has no openings but %d scribing slots, each 1/8 in wide' % len(dashes))
    check(sum(1 for q in sp if not q['closed'] and len(q['v']) == 2 and abs(q['v'][0][1] - q['v'][1][1]) < 1e-9 and abs(abs(q['v'][1][0] - q['v'][0][0]) - 50.8) < 1e-6) == 3, 'each of the three has a 2 in bar')

# ---------- dowels on tabs outside the body ----------
eared = glob.glob(D + '/*template-pack-tabs.zip')
if eared:
    zt = zipfile.ZipFile(eared[0]); tn = zt.namelist()
    td = json.loads(zt.read([n for n in tn if n.endswith(('.bcguitar', '.json'))][0]))
    _, tp = parse_dxf(zt.read([n for n in tn if n.endswith('.dxf')][0]).decode())
    tc = [(p, expand(p)) for p in tp if p['closed']]
    to = sorted([e for p, e in tc if p['layer'] == 'CUT_OUTSIDE'], key=lambda e: bbox(e)[0])
    pin = td['tooling']['regPin']; holes = []
    for e in to:
        b = bbox(e); hs = sorted([p['c'] for p, q in tc if p.get('circle') and abs(2 * p['r'] - pin) < 1e-4 and b[0] < p['c'][0] < b[2] and b[1] < p['c'][1] < b[3]], key=lambda q: q[1])
        holes.append(hs)
        rim = min(min(math.dist(h, v) for v in e) for h in hs) - pin / 2
        check(len(hs) == 2 and rim > 8.9, 'tabs: two dowel holes with %.1f mm of template round them' % rim)
    gaps = [(h[1][0] - h[0][0], h[1][1] - h[0][1]) for h in holes]
    check(all(abs(abs(a[0]) - abs(gaps[0][0])) < 0.01 and abs(a[1] - gaps[0][1]) < 0.01 for a in gaps), 'tabs: the two holes are the same distance apart on every template (%.2f across, %.2f along)' % (abs(gaps[0][0]), gaps[0][1]))

# ---------- SVG vs DXF ----------
m = re.search(r'width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"', svg_text)
W, H = float(m.group(3)), float(m.group(4))
check(abs(float(m.group(1)) - W) < 1e-6 and abs(float(m.group(2)) - H) < 1e-6, 'SVG is true size: 1 unit = 1 mm (%.1f x %.1f mm)' % (W, H))
def svg_arc(p0, rx, ry, large, sweep, p1, n=24):
    # SVG implementation notes F.6.5, x-axis-rotation = 0
    x1, y1 = p0; x2, y2 = p1
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    lam = dx * dx / (rx * rx) + dy * dy / (ry * ry)
    if lam > 1: rx *= math.sqrt(lam); ry *= math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx
    den = rx * rx * dy * dy + ry * ry * dx * dx
    co = math.sqrt(max(0, num / den)) * (-1 if large == sweep else 1)
    cxp, cyp = co * rx * dy / ry, -co * ry * dx / rx
    cx, cy = cxp + (x1 + x2) / 2, cyp + (y1 + y2) / 2
    a1 = math.atan2((y1 - cy) / ry, (x1 - cx) / rx); a2 = math.atan2((y2 - cy) / ry, (x2 - cx) / rx)
    da = a2 - a1
    if sweep and da < 0: da += 2 * math.pi
    if not sweep and da > 0: da -= 2 * math.pi
    return [(cx + rx * math.cos(a1 + da * j / n), cy + ry * math.sin(a1 + da * j / n)) for j in range(1, n + 1)]
def parse_path(d):
    toks = re.findall(r'[MLAZ]|-?[\d.]+(?:e-?\d+)?', d); i = 0; pts = []; closed = False; cur = None
    while i < len(toks):
        t = toks[i]
        if t == 'M': cur = (float(toks[i + 1]), float(toks[i + 2])); pts.append(cur); i += 3
        elif t == 'L': cur = (float(toks[i + 1]), float(toks[i + 2])); pts.append(cur); i += 3
        elif t == 'A':
            rx, ry, rot, la, sw, x, y = [float(v) for v in toks[i + 1:i + 8]]
            pts += svg_arc(cur, rx, ry, int(la), int(sw), (x, y)); cur = (x, y); i += 8
        elif t == 'Z': closed = True; i += 1
        else: raise ValueError(t)
    return pts, closed
svg_paths = []; svg_circles = []
for layer, body in re.findall(r'<g id="(\w+)"[^>]*>(.*?)</g>', svg_text, re.S):
    for tag, d, cx, cy, r in re.findall(r'<(path) d="([^"]+)"/>|<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)"/>', body):
        if tag == 'path': svg_paths.append((layer, *parse_path(d)))
        else: svg_paths.append((layer, [(float(cx) + float(r) * math.cos(2 * math.pi * j / 96), float(cy) + float(r) * math.sin(2 * math.pi * j / 96)) for j in range(96)], True)); svg_circles.append(2 * float(r))
check(len(svg_paths) == len(polys), 'SVG has the same number of shapes as the DXF (%d)' % len(svg_paths))
check(sorted(round(d, 4) for d in svg_circles) == sorted(circles), 'SVG circles have the same diameters as the DXF circles')
# match each closed SVG path to the DXF loop with the same box, then compare the curves point by point
worst = 0; matched = 0
dx_closed = [(p['layer'], expand(p)) for p in closed]
for layer, pts, cl in svg_paths:
    if not cl: continue
    flipped = [(x, H - y) for x, y in pts]
    bb = bbox(flipped)
    best = min(dx_closed, key=lambda q: sum(abs(u - v) for u, v in zip(bbox(q[1]), bb)) + (0 if q[0] == layer else 1e6))
    if sum(abs(u - v) for u, v in zip(bbox(best[1]), bb)) > 0.05: continue
    matched += 1
    step = max(1, len(flipped) // 400)
    worst = max(worst, max(dist_to_poly(p, best[1]) for p in flipped[::step]))
    step = max(1, len(best[1]) // 400)
    worst = max(worst, max(dist_to_poly(p, flipped) for p in best[1][::step]))
check(matched == len(closed), 'every SVG cut loop pairs with a DXF loop (%d of %d)' % (matched, len(closed)))
check(worst < 0.02, 'SVG arcs and DXF arcs trace the same curves: worst gap %.4f mm' % worst)
# ---------- PDF ----------
import subprocess, shutil
if not shutil.which('pdfinfo'): print('  skip PDF page check: pdfinfo (poppler) is not installed')
for paper, (pw, ph) in (('letter', (612.0, 792.0)), ('a4', (595.28, 841.89))) if shutil.which('pdfinfo') else ():
    f = glob.glob(D + '/*-templates-%s.pdf' % paper)[0]
    info = subprocess.run(['pdfinfo', f], capture_output=True, text=True).stdout
    pages = int(re.search(r'Pages:\s+(\d+)', info).group(1)) if info else -1
    size = re.search(r'Page size:\s+([\d.]+) x ([\d.]+) pts', info)
    check(pages >= 6 and size and abs(float(size.group(1)) - pw) < 0.5 and abs(float(size.group(2)) - ph) < 0.5, '%s PDF: %d pages of %s x %s pt' % (paper, pages, size.group(1) if size else '?', size.group(2) if size else '?'))
# ---------- STEP (3D model of the body) ----------
def parse_step(text):
    body = text[text.index('DATA;') + 5:text.rindex('ENDSEC;')]
    ents = {}
    for m in re.finditer(r'#(\d+)\s*=\s*(.*?);\s*(?=#\d+\s*=|$)', body, re.S):
        raw = ' '.join(m.group(2).split())
        k = re.match(r'([A-Z0-9_]+)\s*\((.*)\)$', raw)
        ents[int(m.group(1))] = (k.group(1), k.group(2)) if k else ('COMPLEX', raw)
    return ents
def refs(a): return [int(x) for x in re.findall(r'#(\d+)', a)]
def nums(a): return [float(x) for x in re.findall(r'[-+]?\d+\.\d*(?:[eE][-+]?\d+)?', a)]
def step_report(path, rolled):
    text = open(path).read()
    E = parse_step(text)
    kinds = {}
    for k, _ in E.values(): kinds[k] = kinds.get(k, 0) + 1
    print('STEP', os.path.basename(path), len(E), 'entities;', {k: kinds.get(k, 0) for k in ('PLANE', 'CYLINDRICAL_SURFACE', 'B_SPLINE_SURFACE_WITH_KNOTS', 'TOROIDAL_SURFACE', 'ADVANCED_FACE')})
    check(text.startswith('ISO-10303-21;') and re.search(r'SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)', text) is not None, 'a STEP file in millimeters')
    check(kinds.get('MANIFOLD_SOLID_BREP', 0) == 1 and kinds.get('CLOSED_SHELL', 0) == 1, 'one solid with one closed skin')
    pt = lambda i: nums(E[i][1])[-3:]
    def placement(i):  # AXIS2_PLACEMENT_3D -> (origin, axis direction)
        r = refs(E[i][1]); return pt(r[0]), (pt(r[1]) if len(r) > 1 else [0.0, 0.0, 1.0])
    T = design['body']['thickness']
    vz = [pt(refs(a)[0])[2] for k, a in E.values() if k == 'VERTEX_POINT']
    check(abs(min(vz)) < 1e-6 and abs(max(vz) - T) < 1e-6, 'back face at height 0, top face at %.3f mm (corners span %.4f to %.4f)' % (T, min(vz), max(vz)))
    cyl = []
    for k, a in E.values():
        if k == 'CYLINDRICAL_SURFACE':
            o, ax = placement(refs(a)[0]); cyl.append((o, ax, nums(a.split(',')[-1])[0]))
    upright = [(o, r) for o, ax, r in cyl if abs(abs(ax[2]) - 1) < 1e-9]
    def has_cyl(x, y, r): return any(abs(o[0] - x) < 1e-4 and abs(o[1] - y) < 1e-4 and abs(rr - r) < 1e-6 for o, rr in upright)
    nk = design['neck']
    heel = nk['scale'] - nk['nutToHeel']; s0 = heel + nk['screwFromHeelEnd']; sa = nk['screwAcross'] / 2
    screws = [(sx, sy) for sy in (s0, s0 + nk['screwAlong']) for sx in (-sa, sa)]
    check(all(has_cyl(x, y, nk['screwBodyHole'] / 2) for x, y in screws), 'four neck screw holes are true cylinders, %.2f mm across, where the neck numbers put them' % nk['screwBodyHole'])
    check(all(has_cyl(c['x'], c['y'], c['d'] / 2) for c in design['controls']), '%d control holes are true cylinders at their places and sizes' % len(design['controls']))
    R = nk['heelCornerR']; k = (nk['heelWidth'] - nk['nutWidth']) / 2 / nk['nutToHeel']
    cx = (nk['nutWidth'] + (nk['heelWidth'] - nk['nutWidth']) * (nk['scale'] - (heel + R)) / nk['nutToHeel']) / 2 - R * math.hypot(1, k)
    if R > 0.05: check(has_cyl(-cx, heel + R, R) and has_cyl(cx, heel + R, R), 'neck pocket corners are true %.3f mm arcs that touch the end wall and the pocket\'s tapered sides (centers %.3f mm apart)' % (R, 2 * cx))
    floors = []
    for k, a in E.values():
        if k == 'PLANE':
            o, ax = placement(refs(a)[0])
            if abs(abs(ax[2]) - 1) < 1e-9: floors.append(o[2])
    want = [('neck pocket', T - nk['pocketDepth'])] + [('pickup cavity', T - p['depth']) for p in design['pickups']] + [(c['name'], c['depth'] if c['side'] == 'back' else T - c['depth']) for c in design['cavities']]
    miss = [n for n, zf in want if not any(abs(f - zf) < 1e-6 for f in floors)]
    check(not miss, 'a flat, level floor at the stated depth of every pocket (%d pockets)%s' % (len(want), '' if not miss else ': missing ' + ', '.join(miss)))
    return kinds.get('ADVANCED_FACE', 0)
steps = sorted(f for f in glob.glob(D + '/*-body-*.step') if 'nopockets' not in f and 'smooth' not in f)
for f in glob.glob(D + '/*-body-nopockets.step'):
    bare = parse_step(open(f).read()); bk = [k for k, _ in bare.values()]
    print('STEP', os.path.basename(f), len(bare), 'entities')
    def upright(a):
        r = refs(bare[refs(a)[0]][1]); ax = nums(bare[r[1]][1])[-3:] if len(r) > 1 else [0.0, 0.0, 1.0]
        return abs(abs(ax[2]) - 1) < 1e-9
    stand = sum(1 for k, a in bare.values() if k == 'CYLINDRICAL_SURFACE' and upright(a))
    check(bk.count('MANIFOLD_SOLID_BREP') == 1 and stand == 0, 'the contours-only model is one solid with no holes or pocket corners in it (no upright cylinders; a rolled arm bevel is a cylinder lying on its side)')
if not steps: print('  skip STEP checks: no 3D model was saved')
else:
    curved = {('rolled' if 'rolled' in f else 'square'): step_report(f, 'rolled' in f) for f in steps}
    # a roundover is one extra face along every piece of the outline, on the top and on the back
    # (less any straight edge between two sharp corners, which is left square)
    if len(curved) == 2: check(curved['rolled'] - curved['square'] >= 20 and (curved['rolled'] - curved['square']) % 2 == 0, 'the rolled-edge file carries the roundover faces the square-edged file lacks (%d faces against %d: %d more, the same number on the top as on the back)' % (curved['rolled'], curved['square'], curved['rolled'] - curved['square']))
    gmsh_volume = {}
    try:
        import gmsh
    except Exception:
        gmsh = None; print('  skip the gmsh measurement: the gmsh Python package is not installed (or cannot load)')
    if gmsh:
        # the outline's true extent, from the design's own Bezier points
        nodes = design['outline']['nodes']
        if design['outline'].get('symmetric'):
            nodes = nodes + [dict(n, x=-n['x'], ix=-n['ox'], ox=-n['ix'], iy=n['oy'], oy=n['iy']) for n in reversed(nodes[1:-1])]
            nodes[0] = dict(nodes[0], x=0, ix=-nodes[0]['ox'], iy=nodes[0]['oy'])
            m = len(design['outline']['nodes']) - 1; nodes[m] = dict(nodes[m], x=0, ox=-nodes[m]['ix'], oy=nodes[m]['iy'])
        xs, ys = [], []
        for i, a in enumerate(nodes):
            b = nodes[(i + 1) % len(nodes)]
            P = [(a['x'], a['y']), (a['x'] + a['ox'], a['y'] + a['oy']), (b['x'] + b['ix'], b['y'] + b['iy']), (b['x'], b['y'])]
            for j in range(2001):
                t = j / 2000.0; u = 1 - t
                xs.append(u ** 3 * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t ** 3 * P[3][0])
                ys.append(u ** 3 * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t ** 3 * P[3][1])
        sq = [f for f in steps if 'square' in f]
        for f in steps:
            gmsh.initialize(); gmsh.option.setNumber('General.Terminal', 0)
            gmsh.model.occ.importShapes(f); gmsh.model.occ.synchronize()
            vols = gmsh.model.getEntities(3)
            check(len(vols) == 1, 'gmsh opens %s as one solid' % os.path.basename(f))
            bb = gmsh.model.getBoundingBox(*vols[0]); vol = gmsh.model.occ.getMass(*vols[0])
            gmsh.finalize()
            gmsh_volume['square' if 'square' in f else 'rolled'] = vol
            T = design['body']['thickness']
            contours = design['contours']['arm']['on'] or design['contours']['belly']['on']
            print('  gmsh: volume %.0f mm^3, box x %.3f to %.3f, y %.3f to %.3f, z %.3f to %.3f' % (vol, bb[0], bb[3], bb[1], bb[4], bb[2], bb[5]))
            if f not in (sq or steps)[:1]: continue
            if contours: print('  (with an arm bevel or belly cut, gmsh reports a loose box around their curved faces, so only the volume is checked)')
            else: check(abs(bb[0] - min(xs)) < 0.01 and abs(bb[3] - max(xs)) < 0.01 and abs(bb[1] - min(ys)) < 0.01 and abs(bb[4] - max(ys)) < 0.01 and abs(bb[2]) < 0.01 and abs(bb[5] - T) < 0.01, 'gmsh measures the model at the outline\'s true size and the body thickness')
            check(0.5 * (max(xs) - min(xs)) * (max(ys) - min(ys)) * T < vol < (max(xs) - min(xs)) * (max(ys) - min(ys)) * T, 'gmsh volume is a believable share of the blank (%.0f%%)' % (100 * vol / ((max(xs) - min(xs)) * (max(ys) - min(ys)) * T)))
# ---------- STL (3D model of the body as a mesh) ----------
import struct
stls = glob.glob(D + '/*-body.stl')
if not stls: print('  skip STL checks: no STL was saved')
for f in stls:
    raw = open(f, 'rb').read()
    n = struct.unpack_from('<I', raw, 80)[0]
    print('STL', os.path.basename(f), n, 'facets, %.1f MB' % (len(raw) / 1e6))
    check(len(raw) == 84 + 50 * n and not raw[:5] == b'solid', 'a well-formed binary STL')
    edges = {}; vol = 0.0; lo = [1e9] * 3; hi = [-1e9] * 3
    for i in range(n):
        v = struct.unpack_from('<9f', raw, 84 + 50 * i + 12)
        a, b, c = v[0:3], v[3:6], v[6:9]
        vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
        for p in (a, b, c):
            for k in range(3):
                if p[k] < lo[k]: lo[k] = p[k]
                if p[k] > hi[k]: hi[k] = p[k]
        for p, q in ((a, b), (b, c), (c, a)):
            if edges.get((q, p), 0) > 0:
                edges[(q, p)] -= 1
                if edges[(q, p)] == 0: del edges[(q, p)]
            else: edges[(p, q)] = edges.get((p, q), 0) + 1
    check(len(edges) == 0, 'the mesh is closed: every facet edge is shared with one neighbor (%d without)' % len(edges))
    T = design['body']['thickness']
    onodes = design['outline']['nodes']
    if design['outline'].get('symmetric'):
        m = len(onodes) - 1
        full = [dict(onodes[0], x=0, ix=-onodes[0]['ox'], iy=onodes[0]['oy'])] + onodes[1:m] + [dict(onodes[m], x=0, ox=-onodes[m]['ix'], oy=onodes[m]['iy'])]
        onodes = full + [dict(q, x=-q['x'], ix=-q['ox'], ox=-q['ix'], iy=q['oy'], oy=q['iy']) for q in reversed(full[1:m])]
    ex, ey = [], []
    for i, a in enumerate(onodes):
        b = onodes[(i + 1) % len(onodes)]
        P = [(a['x'], a['y']), (a['x'] + a['ox'], a['y'] + a['oy']), (b['x'] + b['ix'], b['y'] + b['iy']), (b['x'], b['y'])]
        for j in range(2001):
            t = j / 2000.0; u = 1 - t
            ex.append(u ** 3 * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t ** 3 * P[3][0])
            ey.append(u ** 3 * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t ** 3 * P[3][1])
    check(abs(lo[0] - min(ex)) < 0.05 and abs(hi[0] - max(ex)) < 0.05 and abs(lo[1] - min(ey)) < 0.05 and abs(hi[1] - max(ey)) < 0.05, 'the mesh is the outline\'s true size: %.2f x %.2f mm (outline %.2f x %.2f)' % (hi[0] - lo[0], hi[1] - lo[1], max(ex) - min(ex), max(ey) - min(ey)))
    check(abs(lo[2]) < 1e-4 and abs(hi[2] - T) < 1e-4, 'back at height 0, top at %.3f mm' % T)
    if steps and gmsh_volume.get('rolled'): check(abs(vol / gmsh_volume['rolled'] - 1) < 1e-4, 'mesh volume %.0f mm^3 matches the STEP solid as gmsh measures it (%.0f), within %.4f%%' % (vol, gmsh_volume['rolled'], abs(vol / gmsh_volume['rolled'] - 1) * 100))
    else: print('  mesh volume %.0f mm^3 (no gmsh measurement of the STEP to compare with)' % vol)
# ---------- CNC vectors (pockets and holes at true position) ----------
packs = glob.glob(D + '/*-cnc-vectors.zip')
if not packs: print('  skip CNC vector checks: no vector pack was saved')
for f in packs:
    cz = zipfile.ZipFile(f); cn = cz.namelist()
    print('CNC', os.path.basename(f), cn)
    check(cz.testzip() is None and any(n.endswith('-cnc-top.dxf') for n in cn) and 'READ-ME.txt' in cn, 'pack holds a top DXF and a read-me')
    note = cz.read('READ-ME.txt').decode()
    T = design['body']['thickness']; nk = design['neck']
    heel = nk['scale'] - nk['nutToHeel']; s0 = heel + nk['screwFromHeelEnd']; sa = nk['screwAcross'] / 2
    for side, sign in (('top', 1), ('back', -1)):
        names = [n for n in cn if n.endswith('-cnc-%s.dxf' % side)]
        if not names: print('  no %s file (nothing is cut from that side)' % side); continue
        chead, cpolys = parse_dxf(cz.read(names[0]).decode())
        check(chead.get('$INSUNITS') == '4', '%s file is in millimeters' % side)
        layers = sorted(set(p['layer'] for p in cpolys))
        check(all(l in note for l in layers), 'every layer of the %s file is explained in the read-me (%d layers)' % (side, len(layers)))
        circs = [p for p in cpolys if p.get('circle')]
        want = [(sign * sx, sy) for sy in (s0, s0 + nk['screwAlong']) for sx in (-sa, sa)]
        got = [p for p in circs if p['layer'].startswith('THROUGH_NECK_SCREW')]
        check(len(got) == 4 and all(any(abs(p['c'][0] - x) < 1e-4 and abs(p['c'][1] - y) < 1e-4 and abs(p['r'] - nk['screwBodyHole'] / 2) < 1e-4 for p in got) for x, y in want), '%s file: four neck screw circles at the positions and size the neck numbers give' % side)
        check(all(any(abs(p['c'][0] - sign * c['x']) < 1e-4 and abs(p['c'][1] - c['y']) < 1e-4 and abs(p['r'] - c['d'] / 2) < 1e-4 for p in circs) for c in design['controls']), '%s file: control holes at their places%s' % (side, ' (mirrored across the centerline)' if sign < 0 else ''))
        if side == 'top':
            pk = [p for p in cpolys if p['layer'] == 'TOP_NECK_POCKET_%.2fMM_DEEP' % nk['pocketDepth']]
            check(len(pk) == 1, 'neck pocket is on a layer named for its depth (%.2f mm)' % nk['pocketDepth'])
            if pk:
                e = expand(pk[0]); b = bbox(e)
                check(abs(b[1] - heel) < 1e-4, 'neck pocket end wall is on the heel line (y = %.3f)' % heel)
                low = [q for q in e if q[1] < heel + 1e-3]
                # the pocket's sides follow the neck's taper, so each corner arc meets a wall that leans by the taper's angle
                lean = math.atan((nk['heelWidth'] - nk['nutWidth']) / 2 / nk['nutToHeel'])
                flat = nk['heelWidth'] - 2 * nk['heelCornerR'] * math.tan((math.pi / 2 + lean) / 2)
                check(abs((max(q[0] for q in low) - min(q[0] for q in low)) - flat) < 0.005, 'no offset built in: the pocket end wall is the heel width less its two corners, %.3f mm' % flat)
            for i, pu in enumerate(design['pickups']):
                check(any(('_%.2fMM_DEEP' % pu['depth']) in l and l.startswith('TOP_') for l in layers), 'pickup %d: a top layer at its depth, %.2f mm' % (i + 1, pu['depth']))
        else:
            for c in design['cavities']:
                if c['side'] != 'back': continue
                m = [p for p in cpolys if p['layer'].startswith('BACK_') and ('_%.2fMM_DEEP' % min(c['depth'], T)) in p['layer'] and not p.get('circle')]
                # a rounded rectangle, possibly turned: its box is centered on it and its area does not change
                bs = [(bbox(expand(p)), area(expand(p))) for p in m]
                want_area = c['w'] * c['h'] - (4 - math.pi) * c['r'] ** 2
                check(any(abs((b[0] + b[2]) / 2 + c['x']) < 0.02 and abs((b[1] + b[3]) / 2 - c['y']) < 0.02 and abs(ar - want_area) < 0.5 for b, ar in bs), 'back file: %s mirrored across the centerline, at its depth and size' % c['name'])
# the headstock's own file, with the tuner holes: positions worked out here from the saved design's numbers
for f in glob.glob(D + '/tuners-cnc-pack.zip'):
    nd = json.load(open(D + '/neck-design.json')); hd = nd['neck']['head']; tu = hd['tuners']
    tz = zipfile.ZipFile(f)
    hn = [n for n in tz.namelist() if n.endswith('-cnc-headstock.dxf')]
    check(len(hn) == 1, 'the vector pack has one headstock file')
    if hn:
        hh, hp = parse_dxf(tz.read(hn[0]).decode())
        circles = [p for p in hp if p.get('r') and 'TUNER' in p['layer']]
        rows = [(-1, 3), (1, 3)] if tu['layout'] == '3+3' else [((1 if tu['side'] == 'treble' else -1), 6)]
        want = [(sg * (tu['inFirst'] + (tu['inLast'] - tu['inFirst']) * k / (n - 1)), lead_of(nd['neck'])[1] + tu['first'] + k * tu['pitch']) for sg, n in rows for k in range(n)]
        check(len(circles) == len(want) and all(abs(p['r'] - tu['hole'] / 2) < 1e-4 for p in circles), 'headstock file: %d tuner holes, %.2f mm across, as true circles' % (len(circles), tu['hole']))
        check(all(any(abs(p['c'][0] - x) < 1e-4 and abs(p['c'][1] - y) < 1e-4 for p in circles) for x, y in want), 'each tuner hole is where the design\'s numbers put it, measured from the nut line and the centerline')
        check(all(p['layer'] == 'THROUGH_TUNER_%.2fMM_HOLE' % tu['hole'] for p in circles), 'on a layer named with the hole\'s size')
        outl = [p for p in hp if p['layer'] == 'HEADSTOCK_OUTLINE']
        far = lead_of(nd['neck'])[1] + max(n['y'] for n in hd['outline']['nodes'])
        if outl and outl[0].get('v'):
            ys = [q[1] for q in outl[0]['v']]
            check(abs(min(ys)) < 0.05 and abs(max(ys) - far) < 0.6, 'the headstock outline stands on the nut line and is %.1f mm long' % (max(ys) - min(ys)))
        else:
            check(len(outl) == 1, 'the headstock outline is one closed path')

# the neck's own file, with the truss rod channel: places worked out here from the saved design's numbers
for f in glob.glob(D + '/truss-cnc-pack.zip'):
    td = json.load(open(D + '/truss-design.json')); tn = td['neck']; tr = tn['truss']
    tz = zipfile.ZipFile(f)
    nn = [n for n in tz.namelist() if n.endswith('-cnc-neck.dxf')]
    print('CNC', os.path.basename(f))
    check(len(nn) == 1, 'the vector pack has one neck file')
    if nn:
        nh, npolys = parse_dxf(tz.read(nn[0]).decode())
        def span(p): xs = [q[0] for q in p['v']]; ys = [q[1] for q in p['v']]; return min(xs), max(xs), min(ys), max(ys)
        ch = [p for p in npolys if p['layer'].startswith('TOP_TRUSS_ROD_CHANNEL')]
        check(len(ch) == 1 and ch[0]['layer'] == 'TOP_TRUSS_ROD_CHANNEL_%.2fMM_WIDE_%.2fMM_DEEP' % (tr['width'], tr['depth']), 'neck file: one truss rod channel, on a layer named with its width and depth')
        if ch:
            x0, x1, y0, y1 = span(ch[0])
            check(abs(x0 + tr['width'] / 2) < 1e-4 and abs(x1 - tr['width'] / 2) < 1e-4, 'the channel is %.2f mm wide, centered on the centerline' % (x1 - x0))
            check(abs(y1 + tr['fromNut']) < 1e-4 and abs(y0 + tr['fromNut'] + tr['length']) < 1e-4, 'it runs from %.2f to %.2f mm from the nut line, toward the heel' % (-y1, -y0))
            check(all(abs(q[2]) < 1e-9 for q in ch[0]['v']) and len(ch[0]['v']) == 4, 'with four straight sides')
        ac = [p for p in npolys if p['layer'].startswith('TOP_TRUSS_ROD_ADJUSTER_POCKET')]
        if tr['accessWidth'] > 0 and tr['accessLength'] > 0 and tr['accessDepth'] > 0:
            check(len(ac) == 1 and ac[0]['layer'] == 'TOP_TRUSS_ROD_ADJUSTER_POCKET_%.2fMM_WIDE_%.2fMM_DEEP' % (tr['accessWidth'], tr['accessDepth']), 'one pocket for the adjuster, on a layer named with its width and depth')
            if ac:
                x0, x1, y0, y1 = span(ac[0])
                past = lead_of(tn)[0]   # the fretboard's end past the nut line
                want = (-tr['fromNut'], past + tr['accessLength']) if tr['adjust'] != 'heel' else (-tr['fromNut'] - tr['length'] - tr['accessLength'], -tr['fromNut'] - tr['length'])
                check(abs(x1 - x0 - tr['accessWidth']) < 1e-4 and abs(y0 - want[0]) < 1e-4 and abs(y1 - want[1]) < 1e-4, ('the pocket is %.2f mm wide and carries on %.2f mm from the heel end of the channel' % (x1 - x0, y1 - y0)) if tr['adjust'] == 'heel' else ('the pocket is %.2f mm wide and runs from the channel to %.2f mm past the end of the fretboard, which is %.2f mm past the nut line' % (x1 - x0, y1 - past, past)))
        ol = [p for p in npolys if p['layer'] == 'NECK_OUTLINE']
        check(len(ol) == 1, 'the neck outline is one closed path')
        if ol:
            x0, x1, y0, y1 = span(ol[0])
            ny = lead_of(tn)[1]; nw = tn['nutWidth'] - (tn['heelWidth'] - tn['nutWidth']) * ny / tn['nutToHeel']
            check(abs(y1 - ny) < 1e-4 and abs(y0 + tn['nutToHeel']) < 1e-4, 'the neck outline runs from where the headstock begins to the end of the heel, %.2f mm' % (y1 - y0))
            top = [q for q in ol[0]['v'] if abs(q[1] - ny) < 1e-4]
            check(len(top) == 2 and abs(abs(top[0][0] - top[1][0]) - nw) < 1e-3, 'and is as wide there as the fretboard\'s edges carried on, %.3f mm' % nw)

for f in glob.glob(D + '/*-cnc-vectors-inch.zip'):
    iz = zipfile.ZipFile(f)
    ihead, ipolys = parse_dxf(iz.read([n for n in iz.namelist() if n.endswith('-cnc-top.dxf')][0]).decode())
    print('CNC', os.path.basename(f))
    check(ihead.get('$INSUNITS') == '1', 'inch pack: the top file says it is in inches')
    nk = design['neck']; r_in = nk['screwBodyHole'] / 2 / IN
    sc = [p for p in ipolys if p.get('circle') and p['layer'].startswith('THROUGH_NECK_SCREW')]
    heel = nk['scale'] - nk['nutToHeel']; s0 = heel + nk['screwFromHeelEnd']; sa = nk['screwAcross'] / 2
    check(len(sc) == 4 and all(abs(p['r'] - r_in) < 1e-5 for p in sc) and any(abs(p['c'][0] - sa / IN) < 1e-4 and abs(p['c'][1] - s0 / IN) < 1e-4 for p in sc), 'inch pack: neck screw circles are %.4f in across, at the neck\'s positions in inches' % (2 * r_in))
    check(any(p['layer'] == 'TOP_NECK_POCKET_%.4fIN_DEEP' % (nk['pocketDepth'] / IN) for p in ipolys), 'inch pack: the neck pocket layer gives its depth in inches (%.4f)' % (nk['pocketDepth'] / IN))
# ---------- the trial project file for PureCut CNC: read here as plain JSON, against the design and the top DXF ----------
for f in glob.glob(D + '/*-purecut-project.zip'):
    pz = zipfile.ZipFile(f); pn = pz.namelist()
    print('PURECUT', os.path.basename(f), pn)
    cam = [n for n in pn if n.endswith('.camj')]
    check(pz.testzip() is None and len(cam) == 1 and 'READ-ME.txt' in pn, 'pack holds one project file and a read-me')
    P = json.loads(pz.read(cam[0]).decode()); T = design['body']['thickness']; nk = design['neck']
    check(P['meta']['units'] == 'mm' and P['tools'] == [] and P['operations'] == [], 'project is in millimeters and carries no bits or toolpaths')
    defs = P['featureDefinitions']; feats = P['features']
    def circ(ft):
        pr = defs[ft['definitionId']]['profile']; sg = pr['segments']
        return (sg[0]['center']['x'], sg[0]['center']['y'], math.hypot(pr['start']['x'] - sg[0]['center']['x'], pr['start']['y'] - sg[0]['center']['y'])) if len(sg) == 1 and sg[0]['type'] == 'circle' else None
    def verts(ft): pr = defs[ft['definitionId']]['profile']; return [(pr['start']['x'], pr['start']['y'])] + [(q['to']['x'], q['to']['y']) for q in pr['segments']]
    # where the body's box sits, from the DXF outline of the vector pack saved from the same design
    packs_mm = glob.glob(D + '/*-cnc-vectors.zip')
    if packs_mm:
        cz = zipfile.ZipFile(packs_mm[0]); _, tp = parse_dxf(cz.read([n for n in cz.namelist() if n.endswith('-cnc-top.dxf')][0]).decode())
        ob = bbox(expand([p for p in tp if p['layer'] == 'BODY_OUTLINE'][0])); x0, y1 = ob[0], ob[3]
        st = bbox([(0, 0)] + [(q['to']['x'], q['to']['y']) for q in P['stock']['profile']['segments']])
        check(abs(st[2] - (ob[2] - ob[0])) < 0.02 and abs(st[3] - (ob[3] - ob[1])) < 0.02 and abs(P['stock']['thickness'] - T) < 1e-6, 'stock is the body outline\'s box, %.2f x %.2f, and the body\'s thickness, %.2f mm' % (st[2], st[3], T))
        heel = nk['scale'] - nk['nutToHeel']; s0 = heel + nk['screwFromHeelEnd']; sa = nk['screwAcross'] / 2
        cs = [(ft, circ(ft)) for ft in feats if circ(ft)]
        want = [(sx - x0, y1 - sy) for sy in (s0, s0 + nk['screwAlong']) for sx in (-sa, sa)]
        hit = [[(ft, c) for ft, c in cs if abs(c[0] - X) < 0.02 and abs(c[1] - Y) < 0.02 and abs(c[2] - nk['screwBodyHole'] / 2) < 1e-4] for X, Y in want]
        check(all(len(h) == 1 for h in hit) and all(defs[h[0][0]['definitionId']]['operation'] == 'subtract' and abs(h[0][0]['z_top'] - T) < 1e-6 and h[0][0]['z_bottom'] == 0 for h in hit if h), 'four neck screw holes, once each, at the neck numbers\' places and size, cut right through')
        check(all(any(abs(c[0] - (k['x'] - x0)) < 0.02 and abs(c[1] - (y1 - k['y'])) < 0.02 and abs(c[2] - k['d'] / 2) < 1e-4 for ft, c in cs) for k in design['controls']), 'control holes at their places seen from the top (y turned over, not mirrored)')
        pk = [ft for ft in feats if ft['name'].startswith('Neck pocket')]
        check(len(pk) == 1 and abs(pk[0]['z_top'] - T) < 1e-6 and abs(pk[0]['z_bottom'] - (T - nk['pocketDepth'])) < 1e-6 and pk[0]['authoringFace'] == 'top', 'neck pocket runs from the top face down %.2f mm' % nk['pocketDepth'])
        if pk: check(abs(max(q[1] for q in verts(pk[0])) - (y1 - heel)) < 0.02, 'neck pocket end wall is on the heel line')
        for c in design['cavities']:
            if c['side'] != 'back': continue
            m = [ft for ft in feats if ft['authoringFace'] == 'bottom' and defs[ft['definitionId']]['operation'] == 'subtract' and not circ(ft)]
            found = False
            for ft in m:
                b = bbox(verts(ft))
                if abs((b[0] + b[2]) / 2 - (c['x'] - x0)) < 0.6 and abs((b[1] + b[3]) / 2 - (y1 - c['y'])) < 0.6 and ft['z_bottom'] == 0 and abs(ft['z_top'] - min(c['depth'], T)) < 1e-6: found = True
            check(found, 'back: %s in its true place seen from the top, from the back face up %.2f mm' % (c['name'], min(c['depth'], T)))
        check(any(su['orientation'] == {'axis': 'y', 'angleDeg': 180} for su in P['setups']) == any(c['side'] == 'back' for c in design['cavities']), 'a setup that turns the body over about its long axis, when something is cut from the back')
    check(not any(defs[ft['definitionId']]['operation'] != 'construction' for ft in feats if 'no depth entered' in ft['name']), 'holes with no depth entered cut nothing')
# ---------- STEP (3D model of the neck) ----------
for f in glob.glob(D + '/*-neck.step'):
    N = parse_step(open(f).read()); nkinds = [k for k, _ in N.values()]
    print('STEP', os.path.basename(f), len(N), 'entities')
    check(nkinds.count('MANIFOLD_SOLID_BREP') == 1, 'the neck is one solid')
    vs = [nums(N[refs(a)[0]][1])[-3:] for k, a in N.values() if k == 'VERTEX_POINT']
    nd = json.load(open(os.path.join(D, 'neck-design.json'))) if os.path.exists(os.path.join(D, 'neck-design.json')) else design  # the design as it was when the neck was saved
    nk = nd['neck']; T = nd['body']['thickness']
    ys = [v[1] for v in vs]; zs = [v[2] for v in vs]; xs = [v[0] for v in vs]
    head = nk.get('head') or {}
    if head.get('on'):
        flat = head.get('kind') == 'flat'  # a flat headstock is level with the neck, its face stepped down
        ang = 0.0 if flat else math.radians(head['angle']); far = max(n['y'] for n in head['outline']['nodes'])
        check(abs(min(ys) - (nk['scale'] - nk['nutToHeel'])) < 1e-4 and abs(max(ys) - (nk['scale'] + lead_of(nk)[1] + far * math.cos(ang))) < 0.6, 'it runs from the end of the heel to the tip of the headstock, %.1f mm past the nut' % (max(ys) - nk['scale']))
        check(abs(max(zs) - (T + nk['heelStandProud'])) < 1e-4, 'its flat top stands %.3f mm above the body' % nk['heelStandProud'])
        low = T + nk['heelStandProud'] - far * math.sin(ang) - head['thickness'] * math.cos(ang) - (head.get('drop', 0) if flat else 0)
        check(abs(min(zs) - low) < 0.6, 'the tip of the headstock hangs %.1f mm below the top: its angle and thickness are right' % (T + nk['heelStandProud'] - min(zs)))
    else:
        check(abs(max(ys) - nk['scale'] - lead_of(nk)[1]) < 1e-4 and abs(min(ys) - (nk['scale'] - nk['nutToHeel'])) < 1e-4, 'it runs from the end of the fretboard, past the nut, to the end of the heel, %.2f mm' % (max(ys) - min(ys)))
        check(abs(max(zs) - (T + nk['heelStandProud'])) < 1e-4 and abs(min(zs) - (T - nk['pocketDepth'])) < 1e-4, 'its flat top stands %.3f mm above the body and its heel sits on the pocket floor' % nk['heelStandProud'])
    heel_x = [v[0] for v in vs if v[1] < nk['scale'] - nk['nutToHeel'] + nk['pocketLength'] + 1e-6]
    hk = (nk['heelWidth'] - nk['nutWidth']) / 2 / nk['nutToHeel']; hR = nk['heelCornerR']; hy = nk['scale'] - nk['nutToHeel']
    def half_at(y): return (nk['nutWidth'] + (nk['heelWidth'] - nk['nutWidth']) * (nk['scale'] - y) / nk['nutToHeel']) / 2
    widest = 2 * (half_at(hy + hR) - hR * math.hypot(1, hk) + hR)   # the rounded corners bulge to here, just short of the full heel width
    check(abs((max(heel_x) - min(heel_x)) - widest) < 2e-3 and all(abs(v[0]) <= half_at(v[1]) + 1e-3 for v in vs if v[1] < hy + nk['pocketLength'] + 1e-6), 'the heel is the pocket\'s shape: %.3f mm at its widest and nowhere wider than the neck\'s taper' % widest)
# ---------- a pickguard's own file, against the design it came from and against the top file ----------
pg = os.path.join(D, 'plates', 'plates.zip')
if not os.path.exists(pg): print('  skip pickguard checks: none was saved')
else:
    pd = json.load(open(os.path.join(D, 'plates', 'design.json'))); pz = zipfile.ZipFile(pg); pn = pz.namelist()
    print('PLATE', pn)
    def inside(p, e):
        c = False; n = len(e)
        for i in range(n):
            a, b = e[i], e[(i + 1) % n]
            if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        return c
    def mm(text): # the file says its unit; everything is compared in millimeters
        h, polys = parse_dxf(text); k = {'1': IN, '4': 1.0}[h['$INSUNITS']]
        for q in polys:
            q['v'] = [[v[0] * k, v[1] * k, v[2]] for v in q['v']]
            if q.get('circle'): q['c'] = [q['c'][0] * k, q['c'][1] * k]; q['r'] *= k
        return polys
    pp = mm(pz.read([n for n in pn if n.endswith('-cnc-plate1.dxf')][0]).decode())
    tp = mm(pz.read([n for n in pn if n.endswith('-cnc-top.dxf')][0]).decode())
    note = pz.read('READ-ME.txt').decode()
    check(all(q['layer'] in note for q in pp), 'every layer of the plate file is explained in the read-me')
    outs = [expand(q) for q in pp if q['layer'] == 'PLATE_OUTLINE']
    check(len(outs) == 1 and all(q['closed'] for q in pp), 'one closed outline')
    edge = outs[0]; circ = [q for q in pp if q.get('circle')]; opens = [q for q in pp if q['layer'] == 'THROUGH_PICKUP_OPENING']
    check(all(inside(q['c'], edge) and dist_to_poly(q['c'], edge) > q['r'] + 0.5 for q in circ), '%d holes, every one clear of the edge' % len(circ))
    check(len(opens) == len(pd['pickups']) and all(inside(v, edge) for q in opens for v in expand(q)), '%d pickup openings, all inside the plate' % len(opens))
    parts = [c for c in pd['controls'] if c.get('mount')]
    check(len(parts) > 0 and all(any(math.hypot(q['c'][0] - c['x'], q['c'][1] - c['y']) < 5e-4 and abs(q['r'] - c['d'] / 2) < 5e-4 for q in circ) for c in parts), 'a hole for each of its %d parts, at its place and size' % len(parts))
    check(not any(q.get('circle') and math.hypot(q['c'][0] - c['x'], q['c'][1] - c['y']) < 5 for q in tp for c in parts), 'no hole in the body file for a part that hangs from the plate')
    rout = [q for q in tp if q['layer'].startswith('TOP_CONTROL_CAVITY')]
    check(len(rout) == 1, 'one control rout in the top file: ' + ', '.join(q['layer'] for q in rout))
    r = expand(rout[0]); m = re.search(r'_([\d.]+)(MM|IN)_DEEP', rout[0]['layer']); deep = float(m.group(1)) * (IN if m.group(2) == 'IN' else 1)
    check(all(inside((c['x'], c['y']), r) and dist_to_poly((c['x'], c['y']), r) > c['dia'] / 2 + 1 for c in parts if c['shape'] == 'round'), 'each round part has over 1 mm of air beside it in the rout')
    check(all(c['depth'] + 1 < deep for c in parts), 'and over 1 mm under it (%.2f mm deep)' % deep)
    check(all(inside(v, edge) for v in r), 'the plate covers the whole rout')
    check(any(q['layer'].startswith('TOP_WIRING_CHANNEL') for q in tp), 'the wiring channel is in the top file')
print('ALL OK' if ok else 'PROBLEMS FOUND')
sys.exit(0 if ok else 1)
