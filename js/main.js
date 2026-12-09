/* ==========================================================================
   Точка входа: загружает данные, строит схему и правый лист, следит за адресом.

   Адреса (ТЗ 4.6, DESIGN 6.5):
     #/                       — внутренняя опись;
     #/person/{id}            — лист «Сведения о военнопленном»;
     #/person/{id}/{раздел}   — лист раздела (закладка);
     #/camp/{id}              — справка о месте (вариант А, DESIGN 6.6);
     #/person/{id}/camp/{id}  — та же справка, открытая от человека: его путь остаётся,
                                закладка «← Фамилия» ведёт назад к нему.
   ========================================================================== */


(() => {
'use strict';
const { loadData } = POW;   // из data.js
const { createMap, addScale, addCampMarkers, bindZoomButtons, renderLegend, createPencil, addRogachev } = POW;   // из map.js
const { renderOpis } = POW;   // из opis.js
const { renderSummary, renderSection } = POW;   // из person.js
const { renderPersonTabs, renderCampTabs, clearTabs } = POW;   // из tabs.js
const { renderCamp } = POW;   // из camp.js
const { createDrawer } = POW;   // из drawer.js
const { shortName } = POW;   // из person.js
const { createRoute } = POW;   // из route.js
const { raggedEdges } = POW;   // из paper.js
const $ = id => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const narrow = window.matchMedia('(max-width: 1023px)');
const EASE_IN = 'cubic-bezier(.2,.7,.2,1)';

/** Разбор адреса: { view, id, section } или { view:'camp', id, from }. */
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'person' && parts[1] && parts[2] === 'camp' && parts[3]) return { view: 'camp', id: parts[3], from: parts[1] };
  if (parts[0] === 'person' && parts[1]) return { view: 'person', id: parts[1], section: parts[2] || 'summary' };
  if (parts[0] === 'camp' && parts[1]) return { view: 'camp', id: parts[1] };
  return { view: 'opis' };
}

/** Согласование с числом: 1 военнопленный, 2 военнопленных, 5 военнопленных. */
function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}

/* Переходы внутри сайта — через history.pushState, а не сменой location.hash
   и не переходом по ссылке «#/…». Safari на айфоне после такой смены адреса
   заново загружал страницу целиком (видно по журналу: unload и новая загрузка
   через ~150 мс после нажатия), и путь человека на схеме пропадал.
   pushState меняет адрес без навигации; кнопки «назад/вперёд» дают popstate. */
let routeHandler = () => {};
function go(hash, { replace = false } = {}) {
  if (location.hash === hash) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', hash);
  routeHandler();
}

/** Короткая анимация через Web Animations (только transform и opacity). */
function play(el, frames, ms, delay = 0) {
  if (!el?.animate) return;
  el.animate(frames, { duration: reduceMotion.matches ? 120 : ms, delay: reduceMotion.matches ? 0 : delay, easing: EASE_IN, fill: 'backwards' });
}

async function start() {
  // Неровный край листов
  raggedEdges([document.querySelector('.sheet--map'), $('sheet'),
    ...document.querySelectorAll('.stack__sheet')]);

  // Схема
  const map = createMap($('map'));
  bindZoomButtons(map, $('zoom-in'), $('zoom-out'));
  POW.bindSoundButton($('sound-toggle'));
  renderLegend($('legend-list'), $('legend'));
  addScale(map, $('map-foot'));

  // Данные
  let data;
  try {
    data = await loadData();
  } catch (err) {
    console.error(err);
    $('sheet-content').innerHTML = `<p class="sheet__loading">
      Не удалось загрузить данные. Если сайт открыт двойным щелчком по файлу,
      запустите его через веб-сервер (см. README).</p>`;
    return;
  }

  const content = $('sheet-content');
  const tabs = $('tabs');
  // шторка на телефоне (на компьютере ничего не делает)
  const drawer = createDrawer({
    folder: document.querySelector('.folder'), drawer: $('drawer'), grip: $('drawer-grip'),
    bar: $('drawer-bar'), title: $('drawer-title'), count: $('drawer-count'), sheet: $('sheet'),
  });
  $('map-shade').addEventListener('click', () => drawer.collapse());
  map.bottomCover.set(() => drawer.covered);
  window.addEventListener('drawerchange', () => map.bottomCover.apply());
  addRogachev(map);
  const pencil = createPencil(map);
  // Справка о месте; если открыт человек (или справка от него), путь остаётся на схеме
  const openCamp = campId => {
    const pid = state.view === 'person' ? state.id : state.from;
    go(pid ? `#/person/${pid}/camp/${campId}` : `#/camp/${campId}`);
  };
  const markers = addCampMarkers(map, data.camps, openCamp);

  /* Карандашный обвод открытого места: у кнопки пути — по её центру, иначе вокруг
     метки там, где она нарисована (метку могли отодвинуть на выноске) */
  function showPencil() {
    const camp = state.view === 'camp' ? data.campById.get(state.id) : null;
    if (!camp || camp.lat == null || camp.lon == null) { pencil.hide(); return; }
    const person = state.from ? data.personById.get(state.from) : null;
    if (person?.route.some(s => s.camp === camp.id)) { pencil.show(camp.lat, camp.lon, { onTack: true }); return; }
    const at = markers.placeOf(camp.id);
    if (at) pencil.show(at.latlng.lat, at.latlng.lng, { small: at.small });
    else pencil.show(camp.lat, camp.lon);
  }
  map.on('placeslayout', () => { if (state.view === 'camp') showPencil(); });

  // Путь человека на схеме; наведение на кнопку подсвечивает пункт графы 5
  const route = createRoute(map, markers, {
    onOpenCamp: openCamp,
    covered: () => drawer.covered,
    start: data.start,                 // Пенза — начало нити у всех
    onHover: orders => {
      content.querySelectorAll('.route__item').forEach(li =>
        li.classList.toggle('is-hot', !!orders && orders.includes(Number(li.dataset.order))));
    },
  });
  // ...и наоборот: наведение на пункт пути обводит кнопку на схеме
  content.addEventListener('mouseover', e => {
    const li = e.target.closest('.route__item:not(.is-unplaced)');
    if (li) route.highlight(Number(li.dataset.order));
  });
  content.addEventListener('mouseout', e => {
    const li = e.target.closest('.route__item');
    if (li && !li.contains(e.relatedTarget)) route.highlight(null);
  });

  // Шаг назад: со справки — к человеку, от которого пришли (или к описи), с листа человека — к описи
  const back = () => {
    if (state.view === 'camp') go(state.from ? `#/person/${state.from}` : '#/');
    else if (state.view === 'person') go('#/');
  };
  // Клик по пустому месту схемы и Esc — шаг назад (ТЗ 4.6)
  map.on('click', back);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (state.view === 'opis' && drawer.state === 'opis') drawer.collapse();
    else back();
  });

  /* ---------- переходы между листами ---------- */

  let state = { view: null };
  let opisScroll = 0;

  function showOpis(prev) {
    pencil.hide();
    route.clear();
    clearTabs(tabs);
    renderOpis(content, data.people);
    content.scrollTop = opisScroll;
    drawer.label('Опись дела', `${data.people.length} ${plural(data.people.length, 'военнопленный', 'военнопленных', 'военнопленных')}`);
    drawer.show('opis', { initial: !prev?.view });
    const fromId = prev?.view === 'person' ? prev.id : prev?.from;
    if (prev?.view === 'camp') play(content, [{ opacity: 0 }, { opacity: 1 }], 300);
    if (fromId) {
      // карта остаётся там, где её оставили (решение автора: без перелёта к начальному виду)
      // строка этого человека 1,5 с держит галочку, затем гаснет (DESIGN 6.1)
      const row = content.querySelector(`.opis__row[data-id="${CSS.escape(fromId)}"]`);
      if (row) {
        row.classList.add('is-recent');
        row.focus({ preventScroll: true });
        setTimeout(() => { row.classList.add('is-fading'); row.classList.remove('is-recent'); }, 1500);
        setTimeout(() => row.classList.remove('is-fading'), 1950);
      }
      play(content, [{ opacity: 0 }, { opacity: 1 }], 300);
    }
    document.title = 'Военнопленные 61-й стрелковой дивизии';
  }

  function showPerson(next, prev) {
    const p = data.personById.get(next.id);
    const section = data.sections.find(s => s.key === next.section);
    if (!p || (next.section !== 'summary' && !section)) { go('#/', { replace: true }); return; }

    if (prev.view === 'opis') opisScroll = content.scrollTop;
    pencil.hide();
    // тот же человек: смена закладки или возврат со справки, открытой от него
    const samePerson = (prev.view === 'person' && prev.id === p.id) ||
                       (prev.view === 'camp' && prev.from === p.id && route.person === p);

    if (section) renderSection(content, p, section);
    else renderSummary(content, p, data.campById);
    content.scrollTop = 0;
    renderPersonTabs(tabs, p, data.sections, next.section);
    drawer.label(p.short);
    drawer.show('person');

    if (samePerson) {
      if (prev.view === 'camp') play(tabs, [{ opacity: 0 }, { opacity: 1 }], 200);
      // закладка: новый лист кладётся поверх (DESIGN 8.4)
      play(content, [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
    } else {
      // лист выезжает из стопки, закладки выдвигаются сверху вниз (DESIGN 8.1)
      play(content, [{ transform: 'translate(30px,12px) rotate(1.5deg)', opacity: 0 },
                     { transform: 'none', opacity: 1 }], 350);
      // на планшете закладки — полосой над листом: выдвигаются снизу
      const from = narrow.matches ? 'translateY(100%)' : 'translateX(-100%)';
      tabs.querySelectorAll('.tab').forEach((t, i) =>
        play(t, [{ transform: from }, { transform: 'none' }], 250, 150 + i * 25));
      route.show(p, data.campById, { animate: !reduceMotion.matches });
      $('sheet').focus({ preventScroll: true });
    }
    document.title = `${p.surname} ${p.given} — военнопленные 61-й стрелковой дивизии`;
  }

  /** Справка о месте (вариант А): лист кладётся поверх, как закладка (DESIGN 8.5 → 8.4). */
  function showCamp(next, prev) {
    const camp = data.campById.get(next.id);
    const person = next.from ? data.personById.get(next.from) : null;
    if (!camp || camp.noCard || (next.from && !person)) { go(person ? `#/person/${person.id}` : '#/', { replace: true }); return; }

    if (prev.view === 'opis') opisScroll = content.scrollTop;
    renderCamp(content, camp, data.personById);
    // звук места — только когда открыли другое место (js/sound.js)
    if (!(prev.view === 'camp' && prev.id === camp.id)) POW.playForCamp(camp);
    content.scrollTop = 0;
    renderCampTabs(tabs, camp, person);
    drawer.label(shortName(camp));
    drawer.show('camp');

    // путь человека остаётся; без человека — схема без пути, карта на месте
    if (person) route.show(person, data.campById, { animate: !reduceMotion.matches });
    else route.clear();
    showPencil();

    const sameSheet = prev.view === 'camp' || (prev.view === 'person' && person && prev.id === person.id);
    if (sameSheet) {
      play(content, [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
      play(tabs, [{ opacity: 0 }, { opacity: 1 }], 200);
    } else {
      play(content, [{ transform: 'translate(30px,12px) rotate(1.5deg)', opacity: 0 },
                     { transform: 'none', opacity: 1 }], 350);
      const from = narrow.matches ? 'translateY(100%)' : 'translateX(-100%)';
      tabs.querySelectorAll('.tab').forEach((t, i) =>
        play(t, [{ transform: from }, { transform: 'none' }], 250, 150 + i * 25));
    }
    $('sheet').focus({ preventScroll: true });
    document.title = `${camp.name} — военнопленные 61-й стрелковой дивизии`;
  }

  function onRoute() {
    const next = parseHash();
    const prev = state;
    // тот же лист (например, popstate и hashchange пришли на один шаг истории) — ничего не делаем
    if (prev.view && next.view === prev.view && next.id === prev.id &&
        next.section === prev.section && next.from === prev.from) return;
    state = next;
    if (next.view === 'person') showPerson(next, prev);
    else if (next.view === 'camp') showCamp(next, prev);
    else if (prev.view !== 'opis') showOpis(prev);
  }

  routeHandler = onRoute;
  // ссылки внутри сайта (опись, закладки, путь, справка) — без навигации, см. go()
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#/"]');
    if (!a || a.target) return;
    e.preventDefault();
    go(a.getAttribute('href'));
  });
  window.addEventListener('popstate', onRoute);     // назад/вперёд
  window.addEventListener('hashchange', onRoute);   // адрес исправили руками
  onRoute();

  // Для отладки из консоли браузера
  window.app = { map, data, route };
}

start();
})();
