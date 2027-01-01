// Карточки на главной странице.
// live — карточка с ссылками (links), soon — заглушка «Скоро здесь появится проект».
// Ссылки внутри сайта — относительные, чтобы открываться и по http://yumzhakov.ru, и локально.
export const projects = [
  {
    id: 'netsitecreate',
    status: 'live',
    kind: 'project',
    monogram: 'NS',
    badge: 'Компания',
    title: 'NetSiteCreate',
    site: 'netsitecreate.ru · kwork',
    description:
      '«Компания» по разработке сайтов на заказ на kwork. Начал работу 12 ноября; домен netsitecreate.ru был куплен 21 ноября или декабря (точно не помню). Сайты создавались с помощью Perplexity. (на момент составления записи этого проекта, через год, 01.01.2027, немного смеюсь над этим)',
    links: [],
  },
  {
    id: 'daniilprojects',
    status: 'live',
    kind: 'lab',
    monogram: 'DP',
    badge: 'Лаборатория',
    title: 'Лаборатория разработки бесплатных проектов «DaniilProjects»',
    site: 'yumzhakov.ru/projects/daniilprojects',
    description:
      'Лаборатория разработки бесплатных проектов. Бесплатные веб-инструменты: генератор паролей, финансовые трекеры, калькуляторы, работа с текстом и другие.',
    links: [
      {
        label: 'Сайт',
        text: 'yumzhakov.ru/projects/daniilprojects',
        url: 'projects/daniilprojects/',
      },
    ],
  },
  {
    id: 'dlab',
    status: 'live',
    kind: 'lab',
    monogram: 'DL',
    badge: 'Лаборатория',
    title: 'Лаборатория разработки «DLab»',
    site: 'yumzhakov.ru/projects/dlab',
    description:
      'Лаборатория разработки macOS проектов. Приложения для macOS: Flow, NAnalit, EthernetSpeedTest, TimeScreenGame и Clean.',
    links: [
      {
        label: 'Сайт',
        text: 'yumzhakov.ru/projects/dlab',
        url: 'projects/dlab/',
      },
    ],
  },
  {
    id: 'prism',
    status: 'live',
    kind: 'ecosystem',
    monogram: 'PR',
    badge: 'Экосистема',
    title: 'Экосистема «Prism»',
    site: 'prism.net.ru',
    description:
      'Экосистема проектов Prism: приложения, инструменты и плагин для Hermes Agent.',
    links: [
      {
        label: 'Сайт',
        text: 'prism.net.ru',
        url: 'https://prism.net.ru',
      },
      {
        label: 'Копия на yumzhakov.ru',
        text: 'yumzhakov.ru/projects/prism',
        url: 'projects/prism/',
      },
    ],
  },
  {
    id: 'prism-agent',
    status: 'live',
    kind: 'project',
    monogram: 'PA',
    badge: 'Программа',
    title: 'Prism Agent',
    site: 'prism-agent.ru · prismagent.ru',
    description:
      'ИИ-агент для macOS: пять режимов, работа с файлами и документами, подтверждения перед действиями. Сайты проекта — prism-agent.ru и prismagent.ru; установка и описание в GitHub-репозитории.',
    links: [
      {
        label: 'Сайт',
        text: 'prism-agent.ru',
        url: 'https://prism-agent.ru',
      },
      {
        label: 'Сайт',
        text: 'prismagent.ru',
        url: 'https://prismagent.ru',
      },
      {
        label: 'GitHub',
        text: 'github.com/YumDaniil/prism-agent',
        url: 'https://github.com/YumDaniil/prism-agent',
      },
    ],
  },
  {
    id: 'blackusa',
    status: 'live',
    kind: 'project',
    monogram: 'BU',
    badge: 'Игра',
    title: 'BlackUSA',
    site: 'yumzhakov.ru/projects/blackusa',
    description: 'Прототип игры, основанный на игре BlackRussia.',
    links: [
      {
        label: 'Сайт',
        text: 'yumzhakov.ru/projects/blackusa',
        url: 'projects/blackusa/',
      },
    ],
  },
  {
    id: 'byok-dock',
    status: 'live',
    kind: 'project',
    monogram: 'BD',
    badge: 'Сервис',
    title: 'BYOK Dock',
    site: 'byokdock.ru',
    description:
      'Сервис для управления API-ключами и использования BYOK-функций: локальный шлюз с ключами разных провайдеров и OpenAI-совместимым API. Сайт — byokdock.ru.',
    links: [
      {
        label: 'Сайт',
        text: 'byokdock.ru',
        url: 'https://byokdock.ru',
      },
      {
        label: 'GitHub',
        text: 'github.com/YumDaniil/byok-dock',
        url: 'https://github.com/YumDaniil/byok-dock',
      },
    ],
  },
  {
    id: 'alpha-ai',
    status: 'live',
    kind: 'project',
    monogram: 'AL',
    badge: 'Модель',
    title: 'Проект Альфа ИИ v1.1',
    site: 'Яндекс Диск · скачивание скоро',
    description:
      'LoRA-дообучение модели Qwen 3.6 35B A3B: модель «сменила» имя на «Альфа» и убрала цензуру. Скачивание модели пока не предусмотрено — она есть только на Яндекс Диске; загрузка появится позже.',
    links: [],
  },
  {
    id: 'mindsheet',
    status: 'live',
    kind: 'project',
    monogram: 'MS',
    badge: 'Приложение',
    title: 'MindSheet',
    site: 'mindsheet.ru · mind-sheet.ru',
    description:
      'Приложение для создания карт мыслей (mind map) для macOS, Windows и Linux, а также веб-версия. Карты хранятся локально; ИИ работает по ключу пользователя. Сайты — mindsheet.ru и mind-sheet.ru; сборки и исходники — на GitHub.',
    links: [
      {
        label: 'Сайт',
        text: 'mindsheet.ru',
        url: 'https://mindsheet.ru',
      },
      {
        label: 'Сайт',
        text: 'mind-sheet.ru',
        url: 'https://mind-sheet.ru',
      },
      {
        label: 'GitHub',
        text: 'github.com/YumDaniil/mindsheet',
        url: 'https://github.com/YumDaniil/mindsheet',
      },
    ],
  },
  {
    id: 'host',
    status: 'live',
    kind: 'project',
    monogram: 'HY',
    badge: 'Сервис',
    title: 'Host Yumzhakov',
    site: 'host.yumzhakov.ru',
    description: 'Бесплатный хостинг для сайтов.',
    links: [
      {
        label: 'Сайт',
        text: 'host.yumzhakov.ru',
        url: 'https://host.yumzhakov.ru',
      },
    ],
  },
  {
    id: 'prism-studio',
    status: 'live',
    kind: 'studio',
    monogram: 'PS',
    badge: 'Студия',
    title: 'Студия разработки «Prism Studio»',
    site: 'prismstudio.ru',
    description:
      'Студия разработки Prism Studio — от её лица выходят MindSheet, Prism Agent и BYOK Dock.',
    links: [
      {
        label: 'Сайт',
        text: 'prismstudio.ru',
        url: 'https://prismstudio.ru',
      },
    ],
  },
  {
    id: 'adeli-ui',
    status: 'live',
    kind: 'project',
    monogram: 'AU',
    badge: 'Плагин',
    title: 'Adeli UI',
    site: 'Hermes Agent · Prism Agent',
    description:
      'Adeli UI — плагин для Hermes Agent (встроен и в Prism Agent), который позволяет модели «рисовать» прямо в ответе. Модель пишет разметку DIL, а приложение показывает её как интерактивный блок: таблицу, график, чек-лист, форму, калькулятор или мини-игру. Более 250 готовых компонентов.',
    links: [],
  },
];
