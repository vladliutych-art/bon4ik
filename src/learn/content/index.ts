import type { Lesson, Module } from '../types';
import { m1 } from './m1';
import { m2 } from './m2';
import { m3 } from './m3';
import { m4 } from './m4';
import { m5 } from './m5';
import { m6 } from './m6';
import { m7 } from './m7';
import { m8 } from './m8';
import { m9 } from './m9';

// Порядок пути: от простого к сложному — фьючерсы ближе к концу, после риска, психологии и анализа.
export const COURSE: Module[] = [m1, m2, m3, m9, m7, m5, m6, m4, m8];

// Модули, которые ещё пишутся: показываем в программе курса с пометкой «готовится».
export const UPCOMING: { n: number; title: string; lessons: number; bonus?: boolean }[] = [];

export const ALL_LESSONS: Lesson[] = COURSE.flatMap((m) => m.lessons);

// Уроки, нужные для экзамена главы: бонусные уроки — по желанию и только партнёрам.
export const requiredLessons = (m: Module) => m.lessons.filter((l) => !l.bonus);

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

// Вопрос по id — из контрольных уроков или банков экзаменов (для тренировки ошибок).
export function findQuestion(id: string) {
  for (const m of COURSE) {
    for (const l of m.lessons) {
      const q = l.quiz.find((x) => x.id === id);
      if (q) return q;
    }
    const q = m.exam.bank.find((x) => x.id === id);
    if (q) return q;
  }
  return null;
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
