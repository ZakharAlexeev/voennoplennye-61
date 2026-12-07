/* ==========================================================================
   Загрузка данных: data/people.json и data/camps.json (их собирает build.py).

   Для пробной сборки можно открыть сайт с параметром ?data=data-test —
   тогда данные берутся из папки data-test/ (она не публикуется).
   ========================================================================== */

function dataDir() {
  const p = new URLSearchParams(location.search).get('data');
  // только простое имя папки рядом с сайтом, без путей наружу
  return p && /^[a-z0-9-]+$/.test(p) ? p : 'data';
}

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });   // всегда сверять с сервером: данные пересобираются
  if (!res.ok) throw new Error(`Не удалось загрузить ${url} (${res.status})`);
  return res.json();
}

/**
 * Возвращает объект:
 *   sections  — образец карточки (разделы и подписи граф);
 *   people    — люди по порядку описи;
 *   camps     — лагеря и места;
 *   personById, campById — словари для быстрого поиска.
 */
export async function loadData() {
  const dir = dataDir();
  const [peopleFile, camps] = await Promise.all([
    getJSON(`${dir}/people.json`),
    getJSON(`${dir}/camps.json`),
  ]);
  const people = [...peopleFile.people].sort((a, b) => a.n - b.n);
  return {
    sections: peopleFile.sections,
    people,
    camps,
    personById: new Map(people.map(p => [p.id, p])),
    campById: new Map(camps.map(c => [c.id, c])),
  };
}

/* --- Мелкие помощники для текста --- */

/** Первая буква — заглавная («мл. лейтенант» → «Мл. лейтенант»). */
export function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Экранирование текста для вставки в HTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
