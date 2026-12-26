"""Хук pre_llm_call: короткое напоминание модели о визуальных блоках.

Как Hermes отдаёт результат хука (agent/turn_context.py, _collect_pre_llm_call_context):
- return "текст" или {"context": "текст"} — текст ДОПИСЫВАЕТСЯ к сообщению пользователя
  в запросе к модели (не в системный промпт, не в историю на диске);
- return None — ничего не добавляем;
- {"action": "block", "message": ...} — конец хода без запроса к модели. Мы так НЕ делаем никогда.
Сигнатура хука: всё приходит именованными аргументами (session_id, user_message, platform, model, …),
поэтому хвост **kwargs обязателен: Hermes добавляет поля со временем, и лишние не должны падать.

Своих блоков плагин не рисует. Если установлен hermes-genui, его системная секция уже говорит модели:
«рисуй в Desktop, не пиши HTML». Поэтому вариант, который помнит про genui, этих правил не повторяет,
чтобы в запросе не было двух указаний друг другу поперёк.
"""

from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

# Поверхности, где блоки реально рисуются. "local" — родной чат приложения Desktop.
# webapp тоже умеет рисовать, но по умолчанию оставлен вне списка: в webapp блоки пока не проверены.
DRAWING_PLATFORMS = frozenset({"local", "desktop"})

# Встроенные слова для режима "keywords": сравни, график, таблица, план, бюджет и т. п.
# Хранятся без буквы "ё" — нормализуем её при сравнении, чтобы "отчёт" и "отчет" ловились одинаково.
BUILTIN_KEYWORDS: tuple[str, ...] = (
    "сравни",
    "сравнение",
    "график",
    "диаграмма",
    "таблица",
    "план",
    "расписание",
    "бюджет",
    "расходы",
    "аналитика",
    "отчет",
    "статистика",
    "чеклист",
    "список",
    "пошагово",
    "как устроен",
    "объясни наглядно",
    "покажи",
    "визуально",
)

# Напоминание в режиме auto: что есть, когда уместно, когда нет. Коротко — 3 предложения.
REMINDER = (
    "[Facet: у тебя есть show_blocks (поля блока — через block_guide) и живой market_history; "
    "рисуй блок, когда ответ выигрывает от таблицы, графика, плана или чек-листа, и не рисуй ради "
    "рисования — короткий ответ обычным текстом лучше. Числа и ссылки — только из результатов "
    "инструментов; тег блока, который вернул инструмент, ставь отдельной строкой как есть.]"
)

# То же для режима keywords: модель получила напоминание, потому что её спросили «по делу о блоках».
KEYWORDS_REMINDER = (
    "[Facet: этот вопрос, похоже, про таблицу, график, план или сравнение — тут блок уместен. "
    "Инструменты: show_blocks (поля блока — через block_guide), market_history. Если ответ короче "
    "и яснее обычным текстом — отвечай текстом; тег блока ставь отдельной строкой как есть.]"
)

# Вариант, когда hermes-genui установлен и уже объяснил правила рисования. Не повторяем их и не
# упоминаем HTML: это забота genui.
REMINDER_WITH_GENUI = (
    "[Facet: сначала реши, выиграет ли ответ от блока (таблица, график, план, чек-лист). Если да — "
    "используй уже описанные инструменты блоков; если нет — короткий ответ текстом. Не рисуй ради "
    "рисования.]"
)

KEYWORDS_REMINDER_WITH_GENUI = (
    "[Facet: похоже, тут уместен блок (таблица, график, план, сравнение) — но только если он яснее "
    "обычного текста. Инструменты блоков уже описаны выше.]"
)

# Сообщение для поверхности без блоков: повторять давние указания не нужно.
TEXT_REMINDER = (
    "[Facet: эта поверхность блоки не рисует — отвечай обычным текстом и Markdown, тег блока не вставляй.]"
)

# Предел длины списка слов — защита от случайной простыни в конфиге.
MAX_KEYWORDS = 200


def message_text(message: object) -> str:
    """Текст сообщения пользователя.

    Строка → как есть. Мультимодальное (список частей) → склейка текстовых частей.
    Картинка без текста или другой тип → "" (значит, это не «текстовое сообщение»).

    "сравни тарифы" → "сравни тарифы"; [{"type": "text", "text": "план"}, {"type": "image_url"}] → "план"
    """
    if isinstance(message, str):
        return message
    if isinstance(message, list):
        parts = [
            part.get("text", "")
            for part in message
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str)
        ]
        return " ".join(parts)
    return ""


def _normalize(text: str) -> str:
    """Нижний регистр, «ё» → «е», несколько пробелов → один. Нужно для поиска слов без учёта регистра.

    "Отчёт по Расходам" → "отчет по расходам"
    """
    return " ".join(text.lower().replace("ё", "е").split())


def parse_keywords(raw: object) -> list[str]:
    """Свои слова из строки «через запятую» (или из списка) в чистый список.

    "неделя, , Калории,СПРИНТ" → ["неделя", "калории", "спринт"];  None → []
    """
    items: list[str] = []
    if isinstance(raw, str):
        items = raw.split(",")
    elif isinstance(raw, (list, tuple)):
        items = [str(item) for item in raw]
    seen: set[str] = set()
    words: list[str] = []
    for item in items:
        word = _normalize(str(item)).strip(" .,;:-—–!?\"'«»()[]")
        if word and word not in seen:
            seen.add(word)
            words.append(word)
    return words[:MAX_KEYWORDS]


def all_keywords(extra: object = "") -> list[str]:
    """Встроенный набор + свои слова пользователя (без повторов, встроенные первыми).

    "" → BUILTIN_KEYWORDS;  "неделя, калории" → BUILTIN_KEYWORDS + ["неделя", "калории"]
    """
    merged: list[str] = []
    seen: set[str] = set()
    for word in [*BUILTIN_KEYWORDS, *parse_keywords(extra)]:
        key = _normalize(word)
        if key and key not in seen:
            seen.add(key)
            merged.append(key)
    return merged


def _contains_keyword(text: str, keywords: list[str]) -> bool:
    """Есть ли в тексте хотя бы одно слово. Подстрокой, а не целым словом: русские падежи
    («таблицу», «графика», «сравнить») ловятся без морфологии — так задумано и описано в README.
    """
    haystack = _normalize(text)
    return any(word in haystack for word in keywords if word)


def wants_reminder(text: str, mode: str = "auto", extra_keywords: object = "") -> bool:
    """Нужно ли напоминание для этого текста в выбранном режиме.

    ("привет", "auto") → True;  ("привет", "keywords") → False;  ("сравни тарифы", "keywords") → True
    Неизвестный режим трактуем как "auto": молчать хук не должен.
    """
    if not text.strip():
        return False
    if str(mode or "auto").strip().lower() == "keywords":
        return _contains_keyword(text, all_keywords(extra_keywords))
    return True


def build_reminder(text: str, platform: str, mode: str = "auto", extra_keywords: object = "",
                   desktop_only: bool = True, genui_installed: bool = False) -> str | None:
    """Текст напоминания для одного хода или None, если добавлять нечего.

    Решение по ступеням: (1) сообщение не текстовое → None; (2) desktop_only и поверхность без блоков →
    короткое TEXT_REMINDER или None; (3) режим и ключевые слова → None, если условие не выполнено;
    (4) выбор варианта (с genui / без) по genui_installed и поверхности.

    ("сравни", "local") → REMINDER;  ("привет", "telegram") → TEXT_REMINDER;  ("привет", "telegram", desktop_only=False) → REMINDER
    """
    if not text.strip():
        return None
    draws = platform in DRAWING_PLATFORMS
    if not draws:
        # На Telegram/CLI уточнение «это не Desktop» полезно один раз и не стоит токенов зря.
        return None if desktop_only else TEXT_REMINDER
    if not wants_reminder(text, mode, extra_keywords):
        return None
    if genui_installed:
        return KEYWORDS_REMINDER_WITH_GENUI if str(mode).lower() == "keywords" else REMINDER_WITH_GENUI
    return KEYWORDS_REMINDER if str(mode or "auto").strip().lower() == "keywords" else REMINDER


def _as_bool(value: object, default: bool) -> bool:
    """Настройка-флаг: bool как есть, строки "false"/"0"/"off"/"no" → False, прочее → default."""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() not in {"false", "0", "off", "no", "нет", "выкл"}
    return default


def make_facet_hook(get_config=None, is_plugin_loaded=None):
    """Собрать сам колбэк хука с замыканием на чтение настроек.

    get_config(key, default) → значение из config.yaml (или default);
    is_plugin_loaded("hermes-genui") → True, если чужой плагин загружен.

    Настройки читаются на каждый ход: смена режима действует со следующего сообщения.
    Любая ошибка внутри хука → None: ход пользователя из-за напоминания не должен ломаться.
    """

    def _config(key, default):
        if callable(get_config):
            try:
                value = get_config(key, default)
            except Exception:  # health: сломанный конфиг = значение по умолчанию
                return default
            return default if value is None else value
        return default

    def _genui() -> bool:
        if callable(is_plugin_loaded):
            try:
                return bool(is_plugin_loaded("hermes-genui"))
            except Exception:  # health: не знаем — считаем, что нет
                return False
        return False

    def facet_hook(user_message: object = "", platform: str = "", **kwargs) -> str | None:
        """pre_llm_call: напоминание как строка или None. Опознаём себя в логе по имени функции."""
        try:
            text = message_text(user_message)
            if not text.strip():
                return None
            mode = str(_config("mode", "auto")).strip().lower()
            if mode not in {"auto", "keywords"}:
                logger.debug("prism-facet: неизвестный режим %r, считаю auto", mode)
                mode = "auto"
            extra = _config("keywords", "")
            desktop_only = _as_bool(_config("enabled_for_desktop_only", True), True)
            return build_reminder(
                text,
                str(platform or ""),
                mode=mode,
                extra_keywords=extra,
                desktop_only=desktop_only,
                genui_installed=_genui(),
            )
        except Exception:  # health: хук не имеет права ронять ход модели
            logger.warning("prism-facet: напоминание не собрано", exc_info=True)
            return None

    return facet_hook


# Готовый колбэк с настройками по умолчанию: нужен для тестов и для прямого register_hook,
# если контекст не передал get_config.
facet_hook = make_facet_hook()
