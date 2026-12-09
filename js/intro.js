/* ==========================================================================
   Заставка при входе на начальный экран (решение автора 09.12.2026).
   Кадры сменяют друг друга через прозрачность (всего около 10 секунд),
   затем заставка гаснет и открывается карта. Щелчок, Esc или кнопка
   «К карте» — сразу к карте. По ссылке на человека/лагерь заставки нет.
   ========================================================================== */

(() => {
'use strict';

const SLIDE_MS = 3500;     // сколько держится каждый кадр (вместе со сменой); всего около 10 с
const LEAVE_MS = 1200;     // гаснет заставка (как в css/intro.css)

function initIntro() {
  const root = document.documentElement;
  const intro = document.getElementById('intro');
  if (!intro) return;
  if (!root.classList.contains('has-intro')) { intro.remove(); return; }

  const slides = [...intro.querySelectorAll('.intro__slide')];
  // нет файла — показываем подпись вместо снимка
  slides.forEach(s => {
    const img = s.querySelector('img');
    if (!img) return;                       // схема нарисована прямо в разметке (SVG)
    const miss = () => { s.classList.add('is-missing'); img.remove(); };
    if (img.complete && !img.naturalWidth) miss();
    else img.addEventListener('error', miss);
  });

  // Схема широкая: на узком экране (телефон) не ужимаем её целиком, а показываем
  // середину — район Рогачёва и Жлобина — во всю высоту
  const scheme = intro.querySelector('.scheme');
  if (scheme) {
    const box = scheme.parentElement.getBoundingClientRect();
    if (box.width / box.height < 1.3) scheme.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  }

  const timers = [];
  let left = false;
  function leave() {
    if (left) return;
    left = true;
    timers.forEach(clearTimeout);
    intro.classList.add('is-leaving');
    setTimeout(() => {
      root.classList.remove('has-intro');
      intro.remove();
      document.removeEventListener('keydown', onKey);
      document.getElementById('sheet')?.focus({ preventScroll: true });
    }, LEAVE_MS);
  }
  function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); leave(); } }

  intro.addEventListener('click', leave);
  document.addEventListener('keydown', onKey);

  // первый кадр — сразу (с плавным проявлением), дальше по таймеру
  requestAnimationFrame(() => requestAnimationFrame(() => slides[0]?.classList.add('is-on')));
  slides.forEach((s, i) => {
    if (!i) return;
    timers.push(setTimeout(() => {
      slides[i - 1].classList.replace('is-on', 'was-on');   // гаснет, не отъезжая назад
      s.classList.add('is-on');
    }, i * SLIDE_MS));
  });
  timers.push(setTimeout(leave, slides.length * SLIDE_MS));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initIntro);
else initIntro();
})();
