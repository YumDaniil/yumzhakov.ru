import { projects } from '../data/projects.js';
import { groups } from '../data/groups.js';

const groupItems = new Map();
for (const group of groups) {
  group.items.forEach((item, index) => groupItems.set(`${group.id}:${index}`, item));
}

const CLOSE_ANIMATION_MS = 280;

const LINK_ARROW = `
  <svg class="modal__link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 17 17 7" />
    <path d="M8 7h9v9" />
  </svg>`;

export function initProjectModal() {
  const modal = document.querySelector('[data-modal]');
  if (!modal) return;

  const windowEl = modal.querySelector('.modal__window');
  const titleEl = modal.querySelector('[data-modal-title]');
  const descEl = modal.querySelector('[data-modal-desc]');
  const noteEl = modal.querySelector('[data-modal-note]');
  const linksEl = modal.querySelector('[data-modal-links]');
  const closeButton = modal.querySelector('.modal__close');

  let lastFocused = null;
  let closeTimer = 0;

  const renderLinks = (links) => {
    linksEl.textContent = '';

    links.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'modal__row';

      const label = document.createElement('span');
      label.className = 'modal__label';
      label.textContent = item.label || 'Ссылка';

      const link = document.createElement('a');
      link.className = 'modal__link';
      link.href = item.url;
      if (/^https?:\/\//.test(item.url)) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      if (item.download) link.setAttribute('download', '');

      const text = document.createElement('span');
      text.textContent = item.text || item.url;
      link.appendChild(text);
      link.insertAdjacentHTML('beforeend', LINK_ARROW);

      row.append(label, link);
      linksEl.appendChild(row);
    });
  };

  const open = (project, trigger) => {
    lastFocused = trigger || document.activeElement;
    titleEl.textContent = project.title;

    if (descEl) {
      descEl.textContent = project.description || '';
      descEl.hidden = !project.description;
    }

    if (noteEl) {
      noteEl.textContent = project.note || '';
      noteEl.hidden = !project.note;
    }

    renderLinks(project.links || []);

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

    const groupTrigger = target.closest('[data-group-item]');
    if (groupTrigger) {
      const item = groupItems.get(groupTrigger.dataset.groupItem);
      if (item) open(item, groupTrigger);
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
