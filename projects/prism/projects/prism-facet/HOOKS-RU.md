# Хуки Hermes Agent — справочник для Prism Facet

Документ для того, кто пишет и правит Prism Facet: точные сигнатуры `pre_llm_call` и `transform_llm_output`, как плагин их регистрирует, как читать `config_schema`, как отличить Desktop от Telegram и что бывает, когда два плагина обещают модели одно и то же. Каждое утверждение — со ссылкой на файл и строку в живом коде.

**Окружение, на котором всё проверено**

| Что | Значение |
|---|---|
| Hermes | v0.23.5 (2026.9.24), git `a428f5344f7`, установка из git |
| Код | `/Users/YumDaniil/.hermes/hermes-agent/` |
| Интерпретатор | `/Users/YumDaniil/.hermes/installs/bff8a7bbd87a61f0/environments/2c625975f60b4d0d89d8fb1fd0c9a0b0/venv/bin/python` (Python 3.14.9) |
| Живой плагин | `/Users/YumDaniil/.hermes/plugins/hermes-genui/` |
| `$HOME/.hermes/skills/hermes-agent/` | **на этом Mac отсутствует** — вместо него прочитан тот же текст в репозитории: `website/docs/developer-guide/plugins/index.md` и `website/docs/user-guide/features/hooks.md` |

Пометки в тексте: **факт** — прочитано в коде или проверено запуском; **предположение** — вывод из чтения, напрямую не проверенный.

---

## 1. Сигнатуры хуков

### 1.1. `pre_llm_call` — что получает хук

Единственное место, откуда Hermes зовёт `pre_llm_call`, — `agent/turn_context.py:912`, функция `_collect_pre_llm_call_context`, вызов на строках 925–937:

```python
# agent/turn_context.py:925-937
_pre_results = _invoke_hook(
    "pre_llm_call",
    session_id=agent.session_id,
    task_id=effective_task_id,
    turn_id=turn_id,
    user_message=original_user_message,
    conversation_history=list(messages),
    is_first_turn=(not bool(conversation_history)),
    model=agent.model,
    platform=getattr(agent, "platform", None) or "",
    parent_session_id=getattr(agent, "_parent_session_id", None) or "",
    sender_id=getattr(agent, "_user_id", None) or "",
)
```

| Аргумент | Тип | Что это |
|---|---|---|
| `session_id` | `str` | id сессии |
| `task_id` | `str` | id задачи хода |
| `turn_id` | `str` | id хода (есть и в `transform_llm_output`) |
| `user_message` | `str \| list` | **текст сообщения пользователя как он пришёл**, до всякой подстановки скиллов и склейки контекста; на мультимодальном ходе — список частей `{"type": "text"/"image_url", ...}` |
| `conversation_history` | `list` | **копия полной истории** (`list(messages)`) в формате OpenAI: `[{"role": ..., "content": ...}, ...]` |
| `is_first_turn` | `bool` | первый ход сессии |
| `model` | `str` | id модели |
| `platform` | `str` | поверхность: `"cli"`, `"telegram"`, `"local"`, `"desktop"`, `"tui"`, `"subagent"`, `"cron"`, … Может быть `""` |
| `parent_session_id` | `str` | для подагента — сессия родителя, иначе `""` |
| `sender_id` | `str` | id отправителя, если есть |

Плюс `PluginManager.invoke_hook` добавляет к любому хуку `telemetry_schema_version` (`hermes_cli/plugins_dispatch.py:291-292`).

**Под какое имя попадает аргумент.** Хук вызывается как `callback(**kwargs)`, но менеджер отдаёт колбэку только те поля, которые тот объявил, — если у колбэка нет `**kwargs` (`hermes_cli/plugins_dispatch.py:250-263`):

```python
# hermes_cli/plugins_dispatch.py:250-263
def _hook_callback_kwargs(callback, payload):
    try:
        parameters = inspect.signature(callback).parameters
    except (TypeError, ValueError):
        return dict(payload)
    if any(p.kind == inspect.Parameter.VAR_KEYWORD for p in parameters.values()):
        return dict(payload)
    keyword_kinds = {inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.KEYWORD_ONLY}
    return {name: value for name, value in payload.items()
            if name in parameters and parameters[name].kind in keyword_kinds}
```

Проверено: `_hook_callback_kwargs(cb, {"user_message": "x", "telemetry_schema_version": "v", "session_id": "s"})` вернул для колбэка без `**kwargs` ровно `{'user_message': 'x', 'telemetry_schema_version': 'v', 'session_id': 's'}`; с `**kwargs` — всё поле целиком.

Ошибка в имени параметра (`tool_data` вместо `tool_name`) не падает молча: первое падение логируется с **полным списком полей, которые хук реально передаёт**, дальше — на уровне DEBUG (`hermes_cli/plugins_dispatch.py:326-348`).

**Когда хук зовётся.** Раз за ход, до цикла инструментов; зов идёт до стартовой компакции, тайтлинга и внешней памяти (`agent/turn_context.py:1359-1371`). В `pre_llm_call` поле называется `user_message` (не `message`), `conversation_source` и `history` в нём **нет** — это `conversation_history` (`hermes_cli/hooks.py:112-115`).

### 1.2. `pre_llm_call` — что можно вернуть и что с этим делают

Строки разбора ответов, `agent/turn_context.py:948-970`:

```python
# agent/turn_context.py:948-970
_ctx_parts: list[str] = []
for r in _pre_results:
    if isinstance(r, dict) and r.get("action") == "block":
        _msg = r.get("message")
        if blocks is not None and isinstance(_msg, str) and _msg.strip():
            blocks.append(_msg.strip())
        continue
    if isinstance(r, dict) and r.get("context"):
        _piece = str(r["context"])
    elif isinstance(r, str) and r.strip():
        _piece = r
    else:
        continue
    ...
    _ctx_parts.append(_piece)
return "\n\n".join(_ctx_parts)
```

Формы ответа:

| Возврат | Эффект |
|---|---|
| `"текст"` (непустая строка) | добавляется к сообщению пользователя этого хода |
| `{"context": "текст"}` | то же самое (ключ `context`, значение приводится `str()`) |
| `{"action": "block", "message": "..."}` | ход **ветоируется**: ни одного запроса к модели, сообщение показывается пользователю и пишется как ответ ассистента; победитель — **первый** блок (`turn_context.py:1367`) |
| `{"action": "block", "message": ""}` / без `message` | игнорируется |
| `None` / `""` / `0` / другой dict | ничего не делает; `None` вообще отбрасывается раньше (`plugins_dispatch.py:316-317`) |

**Куда именно попадает текст.** Не в системный промпт, а в **сообщение пользователя текущего хода**:

```python
# agent/turn_context.py:126-137
def compose_user_api_content(content, ext_prefetch_cache, plugin_user_context):
    if not isinstance(content, str):
        return None
    injection = compose_multimodal_context_part(ext_prefetch_cache, plugin_user_context)
    return None if injection is None else content + "\n\n" + injection
```

Т.е. на провод уходит `content + "\n\n" + <блок памяти> + "\n\n" + <все ответы хуков>` (`compose_multimodal_context_part`, `turn_context.py:115-123`). На мультимодальном ходе тот же текст уходит отдельной частью `{"type": "text"}` (`turn_context.py:1403-1412`). Системный промпт и предыдущие сообщения не трогаются — это инвариант промпт-кэша (`turn_context.py:1553-1561`).

**Если контекст огромный** — он выносится на диск, в промпт попадает ссылка (`turn_context.py:938-969`).

**Побочные эффекты блока** (проверено по коду `turn_context.py:1367-1414`): ход пропускает компакцию, тайтлинг, префетч памяти; в БД вместо вопроса пользователя остаётся плейсхолдер `[Message withheld: a pre_llm_call policy hook blocked it.]` (`_withhold_blocked_prompt`, `turn_context.py:864-909`), а сам текст — только в `display_metadata`. Результат хода несёт `turn_exit_reason: "blocked_by_plugin_pre_llm_call"` (`turn_context.py:859-861`, `agent/conversation_loop.py:1590-1598`).

**Таймаут и ошибки.** `pre_llm_call` входит в список хуков с ограничением по времени (`_HOOK_TIMEOUT_BOUNDED_HOOKS`, `plugins_dispatch.py:42-52`), по умолчанию 30 с (`plugins_dispatch.py:181-184`, `_resolve_hook_callback_timeout` — `plugins.py:245`). Таймаут здесь **fail-open**: хук пропущен, ход идёт дальше (`plugins_dispatch.py:303-323`). Исключение из колбэка логируется и не ломает ход (`plugins_dispatch.py:318-323`). Если хукдумает вернуть `block` — он должен сам ловить свои ошибки, иначе при сбое ход не заблокируется.

### 1.3. `transform_llm_output` — что получает и что возвращает

Зовётся из `agent/turn_finalizer.py:521-559`:

```python
# agent/turn_finalizer.py:547-557
payload = dict(response_text=final_response, session_id=agent.session_id or "", model=agent.model,
               platform=platform, turn_id=turn_id)
held = getattr(agent, "_held_transforms", None) if getattr(agent, "_hold_stream", False) else None
if held:
    rewrite = _run_held_transforms(held, payload, logger)
else:
    # First hook to return a string wins; None/empty leaves the text unchanged.
    rewrite = next((r for r in _invoke_hook_safely("transform_llm_output", logger, **payload)
                    if isinstance(r, str) and r), None)
if rewrite:
    pre_transform, final_response, transformed = final_response, rewrite, True
```

| Аргумент | Что это |
|---|---|
| `response_text` | финальный текст ответа ассистента за ход |
| `session_id` | id сессии (может быть пустым) |
| `model` | модель, давшая ответ |
| `platform` | поверхность доставки (`""`, если неизвестна) |
| `turn_id` | id хода — добавка Hermes, в docs не описана |

**Правила:**

- непустая строка заменяет ответ; `None` или `""` — оставить как есть;
- **выигрывает первый** непустой ответ в порядке регистрации — один плагин, переписав, закрывает хук для остальных;
- пустая строка заменой не считается (`turn_finalizer.py:553-555`);
- зовётся раз за ход **до** сохранения ответа в БД и до `post_llm_call`; в БД и в `--resume` попадёт уже переписанный текст;
- на прерванных и пустых ходах не зовётся;
- `hold_stream=True` при регистрации (`ctx.register_hook("transform_llm_output", cb, hold_stream=True)`) заставляет Hermes не показывать ответ, пока хук его не перепишет; тогда ошибка/таймаут хука даёт пользователю служебное «This reply was withheld…», а не исходный текст (`turn_finalizer.py:562-576`).

Для Facet `transform_llm_output` **не нужен**: Facet только добавляет напоминание до запроса, ответ он не переписывает.

---

## 2. Как загружается плагин

### 2.1. Путь загрузки (шаг за шагом, с файлами)

1. **Где ищут.** Пользовательские плагины: `<HERMES_HOME>/plugins/<имя>/plugin.yaml`, т.е. `~/.hermes/plugins/prism-facet/` (`hermes_cli/plugins.py:3-6`, `plugins_discovery.py:190-213`).
2. **Манифест.** Читается `plugin.yaml` (или `plugin.yml`) в папке (`plugins_discovery.py:165`, `plugins_manifest.py:551`). Значение `name` становится именем плагина, `key` = `name`, а если `name` нет — имя папки (`plugins_manifest.py:563-564`).
3. **Выигрывает один манифест на имя.** Коллизии решает `resolve_manifest_winners` — project > user > bundled (`plugins_discovery.py:218-245`).
4. **Порядок загрузки.** Зависимости из `requires_plugins`, остальное по алфавиту (`plugins_manifest.py:238-246`).
5. **Импорт.** Пакет грузится как `hermes_plugins.<slug>`, где slug = ключ плагина с `-`→`_` (т.е. `hermes_plugins.prism_facet`); `__init__.py` обязателен — без него `No __init__.py in <dir>` (`plugins_loader.py:841-876`).
6. **Вызов.** У модуля ищется `register`, затем вызывается `register(ctx)` (`plugins_loader.py:634-648`); нет `register` — ошибка `"no register() function"` (`plugins_loader.py:643-646`).
7. **Дедлайн.** Импорт + `register()` идут под таймаутом `plugins.load_timeout_seconds` (по умолчанию 10 с), при провале регистрации откатываются (`plugins_loader.py:40-42, 106-150`).
8. **Публикация.** Регистрации применяются только после успешного `register()` (`plugins_ledger.py:119-126`).

**Важно для Facet:** плагин по умолчанию **не включён**. Пользовательский плагин, у которого нет `plugins.enabled`, в списке будет `not enabled` (`hermes_cli/plugins_cmd.py:941-954`; `_default_on` возвращает False для не-bundled). Включение:

```bash
hermes plugins enable prism-facet
```

В живом профиле это видно: `~/.hermes/config.yaml` → `plugins.enabled: [hermes-genui]`. Пока Facet не попадёт в этот список, `register()` вообще не вызовут.

### 2.2. Объект `ctx` (чем регистрировать)

`ctx` — это `PluginContext` (`hermes_cli/plugins_context.py:38`). Методы, которые нужны Facet:

```python
ctx.register_hook(hook_name: str, callback: Callable, *, hold_stream: bool = False) -> PluginRegistration
ctx.get_config(key: str, default: Any = None) -> Any
ctx.set_config(key: str, value: Any) -> None
ctx.has_plugin(plugin_id: str) -> bool
ctx.register_tool(name, toolset, schema, handler, ...)          # Facet не нужен
ctx.register_system_prompt_section(id, content, *, position="after_memory", max_chars=4000)
ctx.dispatch_tool(tool_name: str, args: dict) -> str
```

Ссылки: `register_hook` — `plugins_context.py:799-801`; `get_config` — `:75-85`; `has_plugin` — `:59-65`; `register_tool` — `:282-286`; `register_system_prompt_section` — `:829-854`; `dispatch_tool` — `:531`.

Неизвестное имя хука не падает: пишется `warning` и колбэк всё равно кладётся в реестр (`plugins_context.py:816-827`). Допустимые имена — `VALID_HOOKS` (`hermes_cli/plugins.py:113+`).

### 2.3. Обязательные модули

| Файл | Обязателен | Зачем |
|---|---|---|
| `plugin.yaml` | **да** | без манифеста папку не видно (`plugins_discovery.py:165`) |
| `__init__.py` | **да** | `register(ctx)` и правило модуля (`plugins_loader.py:846-849, 641-647`) |
| остальное | нет | любые свои модули с относительными импортами |

### 2.4. Минимальный рабочий скелет

Полный код, который проходит `hermes plugins doctor` (проверено на реальной установке v0.23.5; см. §2.6).

```
~/.hermes/plugins/prism-facet/
├── plugin.yaml
├── __init__.py
└── hooks/
    ├── __init__.py
    └── facet_hook.py
```

`plugin.yaml`:

```yaml
manifest_version: 2
name: prism-facet
version: "0.1.0"
description: >-
  Facet добавляет короткое напоминание о блоках рядом с сообщением пользователя.
author: Prism Ecosystem
license: MIT
tags: [desktop, hooks]
requires_hermes: ">=0.22.5"
provides_hooks: [pre_llm_call]
config_schema:
  mode:
    type: str
    default: auto
    choices: [auto, keywords]
    label: Режим напоминания
    description: auto — каждый запрос; keywords — только по словам.
  keywords:
    type: str
    default: ""
    label: Свои слова
    description: Через запятую, например "неделя, калории".
  enabled_for_desktop_only:
    type: bool
    default: true
    label: Только в Desktop
    description: На других поверхностях напоминание молчит.
```

`__init__.py`:

```python
"""Скелет плагина Hermes: register(ctx) + чтение настроек через ctx.get_config."""

from .hooks.facet_hook import make_facet_hook


def _config_reader(ctx):
    """Читать настройку каждый раз заново: смена в Settings применяется без перезапуска."""
    get_config = getattr(ctx, "get_config", None)
    if not callable(get_config):
        return lambda key, default: default       # вне Hermes (проба, тест)
    return lambda key, default: get_config(key, default)


def register(ctx):
    has_plugin = getattr(ctx, "has_plugin", None)
    is_loaded = (lambda pid: bool(has_plugin(pid))) if callable(has_plugin) else (lambda pid: False)
    ctx.register_hook(
        "pre_llm_call",
        make_facet_hook(get_config=_config_reader(ctx), is_plugin_loaded=is_loaded),
    )
```

Или без фабрики, если настройки читать прямо в хуке:

```python
def register(ctx):
    get_config = getattr(ctx, "get_config", None) or (lambda key, default=None: default)

    def facet_hook(user_message="", platform="", **kwargs):
        if platform not in ("local", "desktop"):
            return None
        if get_config("enabled_for_desktop_only", True) and platform not in ("local", "desktop"):
            return None
        return "[Prism Facet: если ответ выиграет от таблицы, графика или плана, используй show_blocks.]"

    ctx.register_hook("pre_llm_call", facet_hook)
```

`hooks/__init__.py` — пустой файл или докстринг; нужен, чтобы `from .hooks.facet_hook import ...` работал как пакет.

### 2.5. Как НЕ надо писать в `__init__.py`

Код плагина исполняется один раз при загрузке; на уровне модуля нельзя тянуть тяжёлые импорты Hermes и делать побочные эффекты — при их падении падает `register()` и откатываются все регистрации (`plugins_loader.py:658-670`). Функции `register()` — только регистрация; логика — в своих модулях (так и сделано в `hermes-genui/__init__.py:20-51`).

### 2.6. Проверка

```bash
hermes plugins doctor ~/.hermes/plugins/prism-facet --ci
```

Запускает тот же разбор, импорт и `register(ctx)` во временном `HERMES_HOME` (`plugin_dev.py:438-490`). Doctor проверяет: неизвестный хук в `provides_hooks`, регистрацию неизвестного хука, колбэк без `**kwargs` (`plugin_dev.py:466-480`, `_accepts_var_kwargs` `:332-337` — **`**kwargs` обязателен**), и расхождение объявленных/зарегистрированных хуков. Проверено на фиктивном плагине. Со стороны Hermes:

```
Plugin Doctor: .../facet-probe
  manifest: probe-facet 0.0.1 (standalone)
  OK: runtime discovery, manifest parsing, import, and registration passed
  registrations: 0 tool(s), 1 hook(s)
```

---

## 3. `config_schema`

### 3.1. Какие типы бывают

Разрешённые имена типов (в нижнем регистре): `str|string`, `int|integer`, `float|number`, `bool|boolean`, `list|array`, `dict|object`, `secret` (`plugins_manifest.py:44-52`):

```python
_CONFIG_SCHEMA_TYPES: dict[str, tuple] = {
    "str": (str,), "string": (str,), "int": (int,), "integer": (int,), "float": (int, float),
    "number": (int, float), "bool": (bool,), "boolean": (bool,), "list": (list,), "array": (list,),
    "dict": (dict,), "object": (dict,),
    "secret": (str,),
}
```

Каждый ключ — mapping; не-mapping пишет warning и выбрасывается (`plugins_manifest.py:143-162`). Неизвестный тип пишет warning, проверка типа для ключа отключается, плагин грузится (`:152-157`).

### 3.2. Дополнительные поля в описании ключа

| Поле | Что делает | Где читается |
|---|---|---|
| `type` | тип | `plugins_manifest.py:44` |
| `default` | значение по умолчанию для **UI** (см. предупреждение ниже) | `plugins_settings/fields.py:122-124` |
| `label` / `title` | подпись в UI | `fields.py:111` |
| `description` | подсказка под подписью | `fields.py:112` |
| `choices` / `enum` | у `str`-ключа делает выпадающий список (UI-тип `enum`) | `fields.py:84-86, 119-121` |
| `required` | помечает поле «Required» и включает проверку при загрузке | `fields.py:113`, `plugins_manifest.py:211-218` |
| `secret: true` | тоже UI-тип `secret` (легаси-форма) | `fields.py:81-82` |
| `env` | для `secret` — имя переменной в `.env`; по умолчанию `<PLUGIN_ID>_<KEY>` | `fields.py:115-117`, docs `plugins/index.md:1135-1140` |

Значение `choices` — список строк; коэрция и проверка в UI-док-таблице: `type: str` + `choices: [a, b]` → dropdown (`plugins/index.md:1128-1140`).

### 3.3. Как читать значение в коде

```python
mode = ctx.get_config("mode", "auto")                      # plugins.entries.prism-facet.settings.mode
keywords = ctx.get_config("keywords", "")                  # вложенность — точкой: "retry.attempts"
desktop_only = ctx.get_config("enabled_for_desktop_only", True)
```

Реализация (`plugins_context.py:75-85`):

```python
def get_config(self, key: str, default: Any = None) -> Any:
    segments = self._segments(key)
    entry = _facade()._plugin_settings_entry(_facade().load_config_readonly() or {}, self.plugin_id)
    if entry is None:
        return default
    value = _facade()._nested_plugin_value(entry.get("settings"), segments, _facade()._UNSET)
    if value is not _facade()._UNSET:
        return value
    return _facade()._nested_plugin_value(entry.get("config"), segments, default)
```

- Читается `plugins.entries.<plugin_id>.settings.<key>`; если ключа нет — старый подраздел `config` (миграция), потом `default` аргумента.
- Ключ относительный: `/`, `\`, запрещены; сегменты — `^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`; первым сегментом нельзя `model`, `plugins`, `security`, `settings` (`plugins_state.py:16-17, 24-39`).
- Запись — `ctx.set_config(key, value)` → `save_plugin_setting` (`plugins_state.py:66-85`), атомарно, с локом.
- **Плагин может импортировать `agent.secret_scope.get_secret`** (`agent/secret_scope.py:249`) — это в публичном plugin API (`website/docs/developer-guide/plugins/public-api.md:180` и строка `agent.secret_scope`). Для `secret`-ключа значение **не лежит в config.yaml**, а живёт в `.env` под именем из `env`; `get_config` его не вернёт — нужен `get_secret("VAR")` (docs `plugins/index.md:1141-1147`).

### 3.4. Что реально происходит с `default` — проверено

Это главная ловушка. `default` в `plugin.yaml` **подставляет UI, а не `get_config`**. Проверено запуском `hermes plugins doctor` на фиктивном плагине с `config_schema.mode.default: auto`:

```
PROBE_HAS_GET_CONFIG: True
PROBE_MODE: <default-arg>
PROBE_KEYWORDS: '<default-arg>'
PROBE_DESKTOP_ONLY: <default-arg>
```

Т.е. `ctx.get_config("mode", "<default-arg>")` вернул **аргумент из кода**, а не `auto` из YAML: в `plugins.entries` ничего нет, а `default` из описания `get_config` не смотрит (`plugins_context.py:79-85` — только `settings`, `config`, потом `default` аргумента).

Подтверждение в коде UI: `plugins_settings/fields.py:122-124` подставляет `spec.get("default")` **только в выводимую строку** формы:

```python
if "default" in spec:
    field["default"] = spec["default"]
field["value"] = current.get(key, spec.get("default"))
```

А сам `validate_config_schema` не ругается на отсутствующий ключ с `default` (`plugins_manifest.py:211-218`).

**Вывод для Facet:** дублировать `default` из `plugin.yaml` в коде обязательно:

```python
MODE = ctx.get_config("mode", "auto")      # "auto" должен совпадать с plugin.yaml
```

(У Facet это уже так: `mode` по умолчанию `auto` и в `plugin.yaml`, и в коде — значения обязаны совпадать.)

### 3.5. Пример из hermes-genui

`hermes-genui/plugin.yaml:22-50`:

```yaml
config_schema:
  local_only:
    type: bool
    default: false
    label: No scheduled jobs that send data to the model
    description: >-
      ...
  unsplash_access_key:
    type: secret
    env: UNSPLASH_ACCESS_KEY
    label: Unsplash access key (optional)
```

Чтение в коде — `hermes-genui/__init__.py:20-24, 37-38`:

```python
def register(ctx):
    get_config = getattr(ctx, "get_config", None)
    standin_on = bool(get_config("photo_test_tool", False)) if callable(get_config) else False
    ...
    if callable(getattr(ctx, "get_config", None)):
        assistant.set_config_reader(ctx.get_config)
```

Обратите внимание: первый вызов — «один раз при загрузке, с явным дефолтом» (`photo_test_tool`, требует перезапуска), второй — «сохраняем reader, читаем на каждом использовании» (`local_only`, без перезапуска) — `hermes-genui/__init__.py:36`.

### 3.6. Где настройки видны пользователю

`hermes plugins config prism-facet` (CLI, док `plugins/index.md:1117-1122`) и Settings ▸ Plugins ▸ Desktop: backend возвращает `settings_schema`, собранный `plugins_settings.plugin_settings_fields` (`tui_gateway/methods_tools.py:1696`, `plugins_settings/fields.py:90-126`). Проверено на реальном манифесте Facet: поля `mode` (`enum`, choices `["auto","keywords"]`, default `auto`), `keywords` (`string`), `enabled_for_desktop_only` (`boolean`, default `true`) приходят именно так.

---

## 4. Что видит хук: платформа, текст, история

### 4.1. Доступно из `pre_llm_call`

| Что | Откуда | Ограничение |
|---|---|---|
| платформа | `platform` | строка; значения перечислены в коде, но могут появляться новые — проверяйте по списку «рисует/не рисует», а не по `==` |
| текст последнего сообщения | `user_message` | строка или список частей; на мультимодальном — собирать текст из частей (`_text_of`, `hermes-genui/hooks/visual_nudge.py:58-67`) |
| вся история сессии | `conversation_history` | копия `messages` до подмешивания контекста; **включает** и текущее сообщение |
| первый ли ход | `is_first_turn` | |
| модель, сессия, ход | `model`, `session_id`, `turn_id` | |

Чего **нет**: поверхностных настроек UI, вложений как файлов, MCP-серверов, `agent`-объекта. Доступа к `agent.platform` у хука нет — только переданный `platform`.

### 4.2. Откуда берётся `platform`

Значение `agent.platform` задаётся при создании агента и копируется из конструктора без изменений (`agent/agent_init_params.py:5-11` → `agent/agent_init.py:2092-2093`). Значения, найденные в коде:

| Поверхность | Значение `platform` | Где |
|---|---|---|
| Desktop (чат-панель) | `"desktop"` | `tui_gateway/agent_factory.py:29-33` (`HERMES_DESKTOP=1` без `HERMES_DESKTOP_TERMINAL`) |
| TUI / терминал в Desktop | `"tui"` | там же |
| Gateway, локальный чат | `"local"` | `gateway/plugin_messages.py:102`; `NON_MESSAGING_SESSION_SURFACES` в `gateway/session_context.py:253-256` |
| Telegram, Discord, Slack… | имя платформы (`"telegram"`, …) | `website/docs/user-guide/features/hooks.md:697-701` |
| CLI | `"cli"` | `agent/agent_init.py:1935`, `1995` |
| Подагент | `"subagent"` | `tools/delegate_tool.py:322` |
| Cron | `"cron"` | `cron/scheduler.py:2473` |

**Факт из живого процесса:** в окружении текущей сессии `HERMES_SESSION_PLATFORM=local` (переменные `HERMES_SESSION_*` видны агенту через task-local контекст, `get_session_env`). Т.е. эта сессия — gateway-чат, для хука `platform == "local"`. Десктопное приложение при `HERMES_DESKTOP=1` (без `HERMES_DESKTOP_TERMINAL`) даёт `"desktop"` — **предположение**, выведенное из `_resolve_session_platform` (`agent_factory.py:29-33`): сам `HERMES_DESKTOP` в моём env не выставлен.

### 4.3. Как hermes-genui отличает Desktop от Telegram

Три механизма, все — в этом плагине:

1. **`pre_llm_call` по `platform`** — `hermes-genui/hooks/visual_nudge.py:13, 70-87`:

```python
DRAWING_PLATFORMS = frozenset({"local", "desktop"})

def visual_nudge(user_message: object = "", platform: str = "", **kwargs) -> str | None:
    surface.note_platform(str(kwargs.get("session_id") or ""), platform)  # so tools know this session's surface
    drawn.forget(str(kwargs.get("session_id") or ""))
    if platform not in DRAWING_PLATFORMS:
        return None
    text = _text_of(user_message)
    ...
```

2. **Системная секция промпта, зависящая от сессии** — `ctx.register_system_prompt_section(NAME, drawing_rule, max_chars=MAX_CHARS)` (`__init__.py:48`), где `drawing_rule(session)` получает словарь `{"platform": "local"}` и возвращает либо правило рисования, либо текстовое (`hooks/prompt_section.py:49-54`). В промпт это попадает под заголовком `## Plugin Context: <id>` (`plugins_dispatch.py:97-118`), проверено:

```
## Plugin Context: prism-facet
<!-- hermes-plugin-section-chars:5 -->

hello
```

3. **Для инструментов (иначе нет `platform`)** — кэш `session_id → platform`, который наполняет хук, плюс чтение `HERMES_PLATFORM`, `HERMES_SESSION_PLATFORM`, `HERMES_SESSION_SOURCE` из task-local контекста через `gateway.session_context.get_session_env` (`hermes-genui/core/surface.py:1-13, 40-52`). `get_session_env` — публичный API (`website/docs/developer-guide/plugins/public-api.md:180`).

**Замечание про Facet:** Facet — только хук, поэтому ему достаточно `platform` из аргументов; кэш поверхностей и env не нужны.

### 4.4. Как инжектится контекст и что видит модель

- Текст хука уходит **в user-сообщение** (см. §1.2), а не в system prompt.
- В system prompt можно попасть только через `register_system_prompt_section` — и он **замораживается на сессию**, при этом Hermes сам дописывает пометку о поверхностях, если система запросит (`PLUGIN_SECTIONS_*`, `plugins_dispatch.py:104-126`). Например, в моём текущем системном промпте есть блок «This chat surface can't draw blocks…» — это секция hermes-genui, отрендеренная для не-Desktop поверхности.
- Теперь ясно, почему Facet выбрал `pre_llm_call`: напоминание попадает **каждый ход** к самому сообщению, ближе всего к запросу, не платя за это в промпте (промпт стабилен → кэш).

---

## 5. Сосуществование с hermes-genui


### 5.1. Кто первый

Порядок = порядок загрузки плагинов. Загрузка идёт `resolve_plugin_load_order`: сначала зависимости из `requires_plugins` (топологическая сортировка), остальное по алфавиту ключей (`plugins_manifest.py:238-246`). Проверено прямым вызовом:

```
ORDER: ['hermes-genui', 'prism-facet', 'zzz-last']
```

`prism-facet` < `hermes-genui`? Нет: `h` < `p`, поэтому **genui грузится раньше facet**, и его колбэк стоит в списке первым. `register_hook` просто дописывает в список: `mapping.setdefault(key, []).append(callback)` (`plugins_context.py:824`).

### 5.2. Что будет, если оба вернут текст в `pre_llm_call`

Проверено на реальном менеджере (`PluginManager.invoke_hook` с двумя колбэками):

```
RESULTS: ['[genui reminder]', {'context': '[facet reminder]'}]
```

- результаты собираются в список, `None` отбрасываются (`plugins_dispatch.py:316-317`);
- дальше `_collect_pre_llm_call_context` склеивает их через `"\n\n"` (`turn_context.py:970`) и всё вместе добавляет к сообщению пользователя (`turn_context.py:126-137`).

Итог на проводе: `сообщение пользователя` + `\n\n` + `[genui reminder]` + `\n\n` + `[facet reminder]`.

**Дублирование возможно — это факт.** Никакой дедупликации, схлопывания по смыслу или «умного» приоритета нет: оба напоминания попадут в промпт.

### 5.3. Есть ли приоритеты

По коду:
- для `pre_llm_call` — **нет**; только порядок списка (алфавит ключей) и `requires_plugins` (если Facet объявит `requires_plugins: [hermes-genui]`, genui гарантированно загрузится раньше `plugins_manifest.py:252-269`; порядок здесь почти не важен, т.к. текст всё равно склеивается);
- для `transform_llm_output` — «первый непустой победил» (`turn_finalizer.py:553-555`), т.е. порядок здесь решает, кто перепишет ответ; второй плагин уже не увидит шанса;
- для `pre_tool_call` — побеждает любой `block` над `approve`, но это не наш случай.

### 5.4. Практические выводы для Facet

1. **Считаться с genui.** В руках `ctx.has_plugin("hermes-genui")` (`plugins_context.py:59-65`; вернул `False` в doctor, где профиль временный, и `True` в реальном профиле — genui включён). Когда genui жив, Facet должен говорить «используй `show_blocks`/`block_guide`/рецепты», не дублируя их правило целиком и не повторяя запрет на HTML.
2. **Не повторять слово в слово.** Оба текста попадут рядом друг с другом — модель увидит два похожих абзаца.
3. **Не блокировать (`action: block`) ради напоминания** — это убьёт ход, и блок «первый победивший» (`turn_context.py:1367`).
4. **Держать текст коротким.** Он платится токенами **каждый** ход.
5. **Только Desktop** (как сейчас): на Telegram/CLI тег блоков останется текстом (`hermes-genui/hooks/text_fallback.py:137-138` — там `DRAWS_BLOCKS = ("local", "desktop")`, а genui на не-Desktop конвертирует теги в Markdown).

---

## 6. Имя папки и манифеста

### 6.1. Правила

| Правило | Доказательство |
|---|---|
| Папка = `<HERMES_HOME>/plugins/<имя>/` | `plugins.py:3-6` |
| `key` = `name` из манифеста; если `name` нет — имя папки | `plugins_manifest.py:563-564` |
| Разрешённые символы имени явно **не проверяются**: берётся `data.get("name", plugin_dir.name)` как есть | там же |
| Для «Агент-плагина» (`plugin.json`) slug = `[a-z0-9_-]`, не-ASCII → `-`, пусто → `"plugin"` | `plugins_manifest.py:66-68` |
| Имя модуля в Python: `hermes_plugins.<key>` с `-`→`_` | `plugins_loader.py:822-831, 841-876` |
| Папки вида `__x__` и чужие манифест-конвенции пропускаются | `plugins_discovery.py:134-138` |
| `name` с управляющими символами/не-ASCII сломает slug и т.п. | следствие из правил выше (проверено: `_portable_slug("Проба") == "plugin"`, `"Prism Facet" → "prism-facet"`, `"facet.v2" → "facet-v2"`) |

**Практическая рекомендация:** `name` и имя папки — одинаковые, нижний регистр, `kebab-case` (`prism-facet`). Это не требование кода — это то, что делает доктор, логи, `hermes plugins enable <id>`, `ctx.has_plugin(...)` и путь `~/.hermes/plugins/<id>` предсказуемыми. У `hermes-genui` так и есть: папка `hermes-genui`, `name: hermes-genui`.

### 6.2. Заявленные хуки обязаны совпасть

`provides_hooks` — это декларация, а не механизм запуска: хук работает, только если он есть в `VALID_HOOKS` и вызван `register_hook`. Doctor сравнивает объявленное с зарегистрированным и ругается в обе стороны (`plugin_dev.py:455-490`); неизвестное имя в `provides_hooks` — ошибка (`plugin_dev.py:466-470`).

Для Facet:

```yaml
provides_hooks: [pre_llm_call]
```

---

## 7. Подводные камни, найденные по дороге

1. **`default` из `plugin.yaml` не виден `get_config`** (§3.4) — дублировать дефолты в коде.
2. **`**kwargs` в колбэке обязателен** — иначе `hermes plugins doctor` падает (`plugin_dev.py:332-337, 475-480`), а поля, которых нет в подписи, не придут вовсе (`plugins_dispatch.py:250-263`).
3. **Пользовательский плагин по умолчанию выключен** — без `plugins.enabled` `register()` не вызовут (§2.1).
4. **Платформа может быть `""`** — не делать `platform in {...}` единственной проверкой для случая «неизвестно»; genui в `surface.can_draw` считает неизвестное «можно рисовать» (`surface.py:40-52`), а в хуке — «не рисовать» (`visual_nudge.py:78-79`). Разнобой — осознанное решение автора genui, не баг Hermes.
5. **`transform_llm_output` — «первый непустой»**: два плагина, переписывающих ответ, конфликтуют молча (§5.3).
6. **Таймаут `pre_llm_call` fail-open**: медленный хук просто пропустит ход (`plugins_dispatch.py:303-323`).
7. **Настройки, прочитанные один раз в `register()`**, не меняются без перезапуска (`hermes-genui/plugin.yaml:35` прямо об этом предупреждает). Facet читает на каждое сообщение — правильно (см. код Facet `__init__.py:31-52`).
8. **Изоляция через хост**: при `plugins.isolation: host` не-bundled Python-плагин грузится в отдельном процессе (`plugins_loader.py:700-703`) — **предположение**: поведение хуков тогда проксируется, детально не проверял.
9. **`hermes plugins doctor` не проверяет, что `get_config` вернёт дефолт из манифеста** — он только вызывает `register()`; поэтому ловушка из п.1 проходит все проверки.
10. **`sender_id` в хук передаётся**, но в docs он не описан; полагаться на него как на «кто пишет» лучше через `agent`-идентичность, а не угадывать.
11. **Своё имя `toolset` ломает глобальный резолв.** Если (когда-либо) плагину понадобится инструмент, нельзя регистрировать его в новый toolset: `resolve_toolset("all")` собирается из статического набора `toolsets.TOOLSETS`, а registry-добавленные имена ищутся только в известных наборах (`toolsets.py:355-379`). Практически: использовать существующий набор (`web`, `hermes`, …) или не объявлять набор вовсе — **предположение**, проверено лишь чтением `toolsets.py`. Facet — хук-онли, это его не касается.

---

## 8. Быстрая шпаргалка

```python
# __init__.py
def register(ctx):
    def hook(user_message="", platform="", **kwargs):
        if platform not in ("local", "desktop"):
            return None
        return "короткое напоминание"

    ctx.register_hook("pre_llm_call", hook)
```

| Вопрос | Ответ |
|---|---|
| В какой из хуков писать напоминание рядом с сообщением? | `pre_llm_call`, вернуть строку или `{"context": ...}` |
| Видит ли хук текст и историю? | Да: `user_message` (str/list), `conversation_history` (копия) |
| Как узнать поверхность? | `platform`: Desktop — `desktop` (и `local`), Telegram — `telegram`, CLI — `cli` |
| Как прочитать настройку? | `ctx.get_config("key", <тот же дефолт, что в plugin.yaml>)` |
| Работает ли `default` из манифеста автоматически? | **Нет** |
| Что будет, если genui и facet оба вернут текст? | Оба текста склеятся через `\n\n` в сообщении пользователя |
| Кто первый? | Кто раньше загрузился: `hermes-genui` < `prism-facet` (алфавит) |
| Есть ли приоритет? | Нет (кроме `requires_plugins` для порядка загрузки; в `transform_llm_output` — «первый победил») |
| Имя папки? | = `name` в `plugin.yaml`, kebab-case, `prism-facet` |
| Как проверить? | `hermes plugins doctor ~/.hermes/plugins/prism-facet --ci` |
