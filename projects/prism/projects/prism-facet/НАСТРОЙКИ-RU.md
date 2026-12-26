# Настройки Prism Facet: что умеет окно настроек Hermes

Версия Hermes на машине: **0.23.5 (2026.9.24)**. Всё ниже — проверено по исходникам Hermes и прогоном
самого кода Hermes, не по догадкам.

## Короткий ответ

**Показать поле «Свои слова» только при выбранном режиме `keywords` нельзя.** У Hermes нет такого механизма:
ни в манифесте `config_schema`, ни в серверной сборке полей, ни в окне настроек Desktop.

Поле объявляется и показывается **всегда**. Поэтому сделано так:

1. поле видно всегда, и в его подписи прямо написано «(работает в режиме keywords)», а в описании —
   «учитываются только в режиме keywords… пусто — работает один встроенный набор»;
2. пустое поле ничего не ломает: в режиме `keywords` плагин работает по встроенному набору слов
   (см. раздел «Пустое поле» ниже — это проверено прогоном).

Ключ вроде `show_if: mode=keywords` **не добавлен намеренно**: Hermes его молча проигнорирует, поле всё равно
не спрячется, а в манифесте появится запись, которая выглядит как работающая, но не работает.

## Факт 1. Манифест: лишние ключи принимаются, но никуда не попадают

`hermes_cli/plugins_manifest.py:142` — `_config_schema_entries` берёт любые ключи спецификации:

```python
schema[str(skey)] = dict(spec)
```

То есть `show_if` в YAML парсер не отбросит. Проблема не в парсере.

## Факт 2. Серверная сборка полей: наружу отдаются ровно шесть ключей

`hermes_cli/plugins_settings/fields.py:90` (в установке —
`$HOME/.hermes/installs/bff8a7bbd87a61f0/environments/2c625975f60b4d0d89d8fb1fd0c9a0b0/workspace/`
`hermes_cli/plugins_settings/fields.py`), `plugin_settings_fields`:

```python
field: dict[str, Any] = {
    "key": key, "type": kind,
    "label": str(spec.get("label") or spec.get("title") or key),
    "description": str(spec.get("description") or ""),
    "required": bool(spec.get("required")),
}
# … плюс для enum: "choices", для всех не-secret: "default", "value"
```

Это весь набор: `key`, `type`, `label`, `description`, `required`, `choices`, `default`, `value`
(и `env`/`has_value` у secret). **Ни `show_if`, ни `visible_when`, ни `depends_on` не переносятся.**

Типы поля (`fields.py:25`) — `str/string`, `int/integer/float/number`, `bool/boolean`,
`list/array/dict/object`, `secret`; `str` с непустым `choices` становится `enum`.

Эти же поля отдаёт и TUI-шлюз (`tui_gateway/methods_tools.py:1696`), и `hermes plugins config`
(`hermes_cli/plugins_settings/cli.py`, `collect_fields`). То есть один сборщик на все три поверхности.

## Факт 3. Окно настроек Desktop рисует все поля подряд, без условий

`apps/desktop/src/app/settings/plugin-settings-form.tsx:371`:

```tsx
{fields.map(field => {
  const id = `${idPrefix}-${field.key}`
  const Control = FIELD_CONTROLS[field.type]
  … // ни одной проверки «показывать ли это поле»
```

Тип поля на клиенте (`apps/desktop/src/store/agent-plugins.ts:76`) — `PluginSettingField`:
`key`, `type`, `label`, `description`, `required`, `value`, `default`, `choices`, `env`, `has_value`.
Поля для условия нет вообще, поэтому клиенту не на что смотреть, даже если бы сервер его передал.

Поиск по всему Desktop (`apps/desktop/src/`) по `show_if|showif|visible_when|visiblewhen|depends_on|dependson|visible_if`
даёт **ноль** совпадений в контексте плагинов. Поиск по бэкенду (`hermes_cli/plugins_settings/`,
`hermes_cli/plugins_manifest.py`, `tui_gateway/methods_tools.py`) — тоже ноль.

## Факт 4. Единственный «показ по условию» в Hermes — встроенный и только для голоса

`apps/desktop/src/app/settings/helpers.ts:180`:

```ts
// Voice renders only fields for the selected TTS/STT provider. Search and the
// page share this rule so every indexed field can actually mount when opened.
export function voiceFieldVisible(key: string, config: HermesConfigRecord): boolean {
  const match = /^(tts|stt)\.([^.]+)\./.exec(key)
  …
  return provider === (selected || fallback)
}
```

Это захардкоженная функция для раздела «Голос» (`config-settings.tsx:463` вызывает её только для Voice).
Она не читает `config_schema` и к плагинам не применяется. Скопировать её в свой плагин
нельзя — код приложения закрыт для плагинов.

## Прогон, который это подтверждает

Пробный манифест с `show_if: "mode=keywords"`, `visible_when: {mode: keywords}`, `depends_on: [mode]`
на поле `keywords` прогнан через настоящий код Hermes:

```
parser_keeps_keys:            ["depends_on", "show_if", "visible_when"]   ← парсер ключи сохранил
wire_fields:                  ["mode", "keywords"]                        ← оба поля ушли клиенту
keywords_wire_field:          {key: keywords, type: string, label: Words,
                               description: …, required: false, default: "", value: ""}
conditional_keys_on_wire:     []                                          ← до окна не дошло ничего
validator («config schema»):  ok, "shape valid"                           ← валидатор молчит
```

Итог: манифест валиден, парсер ключи видит, **а окно их не получает**. Валидатор при этом не ругается —
то есть ошибку «не заработало» Hermes не покажет, поле просто появится как обычное.

## Пустое поле: плагин всё равно работает по встроенному набору

Проверено вызовом хука (см. ниже). `hooks/facet_hook.py:142` — `all_keywords` склеивает встроенные слова
с пустым списком; `:135` — пустая строка `""` даёт `[]` пользовательских слов. Встроенный набор — 19 слов
(`facet_hook.py:28`, `BUILTIN_KEYWORDS`): сравни, сравнение, график, диаграмма, таблица, план, расписание,
бюджет, расходы, аналитика, отчет, статистика, чеклист, список, пошагово, как устроен, объясни наглядно,
покажи, визуально.

```bash
python3 - <<'PY'
import sys; sys.path.insert(0, '.')
from hooks.facet_hook import wants_reminder, all_keywords, build_reminder
print(len(all_keywords("")), "слов в наборе при пустом поле")
print(wants_reminder("сравни тарифы", "keywords", ""))   # True — встроенное слово
print(wants_reminder("привет", "keywords", ""))          # False
print(wants_reminder("спринт начался", "keywords", ""))  # False — своё слово не задано
print(wants_reminder("спринт начался", "keywords", "спринт"))  # True — своё слово задано
PY
```

## Как вписать свои слова

Окно: Settings → Plugins → Prism Facet → поле «Свои слова (работает в режиме keywords)».

Терминал (то же самое, пишется в тот же `plugins.entries.prism-facet.settings`):

```bash
hermes plugins config prism-facet                                  # посмотреть все 3 настройки
hermes config set plugins.entries.prism-facet.settings.mode keywords
hermes config set plugins.entries.prism-facet.settings.keywords "неделя, калории, спринт"
```

Настройки читаются на каждый ход — после сохранения действует со следующего сообщения, без перезапуска.
В режиме `auto` поле «Свои слова» хранится, но не используется.
