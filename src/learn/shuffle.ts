import type { Question } from './types';

function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Перемешивает варианты ответа и пересчитывает индекс правильного — у каждой попытки свой порядок.
export function shuffleOptions(q: Question): Question {
  const order = shuffled(q.options.map((_, i) => i));
  return { ...q, options: order.map((i) => q.options[i]), correct: order.indexOf(q.correct) };
}

// Случайные n вопросов из банка экзамена.
export function pickExam(bank: Question[], n: number): Question[] {
  return shuffled(bank).slice(0, n).map(shuffleOptions);
}
