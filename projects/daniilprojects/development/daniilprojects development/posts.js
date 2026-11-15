(function () {
  const grid = document.getElementById("posts-grid");
  const countEl = document.getElementById("posts-count");
  if (!grid) return;

  fetch("data/posts.json")
    .then((r) => {
      if (!r.ok) throw new Error();
      return r.json();
    })
    .then((data) => {
      if (countEl) {
        countEl.textContent = `${data.count} записей с Boosty`;
      }
      grid.innerHTML = data.posts
        .map(
          (post) => `
        <a class="post-card" href="post.html?id=${encodeURIComponent(post.id)}">
          <time datetime="${post.dateISO}">${post.date}</time>
          <h3>${escapeHtml(post.title)}</h3>
          <p>${escapeHtml(post.excerpt)}</p>
          ${post.hasMedia ? '<span class="post-tag">Медиа</span>' : '<span class="post-tag post-tag--muted">Текст</span>'}
        </a>
      `
        )
        .join("");
    })
    .catch(() => {
      grid.innerHTML =
        '<p class="error">Не удалось загрузить записи. Запустите <code>python3 import_boosty.py</code> и откройте сайт через локальный сервер.</p>';
    });

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }
})();
