/* ==========================================================================
   Лист человека: «Сведения о военнопленном» и листы разделов (закладки).
   DESIGN.md, 6.2–6.4 и 6.10. Графы — строго по образцу из people.json.
   ========================================================================== */


(() => {
'use strict';
const { cap, esc } = POW;   // из data.js
const EMPTY = 'Сведения не сохранились';

/** Значение графы: машинопись по линовке; пусто — серым «Сведения не сохранились». */
function value(text, { capitalize = true } = {}) {
  if (!text) return `<p class="field__value typed ruled is-empty">${EMPTY}</p>`;
  const html = esc(capitalize ? cap(text) : text).replace(/\n+/g, '<br>');
  return `<p class="field__value typed ruled">${html}</p>`;
}

function field(label, body, extraClass = '') {
  return `<section class="field ${extraClass}">
    <h2 class="field__label">${label}</h2>${body}</section>`;
}

/** Номер листа — синий карандашный кружок справа вверху. */
function sheetNo(n) {
  return `<span class="sheet-no" role="img" aria-label="Лист ${n}">${n}</span>`;
}

/** Фото или пустая рамка «Место для фотокарточки». */
function photo(p) {
  if (p.photo) {
    return `<figure class="photo"><img src="img/people/${esc(p.photo)}"
      alt="Фотография: ${esc(p.name)}" width="132" height="176"></figure>`;
  }
  return `<figure class="photo photo--empty"><img src="img/portrait.svg" alt="" width="132" height="168">
    <figcaption class="visually-hidden">Фотографии нет</figcaption></figure>`;
}

/** Короткое название места для полоски на карте: название без скобок
    («Шталаг 308 (VIII E) Нойгаммер» → «Шталаг 308 Нойгаммер»). Другие названия на сайте не выводятся. */
function shortName(camp) {
  return camp.name.replace(/\s*\([^)]*\)/g, '').trim();
}

/** Графа 5: путь по листу «Перемещения» (6.3). Номера совпадают с кнопками на схеме. */
function routeList(p, campById) {
  if (!p.route.length) return value(null);
  const items = p.route.map(step => {
    const camp = campById.get(step.camp);
    const placed = camp && camp.lat != null && camp.lon != null;
    if (!placed) {
      return `<li class="route__item is-unplaced" data-order="${step.order}">
        <span class="route__n">${step.order}.</span>
        <span>${esc(camp ? camp.name : step.camp)} — место не установлено</span></li>`;
    }
    const period = step.period
      ? `— ${esc(step.period)}`
      : `— <span class="is-grey">срок не установлен</span>`;
    const name = camp.noCard                 // справки нет — имя без ссылки
      ? esc(camp.name)
      : `<a class="route__link" href="#/person/${esc(p.id)}/camp/${esc(camp.id)}">${esc(camp.name)}</a>`;
    return `<li class="route__item" data-order="${step.order}">
      <span class="route__n">${step.order}.</span>
      <span>${name} ${period}</span></li>`;
  }).join('');
  return `<ol class="route typed ruled">${items}</ol>`;
}

/** Лист «Сведения о военнопленном» (6.2). */
function renderSummary(container, p, campById) {
  const s = p.summary;
  container.innerHTML = `
    ${sheetNo(p.n)}
    <header class="form-head">
      <h1 class="form-title">Сведения</h1>
      <p class="form-subtitle">о военнопленном</p>
    </header>
    <div class="person-top${p.photo ? ' has-portrait' : ''}">
      <div>
        ${field('1. Фамилия, имя, отчество', `<p class="field__value typed ruled">
          <span class="fio__surname">${esc(p.surname.toUpperCase())}</span> ${esc(p.given)}</p>`)}
        ${field('2. Год и место рождения', value(s.birth))}
      </div>
      ${photo(p)}
    </div>
    ${field('3. Звание, должность, часть', value(s.rank))}
    ${field('4. Когда, где и при каких обстоятельствах попал в плен', value(s.capture))}
    ${field('5. В каких лагерях и местах содержался (номера — как на схеме)', routeList(p, campById))}
    ${field('6. Когда и кем освобождён', value(s.liberation), 'field--liberation')}`;
}

/** Лист раздела (6.4). Пустые графы не показываются; если пусто всё — одна строка. */
function renderSection(container, p, section) {
  const filled = section.fields.filter(f => {
    const v = p[f.key];
    return Array.isArray(v) ? v.length : v;
  });
  let body;
  if (!filled.length) {
    body = value(null);
  } else {
    body = filled.map(f => {
      const v = p[f.key];
      if (f.key === 'sources') {
        return field(f.label, `<ul class="stamps">${v.map(x =>
          `<li class="stamp typed">${esc(x)}</li>`).join('')}</ul>`);
      }
      if (f.key === 'pamyatNaroda') {
        return field(f.label, `<ul class="links typed">${v.map(url =>
          `<li><a class="lk" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></li>`).join('')}</ul>`);
      }
      return field(f.label, value(v));
    }).join('');
  }
  container.innerHTML = `
    ${sheetNo(p.n)}
    <header class="form-head">
      <h1 class="form-title">${esc(section.title)}</h1>
      <p class="form-short typed">${esc(p.short)}</p>
    </header>
    ${body}`;
}

Object.assign(POW, { shortName, renderSummary, renderSection });
})();
