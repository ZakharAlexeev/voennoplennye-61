/* ==========================================================================
   Закладки справа от листа (DESIGN.md, 6.5). Это ссылки: адрес
   #/person/{id} — «Сведения», #/person/{id}/{раздел} — лист раздела.
   ========================================================================== */


(() => {
'use strict';
const { esc } = POW;   // из data.js
/** Рисует закладки человека; active — ключ раздела или 'summary'. */
function renderPersonTabs(nav, person, sections, active) {
  const base = `#/person/${esc(person.id)}`;
  const tab = (href, label, key) => {
    const cur = key === active;
    return `<a class="tab${cur ? ' is-active' : ''}" href="${href}"${cur ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  };
  nav.innerHTML =
    `<a class="tab tab--back" href="#/">← Опись дела</a>` +
    tab(base, 'Сведения', 'summary') +
    sections.map(s => tab(`${base}/${esc(s.key)}`, s.title, s.key)).join('');
  nav.hidden = false;
  nav.closest('.folder')?.classList.add('has-tabs');
}

/** Закладки справки о месте (DESIGN 6.5): «← Фамилия», если пришли от человека,
    иначе «← Опись дела»; вторая — «Справка о лагере» (активна). */
function renderCampTabs(nav, camp, person) {
  const back = person
    ? `<a class="tab tab--back" href="#/person/${esc(person.id)}">← ${esc(person.surname)}</a>`
    : `<a class="tab tab--back" href="#/">← Опись дела</a>`;
  const here = person ? `#/person/${esc(person.id)}/camp/${esc(camp.id)}` : `#/camp/${esc(camp.id)}`;
  nav.innerHTML = back +
    `<a class="tab is-active" href="${here}" aria-current="page">Справка о лагере</a>`;
  nav.hidden = false;
  nav.closest('.folder')?.classList.add('has-tabs');
}

/** Убирает закладки (опись). */
function clearTabs(nav) {
  nav.innerHTML = '';
  nav.hidden = true;
  nav.closest('.folder')?.classList.remove('has-tabs');
}

Object.assign(POW, { renderPersonTabs, renderCampTabs, clearTabs });
})();
