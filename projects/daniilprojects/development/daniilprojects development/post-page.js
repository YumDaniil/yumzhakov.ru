(function () {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const article = document.getElementById("post-article");

  if (!id) {
    article.innerHTML = '<p class="error">Запись не найдена. <a href="index.html">Вернуться к списку</a></p>';
    return;
  }

  fetch("data/posts.json")
    .then((r) => {
      if (!r.ok) throw new Error("Не удалось загрузить посты");
      return r.json();
    })
    .then((data) => {
      const post = data.posts.find((p) => p.id === id);
      if (!post) {
        article.innerHTML =
          '<p class="error">Запись не найдена. <a href="index.html">Вернуться к списку</a></p>';
        return;
      }

      document.title = `${post.title} — DaniilProjects Development`;

      const mediaBadge = post.hasMedia
        ? '<span class="post-tag">Медиа</span>'
        : "";

      article.innerHTML = `
        <header class="post-full-header">
          <time datetime="${post.dateISO}">${post.date}</time>
          <h1>${escapeHtml(post.title)}</h1>
          ${mediaBadge}
        </header>
        <div class="post-body">${post.contentHtml}</div>
        <footer class="post-full-footer">
          <a class="btn btn-outline" href="${post.boostyUrl}" target="_blank" rel="noopener noreferrer">Оригинал на Boosty</a>
        </footer>
      `;
    })
    .catch(() => {
      article.innerHTML =
        '<p class="error">Ошибка загрузки. Откройте сайт через локальный сервер или обновите страницу.</p>';
    });

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }
})();
