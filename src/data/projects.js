// Карточки проектов.
// Пока сайтов два — остальные шесть слотов оформлены заглушками.
// Когда появится новый проект: поменяйте у слота status на 'live',
// впишите title, site и url (у остальных слотов ничего менять не нужно).
export const projects = [
  {
    id: 'daniilprojects',
    status: 'live',
    monogram: 'DP',
    badge: 'Сайт',
    title: 'Лаборатория разработки бесплатных проектов «DaniilProjects»',
    site: 'yumzhakov.ru/projects/daniilprojects',
    url: 'https://yumzhakov.ru/projects/daniilprojects',
  },
  {
    id: 'dlab',
    status: 'live',
    monogram: 'DL',
    badge: 'Сайт',
    title: 'Лаборатория разработки «DLab»',
    site: 'yumzhakov.ru/projects/dlab',
    url: 'https://yumzhakov.ru/projects/dlab',
  },
  ...Array.from({ length: 6 }, (_, index) => ({
    id: `slot-${index + 3}`,
    status: 'soon',
    monogram: '+',
    badge: 'Скоро',
    title: 'Скоро здесь появится проект',
    site: null,
    url: null,
  })),
];
