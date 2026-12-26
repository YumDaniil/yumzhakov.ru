// Счётчик проектов на обложке.
// Считается из данных: основные проекты + лаборатории/экосистемы + их проекты.
import { projects } from '../data/projects.js';
import { groups } from '../data/groups.js';

export function renderStats() {
  const live = projects.filter((project) => project.status === 'live');
  const labs = live.filter(
    (project) => project.kind === 'lab' || project.kind === 'ecosystem',
  ).length;
  const main = live.length - labs;
  const theirProjects = groups.reduce((total, group) => total + group.items.length, 0);

  const values = {
    total: labs + main + theirProjects,
    labs,
    main,
  };

  document.querySelectorAll('[data-stat]').forEach((el) => {
    const key = el.dataset.stat;
    if (key in values) el.textContent = String(values[key]);
  });
}
