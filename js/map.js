/* ==========================================================================
   Схема: карта Leaflet со своей подложкой, метки лагерей с выносками.
   DESIGN.md, разделы 6.7, 6.9, 9.
   ========================================================================== */


(() => {
'use strict';
const { esc } = POW;   // из data.js
/* Начальный вид: от Киля до Орла, от Балтики до Австрии. Пенза (начало пути)
   правее; её видно, если сдвинуть карту (решение автора 08.12.2026) */
const INITIAL_BOUNDS = [[46.3, 9.6], [55.7, 36.4]];

/* Тип места (из листа «Лагеря») → значок булавки */
const TYPE_ICON = {
  'место пленения': 'capture',
  'пересыльный лагерь': 'camp',
  'шталаг': 'camp',
  'лагерь': 'camp',
  'офлаг': 'oflag',
  'рабочая команда': 'work',
  'место работ': 'work',
  'госпиталь / лазарет': 'hospital',
  'тюрьма': 'prison',
  'место освобождения': 'liberation',
  'выход к своим': 'exit',
};

/* Строки условных знаков: значок и подпись */
const LEGEND = [
  ['capture', 'место пленения'],
  ['camp', 'лагерь, шталаг'],
  ['oflag', 'офлаг'],
  ['work', 'рабочая команда'],
  ['hospital', 'госпиталь'],
  ['prison', 'тюрьма'],
  ['liberation', 'место освобождения'],
  ['exit', 'выход к своим'],
];

/* Область, на которую нарисованы тайлы (BOX в design/basemap/project.mjs).
   Дальше неё карту не сдвинуть и не отдалить; на неё же натянут лист бумаги */
const MAX_BOUNDS = [[38, -2], [63, 50]];

/**
 * Создаёт карту в элементе el. Возвращает объект Leaflet map.
 * Подложка — готовые тайлы-картинки в папке tiles/ (стиль листа карты РККА,
 * нарисованы скриптом design/basemap/render.py). Внешних сервисов нет.
 */
function createMap(el) {
  const map = L.map(el, {
    zoomControl: false,
    attributionControl: false,
    minZoom: 4, maxZoom: 9, zoomSnap: .25, zoomDelta: .5,   // minZoom уточняется ниже
    maxBounds: MAX_BOUNDS, maxBoundsViscosity: 1,
    keyboard: true,
  });

  // v=2: тайлы с впечённой фактурой — не брать старые из кэша (с диска, file://, без приписки)
  L.tileLayer(location.protocol === 'file:' ? 'tiles/{z}/{x}/{y}.jpg' : 'tiles/{z}/{x}/{y}.jpg?v=2', {
    minZoom: 4, maxNativeZoom: 8, maxZoom: 9,   // на масштабе 9 увеличиваются тайлы 8-го
    bounds: MAX_BOUNDS, noWrap: true,
  }).addTo(map);

  // Лист бумаги (пятна, разводы, сгибы) впечён прямо в тайлы скриптом
  // design/basemap/bake_sheet.py и двигается вместе с местностью. Отдельный слой
  // с наложением «умножение» был слишком тяжёлым для телефонов.

  // Самый мелкий масштаб — тот, при котором нарисованная область ещё заполняет
  // всё окно карты: за её краем пустое поле. Зависит от размера окна
  const limitZoomOut = () => {
    // без округления до шага 0,25: иначе на телефоне предел вверх до 5,0, и длинный
    // путь при автоприближении не помещается в узкий экран
    const snap = map.options.zoomSnap;
    map.options.zoomSnap = 0;
    const z = Math.max(4, map.getBoundsZoom(MAX_BOUNDS, true));
    map.options.zoomSnap = snap;
    map.setMinZoom(z);
    if (map.getZoom() < z) map.setZoom(z, { animate: false });
  };
  limitZoomOut();
  map.fitBounds(INITIAL_BOUNDS);
  // Контейнер карты меняет размер вместе с раскладкой (шрифты, поворот экрана) —
  // сообщаем Leaflet, иначе часть карты останется старого размера
  new ResizeObserver(() => { map.invalidateSize(); limitZoomOut(); }).observe(el);

  // На телефоне низ схемы закрыт шторкой. Разрешаем сдвинуть карту вниз на высоту
  // шторки: пустое поле за краем нарисованной области уходит под шторку и не видно,
  // а путь можно поднять в открытую часть экрана (иначе на самом мелком масштабе
  // карта стоит впритык и не двигается по вертикали)
  let coverOf = () => 0;
  const applyCover = (z = map.getZoom()) => {
    const px = coverOf();
    if (!px) { map.setMaxBounds(MAX_BOUNDS); return; }
    const p = map.project(L.latLng(MAX_BOUNDS[0]), z).add([0, px]);
    map.setMaxBounds([[map.unproject(p, z).lat, MAX_BOUNDS[0][1]], MAX_BOUNDS[1]]);
  };
  map.on('zoomend', () => applyCover());
  map.bottomCover = {
    /** fn() — сколько px снизу закрыто */
    set(fn) { coverOf = fn; applyCover(); },
    /** пересчитать; z — масштаб, на который карта сейчас полетит */
    apply(z) { if (z == null && map._flyToFrame) return; applyCover(z); },   // посреди полёта не трогаем: сдвиг прервал бы его
  };
  return map;
}

/**
 * Линейный масштаб «0 100 200 300 км» в нижнем поле листа (DESIGN.md, раздел 9).
 * Своя простая линейка вместо L.control.scale: у той одна подпись и латиница.
 */
function addScale(map, footEl) {
  // Длина линейки в км → допустимое число делений (от большего к меньшему)
  const CHOICES = [[1000, [4, 2]], [500, [5, 1]], [300, [3, 1]], [200, [2, 1]],
                   [100, [2, 1]], [50, [2, 1]], [20, [2, 1]], [10, [2, 1]]];
  const MAX_PX = 130;     // на макете 300 км ≈ 120 px
  const MIN_PART = 32;    // деление не уже 32 px, чтобы подписи не слипались
  const el = L.DomUtil.create('div', 'scalebar', footEl);
  el.setAttribute('aria-hidden', 'true');

  const update = () => {
    // сколько метров в одном пикселе посередине карты
    const y = map.getSize().y / 2;
    const metersPerPx = map.distance(map.containerPointToLatLng([0, y]),
                                     map.containerPointToLatLng([100, y])) / 100;
    // самая длинная линейка, которая помещается; делений — сколько влезет
    const [km, variants] = CHOICES.find(([k]) => k * 1000 / metersPerPx <= MAX_PX) || CHOICES.at(-1);
    const width = Math.round(km * 1000 / metersPerPx);
    const parts = variants.find(n => width / n >= MIN_PART) || 1;
    const step = km / parts;
    let bars = '', labels = '';
    for (let i = 0; i < parts; i++) {
      bars += `<span class="scalebar__part${i % 2 ? ' scalebar__part--light' : ''}"></span>`;
    }
    for (let i = 0; i <= parts; i++) {
      const text = i === parts ? `${step * i} км` : `${step * i}`;
      labels += `<span class="scalebar__label" style="left:${(i / parts) * 100}%">${text}</span>`;
    }
    el.style.width = width + 'px';
    el.innerHTML = `<div class="scalebar__bars">${bars}</div><div class="scalebar__labels">${labels}</div>`;
  };
  map.on('zoomend moveend resize', update);
  update();
}

/* Тач-экраны: первое касание метки показывает подсказку, второе — открывает справку */
const noHover = window.matchMedia('(hover: none)');

/* Метки без кластеров (решение автора 09.12.2026): издалека — мелкие значки
   условных знаков, ближе — булавки. Если метки налезают друг на друга, они
   раздвигаются, а к настоящей точке места ведёт тонкая карандашная выноска. */
const PIN_ZOOM = 6.5;          // с этого масштаба — булавки, мельче — значки
const DOT = 16;                // окно мелкого значка, px
const GAP = { dot: 17, pin: 24 };   // меньше этого расстояния головки налезают
const PIN_HEAD = [7.5, -24];   // центр головки булавки относительно острия, px

/* Мелкий значок — головка той же булавки, видная сверху: рисунок 44×44
   увеличен до 48 px, в окне 16 px оставлена только головка (центр 22,11) */
const dotIcon = kind => L.divIcon({
  className: 'place-dot', iconSize: [DOT, DOT], iconAnchor: [DOT / 2, DOT / 2],
  html: `<img src="img/icons/marker-${kind}.svg" alt="" width="48" height="48" style="left:${DOT / 2 - 24}px; top:${DOT / 2 - 12}px">`,
});
const pinIcon = kind => L.icon({
  iconUrl: `img/icons/marker-${kind}.svg`,
  iconSize: [55, 55],            // в 1,25 раза больше рисунка 44×44 (решение автора)
  iconAnchor: [20, 38],          // остриё иглы в точке (16,30 в рисунке 44×44)
  className: 'marker',
});

/**
 * Раздвигает головки меток (точки в px), пока они не перестанут налезать.
 * Двигаются только мешающие друг другу; порядок обхода постоянный, поэтому
 * раскладка одна и та же при каждом открытии.
 */
function spread(pts, gap, walls = []) {
  for (let it = 0; it < 120; it++) {
    let moved = false;
    // подписи на карте (Рогачёв): головку, залезшую на подпись, выталкиваем к ближнему краю
    for (const p of pts) {
      for (const w of walls) {
        const x0 = w.min.x - gap / 2, x1 = w.max.x + gap / 2, y0 = w.min.y - gap / 2, y1 = w.max.y + gap / 2;
        if (p.x <= x0 || p.x >= x1 || p.y <= y0 || p.y >= y1) continue;
        const d = [p.x - x0, x1 - p.x, p.y - y0, y1 - p.y], k = d.indexOf(Math.min(...d));
        if (k === 0) p.x = x0; else if (k === 1) p.x = x1; else if (k === 2) p.y = y0; else p.y = y1;
        moved = true;
      }
    }
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        if (d < .01) { const t = (i * 2.4 + j * 1.3); dx = Math.cos(t); dy = Math.sin(t); d = 1; }
        const push = (gap - d) / 2 + .3;
        a.x -= dx / d * push; a.y -= dy / d * push;
        b.x += dx / d * push; b.y += dy / d * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/**
 * Ставит метки всех мест с координатами. onOpen(campId) вызывается при выборе метки.
 * Возвращает { cluster, markers: Map(campId → marker), placeOf(campId) }.
 * cluster — слой меток (имя осталось от кластеров: route.js убирает из него
 * метки мест пути и возвращает обратно). placeOf — где метка нарисована сейчас:
 * { latlng, small }; после каждой раскладки карта получает событие 'placeslayout'.
 */
function addCampMarkers(map, camps, onOpen) {
  const cluster = L.featureGroup();
  const leaders = map.createPane('leaders');
  leaders.style.zIndex = 590;          // под метками
  leaders.style.pointerEvents = 'none';
  const leaderLayer = L.layerGroup().addTo(map);

  const markers = new Map();
  let lastTapped = null;
  let small = null;

  for (const camp of camps) {
    if (camp.lat == null || camp.lon == null) continue;   // место не установлено
    if (camp.noCard) continue;                            // без метки и справки (data.js)
    const kind = TYPE_ICON[camp.type] || 'camp';
    const marker = L.marker([camp.lat, camp.lon], { icon: pinIcon(kind), alt: camp.name, keyboard: true });
    marker.campId = camp.id;
    marker.kind = kind;
    marker.home = L.latLng(camp.lat, camp.lon);
    marker.bindTooltip(esc(camp.name), {
      className: 'slip', direction: 'top', offset: [8, -33], opacity: 1,
    });
    marker.on('click', () => {
      if (noHover.matches && lastTapped !== marker) {
        lastTapped = marker;               // первое касание — только подсказка
        marker.openTooltip();
        return;
      }
      lastTapped = null;
      onOpen(camp.id);
    });
    markers.set(camp.id, marker);
    cluster.addLayer(marker);
  }

  function layout() {
    const z = map.getZoom();
    const nowSmall = z < PIN_ZOOM;
    const shown = [...markers.values()].filter(m => cluster.hasLayer(m));
    if (nowSmall !== small) {
      small = nowSmall;
      for (const m of markers.values()) {
        m.setIcon(small ? dotIcon(m.kind) : pinIcon(m.kind));
        m.getTooltip().options.offset = small ? [0, -8] : [8, -33];
      }
    }
    // считаем по головкам: у булавки головка выше и правее острия
    const off = small ? L.point(0, 0) : L.point(PIN_HEAD);
    const home = shown.map(m => map.project(m.home, z).add(off));
    const pts = home.map(p => p.clone());
    const walls = (map.placeWalls || []).map(f => f(z));
    spread(pts, small ? GAP.dot : GAP.pin, walls);

    leaderLayer.clearLayers();
    shown.forEach((m, i) => {
      const moved = pts[i].distanceTo(home[i]) > 2;
      const at = map.unproject(pts[i].subtract(off), z);
      m.setLatLng(moved ? at : m.home);
      if (!moved) return;
      // выноска: от точки места к значку (к острию булавки)
      L.polyline([m.home, at], { pane: 'leaders', interactive: false, color: '#2B2A28', weight: 1, opacity: .75 }).addTo(leaderLayer);
      L.circleMarker(m.home, { pane: 'leaders', interactive: false, radius: 1.6, stroke: false, fillColor: '#2B2A28', fillOpacity: .9 }).addTo(leaderLayer);
    });
    for (const m of markers.values()) if (!cluster.hasLayer(m)) m.setLatLng(m.home);
    map.fire('placeslayout');
  }

  let queued = 0;
  const relayout = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; layout(); }); };
  cluster.on('layeradd layerremove', relayout);
  map.on('zoomend resize', relayout);

  map.addLayer(cluster);
  layout();

  const placeOf = id => {
    const m = markers.get(id);
    return m ? { latlng: m.getLatLng(), small } : null;
  };
  return { cluster, markers, placeOf };
}

/** Кнопки «+» и «−» на листе; гаснут на пределе масштаба. */
function bindZoomButtons(map, btnIn, btnOut) {
  btnIn.addEventListener('click', () => map.zoomIn());
  btnOut.addEventListener('click', () => map.zoomOut());
  const update = () => {
    btnIn.disabled = map.getZoom() >= map.getMaxZoom();
    btnOut.disabled = map.getZoom() <= map.getMinZoom();
  };
  map.on('zoomend', update);
  update();
}

/** Заполняет список условных знаков; на телефоне — раскрытие по кнопке. */
function renderLegend(listEl, legendEl) {
  listEl.innerHTML = LEGEND.map(([kind, label]) => `
    <li><span class="legend__icon"><img src="img/icons/marker-${kind}.svg" alt=""></span>${label}</li>`).join('');
  const btn = legendEl.querySelector('.legend__toggle');
  btn.addEventListener('click', () => {
    const open = legendEl.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', String(open));
  });
}

/** Красный карандашный обвод вокруг выбранного места (DESIGN 6.6, 8.5: сразу, без анимации).
    Отдельный слой поверх меток и кнопок: работает и для метки в кластере, и для кнопки пути. */
function createPencil(map) {
  const pane = map.createPane('pencil');
  pane.style.zIndex = 645;
  pane.style.pointerEvents = 'none';
  let mark = null;
  return {
    /** onTack — место отмечено кнопкой пути (центр кнопки в точке);
        иначе это булавка, и обвод центрируется на её рисунке, а не на острие */
    show(lat, lon, { onTack = false, small = false } = {}) {
      this.hide();
      // мелкий значок — обвод поменьше, по центру значка
      const [size, anchor] = onTack ? [[80, 80], [40, 40]] : small ? [[34, 34], [17, 17]] : [[64, 64], [25, 42]];
      mark = L.marker([lat, lon], {
        pane: 'pencil', interactive: false, keyboard: false,
        icon: L.icon({ iconUrl: 'img/icons/pencil-circle.svg', iconSize: size, iconAnchor: anchor, className: 'pencil' }),
      }).addTo(map);
    },
    hide() { if (mark) { mark.remove(); mark = null; } },
  };
}

/** Рогачёв — главный город района окружения; на подложке его нет.
    Рисуется поверх меток: подпись над точкой города в манере подложки
    и красный карандашный обвод, как у выбранного места. Размер в пикселях постоянный,
    чтобы город был виден сразу при открытии карты (решение автора 09.12.2026). */
const ROGACHEV = [53.09, 30.05];
function addRogachev(map) {
  const pane = map.createPane('landmark');
  pane.style.zIndex = 640;
  pane.style.pointerEvents = 'none';
  L.marker(ROGACHEV, {
    pane: 'landmark', interactive: false, keyboard: false,
    icon: L.divIcon({
      className: 'landmark', iconSize: [116, 62], iconAnchor: [58, 40],
      // точка привязки — сам город (на ней стоят метки района окружения), подпись над ней, обвод вокруг
      html: `<svg viewBox="0 0 116 62" width="116" height="62" aria-hidden="true">
        <path d="M14 38C2 18 60 4 98 14C118 22 114 56 60 58C18 60 2 50 7 34C11 23 28 14 46 12"
              fill="none" stroke="#B0302A" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>
        <text x="58" y="30" text-anchor="middle">Рогачёв</text></svg>`,
    }),
  }).addTo(map);
  // метки мест не заходят на подпись (подпись над точкой: 60×18 px, низ на 8 px выше точки)
  (map.placeWalls ||= []).push(z => {
    const p = map.project(ROGACHEV, z);
    return L.bounds(p.add([-31, -26]), p.add([31, -8]));
  });
}

Object.assign(POW, { INITIAL_BOUNDS, LEGEND, createMap, addScale, addCampMarkers, bindZoomButtons, renderLegend, createPencil, addRogachev });
})();
