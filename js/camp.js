/* ==========================================================================
   Справка о месте содержания (DESIGN.md, 6.6, вариант А; ТЗ 4.5).
   Тот же бланк, что у человека. Пустые графы не показываются, номера граф
   идут подряд по показанным. «Другие названия» на сайте не выводятся.
   ========================================================================== */

import { cap, esc } from './data.js';

/** «Подпись — https://…» → подпись-ссылка; без ссылки — просто текст. */
function linked(text, cls = 'lk') {
  const m = /^(.*?)\s+—\s+(https?:\/\/\S+)$/.exec(text);
  if (!m) return esc(text);
  return `<a class="${cls}" href="${esc(m[2])}" target="_blank" rel="noopener">${esc(m[1])}</a>`;
}

function paragraph(text) {
  return `<p class="field__value typed ruled">${esc(cap(text)).replace(/\n+/g, '<br>')}</p>`;
}

/** Графа 6: по строке на человека, по алфавиту; несколько сроков — через «;». */
function peopleList(camp, personById) {
  const byPerson = new Map();
  for (const x of camp.people) {
    if (!byPerson.has(x.id)) byPerson.set(x.id, { id: x.id, name: x.name, periods: [] });
    if (x.period) byPerson.get(x.id).periods.push(x.period);
  }
  const rows = [...byPerson.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    .map((x, i) => {
      const p = personById.get(x.id);
      const name = p
        ? `<a class="route__link" href="#/person/${esc(x.id)}">${esc(x.name)}</a>`
        : esc(x.name);
      const period = x.periods.length
        ? `— ${esc(x.periods.join('; '))}`
        : `— <span class="is-grey">срок не установлен</span>`;
      return `<li class="route__item camp-people__item">
        <span class="route__n">${i + 1}.</span><span>${name} ${period}</span></li>`;
    });
  return `<ol class="route typed ruled">${rows.join('')}</ol>`;
}

/** Фото места и подпись: что на снимке, автор, лицензия, ссылка на источник. */
function photo(camp) {
  if (!camp.photo) return '';
  const src = `img/camps/${esc(camp.photo)}`;
  const credit = camp.photoCredit ? camp.photoCredit.replace(/\s+—\s+(https?:\/\/\S+)$/, '') : '';
  const link = camp.photoCredit && /(https?:\/\/\S+)$/.exec(camp.photoCredit);
  // последнее слово перед ссылкой («Викисклад») становится ссылкой на страницу снимка
  const caption = link
    ? esc(credit).replace(/([^\s.]+)\s*$/, `<a class="lk" href="${esc(link[1])}" target="_blank" rel="noopener">$1</a>`)
    : esc(credit);
  return `<figure class="photo photo--camp">
      <a href="${src}" target="_blank" rel="noopener" title="Открыть снимок целиком">
        <img src="${src}" alt="${esc(credit.split('. ')[0] || camp.name)}" loading="lazy"></a>
      ${caption ? `<figcaption class="photo__credit">${caption}</figcaption>` : ''}
    </figure>`;
}

/** Лист «Справка о месте содержания». */
export function renderCamp(container, camp, personById) {
  let n = 0;
  const field = (label, body, extra = '') =>
    `<section class="field ${extra}"><h2 class="field__label">${++n}. ${label}</h2>${body}</section>`;
  const placed = camp.lat != null && camp.lon != null;

  const top = [
    field('Название', `<p class="field__value typed ruled camp-name">${esc(camp.name)}</p>`),
    camp.type ? field('Тип', paragraph(camp.type)) : '',
  ].join('');
  const where = camp.location || !placed
    ? field('Расположение — тогда и сейчас',
        (camp.location ? paragraph(camp.location) : '') +
        (placed ? '' : `<p class="field__value typed ruled is-empty">На схеме не отмечено</p>`))
    : '';

  container.innerHTML = `
    <header class="form-head">
      <h1 class="form-title">Справка</h1>
      <p class="form-subtitle">о месте содержания</p>
    </header>
    <div class="${camp.photo ? 'person-top camp-top' : ''}">
      <div>${top}</div>
      ${photo(camp)}
    </div>
    ${where}
    ${camp.description ? field('Описание', paragraph(camp.description)) : ''}
    ${camp.people.length ? field('Военнопленные 61 сд в этом лагере', peopleList(camp, personById)) : ''}
    ${camp.sources.length ? field('Источники', `<ul class="stamps">${camp.sources.map(s =>
      `<li class="stamp typed">${linked(s, 'stamp__lk')}</li>`).join('')}</ul>`) : ''}`;
}
