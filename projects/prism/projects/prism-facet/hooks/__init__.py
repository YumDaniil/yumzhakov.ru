"""Что Prism Facet добавляет вокруг хода модели: одно "напоминание" в pre_llm_call.

Инструментов у плагина нет — только хук. Свои блоки он не рисует: напоминает модели, что рядом
есть show_blocks/block_guide (их даёт hermes-genui), и что блоки уместны не всегда.
"""

from .facet_hook import (
    BUILTIN_KEYWORDS,
    KEYWORDS_REMINDER,
    REMINDER,
    TEXT_REMINDER,
    all_keywords,
    build_reminder,
    facet_hook,
    make_facet_hook,
    message_text,
    parse_keywords,
    wants_reminder,
)

__all__ = [
    "BUILTIN_KEYWORDS",
    "KEYWORDS_REMINDER",
    "REMINDER",
    "TEXT_REMINDER",
    "all_keywords",
    "build_reminder",
    "facet_hook",
    "make_facet_hook",
    "message_text",
    "parse_keywords",
    "wants_reminder",
]
