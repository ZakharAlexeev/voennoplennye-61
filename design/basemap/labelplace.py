"""Расстановка подписей без наложений (общая для макетов и тайлов).

Порядок: море и реки (стоят где задано) -> государства (сдвигаются с пунктов городов)
-> зоны -> столицы -> города -> малые города. Для пункта перебираются 8 мест вокруг
кружка; если ни одно не свободно, подпись малого города снимается, а у столицы
и города остаётся место с наименьшим наложением.
"""
import os, math
from PIL import ImageFont
from shapely.geometry import Polygon, Point, box as sbox
from shapely.ops import unary_union
from shapely import prepared

_FONT_DIRS = [os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts'), os.path.expanduser('~/.fonts')]
_FILES = {('narrow', 400): 'pt-sans-narrow-cyrillic-400-normal.ttf', ('narrow', 700): 'pt-sans-narrow-cyrillic-700-normal.ttf',
          ('italic', 400): 'pt-sans-cyrillic-400-italic.ttf'}
_cache = {}

def text_w(s, size, kind='narrow', weight=400, spacing=0.0):
    key = (kind, weight, round(size * 4))
    if key not in _cache:
        for d in _FONT_DIRS:
            p = os.path.join(d, _FILES[(kind, weight)])
            if os.path.exists(p):
                _cache[key] = ImageFont.truetype(p, size=max(1, round(size * 4)))  # 4x для точности
                break
        else:
            _cache[key] = None
    f = _cache[key]
    w = f.getlength(s) / 4 if f else len(s) * size * (0.5 if weight == 400 else 0.56)
    return w + spacing * max(0, len(s) - 1)

def _box(x, y, w, size, anchor):
    x0 = x if anchor == 'start' else (x - w if anchor == 'end' else x - w / 2)
    return (x0 - 1.5, y - size * 0.78 - 1.5, x0 + w + 1.5, y + size * 0.22 + 1.5)

def _ov(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))

def place(items, W, H, keep_out=()):
    """items: dict(kind, name, x, y, size, weight, spacing, font, r).
    kind: sea | river | country | zone | capital | city | town.
    Возвращает те же dict с x, y (базовая линия), anchor; снятые подписи не возвращаются.
    keep_out: прямоугольники (x0, y0, x1, y1), куда подписи нельзя ставить (поля листа, значки)."""
    boxes = list(keep_out)
    dots = [(it['x'] - it.get('r', 0) - 1, it['y'] - it.get('r', 0) - 1, it['x'] + it.get('r', 0) + 1, it['y'] + it.get('r', 0) + 1)
            for it in items if it['kind'] in ('capital', 'city', 'town')]
    out = []
    rank = {'sea': 0, 'river': 1, 'country': 2, 'zone': 3, 'capital': 4, 'city': 5, 'town': 6}
    for it in sorted(items, key=lambda i: rank[i['kind']]):
        w = text_w(it['name'], it['size'], it['font'], it['weight'], it['spacing'])
        s, x, y, k = it['size'], it['x'], it['y'], it['kind']
        if k in ('sea', 'river'):
            a = 'middle' if k == 'sea' else 'start'
            b = _box(x, y, w, s, a); boxes.append(b); out.append({**it, 'anchor': a}); continue
        if k in ('country', 'zone'):
            if not (0 <= x <= W and 0 <= y <= H): continue          # центр государства за рамкой — не подписываем
            lo, hi = 6 + w / 2, W - 6 - w / 2
            if lo > hi: continue
            x = min(max(x, lo), hi)                                   # длинное название целиком внутри рамки
            cands = [(dx, dy) for dy in (0, -12, 12, -24, 24, -36, 36) for dx in (0, -30, 30, -60, 60)]
            best = None
            for dx, dy in cands:
                b = _box(x + dx, y + dy, w, s, 'middle')
                cost = sum(_ov(b, o) for o in boxes) * 3 + sum(_ov(b, d) for d in dots) * 6 + (abs(dx) + abs(dy)) * 0.5 + (0 if 4 <= b[0] and b[2] <= W - 4 else 1e6)
                if best is None or cost < best[0]: best = (cost, dx, dy, b)
                if cost <= (abs(dx) + abs(dy)) * 0.5: break
            _, dx, dy, b = best
            boxes.append(b); out.append({**it, 'x': x + dx, 'y': y + dy, 'anchor': 'middle'}); continue
        r = it.get('r', 3)
        g = r + 2.5
        cands = [(x + g, y - g, 'start'), (x + g, y + s * 0.8 + g - 1, 'start'), (x - g, y - g, 'end'), (x - g, y + s * 0.8 + g - 1, 'end'),
                 (x, y - r - 4, 'middle'), (x, y + r + s * 0.8 + 3, 'middle'), (x + g + 2, y + s * 0.35, 'start'), (x - g - 2, y + s * 0.35, 'end')]
        best = None
        own = (x - r - 1, y - r - 1, x + r + 1, y + r + 1)
        for i, (cx, cy, a) in enumerate(cands):
            b = _box(cx, cy, w, s, a)
            inside = 4 <= b[0] and b[2] <= W - 4 and 4 <= b[1] and b[3] <= H - 4
            hit = sum(_ov(b, o) for o in boxes) + sum(_ov(b, d) for d in dots if d != own)
            cost = hit * 10 + (0 if inside else 1e6) + i * 0.1
            if best is None or cost < best[0]: best = (cost, cx, cy, a, b, hit, inside)
            if hit == 0 and inside: break
        cost, cx, cy, a, b, hit, inside = best
        if (hit > 0 or not inside) and k == 'town':
            continue                                  # малый город без места не подписываем (кружок остаётся)
        boxes.append(b); out.append({**it, 'x': cx, 'y': cy, 'anchor': a, 'dotx': x, 'doty': y})
    return out

CAPITALS = {'Варшава', 'Берлин', 'Минск', 'Вена', 'Прага', 'Киев'}
NARROW, ITAL = 'PT Sans Narrow', 'PT Sans'

def build(labels, W, H, fs, blue, black, keep_out=(), show=('sea', 'river', 'country', 'zone', 'capital', 'city', 'town'), areas=None):
    """labels: [{'name','kind','x','y'}] (kind из labels.geojson). Возвращает (svg синей краски, svg чёрной краски)."""
    items = []
    for l in labels:
        k = l['kind']
        if k == 'city' and l['name'] in CAPITALS: k = 'capital'
        if k not in show: continue
        x, y = l['x'], l['y']
        if not (-150 < x < W + 150 and -40 < y < H + 40): continue
        spec = {'sea': (15 * fs, 400, 3, 'italic', 0), 'river': (12.5 * fs, 400, 0, 'italic', 0),
                'country': (15 * fs, 700, 5 * fs, 'narrow', 0), 'zone': (12 * fs, 400, 1, 'narrow', 0),
                'capital': (14 * fs, 700, 0, 'narrow', 3.3 * fs), 'city': (12.5 * fs, 400, 0, 'narrow', 3.3 * fs),
                'town': (11.5 * fs, 400, 0, 'narrow', 2.1 * fs)}[k]
        items.append({'name': l['name'], 'kind': k, 'x': x, 'y': y, 'size': spec[0], 'weight': spec[1],
                      'spacing': spec[2], 'font': spec[3], 'r': spec[4]})
    area_svg, extra = '', []
    if areas is not None:
        targets = {l['name']: (l['x'], l['y']) for l in labels if l['kind'] in ('country', 'zone')}
        targets.update({{'советская': 'советская зона', 'британская': 'британская зона', 'американская': 'американская зона'}.get(n, n): v for n, v in targets.items()})
        dots = [(it['x'] - it['r'], it['y'] - it['r'], it['x'] + it['r'], it['y'] + it['r']) for it in items if it['kind'] in ('capital', 'city', 'town')]
        kinds = {k for k in ('country', 'zone') if k in show}
        res, extra = place_areas([a for a in areas if a['kind'] in kinds], W, H, fs, dots, keep_out, targets)
        for name, kind, cx, cy, ang, size, sp, weight in res:
            area_svg += (f'<text x="{cx:.1f}" y="{cy + size*.36:.1f}" text-anchor="middle" transform="rotate({ang} {cx:.1f} {cy:.1f})" '
                         f'font-family="{NARROW}" font-weight="{weight}" font-size="{size:.1f}" letter-spacing="{sp:.1f}" fill="{black}">{name}</text>')
        items = [it for it in items if it['kind'] not in ('country', 'zone')]
    placed = place(items, W, H, list(keep_out) + list(extra))
    b_svg, k_svg = '', ''
    for it in items:                                  # кружки пунктов — у всех, даже без подписи
        x, y, r = it['x'], it['y'], it['r']
        if it['kind'] in ('capital', 'city'):
            k_svg += f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="#fff" stroke="{black}" stroke-width="1.1"/><circle cx="{x}" cy="{y}" r="{r*.4:.1f}" fill="{black}"/>'
        elif it['kind'] == 'town':
            k_svg += f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="#fff" stroke="{black}" stroke-width=".9"/>'
    for it in placed:
        x, y, a, s = it['x'], it['y'], it['anchor'], it['size']
        fam = ITAL if it['font'] == 'italic' else NARROW
        st = ' font-style="italic"' if it['font'] == 'italic' else ''
        t = (f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{a}" font-family="{fam}"{st} font-weight="{it["weight"]}" '
             f'font-size="{s:.1f}" letter-spacing="{it["spacing"]:.1f}" fill="{blue if it["kind"] in ("sea","river") else black}">{it["name"]}</text>')
        if it['kind'] in ('sea', 'river'): b_svg += t
        else: k_svg += t
    return b_svg, k_svg + area_svg


def _shape(polys):
    parts = []
    for rings in polys:
        g = None
        for r in rings:
            if len(r) < 3: continue
            q = Polygon(r).buffer(0)
            g = q if g is None else g.symmetric_difference(q)
        if g is not None and not g.is_empty: parts.append(g)
    return unary_union(parts) if parts else None

def place_areas(areas, W, H, fs, dots, keep_out, targets):
    """Надписи государств и зон внутри их контуров 1945 г., с наклоном до ±35°.
    Возвращает [(name, kind, cx, cy, angle, size, spacing, weight)] и список занятых прямоугольников."""
    frame = sbox(6, 6, W - 6, H - 6)
    for b in keep_out: frame = frame.difference(sbox(*b))
    taken, res = [], []
    dot_geoms = [sbox(*d).buffer(2) for d in dots]
    for a in sorted(areas, key=lambda a: a['kind'] != 'country'):
        g = _shape(a['polys'])
        if g is None: continue
        inner = g.intersection(frame).buffer(-3)
        if inner.is_empty or inner.area < 300: continue
        pin = prepared.prep(inner)
        country = a['kind'] == 'country'
        base = (15 if country else 12) * fs
        sp0 = (5 if country else 1) * fs
        weight = 700 if country else 400
        x0, y0, x1, y1 = inner.bounds
        step = max(5.0, min(x1 - x0, y1 - y0) / 14)
        pts = [(x0 + step * (i + .5), y0 + step * (j + .5)) for i in range(int((x1 - x0) / step) + 1) for j in range(int((y1 - y0) / step) + 1)]
        pts = [p for p in pts if pin.contains(Point(p))]
        if not pts: continue
        # «визуальный центр» — точка дальше всего от границы
        vc = max(pts, key=lambda p: inner.exterior.distance(Point(p)) if inner.geom_type == 'Polygon' else inner.boundary.distance(Point(p)))
        t = targets.get(a['name'])
        tgt = t if t and pin.contains(Point(t)) else vc
        best = None
        for size, sp in ((base, sp0), (base, sp0 * .5), (base * .85, sp0 * .4), (base * .72, 0)):
            w = text_w(a['name'], size, 'narrow', weight, sp); h = size * .8
            for ang in (0, 5, -5, 10, -10, 15, -15, 20, -20, 25, -25, 30, -30, 35, -35):
                ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
                for (cx, cy) in pts:
                    corners = [(cx + dx * ca - dy * sa, cy + dx * sa + dy * ca) for dx, dy in ((-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2))]
                    r = Polygon(corners)
                    if not pin.contains(r): continue
                    hit = sum(r.intersection(o).area for o in taken) * 8 + sum(r.intersection(d).area for d in dot_geoms) * 4
                    cost = hit + abs(ang) * 2.0 + math.dist((cx, cy), tgt) * 0.12
                    if best is None or cost < best[0]: best = (cost, cx, cy, ang, size, sp, r)
            if best is not None and best[0] < 60: break
        if best is None: continue
        _, cx, cy, ang, size, sp, r = best
        taken.append(r)
        res.append((a['name'], a['kind'], cx, cy, ang, size, sp, weight))
    return res, [t.bounds for t in taken]
