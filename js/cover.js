/* ==========================================================================
   Обложка дела при входе на начальный экран (решение автора 08.12.2026).
   Нажатие на обложку (или Enter / пробел на кнопке) — обложка откидывается
   влево, как у настоящей папки, и под ней лежит раскрытое дело с описью.
   При переходе по ссылке сразу на человека или лагерь обложки нет (index.html).
   ========================================================================== */

(() => {
'use strict';

/** «На 13 листах», «на 1 листе», «на 21 листе». */
function sheetsWord(n) {
  return n % 10 === 1 && n % 100 !== 11 ? 'листе' : 'листах';
}

/**
 * Показывает обложку, если она включена (класс has-cover на <html>).
 * count — сколько листов в деле (людей в описи). onOpen — после откидывания.
 */
function initCover({ count, onOpen = () => {} }) {
  const root = document.documentElement;
  const cover = document.getElementById('cover');
  if (!root.classList.contains('has-cover') || !cover) return false;

  document.getElementById('cover-count').textContent = count;
  document.getElementById('cover-word').textContent = sheetsWord(count);
  // кнопку не фокусируем сами: иначе при загрузке вокруг неё сразу синяя рамка
  // фокуса; с клавиатуры она и так первая по Tab

  let opened = false;
  function open() {
    if (opened) return;
    opened = true;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const done = () => { root.classList.remove('has-cover'); cover.remove(); onOpen(); };
    if (reduce || !cover.animate) {
      cover.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
      setTimeout(done, 120);
      return;
    }
    // Обложка откидывается вокруг корешка (левый край) — как если смотреть на стол
    // сверху: большая перспектива, без «наезда» на зрителя; при повороте темнеет,
    // будто уходит в тень, и складывается к корешку
    const a = cover.animate([
      { transform: 'perspective(9000px) rotateY(0deg)', filter: 'brightness(1)', opacity: 1 },
      { transform: 'perspective(9000px) rotateY(-80deg)', filter: 'brightness(.6)', opacity: 1, offset: .85 },
      { transform: 'perspective(9000px) rotateY(-90deg)', filter: 'brightness(.5)', opacity: 0 },
    ], { duration: 1100, easing: 'cubic-bezier(.55,0,.3,1)', fill: 'forwards' });
    a.onfinish = done;
  }
  cover.addEventListener('click', open);
  // кнопка — обычная <button>: Enter и пробел дают click сами
  return true;
}

Object.assign(POW, { initCover });
})();
