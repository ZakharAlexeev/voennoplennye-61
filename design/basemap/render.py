"""Рисует тайлы подложки в стиле листа карты РККА 1940-х.

Запуск (один раз, результат кладётся в репозиторий):
    npm install d3-geo                   # для project.mjs
    python render.py                     # масштабы 4–8 -> tiles/{z}/{x}/{y}.jpg
    python render.py 6 7                 # только указанные масштабы
Нужны: Python 3 + numpy, scipy, pillow; rsvg-convert; Node.js; шрифты PT Sans и PT Sans Narrow
(установить в систему, файлы в fonts/).
"""
import json, os, subprocess, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import labelplace
from PIL import Image
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'tiles')
NARROW, ITAL = 'PT Sans Narrow', 'PT Sans'

PAPER = np.array([214, 199, 172], np.float32)          # #D6C7AC — бумага листа РККА 1946 г.
def ink(h): return np.clip(np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], np.float32) / PAPER, 0, 1)
def hx(a): return '#%02x%02x%02x' % tuple(int(round(float(v) * 255)) for v in a)
INK = {'green': ink('#A9A887'), 'sea': ink('#8C9A98'), 'blue': ink('#364657'), 'brown': ink('#7C5C3C'),
       'purple': ink('#6B5658'), 'black': ink('#2A2218')}
C = {k: hx(v) for k, v in INK.items()}
OFFS = {'green': (-1.3, 1.0), 'blue': (0.9, 0.6), 'brown': (0.6, -0.8), 'purple': (1.1, 0.4), 'black': (0, 0)}

# ---------- бесшовный шум по глобальным координатам (одинаков на стыках тайлов)
def _hash(ix, iy, seed):
    h = (ix.astype(np.int64) * 73856093) ^ (iy.astype(np.int64) * 19349663) ^ (seed * 83492791)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFF).astype(np.float32) / 65535.0 * 2 - 1
def vnoise(gx, gy, cell, seed):
    fx, fy = gx / cell, gy / cell
    ix, iy = np.floor(fx), np.floor(fy); tx, ty = fx - ix, fy - iy
    tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
    a, b = _hash(ix, iy, seed), _hash(ix + 1, iy, seed)
    c, d = _hash(ix, iy + 1, seed), _hash(ix + 1, iy + 1, seed)
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty

def plates(d):
    z, W, H = d['z'], d['W'], d['H']
    k = 1.22 ** (z - 6)                      # толщина линий от масштаба
    fs = {4: .8, 5: .9, 7: 1.15, 8: 1.3, 9: 1.4}.get(z, 1.0)
    land = d['land']
    defs_sea = f'<clipPath id="sea"><path clip-rule="evenodd" d="M-80 -80H{W+80}V{H+80}H-80Z {land}"/></clipPath>'
    masks = ''.join(f'<mask id="wl{i}" maskUnits="userSpaceOnUse" x="-80" y="-80" width="{W+160}" height="{H+160}">'
                    f'<path d="{land}" fill="none" stroke="#fff" stroke-width="{2*i*3.4*k:.1f}"/>'
                    f'<path d="{land}" fill="none" stroke="#000" stroke-width="{2*i*3.4*k-1.0:.1f}"/></mask>' for i in (1, 2, 3))
    wl = ''.join(f'<rect x="-80" y="-80" width="{W+160}" height="{H+160}" fill="{C["blue"]}" mask="url(#wl{i})" opacity="{.75-.15*i:.2f}"/>' for i in (1, 2, 3))
    rv = ''.join(f'<path d="{p}" fill="none" stroke="{C["blue"]}" stroke-width="{max(.55,1.9-.19*int(r))*k:.2f}" stroke-linecap="round" stroke-linejoin="round"/>' for r, p in d['rivers'].items() if p)
    rv += ''.join(f'<path d="{p}" fill="none" stroke="{C["blue"]}" stroke-width="{max(.4,1.25-.09*int(r))*k:.2f}" stroke-linecap="round" stroke-linejoin="round"/>' for r, p in d['riverseu'].items() if p)
    show = {4: ('sea', 'country'), 5: ('sea', 'river', 'country', 'zone', 'capital')}.get(z, ('sea', 'river', 'country', 'zone', 'capital', 'city', 'town'))
    LB = [{'name': l['name'], 'kind': l['kind'], 'x': l['xy'][0], 'y': l['xy'][1]} for l in d['labels']]
    blab, lab = labelplace.build(LB, W, H, fs, C['blue'], C['black'], (), show, d['areas'])
    blue = (f'<defs>{defs_sea}{masks}</defs><g clip-path="url(#sea)"><rect x="-80" y="-80" width="{W+160}" height="{H+160}" fill="{C["sea"]}"/>{wl}</g>'
            f'<path d="{land}" fill="none" stroke="{C["blue"]}" stroke-width="{1.15*k:.2f}"/>'
            f'<path d="{d["lakes"]}" fill="{C["sea"]}" stroke="{C["blue"]}" stroke-width="{.8*k:.2f}"/>'
            f'<path d="{d["lakeseu"]}" fill="{C["sea"]}" stroke="{C["blue"]}" stroke-width="{.6*k:.2f}"/>{rv}{blab}')
    green = f'<path d="{d["forest"]}" fill="{C["green"]}" fill-rule="evenodd"/>'
    brown = ''.join(f'<path d="{p}" fill="none" stroke="{C["brown"]}" stroke-width="{(.55+.12*i)*k:.2f}" stroke-linejoin="round"/>' for i, (lv, p) in enumerate(sorted(d['relief'].items())) if p)
    purple = ''.join(f'<path d="{p}" fill="none" stroke="{C["purple"]}" stroke-width="{.85*k:.2f}"/>' for r, p in d['roads'].items() if p)
    purple += f'<path d="{d["states"]}" fill="none" stroke="{C["purple"]}" stroke-opacity=".55" stroke-width="{5*k:.1f}" stroke-linejoin="round" transform="translate(-1.6 1.2)"/>'
    K = C['black']
    hatch = f'<pattern id="ht" width="2.3" height="2.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".75" height="2.3" fill="{K}"/></pattern>'
    rail = d['rail']
    black = (f'<defs>{hatch}</defs><path d="{d["grat"]}" fill="none" stroke="{K}" stroke-width=".4" stroke-opacity=".8"/>'
             f'<path d="{d["urban"]}" fill="url(#ht)" stroke="{K}" stroke-width=".7"/>'
             f'<path d="{rail}" fill="none" stroke="{K}" stroke-width="{1.5*k:.2f}"/><path d="{rail}" fill="none" stroke="#fff" stroke-width="{.7*k:.2f}" stroke-dasharray="{4*k:.1f} {4*k:.1f}"/>'
             f'<path d="{d["zones"]}" fill="none" stroke="{K}" stroke-width="{.8*k:.2f}" stroke-dasharray="4 2.5"/>'
             f'<path d="{d["states"]}" fill="none" stroke="{K}" stroke-width="{1.3*k:.2f}" stroke-dasharray="9 2.5 1.6 2.5"/>{lab}')
    return {'green': green, 'blue': blue, 'brown': brown, 'purple': purple, 'black': black}

def raster(body, W, y0, h, tmp, name):
    f, o = os.path.join(tmp, name + '.svg'), os.path.join(tmp, name + '.png')
    with open(f, 'w', encoding='utf-8') as fh:
        fh.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{h}" viewBox="0 {y0} {W} {h}">{body}</svg>')
    subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(h), f, '-o', o], check=True)
    return np.asarray(Image.open(o).convert('RGBA')).astype(np.float32) / 255

def render_zoom(z):
    d = json.loads(subprocess.run(['node', os.path.join(HERE, 'project.mjs'), str(z)], capture_output=True, check=True).stdout)
    W, H, X0, Y0 = d['W'], d['H'], d['X0'], d['Y0']
    P = plates(d)
    STRIP, M = 1024, 16
    n = 0
    with tempfile.TemporaryDirectory() as tmp:
        for s0 in range(0, H, STRIP):
            y0, y1 = max(0, s0 - M), min(H, s0 + STRIP + M)
            h = y1 - y0
            gy, gx = np.mgrid[Y0 + y0:Y0 + y1, X0:X0 + W].astype(np.float32)
            img = np.ones((h, W, 3), np.float32) * PAPER
            img += (vnoise(gx, gy, 1.6, 1) * 2.2)[..., None]                 # мелкое зерно бумаги
            for i, (name, body) in enumerate(P.items()):
                a = raster(body, W, y0, h, tmp, name)
                rgb, al = a[..., :3], a[..., 3]
                cover = al * (1 - rgb.mean(-1) > 0.02)
                dens = np.clip(0.88 + 0.07 * vnoise(gx, gy, 40, 10 + i) + 0.04 * vnoise(gx, gy, 3, 20 + i), .6, 1)
                if name == 'black': dens = np.clip(dens + .06, 0, 1)
                f = 1 - (cover * dens)[..., None] * (1 - rgb)
                f = nd.gaussian_filter(f, (.45, .45, 0))                       # краска чуть расплылась
                dx, dy = OFFS[name]
                f = nd.shift(f, (dy, dx, 0), order=1, mode='nearest')          # несовпадение печатных форм
                img *= f
            img = nd.gaussian_filter(img, (.5, .5, 0))                          # скан
            img = 255 * (np.clip(img, 0, 255) / 255) ** 1.06 * .985 + 2
            img += vnoise(gx, gy, 1, 99)[..., None] * 1.6
            img = np.clip(img, 0, 255).astype(np.uint8)
            top = s0 - y0
            band = img[top:top + min(STRIP, H - s0)]
            for ty in range(band.shape[0] // 256):
                for tx in range(W // 256):
                    tile = band[ty * 256:(ty + 1) * 256, tx * 256:(tx + 1) * 256]
                    p = os.path.join(OUT, str(z), str(X0 // 256 + tx))
                    os.makedirs(p, exist_ok=True)
                    Image.fromarray(tile).save(os.path.join(p, f'{(Y0 + s0) // 256 + ty}.jpg'), quality=80, optimize=True)
                    n += 1
    print(f'z{z}: {W}x{H}px, {n} tiles')

if __name__ == '__main__':
    for z in (sys.argv[1:] or ['4', '5', '6', '7', '8']):
        render_zoom(int(z))
