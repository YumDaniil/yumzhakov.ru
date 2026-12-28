import './styles/main.scss';

import { initStars } from './js/stars.js';
import { initNewYear } from './js/newyear.js';
import { initTypewriter } from './js/typewriter.js';
import { renderProjects } from './js/cards.js';
import { renderGroups } from './js/groups.js';
import { renderStats } from './js/stats.js';
import { initProjectModal } from './js/modal.js';
import { initNews } from './js/news.js';
import { initReveal } from './js/reveal.js';
import { initTilt } from './js/tilt.js';

function boot() {
  initStars();
  initNewYear();
  initTypewriter();
  renderProjects();
  renderGroups();
  renderStats();
  initProjectModal();
  initNews();
  initReveal();
  initTilt();

  const year = document.querySelector('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
