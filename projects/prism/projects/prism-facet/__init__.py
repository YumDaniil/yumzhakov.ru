"""Prism Facet: напоминание модели о визуальных блоках, без своих инструментов.

Hermes импортирует эту папку как пакет и вызывает register(ctx). Здесь — только регистрация хука
pre_llm_call; вся логика лежит в hooks/facet_hook.py, настройки читаются из plugin.yaml (config_schema).

Важно: ленивые импорты. Этот модуль грузится один раз при старте Hermes, поэтому на уровне модуля
ничего из hermes не тянем — только stdlib и свою папку.
"""

# Имя плагина: пишется в лог и ни на что больше не влияет.
NAME = "prism-facet"


def register(ctx):
    """Подключить хук pre_llm_call к живому контексту плагина Hermes.

    ctx — PluginContext: register_hook(name, callback), get_config(key, default), has_plugin(id).
    Ничего не пишем в файлы и не трогаем чужие плагины (hermes-genui только проверяем на наличие).
    """
    from .hooks.facet_hook import make_facet_hook

    # get_config читает plugins.entries.prism-facet.settings.<key>; по умолчанию — значение из plugin.yaml.
    # Читаем через замыкание на ctx, а не один раз при регистрации: смена режима применяется
    # со следующего сообщения, без перезапуска Hermes.
    get_config = getattr(ctx, "get_config", None)

    # has_plugin отвечает, загружен ли и включён ли другой плагин в этом профиле. Без него
    # напоминание пишется так, чтобы не спорить с hermes-genui (см. hooks/facet_hook.py).
    has_plugin = getattr(ctx, "has_plugin", None)

    def config_reader(key, default):
        """Прочитать настройку плагина; вне Hermes (проба, тест) — значение по умолчанию."""
        if callable(get_config):
            try:
                value = get_config(key, default)
            except Exception:  # health: плагин не должен валить ход из-за конфига
                return default
            return default if value is None else value
        return default

    def plugin_present(plugin_id):
        """True, если указанный плагин загружен и включён; неизвестно — False."""
        if callable(has_plugin):
            try:
                return bool(has_plugin(plugin_id))
            except Exception:  # health: отсутствие ответа трактуем как «не знаю»
                return False
        return False

    ctx.register_hook(
        "pre_llm_call",
        make_facet_hook(get_config=config_reader, is_plugin_loaded=plugin_present),
    )
