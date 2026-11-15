// Пост-билд: встраивает CSS и JS из assets/ прямо в каждый HTML
// и удаляет папку assets/ — хостинг принимает только файлы, без папок.
// Подключение: package.json "build": "vite build && node scripts/inline-assets.mjs"
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

for (const file of readdirSync(dist).filter((f) => f.endsWith('.html'))) {
  const path = join(dist, file);
  let html = readFileSync(path, 'utf8');

  // CSS: <link rel="stylesheet" ... href="./assets/x.css"> → <style>...</style>
  html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/([^"]+\.css)"[^>]*>/g, (m, name) => {
    const css = readFileSync(join(dist, 'assets', name), 'utf8');
    return `<style>\n${css}\n</style>`;
  });

  // JS: <script type="module" ... src="./assets/x.js"></script> → inline module
  html = html.replace(/<script type="module"[^>]*src="\.\/assets\/([^"]+\.js)"[^>]*><\/script>/g, (m, name) => {
    let js = readFileSync(join(dist, 'assets', name), 'utf8');
    js = js.replace(/<\/script>/g, '<\\/script>'); // защита от преждевременного закрытия
    return `<script type="module">\n${js}\n</script>`;
  });

  writeFileSync(path, html);
  console.log(`inlined: ${file}`);
}

rmSync(join(dist, 'assets'), { recursive: true, force: true });
console.log('removed: dist/assets/');
