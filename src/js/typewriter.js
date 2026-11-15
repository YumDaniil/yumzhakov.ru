// Печать текста «Мои проекты»: печатаем → держим 5 с → стираем → пауза 2 с → снова.
const HOLD_MS = 5000;
const PAUSE_MS = 2000;
const TYPE_MS = 95;
const TYPE_JITTER_MS = 55;
const ERASE_MS = 45;
const START_DELAY_MS = 450;

export function initTypewriter() {
  const host = document.querySelector('[data-typewriter]');
  if (!host) return;

  const cursor = document.querySelector('[data-typewriter-cursor]');
  const text = host.dataset.text ?? host.textContent ?? '';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  host.textContent = '';

  if (reduce) {
    host.textContent = text;
    if (cursor) cursor.classList.add('is-hidden');
    return;
  }

  let chars = 0;

  const setCursorSolid = (solid) => {
    if (!cursor) return;
    cursor.classList.toggle('is-solid', solid);
  };

  const render = () => {
    host.textContent = text.slice(0, chars);
  };

  const erase = () => {
    if (chars > 0) {
      chars -= 1;
      render();
      setCursorSolid(true);
      window.setTimeout(erase, ERASE_MS);
      return;
    }
    setCursorSolid(false);
    window.setTimeout(type, PAUSE_MS);
  };

  const type = () => {
    if (chars < text.length) {
      chars += 1;
      render();
      setCursorSolid(true);
      window.setTimeout(type, TYPE_MS + Math.random() * TYPE_JITTER_MS);
      return;
    }
    setCursorSolid(false);
    window.setTimeout(erase, HOLD_MS);
  };

  window.setTimeout(type, START_DELAY_MS);
}
