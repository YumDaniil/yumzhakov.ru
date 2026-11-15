// Звёздное небо на canvas: мерцание, глубокие слои, лёгкий параллакс от мыши
// и редкие падающие звёзды. При prefers-reduced-motion — статичная картинка.
const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

export function initStars() {
  const canvas = document.querySelector('[data-stars]');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduce = reduceQuery.matches;
  const rand = (min, max) => min + Math.random() * (max - min);

  let width = window.innerWidth;
  let height = window.innerHeight;
  let stars = [];
  let meteors = [];
  let frameId = 0;
  let lastTime = performance.now();
  let meteorIn = rand(3000, 7000);
  let resizeTimer = 0;

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const starTint = () => {
    const roll = Math.random();
    if (roll < 0.1) return 'rgba(170, 225, 255, 1)';
    if (roll < 0.28) return 'rgba(190, 205, 255, 1)';
    return 'rgba(255, 255, 255, 1)';
  };

  function buildStars() {
    const count = Math.round(Math.min(430, Math.max(150, (width * height) / 8200)));
    stars = Array.from({ length: count }, () => {
      const depth = rand(0.25, 1);
      return {
        x: rand(-40, width + 40),
        y: rand(-40, height + 40),
        r: rand(0.35, 1.3) * (0.75 + depth * 0.45),
        depth,
        base: rand(0.28, 0.95),
        speed: rand(0.4, 1.7),
        phase: rand(0, Math.PI * 2),
        tint: starTint(),
      };
    });
  }

  function applySize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
  }

  function spawnMeteor() {
    const fromLeft = Math.random() < 0.5;
    const angle = fromLeft ? rand(0.22, 0.52) : rand(Math.PI - 0.52, Math.PI - 0.22);
    const speed = rand(420, 780);
    meteors.push({
      x: fromLeft ? rand(-width * 0.1, width * 0.55) : rand(width * 0.45, width * 1.1),
      y: rand(-height * 0.15, height * 0.45),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: rand(70, 160),
      lw: rand(0.8, 1.6),
      life: 0,
      ttl: rand(0.75, 1.35),
    });
  }

  function drawStars(seconds) {
    for (const star of stars) {
      const twinkle = 0.62 + 0.38 * Math.sin(seconds * star.speed + star.phase);
      const alpha = Math.min(1, star.base * twinkle);
      const x = star.x + pointer.x * star.depth * 16;
      const y = star.y + pointer.y * star.depth * 16;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = star.tint;
      ctx.beginPath();
      ctx.arc(x, y, star.r, 0, Math.PI * 2);
      ctx.fill();

      if (star.r > 1.12) {
        ctx.globalAlpha = alpha * 0.16;
        ctx.beginPath();
        ctx.arc(x, y, star.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMeteors(dt) {
    if (!meteors.length) return;

    meteors = meteors.filter((meteor) => meteor.life < meteor.ttl);

    for (const meteor of meteors) {
      meteor.x += meteor.vx * dt;
      meteor.y += meteor.vy * dt;
      meteor.life += dt;

      const fade = Math.sin(Math.PI * Math.min(1, meteor.life / meteor.ttl));
      const speed = Math.hypot(meteor.vx, meteor.vy) || 1;
      const tailX = meteor.x - (meteor.vx / speed) * meteor.len;
      const tailY = meteor.y - (meteor.vy / speed) * meteor.len;

      const gradient = ctx.createLinearGradient(meteor.x, meteor.y, tailX, tailY);
      gradient.addColorStop(0, `rgba(255, 255, 255, ${0.92 * fade})`);
      gradient.addColorStop(0.35, `rgba(170, 205, 255, ${0.4 * fade})`);
      gradient.addColorStop(1, 'rgba(120, 160, 255, 0)');

      ctx.globalAlpha = 1;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = meteor.lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(meteor.x, meteor.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }
  }

  function render(seconds, dt) {
    ctx.clearRect(0, 0, width, height);
    pointer.x += (pointer.tx - pointer.x) * 0.045;
    pointer.y += (pointer.ty - pointer.y) * 0.045;
    drawStars(seconds);
    drawMeteors(dt);
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    meteorIn -= dt * 1000;
    if (meteorIn <= 0) {
      spawnMeteor();
      meteorIn = rand(6500, 14000);
    }

    render(now / 1000, dt);
    frameId = window.requestAnimationFrame(loop);
  }

  applySize();

  if (reduce) {
    render(0, 0);
    return;
  }

  frameId = window.requestAnimationFrame(loop);

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      applySize();
      render(performance.now() / 1000, 0);
    }, 120);
  });

  window.addEventListener(
    'pointermove',
    (event) => {
      pointer.tx = event.clientX / width - 0.5;
      pointer.ty = event.clientY / height - 0.5;
    },
    { passive: true },
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
      return;
    }
    if (!frameId) {
      lastTime = performance.now();
      frameId = window.requestAnimationFrame(loop);
    }
  });
}
