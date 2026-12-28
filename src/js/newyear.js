// Новогоднее настроение: гирлянда и поздравление наверху обложки, лёгкий снег.
const BULB_COLORS = ['#ff5d73', '#ffd166', '#7dffb2', '#63e6ff', '#c9a0ff', '#ffa25e'];
const SVG_NS = 'http://www.w3.org/2000/svg';

function buildGarland() {
  const host = document.querySelector('[data-garland]');
  if (!host) return;

  const width = Math.max(320, Math.round(host.clientWidth || window.innerWidth));
  const compact = width < 700;
  const height = compact ? 60 : 88;
  const topY = 6;
  const sag = compact ? 34 : 52;
  const count = Math.max(2, Math.round(width / (compact ? 190 : 280)));
  const seg = width / count;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const rope = document.createElementNS(SVG_NS, 'path');
  let d = `M0 ${topY}`;
  const bulbs = [];

  for (let i = 0; i < count; i++) {
    const x0 = i * seg;
    const x1 = (i + 1) * seg;
    const cx = (x0 + x1) / 2;
    const cy = topY + sag * 2;
    d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${topY}`;

    const inSwag = Math.max(compact ? 2 : 3, Math.round(seg / 48));
    for (let b = 1; b <= inSwag; b++) {
      const t = b / (inSwag + 1);
      const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1;
      const y = (1 - t) ** 2 * topY + 2 * (1 - t) * t * cy + t ** 2 * topY;
      bulbs.push({ x, y });
    }
  }

  rope.setAttribute('d', d);
  rope.setAttribute('fill', 'none');
  rope.setAttribute('stroke', 'rgba(255, 255, 255, 0.24)');
  rope.setAttribute('stroke-width', '1.2');
  svg.appendChild(rope);

  bulbs.forEach((p, index) => {
    const color = BULB_COLORS[index % BULB_COLORS.length];
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'ny__bulb');
    g.style.setProperty('--d', `${((index * 0.23) % 2.2).toFixed(2)}s`);
    g.style.setProperty('--c', color);

    const stem = document.createElementNS(SVG_NS, 'line');
    stem.setAttribute('x1', p.x.toFixed(1));
    stem.setAttribute('y1', p.y.toFixed(1));
    stem.setAttribute('x2', p.x.toFixed(1));
    stem.setAttribute('y2', (p.y + 6).toFixed(1));
    stem.setAttribute('stroke', 'rgba(255, 255, 255, 0.3)');
    stem.setAttribute('stroke-width', '1');

    const bulb = document.createElementNS(SVG_NS, 'circle');
    bulb.setAttribute('cx', p.x.toFixed(1));
    bulb.setAttribute('cy', (p.y + 11).toFixed(1));
    bulb.setAttribute('r', compact ? '4.2' : '5.6');
    bulb.setAttribute('fill', color);

    g.append(stem, bulb);
    svg.appendChild(g);
  });

  host.replaceChildren(svg);
}

function buildSnow() {
  const host = document.querySelector('[data-snow]');
  if (!host || host.childElementCount) return;

  const count = 20;
  for (let i = 0; i < count; i++) {
    const size = 2 + Math.random() * 2.6;
    const flake = document.createElement('span');
    flake.className = 'ny-flake';
    flake.setAttribute('aria-hidden', 'true');
    flake.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    flake.style.width = `${size.toFixed(1)}px`;
    flake.style.height = `${size.toFixed(1)}px`;
    flake.style.opacity = (0.35 + Math.random() * 0.4).toFixed(2);
    flake.style.setProperty('--drift', `${(Math.random() * 90 - 45).toFixed(0)}px`);
    flake.style.animationDuration = `${(9 + Math.random() * 9).toFixed(1)}s`;
    flake.style.animationDelay = `-${(Math.random() * 14).toFixed(1)}s`;
    host.appendChild(flake);
  }
}

function updateYear() {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  document.querySelectorAll('[data-newyear]').forEach((el) => {
    el.textContent = String(year);
  });
}

export function initNewYear() {
  updateYear();
  buildGarland();
  buildSnow();

  let raf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(buildGarland);
  });
}
