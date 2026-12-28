import { news } from '../data/news.js';

const CLOSE_ANIMATION_MS = 280;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });

export function initNews() {
  const teaser = document.querySelector('[data-news-open]');
  const shortEl = document.querySelector('[data-news-short]');
  const modal = document.querySelector('[data-news-modal]');
  const listEl = document.querySelector('[data-news-list]');
  if (!teaser || !modal || !listEl) return;

  if (shortEl) {
    shortEl.innerHTML = news
      .map((item) => `<span class="news-teaser__item">${escapeHtml(item.short)}</span>`)
      .join('');
  }

  listEl.innerHTML = news
    .map((item) => {
      const links = (item.links || [])
        .map(
          (link) =>
            `<a class="news-item__link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.text)} <span aria-hidden="true">↗</span></a>`,
        )
        .join('');
      return `<article class="news-item">
        <h3 class="news-item__title">${escapeHtml(item.title)}</h3>
        <p class="news-item__text">${escapeHtml(item.details)}</p>
        ${links ? `<div class="news-item__links">${links}</div>` : ''}
      </article>`;
    })
    .join('');

  const windowEl = modal.querySelector('.modal__window');
  const closeButton = modal.querySelector('.modal__close');

  let lastFocused = null;
  let closeTimer = 0;

  const open = () => {
    lastFocused = document.activeElement;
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

  teaser.addEventListener('click', open);

  modal.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('[data-news-close]')) close();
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
