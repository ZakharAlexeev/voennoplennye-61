/* ==========================================================================
   Справка о месте содержания (DESIGN.md, 6.6, вариант А; ТЗ 4.5).
   Тот же бланк, что у человека. Пустые графы не показываются, номера граф
   идут подряд по показанным. «Другие названия» на сайте не выводятся.
   ========================================================================== */


(() => {
'use strict';
const { cap, esc } = POW;   // из data.js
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

/** Фото места. Подпись (автор и лицензия) — только у снимков под CC: её требует
    лицензия (решение автора 08.12.2026); источники на сайт по-прежнему не выводятся. */
function photo(camp) {
  if (!camp.photo) return '';
  const src = `img/camps/${esc(camp.photo)}`;
  const credit = camp.photoCredit
    ? `<figcaption class="photo__credit">${esc(camp.photoCredit)}${camp.photoUrl
        ? `, <a class="lk" href="${esc(camp.photoUrl)}" target="_blank" rel="noopener">Викисклад</a>` : ''}</figcaption>`
    : '';
  return `<figure class="photo photo--camp">
      <a href="${src}" target="_blank" rel="noopener" title="Открыть снимок целиком">
        <img src="${src}" alt="Фотография: ${esc(camp.name)}" loading="lazy"></a>
      ${credit}
    </figure>`;
}

/** Лист «Справка о месте содержания». */
function renderCamp(container, camp, personById) {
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
    ${camp.people.length ? field('Военнопленные 61 сд в этом лагере', peopleList(camp, personById)) : ''}`;
}

Object.assign(POW, { renderCamp });
})();
