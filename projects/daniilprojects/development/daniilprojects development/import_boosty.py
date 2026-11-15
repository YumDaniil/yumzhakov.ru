#!/usr/bin/env python3
"""Импорт постов с Boosty в data/posts.json."""

from __future__ import annotations

import html
import json
import re
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://api.boosty.to/v1/blog/daniilprojects/post/?limit=50"
ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data" / "posts.json"

MONTHS_RU = (
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
)


def clean_url(url: str | None) -> str:
    if not url:
        return ""
    url = url.strip()
    if "google.com/search" in url and "q=" in url:
        parsed = urllib.parse.urlparse(url)
        q = urllib.parse.parse_qs(parsed.query).get("q", [""])[0]
        if q:
            if q.startswith("http"):
                return q.rstrip("/") + ("/" if url.endswith("/") and not q.endswith("/") else "")
            return "https://" + q.lstrip("/")
    return url


def parse_text_content(raw: str) -> str:
    if not raw:
        return ""
    try:
        data = json.loads(raw)
        if isinstance(data, list) and data:
            return str(data[0])
    except json.JSONDecodeError:
        pass
    return raw


def inline_blocks(blocks: list[dict]) -> str:
    parts: list[str] = []
    for b in blocks:
        t = b.get("type")
        if t == "text":
            text = parse_text_content(b.get("content", ""))
            if text:
                parts.append(html.escape(text))
        elif t == "link":
            label = parse_text_content(b.get("content", "")) or clean_url(b.get("url", ""))
            href = clean_url(b.get("url", ""))
            if href:
                parts.append(f'<a href="{html.escape(href)}" target="_blank" rel="noopener noreferrer">{html.escape(label)}</a>')
    return "".join(parts)


def blocks_to_html(blocks: list[dict]) -> str:
    out: list[str] = []
    i = 0
    while i < len(blocks):
        b = blocks[i]
        t = b.get("type")
        mod = b.get("modificator", "")

        if t == "text" and mod == "BLOCK_END":
            i += 1
            continue

        if t == "text":
            text = parse_text_content(b.get("content", ""))
            if text.strip():
                text_html = html.escape(text).replace("\n", "<br>")
                out.append(f"<p>{text_html}</p>")
            i += 1
            continue

        if t == "header":
            text = parse_text_content(b.get("content", ""))
            style = ""
            try:
                style = json.loads(b.get("content", "[]"))[1]
            except (json.JSONDecodeError, IndexError):
                pass
            tag = "h3" if "three" in style else "h2"
            if text.strip():
                out.append(f"<{tag}>{html.escape(text)}</{tag}>")
            i += 1
            continue

        if t == "link":
            label = parse_text_content(b.get("content", "")) or clean_url(b.get("url", ""))
            href = clean_url(b.get("url", ""))
            if href:
                out.append(
                    f'<p><a class="post-link" href="{html.escape(href)}" target="_blank" rel="noopener noreferrer">{html.escape(label)}</a></p>'
                )
            i += 1
            continue

        if t == "image":
            src = b.get("url", "")
            w, h = b.get("width"), b.get("height")
            if src:
                out.append(
                    f'<figure class="post-figure"><img src="{html.escape(src)}" alt="" loading="lazy" width="{w}" height="{h}"></figure>'
                )
            i += 1
            continue

        if t == "list":
            tag = "ol" if b.get("style") == "ordered" else "ul"
            items_html: list[str] = []
            for item in b.get("items", []):
                inner = inline_blocks(item.get("data", []))
                if inner:
                    items_html.append(f"<li>{inner}</li>")
            if items_html:
                out.append(f"<{tag}>{''.join(items_html)}</{tag}>")
            i += 1
            continue

        if t == "ok_video":
            title = html.escape(b.get("title") or "Видео")
            preview = b.get("preview") or b.get("defaultPreview") or ""
            video_url = b.get("url") or ""
            if not video_url:
                for pu in reversed(b.get("playerUrls") or []):
                    if pu.get("type") in ("full_hd", "hd", "high", "medium", "low"):
                        video_url = pu.get("url", "")
                        break
                if not video_url and b.get("playerUrls"):
                    video_url = b["playerUrls"][-1].get("url", "")
            if video_url:
                poster = f' poster="{html.escape(preview)}"' if preview else ""
                out.append(
                    f'<figure class="post-video"><video controls preload="metadata"{poster} src="{html.escape(video_url)}"></video>'
                    f'<figcaption>{title}</figcaption></figure>'
                )
            elif preview:
                out.append(f'<figure class="post-video"><img src="{html.escape(preview)}" alt="{title}"><figcaption>{title}</figcaption></figure>')
            i += 1
            continue

        i += 1

    return "\n".join(out)


def excerpt_from_html(content_html: str, max_len: int = 160) -> str:
    text = re.sub(r"<[^>]+>", " ", content_html)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= max_len:
        return text
    return text[: max_len - 1].rstrip() + "…"


def title_from_post(post: dict, content_html: str) -> str:
    if post.get("title"):
        return post["title"].strip()
    m = re.search(r"<p>([^<]+)</p>", content_html)
    if m:
        t = html.unescape(m.group(1)).replace("<br>", " ").strip()
        if len(t) > 100:
            return t[:97].rstrip() + "…"
        return t
    return "Запись без заголовка"


def format_date_ru(ts: int) -> str:
    dt = datetime.fromtimestamp(ts, tz=timezone.utc)
    day = dt.day
    month = MONTHS_RU[dt.month - 1]
    year = dt.year
    time_s = dt.strftime("%H:%M")
    return f"{day} {month} {year}, {time_s} UTC"


def fetch_posts() -> list[dict]:
    req = urllib.request.Request(API, headers={"Accept": "application/json", "User-Agent": "DaniilProjects-Import/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.load(resp)
    return data.get("data", [])


def main() -> None:
    raw_posts = fetch_posts()
    posts_out: list[dict] = []

    for post in sorted(raw_posts, key=lambda p: p.get("publishTime", 0), reverse=True):
        blocks = post.get("data") or []
        content_html = blocks_to_html(blocks)
        if not content_html.strip():
            continue

        ts = post.get("publishTime") or post.get("createdAt", 0)
        slug = str(post.get("int_id") or post.get("id", ""))
        title = title_from_post(post, content_html)

        posts_out.append({
            "id": slug,
            "boostyId": post.get("id"),
            "title": title,
            "date": format_date_ru(ts),
            "dateISO": datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d"),
            "timestamp": ts,
            "excerpt": excerpt_from_html(content_html),
            "contentHtml": content_html,
            "boostyUrl": f"https://boosty.to/daniilprojects/posts/{slug}",
            "hasMedia": any(
                b.get("type") in ("image", "ok_video")
                for b in blocks
            ),
        })

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": "https://boosty.to/daniilprojects",
        "importedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(posts_out),
        "posts": posts_out,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Imported {len(posts_out)} posts -> {OUT}")


if __name__ == "__main__":
    main()
