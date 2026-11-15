import { projects } from '../data/projects.js';

const CLOSE_ANIMATION_MS = 280;

export function initProjectModal() {
  const modal = document.querySelector('[data-modal]');
  if (!modal) return;

  const windowEl = modal.querySelector('.modal__window');
  const titleEl = modal.querySelector('[data-modal-title]');
  const linkEl = modal.querySelector('[data-modal-link]');
  const urlEl = modal.querySelector('[data-modal-url]');
  const closeButton = modal.querySelector('.modal__close');

  let lastFocused = null;
  let closeTimer = 0;

  const open = (project, trigger) => {
    lastFocused = trigger || document.activeElement;
    titleEl.textContent = project.title;
    linkEl.href = project.url;
    urlEl.textContent = project.site;

    window.clearTimeout(closeTimer);
    modal.hidden = false;
    document.body.classList.add('is-locked');

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => modal.classList.add('is-open'));
    });

    window.setTimeout(() => closeButton?.focus({ preventScroll: true }), 60);
  };

  const close = () => {
    if (modal.hidden) return;

    modal.classList.remove('is-open');
    document.body.classList.remove('is-locked');

    closeTimer = window.setTimeout(() => {
      modal.hidden = true;
      if (lastFocused instanceof HTMLElement) lastFocused.focus({ preventScroll: true });
    }, CLOSE_ANIMATION_MS);
  };

  const focusable = () =>
    Array.from(
      windowEl.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const trigger = target.closest('[data-project-id]');
    if (trigger) {
      const project = projects.find((item) => item.id === trigger.dataset.projectId);
      if (project) open(project, trigger);
      return;
    }

    if (target.closest('[data-modal-close]')) close();
  });

  document.addEventListener('keydown', (event) => {
    if (modal.hidden) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }

    if (event.key !== 'Tab') return;

    const items = focusable();
    if (!items.length) return;

    const first = items[0];
    const last = items[items.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}
