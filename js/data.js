/* ==========================================================================
   Загрузка данных: data/people.json и data/camps.json (их собирает build.py).

   Для пробной сборки можно открыть сайт с параметром ?data=data-test —
   тогда данные берутся из папки data-test/ (она не публикуется).
   ========================================================================== */


(() => {
'use strict';
function dataDir() {
  const p = new URLSearchParams(location.search).get('data');
  // только простое имя папки рядом с сайтом, без путей наружу
  return p && /^[a-z0-9-]+$/.test(p) ? p : 'data';
}

/* Через сервер (и на GitHub Pages) читаем JSON. Если сайт открыт двойным щелчком
   по index.html (file://), браузер JSON читать не даёт — подключаем ту же выгрузку
   в виде скрипта data/*.js (её пишет build.py рядом с JSON). */
async function getJSON(url) {
  if (location.protocol === 'file:') return getScriptData(url);
  const res = await fetch(url, { cache: 'no-cache' });   // всегда сверять с сервером: данные пересобираются
  if (!res.ok) throw new Error(`Не удалось загрузить ${url} (${res.status})`);
  return res.json();
}

function getScriptData(url) {
  const name = url.replace(/^.*\//, '').replace(/\.json$/, '');
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url.replace(/\.json$/, '.js');
    s.onload = () => {
      const d = window.SITE_DATA?.[name];
      d ? resolve(d) : reject(new Error(`В ${s.src} нет данных`));
    };
    s.onerror = () => reject(new Error(`Не удалось загрузить ${s.src}`));
    document.head.append(s);
  });
}

/* Места без своей метки и справки (решение автора 09.12.2026): район окружения
   под Рогачёвом — место пленения почти у всех, отдельная метка не нужна (город
   обведён на схеме). На пути человека точка остаётся, но справку не открывает. */
const NO_CARD = new Set(['rog']);

/**
 * Возвращает объект:
 *   sections  — образец карточки (разделы и подписи граф);
 *   people    — люди по порядку описи;
 *   camps     — лагеря и места;
 *   personById, campById — словари для быстрого поиска.
 */
async function loadData() {
  const dir = dataDir();
  const [peopleFile, camps] = await Promise.all([
    getJSON(`${dir}/people.json`),
    getJSON(`${dir}/camps.json`),
  ]);
  const people = [...peopleFile.people].sort((a, b) => a.n - b.n);
  for (const c of camps) c.noCard = NO_CARD.has(c.id);
  return {
    sections: peopleFile.sections,
    start: peopleFile.start ?? null,     // общая начальная точка пути (Пенза), без номера
    people,
    camps,
    personById: new Map(people.map(p => [p.id, p])),
    campById: new Map(camps.map(c => [c.id, c])),
  };
}

/* --- Мелкие помощники для текста --- */

/** Первая буква — заглавная («мл. лейтенант» → «Мл. лейтенант»). */
function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Экранирование текста для вставки в HTML. */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

Object.assign(POW, { loadData, cap, esc });
})();
