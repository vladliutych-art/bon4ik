import type { Lesson, Module } from '../types';
import { m1 } from './m1';
import { m2 } from './m2';
import { m3 } from './m3';
import { m4 } from './m4';
import { m5 } from './m5';
import { m6 } from './m6';
import { m7 } from './m7';
import { m8 } from './m8';

export const COURSE: Module[] = [m1, m2, m3, m4, m5, m6, m7, m8];

// Модули, которые ещё пишутся: показываем в программе курса с пометкой «готовится».
export const UPCOMING: { n: number; title: string; lessons: number; bonus?: boolean }[] = [
  { n: 5, title: 'Технический анализ', lessons: 6, bonus: true },
  { n: 6, title: 'Новости и фундамент', lessons: 4, bonus: true },
  { n: 7, title: 'Психология трейдинга', lessons: 4 },
  { n: 8, title: 'Акции и сектор AI', lessons: 3, bonus: true },
];

export const ALL_LESSONS: Lesson[] = COURSE.flatMap((m) => m.lessons);

export function findLesson(id: string) {
  for (const m of COURSE) {
    const i = m.lessons.findIndex((l) => l.id === id);
    if (i >= 0) return { module: m, lesson: m.lessons[i], index: i };
  }
  return null;
}

export function findModule(id: string) {
  return COURSE.find((m) => m.id === id) || null;
}

// Карточка по id — для «пути к ошибкам».
export function findCard(cardId: string) {
  for (const m of COURSE)
    for (const l of m.lessons) {
      const i = l.cards.findIndex((c) => c.id === cardId);
      if (i >= 0) return { module: m, lesson: l, card: l.cards[i], index: i };
    }
  return null;
}
