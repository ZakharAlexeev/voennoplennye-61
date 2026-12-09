/* ==========================================================================
   Звуки при открытии справки о месте (просьба руководителя, решение автора 09.12.2026).
   Лагеря, тюрьмы, рабочие команды: по очереди далёкий лай собак и немецкие
   окрики; госпитали, места освобождения и выхода к своим — без звука. Записи — Freesound (CC0) и архив звуков BBC (см. README);
   обработаны заранее как звук на открытой местности издалека (без комнатного эха:
   воздух съедает верх, слабое отражение от опушки, тихий ветер), поэтому играются
   обычным <audio> и с диска (file://).
   Кнопка с динамиком у кнопок масштаба выключает звук; выбор запоминается.
   ========================================================================== */

(() => {
'use strict';

const SOUNDS = {
  dogs: ['sound/dogs-1.mp3', 'sound/dogs-2.mp3', 'sound/dogs-3.mp3'],
  // окрики разными голосами, идут вперемешку: BBC 1982 г., BBC с пластинки 78 об., Freesound
  voice: ['sound/voice-1.mp3', 'sound/voice-4.mp3', 'sound/voice-7.mp3', 'sound/voice-3.mp3',
          'sound/voice-5.mp3', 'sound/voice-6.mp3', 'sound/voice-2.mp3'],
};
const SILENT = new Set(['место освобождения', 'выход к своим', 'госпиталь / лазарет']);
const VOLUME = { dogs: .8, voice: .85 };
const KEY = 'pow-sound';          // localStorage: 'off' — звук выключен

let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* хранилище недоступно */ }

let turn = 0;                     // лай и речь чередуются
const next = { dogs: 0, voice: 0 };
let playing = null;

function pick(kind) {
  const list = SOUNDS[kind];
  const src = list[next[kind] % list.length];
  next[kind]++;
  return src;
}

function stop() {
  if (!playing) return;
  const a = playing;
  playing = null;
  // короткое затухание, чтобы не щёлкало
  const t = setInterval(() => {
    a.volume = Math.max(0, a.volume - .1);
    if (a.volume <= 0) { clearInterval(t); a.pause(); }
  }, 30);
}

/** Звук для места (камп из camps.json); тихо ничего не делает, если звук выключен. */
function playForCamp(camp) {
  if (!on || !camp || SILENT.has(camp.type)) return;
  const kind = turn++ % 2 ? 'voice' : 'dogs';
  stop();
  const a = new Audio(pick(kind));
  a.volume = VOLUME[kind];
  playing = a;
  // без действия посетителя (переход по ссылке сразу на справку) браузер звук не пустит — это нормально
  a.play().catch(() => {});
  a.addEventListener('ended', () => { if (playing === a) playing = null; });
}

/** Кнопка «звук вкл/выкл». */
function bindSoundButton(btn) {
  if (!btn) return;
  const show = () => {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Звук включён. Выключить' : 'Звук выключен. Включить');
    btn.title = on ? 'Выключить звук' : 'Включить звук';
    btn.classList.toggle('is-off', !on);
  };
  btn.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ничего */ }
    if (!on) stop();
    show();
  });
  show();
}

Object.assign(POW, { playForCamp, bindSoundButton });
})();
