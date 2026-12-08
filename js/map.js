/* ==========================================================================
   Схема: карта Leaflet со своей подложкой, метки лагерей, кластеры.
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

/**
 * Ставит метки всех мест с координатами в слой с кластерами.
 * onOpen(campId) вызывается при выборе метки.
 * Возвращает { cluster, markers: Map(campId → marker) }.
 */
function addCampMarkers(map, camps, onOpen) {
  const cluster = L.markerClusterGroup({
    maxClusterRadius: 40,
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: c => L.divIcon({
      className: 'cluster', iconSize: [44, 44],
      html: `<span>${c.getChildCount()}</span>`,
    }),
  });

  const markers = new Map();
  let lastTapped = null;

  for (const camp of camps) {
    if (camp.lat == null || camp.lon == null) continue;   // место не установлено
    const kind = TYPE_ICON[camp.type] || 'camp';
    const marker = L.marker([camp.lat, camp.lon], {
      icon: L.icon({
        iconUrl: `img/icons/marker-${kind}.svg`,
        iconSize: [55, 55],            // в 1,25 раза больше рисунка 44×44 (решение автора)
        iconAnchor: [20, 38],          // остриё иглы в точке (16,30 в рисунке 44×44)
        className: 'marker',
      }),
      alt: camp.name,
      keyboard: true,
    });
    marker.campId = camp.id;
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

  // Кластерам — понятное имя для экранных дикторов и клавиатуры
  map.on('layeradd', e => {
    const layer = e.layer;
    if (layer instanceof L.MarkerCluster && layer._icon) {
      const n = layer.getChildCount();
      layer._icon.setAttribute('role', 'button');
      layer._icon.setAttribute('aria-label', `Несколько мест рядом: ${n}. Приблизить`);
    }
  });

  map.addLayer(cluster);
  return { cluster, markers };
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
    show(lat, lon, { onTack = false } = {}) {
      this.hide();
      mark = L.marker([lat, lon], {
        pane: 'pencil', interactive: false, keyboard: false,
        icon: L.icon({ iconUrl: 'img/icons/pencil-circle.svg', iconSize: onTack ? [80, 80] : [64, 64], iconAnchor: onTack ? [40, 40] : [25, 42], className: 'pencil' }),
      }).addTo(map);
    },
    hide() { if (mark) { mark.remove(); mark = null; } },
  };
}

Object.assign(POW, { INITIAL_BOUNDS, LEGEND, createMap, addScale, addCampMarkers, bindZoomButtons, renderLegend, createPencil });
})();
