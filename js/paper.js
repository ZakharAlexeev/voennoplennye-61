/* ==========================================================================
   Неровный край листа бумаги (DESIGN.md, раздел 4).
   По периметру точки через 18 px, каждая чуть смещена внутрь.
   Последовательность случайных чисел фиксирована (seed), край не «дрожит».
   ========================================================================== */


(() => {
'use strict';
function raggedClip(w, h, seed) {
  let s = seed;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const p = [];
  for (let x = 0; x <= w; x += 18) p.push([x, r() * 1.6]);
  for (let y = 0; y <= h; y += 18) p.push([w - r() * 1.8, y]);
  for (let x = w; x >= 0; x -= 18) p.push([x, h - r() * 1.8]);
  for (let y = h; y >= 0; y -= 18) p.push([r() * 1.4, y]);
  return 'polygon(' + p.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',') + ')';
}

/** Делает край элементов неровным и пересчитывает его при изменении размера. */
function raggedEdges(elements) {
  const ro = new ResizeObserver(entries => {
    for (const e of entries) {
      const el = e.target;
      const seed = Number(el.dataset.seed || 7);
      el.style.clipPath = raggedClip(el.offsetWidth, el.offsetHeight, seed);
    }
  });
  elements.forEach((el, i) => {
    if (!el) return;
    el.dataset.seed = el.dataset.seed || String(11 + i * 17);
    ro.observe(el);
  });
}

Object.assign(POW, { raggedEdges });
})();
