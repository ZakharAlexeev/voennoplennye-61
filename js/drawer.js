/* ==========================================================================
   Шторка на телефоне (< 768 px): лист бумаги снизу экрана (DESIGN 5.3, 8.6).

   Состояния (верх шторки от верха экрана):
     peek  — свёрнута, видно 74 px: «Опись дела · 13 военнопленных»;
     opis  — опись: верх на 36 % высоты, схема притемнена;
     sheet — лист человека или справка: верх на 52 %;
     full  — вытянута почти на весь экран: верх в 56 px.
   Перетаскивание — за ручку или свёрнутую полосу; при отпускании шторка
   доезжает до ближайшего состояния с учётом скорости пальца.
   На компьютере и планшете модуль ничего не делает.
   ========================================================================== */


(() => {
'use strict';
const phone = window.matchMedia('(max-width: 767px)');

function createDrawer({ folder, drawer, grip, bar, title, count, sheet }) {
  let view = 'opis';          // что лежит в шторке: opis | person | camp
  let state = 'peek';

  const H = () => window.innerHeight;
  const topOf = s => ({ peek: H() - 74, opis: Math.round(H() * .36), sheet: Math.round(H() * .52), full: 56 })[s];
  // куда можно довести шторку в каждом виде
  const stops = () => view === 'opis' ? ['peek', 'opis', 'full'] : ['peek', 'sheet', 'full'];

  function apply(y = topOf(state)) {
    drawer.style.setProperty('--drawer-y', `${y}px`);
    drawer.dataset.state = state;
    folder.dataset.drawer = state;
    const open = state !== 'peek';
    grip.setAttribute('aria-expanded', String(open));
    grip.setAttribute('aria-label', open ? 'Свернуть лист' : 'Развернуть лист');
  }

  function set(next) {
    if (!phone.matches) return;
    const changed = state !== next;
    state = next;
    apply();
    if (changed) setTimeout(() => window.dispatchEvent(new Event('drawerchange')), 300);   // после доезда
  }

  /* Нажатие на ручку: свёрнута → раскрыть; иначе → свернуть */
  function toggle() {
    set(state === 'peek' ? (view === 'opis' ? 'opis' : 'sheet') : 'peek');
  }

  /* ---------- перетаскивание ---------- */
  let drag = null;
  let suppress = false;          // после тяги не считать отпускание нажатием
  function down(e) {
    if (!phone.matches || e.button > 0) return;
    drag = { y0: e.clientY, top0: topOf(state), y: topOf(state), t: e.timeStamp, v: 0, moved: false, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(dy) < 6) return;      // это ещё нажатие, не тяга
    drag.moved = true;
    drawer.classList.add('is-dragging');
    const y = Math.min(H() - 74, Math.max(56, drag.top0 + dy));
    const dt = Math.max(1, e.timeStamp - drag.t);
    drag.v = .7 * ((y - drag.y) / dt) + .3 * drag.v;   // px/мс, сглаженная
    drag.y = y; drag.t = e.timeStamp;
    // во время тяги двигаем только transform: от --drawer-y зависит высота листа,
    // и его смена на каждом кадре заставляла бы браузер заново раскладывать страницу
    drawer.style.transform = `translateY(${y}px)`;
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    drawer.classList.remove('is-dragging');
    drawer.style.transform = '';
    if (!d.moved) return;                              // нажатие — обработает click
    suppress = true; setTimeout(() => { suppress = false; }, 0);
    // инерция: куда шторка доехала бы за 200 мс
    const aim = d.y + d.v * 200;
    let best = stops()[0];
    for (const s of stops()) if (Math.abs(topOf(s) - aim) < Math.abs(topOf(best) - aim)) best = s;
    set(best);
  }
  for (const el of [grip, bar]) {
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', () => { if (!suppress) toggle(); });
  }

  window.addEventListener('resize', () => { if (phone.matches) apply(); });
  phone.addEventListener('change', () => {
    if (phone.matches) apply();
    else { delete drawer.dataset.state; delete folder.dataset.drawer; drawer.style.removeProperty('--drawer-y'); }
  });

  return {
    /** Сменился лист: opis | person | camp. Опись открывается вытянутой,
        лист человека и справка — на половину (или остаются вытянутыми). */
    show(nextView, { initial = false } = {}) {
      const prevView = view;
      view = nextView;
      if (!phone.matches) return;
      if (nextView === 'opis') set(initial ? 'peek' : 'opis');
      else if (prevView === 'opis' || state === 'peek' || state === 'opis') set('sheet');
      else apply();
    },
    /** Подпись свёрнутой шторки. */
    label(text, extra = '') { title.textContent = text; count.textContent = extra; },
    collapse() { set('peek'); },
    get state() { return phone.matches ? state : null; },
    /** Сколько пикселей снизу закрывает шторка (для раскладки на схеме). */
    get covered() { return phone.matches ? H() - topOf(state) : 0; },
  };
}

Object.assign(POW, { createDrawer });
})();
