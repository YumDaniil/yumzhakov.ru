// Три раздела под главной сеткой проектов:
// «Проекты Prism», «Проекты DLab Hub», «Проекты DaniilProjects».
// Карточки разделов открывают окно проекта: title, description, note, links.

const prism = 'https://prism.net.ru/projects/';
const prismCopy = 'projects/prism/projects/';

const prismProject = (slug, data) => ({
  title: data.title,
  mono: data.mono,
  badge: data.badge,
  site: 'prism.net.ru',
  description: data.desc,
  links: [
    {
      label: 'Оригинал на prism.net.ru',
      text: `prism.net.ru/projects/${slug}/`,
      url: `${prism}${slug}/`,
    },
    {
      label: 'Копия на yumzhakov.ru',
      text: `yumzhakov.ru/projects/prism/projects/${slug}/`,
      url: `${prismCopy}${slug}/`,
    },
  ],
});

const dlabApp = (data) => ({
  title: data.title,
  mono: data.mono,
  badge: 'macOS',
  site: `${data.file} · ${data.size}`,
  description: data.desc,
  note: 'Сайта у проекта не было — только приложение для macOS.',
  links: [
    {
      label: 'Скачать для macOS',
      text: `${data.file} · ${data.size}`,
      url: `projects/dlab/${data.file}`,
      download: true,
    },
  ],
});

const daniilProject = (slug, data) => ({
  title: data.title,
  mono: data.mono,
  badge: 'Инструмент',
  site: 'yumzhakov.ru/projects/daniilprojects',
  description: data.desc,
  links: [
    {
      label: 'Копия на yumzhakov.ru',
      text: `yumzhakov.ru/projects/daniilprojects/${slug}/`,
      url: `projects/daniilprojects/${slug}/`,
    },
  ],
});

export const groups = [
  {
    id: 'prism',
    title: 'Проекты Prism',
    hint: 'Оригинал — prism.net.ru, копия — на этом сайте.',
    items: [
      prismProject('prism-site-compare', {
        title: 'Prism Site Compare',
        mono: 'SC',
        badge: 'Инструмент',
        desc: 'Сравнивайте снимки экранов и веб-страницу — рядом, в наложении или переключаясь между ними.',
      }),
      prismProject('prism-photo-exif', {
        title: 'Prism Photo EXIF',
        mono: 'PE',
        badge: 'Инструмент',
        desc: 'Смотрите EXIF, GPS и служебные данные фотографии. Убирайте лишнее перед публикацией — оригинал остаётся нетронутым.',
      }),
      prismProject('prism-renew', {
        title: 'Prism Renew',
        mono: 'RN',
        badge: 'Трекер',
        desc: 'Локальный трекер подписок: автопродления, разовые оплаты, периоды оплаты и реальная сумма списаний.',
      }),
      prismProject('prism-tidy', {
        title: 'Prism Tidy',
        mono: 'TD',
        badge: 'Файлы',
        desc: 'Разложите завалы файлов по папкам. Prism Tidy предлагает план и ждёт подтверждения — ничего не удаляется автоматически.',
      }),
      prismProject('prism-preflight', {
        title: 'Prism Preflight',
        mono: 'PF',
        badge: 'Проверка',
        desc: 'Предсдачная проверка сайта до 20 страниц: битые ссылки, SSL, security-заголовки, мобильный скриншот, вес страниц. Отчёт с брендом агентства.',
      }),
      prismProject('prism-lanwatch', {
        title: 'Prism LanWatch',
        mono: 'LW',
        badge: 'Сеть',
        desc: 'Следите за устройствами в локальной сети. Prism LanWatch замечает новое подключение и сразу присылает системное уведомление — на macOS, на Windows или в браузере.',
      }),
      prismProject('prism-timeline', {
        title: 'Prism Timeline',
        mono: 'TL',
        badge: 'Время',
        desc: 'Приложение живёт в строке меню и в фоне записывает, сколько длился день с включённым экраном и какое приложение было открыто. День выглядит как карта по часам, неделя собирается в отдельный экран.',
      }),
      {
        title: 'Prism Facet',
        mono: 'FT',
        badge: 'Плагин',
        site: 'github.com/YumDaniil/prism-facet',
        description:
          'Плагин для Hermes Agent: подсказывает модели, когда ответ выиграет от таблицы, графика, плана или чек-листа.',
        note: 'Скачай плагин Prism Facet с GitHub-репозитория или из папки prism-facet в репозитории yumzhakov.ru. Это два одинаковых источника: если один не отвечает — используй второй; если при скачивании будут ошибки — сверься со вторым источником.',
        links: [
          {
            label: 'GitHub — репозиторий плагина',
            text: 'github.com/YumDaniil/prism-facet',
            url: 'https://github.com/YumDaniil/prism-facet',
          },
          {
            label: 'Копия на yumzhakov.ru',
            text: 'yumzhakov.ru/projects/prism/projects/prism-facet/',
            url: 'projects/prism/projects/prism-facet/',
          },
        ],
      },
      prismProject('prism-xnote', {
        title: 'Prism XNote',
        mono: 'XN',
        badge: 'Карты',
        desc: 'Интеллект-карты для macOS. Темы и подтемы создаются с клавиатуры, одна карта может иметь несколько листов, шесть цветовых гамм меняют линии и фон. Каждая карта — обычный файл .xnote на диске: темы, заметки и картинки внутри одного файла.',
      }),
    ],
  },
  {
    id: 'dlab',
    title: 'Проекты DLab Hub',
    hint: 'Сайтов у проектов не было — только приложения для macOS.',
    items: [
      dlabApp({
        title: 'Flow',
        mono: 'FL',
        desc: 'Простой и минималистичный задачник.',
        file: 'Flow.app.zip',
        size: '666 КБ',
      }),
      dlabApp({
        title: 'NAnalit',
        mono: 'NA',
        desc: 'Приложение с аналитикой вашего MacBook: показатели системы и графики.',
        file: 'NAnalit.app.zip',
        size: '3,1 МБ',
      }),
      dlabApp({
        title: 'EthernetSpeedTest',
        mono: 'ES',
        desc: 'Тест скорости интернета.',
        file: 'EthernetSpeedTest.app.zip',
        size: '1,7 МБ',
      }),
      dlabApp({
        title: 'TimeScreenGame',
        mono: 'TS',
        desc: 'Приложение, которое ограничивает время игр.',
        file: 'TimeScreenGame.app.zip',
        size: '1,2 МБ',
      }),
      dlabApp({
        title: 'Clean',
        mono: 'CL',
        desc: 'Ищет самые большие файлы в выбранной папке для очистки.',
        file: 'Clean.app.zip',
        size: '1,7 МБ',
      }),
    ],
  },
  {
    id: 'daniilprojects',
    title: 'Проекты DaniilProjects',
    hint: 'Копии проектов на этом сайте.',
    items: [
      daniilProject('meditationwithdreams', {
        title: 'Meditation With Dreams',
        mono: 'MW',
        desc: 'Платформа для медитации, сна и расслабления.',
      }),
      daniilProject('procalculator', {
        title: 'ProCalculator',
        mono: 'PC',
        desc: 'Профессиональные калькуляторы и инструменты.',
      }),
      daniilProject('financetraker', {
        title: 'FinanceTracker',
        mono: 'FT',
        desc: 'Контроль финансов и аналитика расходов.',
      }),
      daniilProject('generator-nepassword', {
        title: 'Generator NePassword',
        mono: 'GN',
        desc: 'Создание надёжных и безопасных паролей.',
      }),
      daniilProject('personaldiary', {
        title: 'PersonalDiary',
        mono: 'PD',
        desc: 'Личный дневник для записей и мыслей.',
      }),
      daniilProject('break', {
        title: 'Break',
        mono: 'BR',
        desc: 'Идеи для отдыха и восстановления энергии.',
      }),
      daniilProject('cryptotraker', {
        title: 'CryptoTracker',
        mono: 'CT',
        desc: 'Отслеживание криптовалют и портфеля.',
      }),
      daniilProject('currencytraker', {
        title: 'Currency Tracker',
        mono: 'CU',
        desc: 'Конвертер и отслеживание валют.',
      }),
      daniilProject('textmaster', {
        title: 'TextMaster',
        mono: 'TM',
        desc: 'Инструменты для работы с текстом.',
      }),
      daniilProject('clicktest', {
        title: 'ClickTest',
        mono: 'CL',
        desc: 'Тест скорости кликов и реакции.',
      }),
      daniilProject('compoundinterest', {
        title: 'Compound Interest',
        mono: 'CI',
        desc: 'Калькулятор сложных процентов.',
      }),
      daniilProject('daycount', {
        title: 'DayCount',
        mono: 'DC',
        desc: 'Подсчёт дней между датами.',
      }),
      daniilProject('palette', {
        title: 'Palette',
        mono: 'PL',
        desc: 'Генератор цветовых палитр.',
      }),
      daniilProject('nickforge', {
        title: 'NickForge',
        mono: 'NF',
        desc: 'Генератор никнеймов.',
      }),
      daniilProject('timeclock', {
        title: 'TimeClock',
        mono: 'TC',
        desc: 'Таймер и отслеживание времени.',
      }),
    ],
  },
];
