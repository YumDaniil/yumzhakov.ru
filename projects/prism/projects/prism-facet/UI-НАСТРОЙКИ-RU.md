# UI-настройки Prism Facet: как Hermes рисует `config_schema`

**Тип документа:** исследование (факты из кода и сборки). Код плагина и `plugin.yaml` не менялись.
**Версия Hermes на машине:** `Hermes Agent v0.23.5 (2026.9.24) · stable · local a428f5344f77`
**Живой исходник (авторитетный):** `"/Users/YumDaniil/.hermes/hermes-agent"` (install method: git)

> Важно про пути. Заданная в брифе папка `~/.hermes/installs/bff8a7bbd87a61f0/environments/2c625975f60b4d0d89d8fb1fd0c9a0b0/workspace/`
> — **другая среда**, у неё в `plugins_settings.py` старый вариант (один файл, без `cli.py`). В ней **нет** `apps/desktop/`.
> `/Applications/Hermes.app` — **не** приложение Desktop, а 11-мегабайтный установщик (`Contents/MacOS/Hermes-Setup`), внутри только `icon.icns`, ни asar, ни JS.
> Настоящее Desktop-приложение лежит здесь: `"/Users/YumDaniil/.hermes/hermes-agent/apps/desktop/release/mac-arm64/Hermes.app"` (`Contents/Resources/app.asar` + `app.asar.unpacked/dist/`), а его **исходники** — в `apps/desktop/src/`. Все доказательства ниже — из живого дерева.

---

## 1. ПОЛНЫЙ СПИСОК ключей поля `config_schema`, которые читает Hermes

`config_schema` — это mapping `имя_ключа -> {спека}`. Каждая спека читается в двух местах: (а) валидация при загрузке, (б) построение полей формы.

### 1.1 Ключи, которые читает **рендерер формы** (то, что видит пользователь)

`"/Users/YumDaniil/.hermes/hermes-agent/hermes_cli/plugins_settings/fields.py"`

| Ключ | Что делает | Строка |
|---|---|---|
| `type` | Тип поля. Нет или неизвестен → `string` | `fields.py:83` |
| `secret: true` | Принудительно превращает поле в `secret` (независимо от `type`) | `fields.py:81` |
| `choices` | Список вариантов; для строкового типа поле становится `enum` (dropdown) | `fields.py:84-86` |
| `enum` | **Псевдоним** `choices` | `fields.py:84`, `:119`, `:148` |
| `label` | Подпись строки | `fields.py:111` |
| `title` | **Псевдоним** `label` (читается, только если `label` нет) | `fields.py:111` |
| `description` | Текст-подсказка под подписью | `fields.py:112` |
| `required` | Boolean → плашка **Required** у подписи; участвует в предупреждении о незаполненности | `fields.py:113` |
| `default` | Значение по умолчанию: подставляется в поле, если в `config.yaml` ничего нет | `fields.py:122-124` |
| `env` | Только для `secret`: имя переменной в `.env` (по умолчанию `<PLUGIN>_<KEY>` UPPER_SNAKE) | `fields.py:71-77`, `:116` |

Это **всё**. Ровно 10 ключей (`type`, `secret`, `choices`, `enum`, `label`, `title`, `description`, `required`, `default`, `env`).

### 1.2 Ключи, которые читает **валидатор при загрузке**

`"/Users/YumDaniil/.hermes/hermes-agent/hermes_cli/plugins_manifest.py"` — функция `validate_config_schema`, строки `206-235`:

- `required` — `:218` (предупреждение «required by the plugin's config_schema but is not set», только если нет `default`)
- `type` — `:224-225` (сверка типа сохранённого значения с ожидаемым)

Плюс `_config_schema_entries` (`:142-159`) отбрасывает не-mapping записи и предупреждает о неизвестном `type`.

### 1.3 Ключи, которые **не** читает никто

Любой другой ключ в спеке молча игнорируется: `fields.py:109-124` собирает словарь явным перечислением, а `_manifest_config_schema` (`fields.py:39-59`) отдаёт спеку как есть, но рендерер в неё не заглядывает. Проверено: `grep` по всему живому дереву (`*.py`, `*.ts`, `*.tsx`, без `node_modules`) на `show_if`, `visible_when`, `visible_if`, `display_if`, `hidden_if`, `when_value` — **0 совпадений в коде фичи** (единственные два попадания — имена тестов про «stays visible» и «when value unchanged», к делу не относятся).

---

## 2. Есть ли механизм условного показа? — **НЕТ**

Это главный вопрос, и ответ однозначный. Три независимых доказательства.

### Доказательство A — рендерер рисует ВСЕ поля без фильтра

`"/Users/YumDaniil/.hermes/hermes-agent/apps/desktop/src/app/settings/plugin-settings-form.tsx:371"`:

```tsx
{fields.map(field => {
  const id = `${idPrefix}-${field.key}`
  const Control = FIELD_CONTROLS[field.type]
  const label = fieldLabel(field)
  ...
```

`fields.map(...)` — это весь отбор. Перед ним нет ни `.filter()`, ни `if`, ни проверки условия; внутри нет ни одного обращения к значению другого поля. Каждый элемент `fields` становится строкой формы. Конец файла (`:422`) — закрытие формы, никакой пост-обработки.

Комментарий на `:239-240` прямо фиксирует архитектуру «одна строка таблицы на тип»:
> `/** Field type → control. Adding a manifest type means one row here, one in INITIAL_TEXT and one in COERCE — never a branch in the renderer. */`

Условие видимости = ветка в рендерере. Её сознательно не бывает.

### Доказательство B — контракт по проводу не имеет такого поля

`"/Users/YumDaniil/.hermes/hermes-agent/apps/shared/src/gateway-contract.generated.ts:4693-4704"`:

```ts
export interface PluginSettingField {
  key: string
  type: PluginSettingFieldType
  label: string
  description: string
  required: boolean
  value?: unknown | null
  default?: unknown | null
  choices?: string[] | null
  env?: string | null
  has_value?: boolean | null
}
```

10 полей, ни одного условного. Бэкенд собирает этот объект в `fields.py:109-124` — тоже ровно эти поля. Даже если бы бэкенд прочитал `show_if` из манифеста, ему некуда его положить: контракт закрыт, а TS-тип не даёт рендереру прочитать лишнее поле.

### Доказательство C — в собранной сборке приложения ключей нет

Поиск по реальному чанку Settings в собранном `.app`:

```
файл: "/Users/YumDaniil/.hermes/hermes-agent/apps/desktop/release/mac-arm64/Hermes.app/Contents/Resources/app.asar.unpacked/dist/assets/settings-BcTMdJ0i.js"
show_if:      0
visible_when: 0
depends_on:   0
visible_if:   0
display_if:   0
hidden_if:    0
```

Ноль вхождений в минифицированном бандле, который реально запускается у пользователя.

### Доказательство D — официальная документация

`"/Users/YumDaniil/.hermes/hermes-agent/website/docs/developer-guide/plugins/index.md:1132-1142"` — полная таблица «Manifest `type` → Field → Extra keys» и полный список «Every entry also accepts `label`, `description`, `default` и `required`». Условного показа в документации **нет вообще** — ни как фичи, ни как «не поддерживается».

### Живая проверка (не только чтение кода)

Вызван настоящий бэкенд на настоящем `plugin.yaml` плагина:

```
python venv/bin/python -c "plugin_settings_fields('prism-facet', <путь к плагину>)"
→ 3 поля, все с type, label, description, required, choices/default/value
  mode: enum, choices [auto, keywords], value keywords
  keywords: string, value ""
  enabled_for_desktop_only: boolean, value true
```

При `mode: keywords` в `config.yaml` поле `keywords` вернулось **в полном составе** — никакого флага «скрыть», никакой фильтрации. И `hermes plugins config prism-facet` (без TTY) напечатал все три строки подряд, включая `keywords`.

**Вывод:** в Hermes 0.23.5 механизма условного показа полей `config_schema` не существует ни в коде, ни в контракте, ни в сборке, ни в документации. Поле объявлено в манифесте → оно всегда в форме.

---

## 3. Какие типы полей поддерживает UI

### 3.1 Типы, принимаемые при загрузке (валидатор)

`"/Users/YumDaniil/.hermes/hermes-agent/hermes_cli/plugins_manifest.py:44-51"` — `_CONFIG_SCHEMA_TYPES`:

| `type` в манифесте | Ожидаемый тип в `config.yaml` |
|---|---|
| `str`, `string` | `str` |
| `int`, `integer` | `int` |
| `float` | `int` или `float` |
| `number` | `int` или `float` |
| `bool`, `boolean` | `bool` |
| `list`, `array` | `list` |
| `dict`, `object` | `dict` |
| `secret` | `str` (в `.env`, не в `config.yaml`) |

Проверка «`required` должен быть boolean» — `plugin_validate.py:155-159`.

### 3.2 Типы в форме Desktop (wire-типы)

`"/Users/YumDaniil/.hermes/hermes-agent/hermes_cli/plugins_settings/fields.py:25-31"` — `_FIELD_TYPES` превращает `type` манифеста в один из **6** wire-типов:

| Манифест | Wire | Контрол в UI |
|---|---|---|
| `str` / `string` (+ `choices`/`enum` непустой список) | `enum` | выпадающий список (`Select`) |
| `str` / `string` (без choices) | `string` | текстовый input |
| `int` / `integer` / `float` / `number` | `number` | `<input type="number" inputMode="decimal">` |
| `bool` / `boolean` | `boolean` | переключатель (`Switch`) |
| `list` / `array` / `dict` / `object` | `json` | `Textarea` моноширинный, min-height 28, на всю ширину (`Textarea`/`JsonControl`) |
| `secret` (или `secret: true`) | `secret` | `<input type="password">`, значение никогда не отдаётся клиенту |

Таблица контролов — `plugin-settings-form.tsx:241-248` (`FIELD_CONTROLS`). Для `json` строка раскладывается на всю ширину под описанием (`:400-408`), остальные — в правой колонке (`:409-417`).

**Типа `env` в UI нет.** `env` появляется только в терминальном редакторе как отдельный псевдотип для `requires_env` (`plugins_settings/cli.py:43-56`, `:179-182`).

### 3.3 Что происходит с неверными типами

- Загрузка: только предупреждение, **никогда** не блокирует (`plugins_manifest.py:206-235`, докстринг «mismatches must not block plugin load»).
- Сохранение через Desktop: `save_plugin_settings` бросает `ValueError` на несовпадении типа или значения вне `choices` (`fields.py:144-148`).
- `hermes plugins validate` — жёсткая проверка для каталога (`plugin_validate.py:133-163`), `type` вне списка = провал проверки.

---

## 4. Как вписать значение, если поля нет в окне

### 4.1 `hermes plugins config <name>` — команда **есть** и работает

```
usage: hermes plugins config [-h] name

Interactive editor for the settings a plugin declares in its manifest
(config_schema and requires_env). Without a terminal, prints them instead.
```

Алиасы: `configure`, `settings` (видны в `hermes plugins --help`).

**Два режима — развилка ровно в одном месте:** `plugins_settings/cli.py:293-295`

```python
if not (sys.stdin.isatty() and sys.stdout.isatty()):
    print_fields(pname, key, fields)
    return
run_editor(pname, key, plugin_dir, manifest)
```

**Неинтерактивный режим** (pipe, `< /dev/null`, скрипт, cron, CI) — **только печатает**, ничего не меняет. Реальный вывод на этой машине:

```
prism-facet settings:
  Режим напоминания: keywords
    plugins.entries.prism-facet.settings.mode — auto — напоминание уходит на каждый ...
  Свои слова (работает в режиме keywords): not set
    plugins.entries.prism-facet.settings.keywords — Через запятую, например "неделя, калории, спринт" ...
  Только в Desktop: on
    plugins.entries.prism-facet.settings.enabled_for_desktop_only — Включено — напоминание ...
Run `hermes plugins config prism-facet` in a terminal to change them.
```

Обрати внимание: печатается **путь к каждому ключу** (`plugins.entries.<id>.settings.<key>`) — это готовая подсказка для `config set`.

**Интерактивный режим** (живой TTY) — полноэкранное меню `curses_single_select` (`cli.py:222-235`): список всех полей, Enter — редактировать выбранное, Esc/«Done» — выход. Редакторы по типу (`cli.py:179-182`): `enum`/`boolean` — радиосписок `curses_radiolist`, `secret`/`env` — маскированный ввод, `json` — строкой JSON/YAML, `number` — числом, остальные — текстом. Каждое сохранение идёт через тот же `save_plugin_settings`, что и Desktop (`cli.py:185-193`).

> Внимание: в режиме enum/boolean `choices` не доказывает, что введённое значение безопасно для самого плагина — Hermes проверяет только, что значение входит в `choices`.

### 4.2 Прямой путь в `config.yaml` — **самый надёжный**

Значения лежат буквально по пути `plugins.entries.<id>.settings.<key>`:

```yaml
plugins:
  entries:
    prism-facet:
      settings:
        mode: keywords
        keywords: "неделя, калории, спринт"
        enabled_for_desktop_only: true
```

Три способа туда попасть, все проверены:

1. **Руками** — отредактировать `"/Users/YumDaniil/.hermes/config.yaml"`. Плагин читает через штатный загрузчик; перезапуск Hermes/сессии подхватывает.
2. **`hermes config set`** — работает на вложенных путях плагина. Проверено вживую:
   ```
   $ hermes config set plugins.entries.prism-facet.settings.keywords '"тест, проверка"'
   ✓ Set plugins.entries.prism-facet.settings.keywords = "тест, проверка" in /Users/YumDaniil/.hermes/config.yaml
   $ hermes config get plugins.entries.prism-facet.settings.keywords
   "тест, проверка"
   ```
   Значение — строка, нужно брать в кавычки (YAML-строка с запятыми). После проверки файл восстановлен до исходного вида (`mode: keywords`, ключа `keywords` нет).
3. **`hermes plugins config <name>`** в живом терминале — интерактивное меню из п. 4.1.

### 4.3 Чего **не** сделать

- **Нельзя** скрыть поле по значению другого поля — п. 2.
- **Нельзя** положить `secret` в `config.yaml`: `save_plugin_settings` бросает `ValueError` (`fields.py:142-143`), значение идёт только в `.env` через credential route (`cli.py:188-191`).
- **Нельзя** записать ключ, которого нет в `config_schema` через `save_plugin_settings` (`fields.py:139-141`). Обратное неверно: в `config.yaml` руками можно написать что угодно — Hermes при загрузке лишь предупредит, если тип не сходится (`plugins_manifest.py:230-234`).

---

## 5. ВЫВОД: варианты для поля «Свои слова» и какой лучший

Поле `keywords` сейчас объявлено как `type: str` без `choices`. Доказанный набор рычагов, которые реально работают в 0.23.5:

### Вариант 1 — оставить как есть (видимое строковое поле, пояснение в `description`)
**Доказано:** поле отрисуется как текстовый input всегда, рядом с `mode`; описание видно под подписью (`plugin-settings-form.tsx:387-389`). Работает без всяких хаков.
**Минус:** при `mode: auto` поле выглядит активным, хотя плагин его не читает. Лечится только текстом описания — Hermes сам погасить поле не может.
**Уже сделано в `plugin.yaml`:** подпись «Свои слова (работает в режиме keywords)» + описание, где прямо сказано, что в `auto` поле не используется.

### Вариант 2 — попробовать несуществующий `show_if`/`depends_on`
**Доказано: не работает.** Ключ будет молча проигнорирован (`fields.py:109-124` перечисляет поля явно; контракт `PluginSettingsField` их не содержит; в бандле 0 вхождений). Поле всё равно покажется. Добавление такого ключа — мусор в манифесте, при `manifest_version: 2` ещё и без предупреждения о неизвестном поле спеки (предупреждения есть только для неизвестных *полей манифеста* верхнего уровня, `plugins_manifest.py:192-198`).

### Вариант 3 — сделать `mode` и `keywords` одним полем (один `enum`)
**Доказано частично:** enum-поля поддерживаются (`_field_type`, `fields.py:84-86`; `EnumControl`). Но это смешивает два разных измерения (режим × произвольный список слов) и меняет формат хранения — потребует правок в коде плагина. Не рекомендую.

### Вариант 4 — спрятать `keywords` из формы и вести его только через `config.yaml` / `hermes config set`
**Доказано:** если удалить ключ `keywords` из `config_schema`, поле исчезнет из формы **и** из `hermes plugins config` — но плагин по-прежнему может читать `plugins.entries.prism-facet.settings.keywords`, если пользователь впишет его руками (плагин читает настройки через `ctx.get_config`, а не через схему).
**Минус:** пользователь теряет открываемость — путь к настройке не находится нигде в UI. Плохо для обычного пользователя.

### Вариант 5 — `secret: true` ради маскировки
**Доказано: не подходит.** `secret` уводит значение в `.env` (`fields.py:114-116`, `cli.py:188-191`), то есть меняет место хранения. «Свои слова» — не секрет; это сломает текущее чтение.

### Лучший вариант — **Вариант 1**

Доказательства, что это оптимум при данной сборке:
- Условного показа нет (п. 2, четыре независимых доказательства) → «идеального» решения просто не существует.
- Все 6 wire-типов поддерживаются (`fields.py:25-31`), `str` → текстовый input, самый подходящий для списка слов через запятую.
- `description` — единственный документированный канал объяснить поведение поля, и он гарантированно виден под подписью (`plugin-settings-form.tsx:112`, `:387-389`; docs `index.md:1140-1142`).
- `default: ""` + `required: false` → плашка **Required** не появится, пустое значение валидно (`fields.py:113`, `:122-124`).
- Значение читается плагином по штатному пути `plugins.entries.<id>.settings.keywords`, а пользователь всегда может вписать его вручную (`hermes config set`, п. 4.2).

### Что можно улучшить, не выходя за доказанное (только текст)
1. **Подпись и описание** — уже несут предупреждение о `keywords`-only. Это максимум, что даёт UI.
2. **Порядок полей** в форме = порядок ключей в `config_schema` YAML (Python dict сохраняет порядок вставки, `fields.py:103`; рендерер идёт по `fields` по порядку, `plugin-settings-form.tsx:371`). `mode` стоит первым — правильно: пользователь сначала видит переключатель, потом подпись «работает в режиме keywords».
3. **Если нужна настоящая условная логика** — единственный доказанный путь: реализовать её **в коде плагина** (поле остаётся видимым, но игнорируется при `mode: auto`). Сейчас это, судя по описанию в манифесте, так и задумано.
4. **Возможное будущее** — предположение: если Hermes когда-нибудь добавит `show_if`, это будет видно сначала в `PluginSettingField` (`gateway-contract.generated.ts:4693`) и в `FIELD_CONTROLS`/`fields.map` в `plugin-settings-form.tsx`. Проверять обновление — по этим двум файлам.

---

## Приложение: карта доказательств

| Утверждение | Файл:строка |
|---|---|
| Рендерер рисует все поля без фильтра | `apps/desktop/src/app/settings/plugin-settings-form.tsx:371` |
| «never a branch in the renderer» | `plugin-settings-form.tsx:239-240` |
| Таблица контролов, 6 типов | `plugin-settings-form.tsx:241-248` |
| Контракт `PluginSettingField`, 10 полей | `apps/shared/src/gateway-contract.generated.ts:4693-4704` |
| `_FIELD_TYPES` (манифест → wire) | `hermes_cli/plugins_settings/fields.py:25-31` |
| `secret: true` → secret | `fields.py:81` |
| `choices`/`enum` → enum | `fields.py:84-86`, `:119`, `:148` |
| `label`/`title`/`description`/`required` | `fields.py:111-113` |
| `default` | `fields.py:122-124` |
| `env` для secret | `fields.py:71-77`, `:116` |
| Типы, принимаемые при загрузке | `hermes_cli/plugins_manifest.py:44-51` |
| Валидация спек (только `required`, `type`) | `plugins_manifest.py:206-235` |
| Жёсткая проверка типа в validate | `hermes_cli/plugin_validate.py:150-159` |
| Развилка TTY/не-TTY, печать полей | `hermes_cli/plugins_settings/cli.py:293-295`, `:211-219` |
| Интерактивный curses-редактор | `cli.py:222-235`, `:179-182` |
| Секреты → `.env` | `cli.py:188-191` |
| docs: таблица типов и список ключей | `website/docs/developer-guide/plugins/index.md:1132-1142` |
| docs: запись `config_schema` | `index.md:740` |
| Сборка: 0 вхождений условных ключей | `apps/desktop/release/mac-arm64/Hermes.app/Contents/Resources/app.asar.unpacked/dist/assets/settings-BcTMdJ0i.js` |

*All paths above are relative to `"/Users/YumDaniil/.hermes/hermes-agent"` unless absolute.*
