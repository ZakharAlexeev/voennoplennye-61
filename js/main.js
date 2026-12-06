/* ==========================================================================
   Точка входа: загружает данные, строит схему и правый лист, следит за адресом.

   Адреса (ТЗ 4.6, DESIGN 6.5):
     #/                       — внутренняя опись;
     #/person/{id}            — лист «Сведения о военнопленном»;
     #/person/{id}/{раздел}   — лист раздела (закладка);
     #/camp/{id}              — справка о месте (этап 4).
   ========================================================================== */

import { loadData } from './data.js';
import { createMap, addScale, addCampMarkers, bindZoomButtons, renderLegend } from './map.js';
import { renderOpis } from './opis.js';
import { renderSummary, renderSection } from './person.js';
import { renderPersonTabs, clearTabs } from './tabs.js';
import { createRoute } from './route.js';
import { raggedEdges } from './paper.js';

const $ = id => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const narrow = window.matchMedia('(max-width: 1023px)');
const EASE_IN = 'cubic-bezier(.2,.7,.2,1)';

/** Разбор адреса: { view, id, section }. */
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'person' && parts[1]) return { view: 'person', id: parts[1], section: parts[2] || 'summary' };
  if (parts[0] === 'camp' && parts[1]) return { view: 'camp', id: parts[1] };
  return { view: 'opis' };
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
  const markers = addCampMarkers(map, data.camps, campId => { location.hash = `#/camp/${campId}`; });

  // Путь человека на схеме; наведение на кнопку подсвечивает пункт графы 5
  const route = createRoute(map, markers, {
    onOpenCamp: id => { location.hash = `#/camp/${id}`; },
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

  // Клик по пустому месту затемнённой схемы — назад к описи (ТЗ 4.6)
  map.on('click', () => { if (state.view === 'person') location.hash = '#/'; });

  // Esc — шаг назад: с листа человека к описи
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.view === 'person') location.hash = '#/';
  });

  /* ---------- переходы между листами ---------- */

  let state = { view: null };
  let opisScroll = 0;

  function showOpis(prev) {
    route.clear();
    clearTabs(tabs);
    renderOpis(content, data.people);
    content.scrollTop = opisScroll;
    if (prev?.view === 'person') {
      // карта остаётся там, где её оставили (решение автора: без перелёта к начальному виду)
      // строка этого человека 1,5 с держит галочку, затем гаснет (DESIGN 6.1)
      const row = content.querySelector(`.opis__row[data-id="${CSS.escape(prev.id)}"]`);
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
    if (!p || (next.section !== 'summary' && !section)) { location.replace('#/'); return; }

    if (prev.view === 'opis') opisScroll = content.scrollTop;
    const samePerson = prev.view === 'person' && prev.id === p.id;

    if (section) renderSection(content, p, section);
    else renderSummary(content, p, data.campById);
    content.scrollTop = 0;
    renderPersonTabs(tabs, p, data.sections, next.section);

    if (samePerson) {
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

  function onRoute() {
    const next = parseHash();
    const prev = state;
    if (next.view === 'camp') {                // справка о месте — этап 4
      if (!prev.view) { state = { view: 'opis' }; showOpis(prev); }
      return;
    }
    state = next;
    if (next.view === 'person') showPerson(next, prev);
    else if (prev.view !== 'opis') showOpis(prev);
  }

  window.addEventListener('hashchange', onRoute);
  onRoute();

  // Для отладки из консоли браузера
  window.app = { map, data, route };
}

start();
