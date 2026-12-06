import { signal } from '@preact/signals';

import { isoToDayIndex } from './dateIndex';

export interface StoryMilestone {
  iso: string;
  dayIndex: number;
  title: string;
  subtitle: string;
}

const RAW_MILESTONES: ReadonlyArray<{ iso: string; title: string; subtitle: string }> = [
  {
    iso: '1918-03-03',
    title: 'Брестский мир',
    subtitle: 'Линия разграничения прошла через белорусские земли (Брест-Литовск)',
  },
  {
    iso: '1919-01-01',
    title: 'Первое провозглашение ССРБ',
    subtitle: 'Декларированы границы в составе 5 губерний (Смоленск — Минск — Гродно)',
  },
  {
    iso: '1919-01-16',
    title: 'Первое усечение ССРБ',
    subtitle: 'Витебская, Могилёвская и Смоленская губернии переданы РСФСР',
  },
  {
    iso: '1919-02-27',
    title: 'Литовско-Белорусская ССР (Литбел)',
    subtitle: 'Объединение Литвы и ССРБ со столицей в Вильно (выделено синим)',
  },
  {
    iso: '1920-07-31',
    title: 'Второе провозглашение ССРБ',
    subtitle: 'Восстановление республики в пределах 6 уездов Минской губернии (~52,4 тыс. км²)',
  },
  {
    iso: '1921-03-18',
    title: 'Рижский мирный договор',
    subtitle: 'Раздел Беларуси: западные земли отошли Польше, граница прошла под Минском',
  },
  {
    iso: '1922-12-30',
    title: 'Образование СССР',
    subtitle: 'БССР вошла в число четырёх республик-основательниц Союза',
  },
  {
    iso: '1924-03-03',
    title: 'Первое укрупнение БССР',
    subtitle: 'Возвращены Витебск, Полоцк, Орша, Могилёв — площадь выросла до 110,6 тыс. км²',
  },
  {
    iso: '1926-12-06',
    title: 'Второе укрупнение БССР',
    subtitle: 'Возвращены Гомельский и Речицкий уезды — площадь выросла до 125,8 тыс. км²',
  },
  {
    iso: '1939-09-17',
    title: 'Освободительный поход в Западную Беларусь',
    subtitle: 'Начало похода Красной Армии в западные белорусские земли',
  },
  {
    iso: '1939-11-14',
    title: 'Воссоединение Западной Беларуси с БССР',
    subtitle: 'Гродно, Брест, Пинск, Барановичи и Белосток вошли в состав БССР (~225,7 тыс. км²)',
  },
];

export const STORY_MILESTONES: readonly StoryMilestone[] = RAW_MILESTONES.map((m) => ({
  ...m,
  dayIndex: isoToDayIndex(m.iso) ?? 0,
}));

export const isStoryPlaying = signal<boolean>(false);
export const storyStepIndex = signal<number>(0);

export function stopStory(): void {
  isStoryPlaying.value = false;
}
