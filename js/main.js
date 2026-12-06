/* ==========================================================================
   Точка входа: загружает данные, строит схему и опись.
   ========================================================================== */

import { loadData } from './data.js';
import { createMap, addScale, addCampMarkers, bindZoomButtons, renderLegend } from './map.js';
import { renderOpis } from './opis.js';
import { raggedEdges } from './paper.js';

const $ = id => document.getElementById(id);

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

  addCampMarkers(map, data.camps, campId => { location.hash = `#/camp/${campId}`; });
  renderOpis($('sheet-content'), data.people);

  // Для отладки из консоли браузера
  window.app = { map, data };
}

start();
