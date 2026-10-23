import type { Lesson, Module } from '../types';
// Тексты курса (~0,5 МБ) грузятся отдельным файлом, пока идёт заставка: первый экран открывается быстрее.
// До загрузки COURSE пуст; LearnProvider считается готовым только после loadCourse().
export const COURSE: Module[] = [];
export const ALL_LESSONS: Lesson[] = [];

let loading: Promise<void> | null = null;
export function loadCourse() {
  if (!loading)
    loading = import('./course').then((c) => {
      COURSE.push(...c.COURSE);
      ALL_LESSONS.push(...c.COURSE.flatMap((m) => m.lessons));
    });
  return loading;
}

// Модули, которые ещё пишутся: показываем в программе курса с пометкой «готовится».
export const UPCOMING: { n: number; title: string; lessons: number; bonus?: boolean }[] = [];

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
