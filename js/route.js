/* ==========================================================================
   Путь человека на схеме: затемнение с лампой, красная нить со стрелками,
   канцелярские кнопки с номерами и бумажные полоски-подписи.
   DESIGN.md, 6.8, раздел 7, 8.1–8.3; ТЗ 4.3.
   ========================================================================== */


(() => {
'use strict';
const { esc } = POW;   // из data.js
const { shortName } = POW;   // из person.js
/* Слои Leaflet поверх меток (у меток 600): затемнение, нить, полоски, кнопки */
const PANES = [
  ['lampDark', 610, null], ['lampWarm', 611, 'soft-light'], ['lampGlow', 612, 'screen'],
  ['thread', 620, null], ['slips', 630, null], ['tacks', 640, null],
];

const NS = 'http://www.w3.org/2000/svg';
const phone = window.matchMedia('(max-width: 767px)');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Псевдослучайные числа с фиксированным seed: ворс и наклон полосок не «дрожат». */
function rng(seed) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/* ---------- геометрия нити ---------- */

/** Контрольная точка провисания: середина + нормаль вниз × 0,025 × длина. */
function sagControl(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len, ny = dx / len;
  if (ny < 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  return { x: (a.x + b.x) / 2 + nx * .025 * len, y: (a.y + b.y) / 2 + ny * .025 * len, len };
}
const qPoint = (a, c, b, t) => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
});
const qTangent = (a, c, b, t) => {
  const x = 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x);
  const y = 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y);
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const f1 = n => n.toFixed(1);

/** SVG одного отрезка нити: тень, основа, витки, ворс, стрелка. */
function segmentSVG(a, b, rand, k) {
  const c = sagControl(a, b);
  const d = `M${f1(a.x)} ${f1(a.y)}Q${f1(c.x)} ${f1(c.y)} ${f1(b.x)} ${f1(b.y)}`;
  const ds = `M${f1(a.x + 1)} ${f1(a.y + 3)}Q${f1(c.x + 2.5)} ${f1(c.y + 5)} ${f1(b.x + 1)} ${f1(b.y + 3)}`;
  // витки: короткие штрихи поперёк через каждые 3 px, второй ряд — со сдвигом на полшага
  const step = 3 * k, n = Math.max(1, Math.floor(c.len / step));
  let ply = '', plyDark = '', fuzz = '';
  for (let i = 0; i < n; i++) {
    for (const [half, out] of [[0, 'ply'], [.5, 'dark']]) {
      const t = Math.min(1, (i + half) / n);
      const p = qPoint(a, c, b, t), tg = qTangent(a, c, b, t), nm = { x: -tg.y, y: tg.x };
      const x1 = p.x - nm.x * 2 * k - tg.x * 1.7 * k, y1 = p.y - nm.y * 2 * k - tg.y * 1.7 * k;
      const x2 = p.x + nm.x * 2 * k + tg.x * 1.7 * k, y2 = p.y + nm.y * 2 * k + tg.y * 1.7 * k;
      const seg = `M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}`;
      if (out === 'ply') ply += seg; else plyDark += seg;
    }
    if (rand() < .6) {                       // ворс: волосок наружу в 60 % шагов
      const t = i / n, p = qPoint(a, c, b, t), tg = qTangent(a, c, b, t);
      const side = rand() < .5 ? 1 : -1, l = (1.5 + rand() * 2.7) * k;
      const sx = p.x - tg.y * side * 2 * k, sy = p.y + tg.x * side * 2 * k;
      fuzz += `M${f1(sx)} ${f1(sy)}l${f1(-tg.y * side * l + tg.x * l * .4)} ${f1(tg.x * side * l + tg.y * l * .4)}`;
    }
  }
  // стрелка направления в середине (не на коротких отрезках)
  let arrow = '';
  if (c.len >= 60) {
    const m = qPoint(a, c, b, .5), tg = qTangent(a, c, b, .5);
    const ang = Math.atan2(tg.y, tg.x) * 180 / Math.PI;
    arrow = `<path class="thread__arrow" transform="translate(${f1(m.x)} ${f1(m.y)}) rotate(${f1(ang)})"
      d="M-9 -7L7 0L-9 7L-5 0Z"/>`;
  }
  // длина кривой для «натягивания» нити (stroke-dashoffset)
  const L = Math.ceil(c.len * 1.01) + 2;
  return `<g class="thread__seg" style="--len:${L}">
    <path class="thread__shadow" d="${ds}" stroke-width="${4 * k}"/>
    <path class="thread__base" d="${d}" stroke-width="${4.2 * k}" stroke-dasharray="${L}"/>
    <g class="thread__texture">
      <path class="thread__ply" d="${ply}" stroke-width="${1.2 * k}"/>
      <path class="thread__ply-dark" d="${plyDark}" stroke-width="${.8 * k}"/>
      <path class="thread__fuzz" d="${fuzz}" stroke-width="${.6 * k}"/>
    </g>${arrow}</g>`;
}

/* ---------- раскладка полосок-подписей ---------- */

const overlap = (r, q, gap) => !(r.x2 + gap <= q.x1 || q.x2 + gap <= r.x1 || r.y2 + gap <= q.y1 || q.y2 + gap <= r.y1);

/**
 * Жадно, по порядку пути (прежнее место — первым): справа → слева → справа ниже → слева ниже →
 * справа выше → слева выше. Берётся первое место без пересечений и в пределах
 * рамки; если такого нет — место с наименьшим числом помех (сначала — внутри рамки).
 */
function placeSlips(stops, size) {
  const placed = [];
  const tackRects = stops.map(s => ({ x1: s.cp.x - 11, y1: s.cp.y - 11, x2: s.cp.x + 11, y2: s.cp.y + 11 }));
  const cands = [['r', 0], ['l', 0], ['r', 24], ['l', 24], ['r', -24], ['l', -24]];
  for (const s of stops) {
    const { w, h } = s.slipSize, { x, y } = s.cp;
    let best = null, bestScore = Infinity;
    // прежнее место полоски пробуем первым: при сдвиге и масштабе она не перескакивает,
    // пока на старом месте ей ничто не мешает
    const order = s.place ? [[s.place.side, s.place.dy], ...cands.filter(([sd, d]) => sd !== s.place.side || d !== s.place.dy)] : cands;
    for (const [side, dy] of order) {
      const x1 = side === 'r' ? x - 13 : x + 13 - w;
      const r = { x1, y1: y - h / 2 + dy, x2: x1 + w, y2: y + h / 2 + dy, side, dy };
      const outside = r.x1 < 4 || r.y1 < 4 || r.x2 > size.x - 4 || r.y2 > size.y - 4;
      const hits = placed.filter(q => overlap(r, q, 4)).length +
        tackRects.filter((t, i) => stops[i] !== s && overlap(r, t, 4)).length;
      const score = (outside ? 100 : 0) + hits * 10;
      if (score < bestScore) { best = r; bestScore = score; }
      if (score === 0) break;
    }
    placed.push(best);
    s.slipRect = best;
    s.place = { side: best.side, dy: best.dy };
  }
}

/* ---------- сам путь ---------- */

/**
 * Создаёт объект пути на карте. markersLayer — { cluster, markers } из addCampMarkers.
 * hooks.onOpenCamp(campId), hooks.onHover(orders|null), hooks.covered() — сколько px снизу закрыто шторкой.
 */
function createRoute(map, markersLayer, hooks) {
  for (const [name, z, blend] of PANES) {
    const pane = map.createPane(name);
    pane.style.zIndex = z;
    if (name !== 'tacks') pane.style.pointerEvents = 'none';
    if (blend) pane.style.mixBlendMode = blend;
  }

  // Затемнение и лампа: три слоя размером с окно карты, держим их в углу окна
  const lamp = {};
  for (const [key, pane] of [['dark', 'lampDark'], ['warm', 'lampWarm'], ['glow', 'lampGlow']]) {
    lamp[key] = L.DomUtil.create('div', `lamp lamp-${key}`, map.getPane(pane));
  }
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('thread');
  map.getPane('thread').appendChild(svg);
  const slipsEl = map.getPane('slips');
  const container = map.getContainer();

  /* current: { person, tacks: места (одна кнопка на место), path: места по порядку пути,
     bounds, hidden: спрятанные метки, layer: слой кнопок, shown: Set уже воткнутых } */
  let current = null;
  let timers = [];             // таймеры текущей анимации — отменяются при новом выборе
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const cancel = () => { timers.forEach(clearTimeout); timers = []; };

  /* Лампа: центр и размеры пятна — по рамке пути в пикселях окна карты.
     Слои берём с запасом M px со всех сторон, чтобы при сдвиге и смене размера
     окна края затемнения не показывались */
  const M = 400;
  let lampOrigin = null;      // где сейчас левый верхний угол слоёв (в координатах слоя)
  function placeLamp() {
    const size = map.getSize(), origin = map.containerPointToLayerPoint([-M, -M]);
    lampOrigin = origin;
    for (const el of Object.values(lamp)) {
      L.DomUtil.setPosition(el, origin);
      el.style.width = size.x + 2 * M + 'px';
      el.style.height = size.y + 2 * M + 'px';
    }
    if (!current?.bounds) return;
    const nw = map.latLngToContainerPoint(current.bounds.getNorthWest());
    const se = map.latLngToContainerPoint(current.bounds.getSouthEast());
    const st = container.style;
    st.setProperty('--lamp-x', `${(nw.x + se.x) / 2 + M}px`);
    st.setProperty('--lamp-y', `${(nw.y + se.y) / 2 + M}px`);
    st.setProperty('--lamp-rx', `${(se.x - nw.x) / 2 + 150}px`);
    st.setProperty('--lamp-ry', `${(se.y - nw.y) / 2 + 150}px`);
  }

  let svgOrigin = null, drawnZoom = null;
  /* Нить по порядку пути; отрезок i ведёт к месту i+1 */
  function drawThread() {
    const path = current?.path || [];
    if (path.length < 2) { svg.innerHTML = ''; svgOrigin = null; return; }
    const k = phone.matches ? .85 : 1;
    const pts = path.map(s => map.latLngToLayerPoint(s.latlng));
    const minX = Math.min(...pts.map(p => p.x)) - 40, minY = Math.min(...pts.map(p => p.y)) - 40;
    const w = Math.max(...pts.map(p => p.x)) + 40 - minX, h = Math.max(...pts.map(p => p.y)) + 40 - minY;
    L.DomUtil.setTransform(svg, L.point(minX, minY), 1);
    svgOrigin = map.layerPointToLatLng([minX, minY]);   // верхний левый угол — для анимации масштаба
    drawnZoom = map.getZoom();                           // масштаб, на котором нить нарисована
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.setAttribute('viewBox', `${minX} ${minY} ${w} ${h}`);
    const rand = rng(41);
    let html = '';
    for (let i = 0; i + 1 < pts.length; i++) html += segmentSVG(pts[i], pts[i + 1], rand, k);
    svg.innerHTML = html;
    // уже натянутые отрезки показываем сразу
    svg.querySelectorAll('.thread__seg').forEach((g, i) => {
      if (current.segsIn.has(i)) g.classList.add('is-in', 'is-instant');
    });
  }

  /* Полоски у кнопок: раскладка в пикселях окна, затем перевод в координаты слоя */
  function drawSlips() {
    slipsEl.innerHTML = '';
    if (!current?.tacks.length) return;
    const short = phone.matches;              // на телефоне — только номер
    const rand = rng(23);
    for (const s of current.tacks) {
      const el = L.DomUtil.create('div', 'route-slip leaflet-zoom-animated', slipsEl);
      // у начальной точки номера нет — только название (и на телефоне тоже)
      el.innerHTML = s.start
        ? `<span class="route-slip__t">${esc(s.label)}</span>`
        : `<span class="route-slip__n">${s.orders.join(', ')}.</span>` +
          (short ? '' : `<span class="route-slip__t">${esc(s.label)}</span>`);
      el.style.setProperty('--tilt', `${((rand() * 2 - 1) * 1.1).toFixed(2)}deg`);
      s.slipEl = el;
      s.cp = map.latLngToContainerPoint(s.latlng);
      s.slipSize = { w: el.offsetWidth, h: 24 };
    }
    // на телефоне низ схемы закрыт шторкой: полоски раскладываем в видимой части
    const size = map.getSize(), covered = hooks.covered?.() || 0;
    placeSlips(current.tacks, L.point(size.x, Math.max(120, size.y - covered)));
    for (const s of current.tacks) {
      const r = s.slipRect, el = s.slipEl;
      el.classList.toggle('is-left', r.side === 'l');
      el.classList.toggle('is-shifted', r.dy !== 0);   // не у своей кнопки — держит маленькая
      L.DomUtil.setPosition(el, map.containerPointToLayerPoint([r.x1, r.y1]));
      s.slipOff = L.point(r.x1 - s.cp.x, r.y1 - s.cp.y);   // сдвиг от кнопки — для анимации масштаба
      if (current.shown.has(s)) el.classList.add('is-in', 'is-instant');
    }
  }

  // Слои лампы лежат в слое карты и едут вместе с ней сами. Пересчитываем их
  // (это перерисовка больших градиентов) не на каждый кадр сдвига, а только когда
  // запас по краю почти израсходован, и в конце движения
  map.on('move', () => {
    if (!lampOrigin) return placeLamp();
    const p = map.layerPointToContainerPoint(lampOrigin);
    if (Math.abs(p.x + M) > M * .6 || Math.abs(p.y + M) > M * .6) placeLamp();
  });
  map.on('moveend zoomend resize viewreset', placeLamp);
  // Во время анимации масштаба нить масштабируется вместе с картой (как слои Leaflet),
  // а полоски едут за своими кнопками, не растягиваясь (как метки); после анимации всё раскладывается заново
  svg.classList.add('leaflet-zoom-animated');
  map.on('zoomanim', e => {
    for (const t of current?.tacks || []) {
      if (t.slipEl && t.slipOff) L.DomUtil.setPosition(t.slipEl, map._latLngToNewLayerPoint(t.latlng, e.zoom, e.center).add(t.slipOff));
    }
    if (!svgOrigin) return;
    const pos = map._latLngToNewLayerPoint(svgOrigin, e.zoom, e.center);
    // масштаб считаем от того, на котором нить нарисована: после щипка карта уже
    // на дробном масштабе, и «от текущего» нить сначала улетала бы не туда
    L.DomUtil.setTransform(svg, pos, map.getZoomScale(e.zoom, drawnZoom ?? map.getZoom()));
  });
  // Щипок двумя пальцами (и масштаб без анимации) идёт событиями zoom, без zoomanim:
  // на каждом шаге растягиваем нить и двигаем полоски за кнопками, как при анимации
  map.on('zoom', () => {
    if (!current || map._animatingZoom) return;
    for (const t of current.tacks) {
      if (t.slipEl && t.slipOff) L.DomUtil.setPosition(t.slipEl, map.latLngToLayerPoint(t.latlng).add(t.slipOff));
    }
    if (svgOrigin && drawnZoom != null) {
      L.DomUtil.setTransform(svg, map.latLngToLayerPoint(svgOrigin), map.getZoomScale(map.getZoom(), drawnZoom));
    }
  });
  // после любой смены вида (масштаб, сдвиг, размер окна) — перерисовать начисто;
  // zoomend приходит не всегда (например, если анимацию прервал новый вид)
  map.on('zoomend moveend viewreset resize', () => {
    if (current) { drawThread(); drawSlips(); }
  });
  // шторка на телефоне сдвинулась — полоски раскладываются заново
  window.addEventListener('drawerchange', () => { if (current?.pinned) drawSlips(); });
  // ширина полоски зависит от шрифта: после его загрузки раскладываем заново
  document.fonts?.addEventListener('loadingdone', () => { if (current) drawSlips(); });

  /* Подсветка: красный карандашный обвод вокруг кнопки */
  const circle = L.marker([0, 0], {
    pane: 'tacks', interactive: false, keyboard: false,
    icon: L.icon({ iconUrl: 'img/icons/pencil-circle.svg', iconSize: [58, 58], iconAnchor: [29, 29], className: 'pencil-circle' }),
  });
  function highlight(order) {
    const stop = order == null ? null : current?.tacks.find(s => s.orders.includes(order));
    if (stop) circle.setLatLng(stop.latlng).addTo(map);
    else circle.remove();
  }

  /* ---------- показать / убрать ---------- */

  let restore = null;          // отложенное возвращение меток и уборка после ухода пути
  function flushRestore() { if (restore) { clearTimeout(restore.timer); restore.run(); } }

  function clear({ instant = false } = {}) {
    cancel();
    flushRestore();
    if (!current) return;
    const old = current;
    current = null;
    circle.remove();
    const st = container.style;

    // уборка: метки мест — обратно в общий слой, кнопки и нить — прочь
    const done = () => {
      restore = null;
      old.hidden.forEach(m => markersLayer.cluster.addLayer(m));
      map.removeLayer(old.layer);
      svg.classList.remove('is-out'); slipsEl.classList.remove('is-out');
      container.classList.remove('is-closing');
      if (!current) container.classList.remove('is-flat');
      if (!current) { svg.innerHTML = ''; slipsEl.innerHTML = ''; }
    };
    if (instant || reduce.matches) {
      container.classList.remove('is-dimmed', 'is-lit', 'is-flat');
      done();
      return;
    }

    // DESIGN 8.2: кнопки снимаются в обратном порядке (шаг 40 мс), нить и полоски
    // растворяются; пятно лампы расширяется вдвое и гаснет; метки проявляются в конце
    const icons = old.path.map(s => s.marker?._icon).filter(Boolean).reverse();
    icons.forEach((el, i) => setTimeout(() => el.classList.add('is-out'), i * 40));
    svg.classList.add('is-out'); slipsEl.classList.add('is-out');
    container.classList.add('is-closing');
    st.setProperty('--lamp-rx', `${parseFloat(st.getPropertyValue('--lamp-rx')) * 2}px`);
    st.setProperty('--lamp-ry', `${parseFloat(st.getPropertyValue('--lamp-ry')) * 2}px`);
    container.classList.remove('is-dimmed', 'is-lit');   // is-flat — в конце, иначе мелькнёт пятно
    restore = { run: done, timer: setTimeout(done, 320) };
  }

  function show(person, campById, { animate = true } = {}) {
    if (current?.person === person) return;
    clear({ instant: true });

    // места пути с координатами; совпадающие места — одна кнопка («4, 5.»)
    const byKey = new Map(), path = [];
    for (const step of person.route) {
      const camp = campById.get(step.camp);
      if (!camp || camp.lat == null || camp.lon == null) continue;
      const key = `${camp.lat},${camp.lon}`;
      let s = byKey.get(key);
      if (!s) {
        s = { camp, latlng: L.latLng(camp.lat, camp.lon), orders: [], label: shortName(camp), liberation: false };
        byKey.set(key, s);
      }
      s.orders.push(step.order);
      if (step.role === 'освобождение' || step.role === 'выход к своим') s.liberation = true;
      if (path.at(-1) !== s) path.push(s);
    }
    const tacks = [...byKey.values()];

    container.classList.add('is-dimmed');
    if (!tacks.length) {                // мест нет: ровное затемнение без лампы и нити
      current = { person, tacks, path, bounds: null, hidden: [], layer: L.layerGroup(), shown: new Set(), segsIn: new Set() };
      container.classList.add('is-flat');
      svg.innerHTML = ''; slipsEl.innerHTML = '';
      placeLamp();
      return;
    }

    // Общая начальная точка (Пенза, решение автора): нить начинается в ней.
    // Без номера, не ссылка на справку, в графу 5 не входит
    if (hooks.start) {
      const st = { camp: null, start: true, latlng: L.latLng(hooks.start.lat, hooks.start.lon),
                   orders: [], label: hooks.start.name, liberation: false };
      tacks.unshift(st); path.unshift(st);
    }

    // метки этих мест прячем: вместо них кнопки пути
    const hidden = [];
    for (const s of tacks) {
      if (!s.camp) continue;
      const m = markersLayer.markers.get(s.camp.id);
      if (m) { markersLayer.cluster.removeLayer(m); hidden.push(m); }
    }

    const layer = L.layerGroup();
    for (const s of tacks) {
      const label = s.start ? `Начало пути: ${s.label}` : `Точка пути ${s.orders.join(', ')}: ${s.camp.name}`;
      s.marker = L.marker(s.latlng, {
        pane: 'tacks', keyboard: !s.start, interactive: !s.start, title: label, alt: label,
        icon: L.icon({
          iconUrl: `img/icons/${s.liberation ? 'tack-liberation' : 'tack'}.svg`,
          iconSize: [44, 44], iconAnchor: [22, 22], className: s.camp?.noCard ? 'tack tack--plain' : 'tack',
        }),
      });
      s.marker.on('click', () => { if (s.camp && !s.camp.noCard) hooks.onOpenCamp(s.camp.id); });   // у района окружения справки нет
      s.marker.on('mouseover', () => { highlight(s.orders[0]); hooks.onHover(s.orders); });
      s.marker.on('mouseout', () => { highlight(null); hooks.onHover(null); });
      layer.addLayer(s.marker);
    }
    const bounds = L.latLngBounds(tacks.map(s => s.latlng));
    current = { person, tacks, path, bounds, hidden, layer, shown: new Set(), segsIn: new Set() };
    const me = current;

    // кнопки втыкаются по порядку пути с шагом STEP; нить от кнопки к следующей
    // натягивается всё это время и доходит до неё ровно к моменту, когда та втыкается
    const STEP = 400;
    const pinAll = () => {
      if (current !== me || me.pinned) return;
      me.pinned = true;
      drawThread(); drawSlips();
      document.fonts?.ready.then(() => { if (current === me) drawSlips(); });
      layer.addTo(map);
      // отрезок ищем в момент показа: если карта за это время сдвинулась,
      // нить перерисована и старых элементов уже нет
      const segIn = j => {
        if (current !== me) return;
        me.segsIn.add(j);
        svg.querySelectorAll('.thread__seg')[j]?.classList.add('is-in');
      };
      path.forEach((s, i) => {
        later(() => {
          if (current !== me) return;
          me.shown.add(s);
          s.marker._icon?.classList.add('is-in');
          s.slipEl?.classList.add('is-in');
        }, animate ? i * STEP : 0);
        if (i > 0) later(() => segIn(i - 1), animate ? (i - 1) * STEP + 60 : 0);
      });
    };

    // На компьютере и планшете карта остаётся на месте (решение автора).
    // На телефоне карта сама подлетает к пути, чтобы он поместился над шторкой
    // (DESIGN 5.3; решение автора 07.12.2026), а кнопки втыкаются уже после полёта (8.1).
    if (phone.matches) {
      const covered = hooks.covered?.() || 0;
      // поля по бокам узкие: мельче масштаба, при котором карта заполняет экран, отдалить нельзя,
      // и длинный путь (Забродин) с широкими полями уже не помещается
      const fit = { paddingTopLeft: [16, 104], paddingBottomRight: [40, covered + 20], maxZoom: 7 };
      let started = false;
      const start = () => {
        if (started || current !== me) return;
        started = true;
        container.classList.add('is-lit');
        placeLamp();
        later(pinAll, animate ? 50 : 0);
      };
      const { center, zoom } = map._getBoundsCenterZoom(bounds, fit);
      map.bottomCover?.apply(zoom);         // пустое поле под шторкой — для конечного масштаба
      if (animate) {
        map.once('moveend', start);
        later(start, 1100);                 // на случай, если карта уже на месте и не двинулась
        map.flyTo(center, zoom, { duration: .75 });
      } else {
        map.setView(center, zoom, { animate: false });
        start();
      }
      return;
    }
    later(() => container.classList.add('is-lit'), animate ? 150 : 0);
    placeLamp();
    later(pinAll, animate ? 200 : 0);
  }

  return { show, clear, highlight, get person() { return current?.person ?? null; } };
}

Object.assign(POW, { createRoute });
})();
