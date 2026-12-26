import { projects } from '../data/projects.js';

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

export function renderProjects() {
  const grid = document.querySelector('[data-projects-grid]');
  if (!grid) return;

  grid.innerHTML = projects
    .map((project, index) => {
      const style = `--i:${index}`;

      if (project.status !== 'live' || !project.links || !project.links.length) {
        return `
          <div class="card card--soon" style="${style}">
            <span class="card__glow" aria-hidden="true"></span>
            <span class="card__top">
              <span class="card__mono" aria-hidden="true">${escapeHtml(project.monogram)}</span>
              <span class="card__badge">${escapeHtml(project.badge)}</span>
            </span>
            <span class="card__title">${escapeHtml(project.title)}</span>
            <span class="card__bottom">
              <span class="card__site">В разработке</span>
            </span>
          </div>`;
      }

      return `
        <button class="card" type="button" style="${style}" data-tilt data-project-id="${escapeHtml(project.id)}">
          <span class="card__glow" aria-hidden="true"></span>
          <span class="card__top">
            <span class="card__mono" aria-hidden="true">${escapeHtml(project.monogram)}</span>
            <span class="card__badge">${escapeHtml(project.badge)}</span>
          </span>
          <span class="card__title">${escapeHtml(project.title)}</span>
          <span class="card__bottom">
            <span class="card__site">${escapeHtml(project.site)}</span>
            ${arrowIcon}
          </span>
        </button>`;
    })
    .join('');
}
