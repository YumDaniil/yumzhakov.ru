// Лёгкий 3D-наклон карточки под курсором (только мышь/трекпад).
const MAX_TILT_DEG = 7;

export function initTilt() {
  const fine = window.matchMedia('(pointer: fine)').matches;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fine || reduce) return;

  const cards = document.querySelectorAll('[data-tilt]');

  cards.forEach((card) => {
    let rect = null;
    let resetTimer = 0;

    const onEnter = () => {
      window.clearTimeout(resetTimer);
      rect = card.getBoundingClientRect();
      card.style.transition = 'transform 120ms ease-out, border-color 300ms ease, box-shadow 400ms ease';
    };

    const onMove = (event) => {
      if (!rect) rect = card.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;

      card.style.setProperty('--mx', `${(px * 100).toFixed(2)}%`);
      card.style.setProperty('--my', `${(py * 100).toFixed(2)}%`);
      card.style.transform = `perspective(900px) rotateX(${((0.5 - py) * MAX_TILT_DEG).toFixed(
        2,
      )}deg) rotateY(${((px - 0.5) * MAX_TILT_DEG).toFixed(2)}deg) translateY(-4px)`;
    };

    const onLeave = () => {
      rect = null;
      card.style.transition = 'transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1), border-color 350ms ease, box-shadow 400ms ease';
      card.style.transform = '';
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        card.style.transition = '';
      }, 470);
    };

    card.addEventListener('pointerenter', onEnter);
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerleave', onLeave);
    card.addEventListener('blur', onLeave);
  });
}
