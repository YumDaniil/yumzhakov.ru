import { groups } from '../data/groups.js';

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

const arrowIcon = `
  <svg class="card__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>`;

const renderLink = (link) => {
  const external = /^https?:\/\//.test(link.url);
  const attrs = [
    `class="card__link${link.download ? ' card__link--download' : ''}"`,
    `href="${escapeHtml(link.url)}"`,
    external ? 'target="_blank" rel="noopener noreferrer"' : '',
    link.download ? 'download' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<a ${attrs}>${escapeHtml(link.text)} <span aria-hidden="true">${link.download ? '↓' : '↗'}</span></a>`;
};

const renderCard = (item, index) => `
  <article class="card card--group" data-tilt style="--i:${index}">
    <span class="card__glow" aria-hidden="true"></span>
    <span class="card__top">
      <span class="card__mono" aria-hidden="true">${escapeHtml(item.mono)}</span>
      <span class="card__badge">${escapeHtml(item.badge)}</span>
    </span>
    <h3 class="card__title">${escapeHtml(item.title)}</h3>
    <span class="card__desc">${escapeHtml(item.desc)}</span>
    ${item.note ? `<span class="card__note">${escapeHtml(item.note)}</span>` : ''}
    <span class="card__links">${item.links.map(renderLink).join('')}</span>
  </article>`;

const renderGroup = (group) => `
  <section class="group" id="group-${escapeHtml(group.id)}" aria-labelledby="group-${escapeHtml(group.id)}-title">
    <div class="group__head">
      <h2 class="group__heading" id="group-${escapeHtml(group.id)}-title">${escapeHtml(group.title)}</h2>
      <p class="group__hint">${escapeHtml(group.hint)}</p>
    </div>
    <div class="group__grid" data-group-grid>
      ${group.items.map(renderCard).join('')}
    </div>
  </section>`;

export function renderGroups() {
  const container = document.querySelector('[data-groups]');
  if (!container) return;
  container.innerHTML = groups.map(renderGroup).join('');
}
