// Достижения: значки за учёбу, дисциплину и практику. Засчитываются сами — проверка по состоянию приложения.
import type { HistoryItem } from '../demo/model';
import { gradeTrade } from '../review/grade';
import { COURSE, requiredLessons } from './content';
import type { StampedEvent } from './track';

export interface BadgeCtx {
  lessons: Record<string, { score: number }>;
  exams: Record<string, { passed: boolean }>;
  streak: number;
  crashes: number;
  dailyCount: number;
  events: StampedEvent[];
  history: HistoryItem[];
  partner: boolean;
  invitedLearning: number;
  duelWins: number;
  champCount: number;
  ready: boolean;
}

export interface Badge {
  id: string;
  icon: string;
  title: string;
  how: string; // как получить
  check(c: BadgeCtx): boolean;
}

const closes = (h: HistoryItem[]) => h.filter((x) => ['close', 'tp', 'sl', 'liq'].includes(x.kind) && x.entry !== undefined);
const passedExams = (c: BadgeCtx) => COURSE.filter((m) => !m.bonus && c.exams[m.id]?.passed).length;

export const BADGES: Badge[] = [
  { id: 'first-trade', icon: '🐣', title: 'Первая сделка', how: 'Соверши любую сделку на демо-счёте', check: (c) => c.history.length > 0 },
  { id: 'first-stop', icon: '🛡', title: 'Со стопом', how: 'Закрой фьючерсную сделку, у которой стоял стоп-лосс', check: (c) => closes(c.history).some((h) => h.sl !== undefined) },
  { id: 'grade-a', icon: '🅰️', title: 'Чистая работа', how: 'Получи оценку A в разборе сделки', check: (c) => closes(c.history).some((h) => gradeTrade(h, undefined).grade === 'A') },
  {
    id: 'a-streak',
    icon: '🎖',
    title: 'Отличник',
    how: 'Пять оценок A в разборе подряд',
    check: (c) => {
      const last = closes(c.history).slice(0, 5); // история — от новых к старым
      return last.length === 5 && last.every((h) => gradeTrade(h, undefined).grade === 'A');
    },
  },
  { id: 'lesson-1', icon: '📘', title: 'Первый урок', how: 'Пройди первый урок', check: (c) => Object.keys(c.lessons).length >= 1 },
  { id: 'lesson-10', icon: '📚', title: 'Десять уроков', how: 'Пройди 10 уроков', check: (c) => Object.keys(c.lessons).length >= 10 },
  { id: 'perfect', icon: '💯', title: 'Без ошибок', how: 'Пройди тест урока на 100%', check: (c) => Object.values(c.lessons).some((l) => l.score === 100) },
  { id: 'risk', icon: '🧯', title: 'Знаю риск', how: 'Сдай экзамен главы «Риск»', check: (c) => !!c.exams.m3?.passed },
  { id: 'chapters-3', icon: '🏅', title: 'Три главы', how: 'Сдай экзамены трёх глав', check: (c) => passedExams(c) >= 3 },
  {
    id: 'graduate',
    icon: '🎓',
    title: 'Выпускник',
    how: 'Пройди все обязательные уроки и сдай все экзамены',
    check: (c) => COURSE.filter((m) => !m.bonus).every((m) => c.exams[m.id]?.passed && requiredLessons(m).every((l) => c.lessons[l.id])),
  },
  { id: 'streak-7', icon: '🔥', title: 'Неделя подряд', how: 'Занимайся 7 дней подряд', check: (c) => c.streak >= 7 },
  { id: 'streak-30', icon: '🌋', title: 'Месяц подряд', how: 'Занимайся 30 дней подряд', check: (c) => c.streak >= 30 },
  { id: 'daily-5', icon: '🎯', title: 'Пять заданий', how: 'Выполни 5 заданий дня', check: (c) => c.dailyCount >= 5 },
  { id: 'mistakes', icon: '🔁', title: 'Работа над ошибками', how: 'Пройди тренировку ошибок', check: (c) => c.events.some((e) => e.k === 'review') },
  { id: 'crashes-3', icon: '📉', title: 'Историк', how: 'Изучи три разбора обвалов', check: (c) => c.crashes >= 3 },
  { id: 'replay-plus', icon: '⏪', title: 'Машина времени', how: 'Заверши реплей рынка в плюс', check: (c) => c.events.some((e) => e.k === 'replay' && (e.ret ?? 0) > 0) },
  { id: 'duel-win', icon: '⚔️', title: 'Победа в дуэли', how: 'Выиграй дуэль в «Что было дальше?»', check: (c) => c.duelWins > 0 },
  { id: 'ready', icon: '🚀', title: 'Готов к реалу', how: 'Выполни все пункты чек-листа «Путь к реальному счёту»', check: (c) => c.ready },
  { id: 'champion', icon: '🏆', title: 'Чемпион недели', how: 'Займи место в тройке турнира недели', check: (c) => c.champCount > 0 },
  { id: 'friend', icon: '🤝', title: 'Привёл друга', how: 'Друг пришёл по твоей ссылке и прошёл первый урок', check: (c) => c.invitedLearning > 0 },
  { id: 'partner', icon: '⭐', title: 'Партнёр BON4IK', how: 'Подтверди UID Bybit, зарегистрированный по ссылке', check: (c) => c.partner },
];

export const badgeById = (id: string) => BADGES.find((b) => b.id === id);

export function earnedNow(c: BadgeCtx, have: Record<string, number>) {
  return BADGES.filter((b) => !have[b.id] && b.check(c)).map((b) => b.id);
}

