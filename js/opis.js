/* ==========================================================================
   Внутренняя опись — список людей на правом листе (DESIGN.md, 6.1).
   ========================================================================== */


(() => {
'use strict';
const { cap, esc } = POW;   // из data.js
/** Одна строка описи — ссылка на лист человека. */
function row(p) {
  const rank = p.summary.rank
    ? `<span class="opis__rank">${esc(cap(p.summary.rank))}</span>`
    : `<span class="opis__rank opis__rank--empty">сведения не сохранились</span>`;
  return `
    <a class="opis__row" href="#/person/${esc(p.id)}" data-id="${esc(p.id)}">
      <span class="opis__n typed">${p.n}.</span>
      <span class="opis__name typed">
        <span class="opis__fio"><span class="opis__surname">${esc(p.surname.toUpperCase())}</span> ${esc(p.given)}</span>
        ${rank}
      </span>
      <span class="opis__sheet typed" aria-label="лист ${p.n}">${p.n}</span>
    </a>`;
}

/** Рисует опись в контейнере. */
function renderOpis(container, people) {
  container.innerHTML = `
    <header class="form-head">
      <h1 class="form-title">Внутренняя опись</h1>
      <p class="form-subtitle">военнопленных 61-й стрелковой дивизии</p>
    </header>
    <div class="opis" role="list">
      <div class="opis__head" aria-hidden="true">
        <span>№</span><span>Фамилия, имя, отчество; звание, часть</span><span>Лист</span>
      </div>
      ${people.map(p => `<div role="listitem">${row(p)}</div>`).join('')}
    </div>`;
}

Object.assign(POW, { renderOpis });
})();
