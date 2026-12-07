"""Впекает фактуру листа (img/texture/map-sheet-wide.jpg) прямо в тайлы карты.

Раньше фактура лежала поверх тайлов отдельным слоем с наложением «умножение».
На телефонах такой слой на крупном масштабе разрастается до десятков тысяч
пикселей и браузер не справляется (тормоза, вкладка перезагружается).
Результат умножения тот же, но считается один раз здесь, а не в браузере.

Исходные тайлы — design/basemap/tiles (их рисует render.py), результат — tiles/ сайта.
Фактура натянута на ту же область, что и раньше (MAX_BOUNDS в js/map.js),
линейно в координатах проекции Меркатора — как это делал L.imageOverlay.

Запуск из папки сайта:  python design/basemap/bake_sheet.py
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image

SITE = Path(__file__).resolve().parents[2]
SRC = SITE / "design" / "basemap" / "tiles"
DST = SITE / "tiles"
TEXTURE = SITE / "img" / "texture" / "map-sheet-wide.jpg"
NORTH, WEST, SOUTH, EAST = 63, -2, 38, 50          # MAX_BOUNDS из js/map.js


def project(lat, lon, z):
    """Широта/долгота → глобальные пиксели Web Mercator на масштабе z."""
    n = 256 * 2 ** z
    x = (lon + 180) / 360 * n
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


def main():
    tex = Image.open(TEXTURE).convert("RGB")
    tw, th = tex.size
    count = 0
    for src in sorted(SRC.glob("*/*/*.jpg")):
        z, x, y = int(src.parts[-3]), int(src.parts[-2]), int(src.stem)
        x0, y0 = project(NORTH, WEST, z)
        x1, y1 = project(SOUTH, EAST, z)
        sx, sy = tw / (x1 - x0), th / (y1 - y0)       # пикселей фактуры на пиксель карты
        # кусок фактуры под этим тайлом (может выходить за её край — там белое)
        u0, v0 = (x * 256 - x0) * sx, (y * 256 - y0) * sy
        u1, v1 = ((x + 1) * 256 - x0) * sx, ((y + 1) * 256 - y0) * sy
        piece = tex.transform((256, 256), Image.Transform.EXTENT, (u0, v0, u1, v1),
                              resample=Image.Resampling.BILINEAR, fillcolor=(255, 255, 255))
        tile = np.asarray(Image.open(src).convert("RGB"), dtype=np.float32)
        out = tile * np.asarray(piece, dtype=np.float32) / 255
        dst = DST / src.relative_to(SRC)
        dst.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(np.clip(out + .5, 0, 255).astype("uint8")).save(dst, quality=80, optimize=True)
        count += 1
    print(f"Тайлов с фактурой: {count} → {DST}")


if __name__ == "__main__":
    main()
