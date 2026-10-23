// Задание дня: одно на всех, меняется в полночь по Минску. Проверяется теми же правилами, что и практика уроков.
// Файл используется и сервером (утреннее сообщение бота), поэтому импортирует только типы.

import type { PracticeCheck, PracticeGo } from './types';

export interface DailyTask {
  id: string;
  title: string;
  text: string;
  go: PracticeGo;
  check: PracticeCheck;
}

export const DAILY_XP = 50;

export const DAILY: DailyTask[] = [
  { id: 'calc', title: 'Посчитай объём', text: 'Реши 3 задачи в тренажёре «Калькулятор позиции».', go: { to: 'calculator' }, check: { kind: 'calculator', solved: 3 } },
  { id: 'level', title: 'Найди уровни', text: 'Точно отметь 2 уровня в тренажёре «Найди уровень».', go: { to: 'findlevel' }, check: { kind: 'trainer-level', solved: 2 } },
  { id: 'next', title: 'Что было дальше?', text: 'Прими 3 решения на истории в тренажёре «Что было дальше?».', go: { to: 'whatnext' }, check: { kind: 'trainer-next', trades: 3 } },
  { id: 'mood', title: 'Прочитай настрой', text: 'Открой любую монету, посмотри сводку и нажми «?» рядом с настроем.', go: { to: 'asset', market: 'spot', symbol: 'ETHUSDT' }, check: { kind: 'hint', id: 'mood' } },
  { id: 'money', title: 'Прочитай деньги', text: 'Прими 3 решения в тренажёре «Прочитай деньги».', go: { to: 'readmoney' }, check: { kind: 'trainer-money', decisions: 3 } },
  { id: 'plan', title: 'Сделка с планом', text: 'Открой демо-сделку и перед входом запиши план: почему входишь и где стоп.', go: { to: 'markets' }, check: { kind: 'journal-note' } },
  { id: 'crash', title: 'Урок истории', text: 'Изучи до конца один разбор обвала.', go: { to: 'crashes' }, check: { kind: 'crash-review', n: 1 } },
  { id: 'trend', title: 'Найди тренд', text: 'Включи EMA 200 на графике и посмотри: цена выше или ниже линии?', go: { to: 'asset', market: 'spot', symbol: 'BTCUSDT' }, check: { kind: 'tool-on', ids: ['ema200'] } },
  { id: 'size', title: 'Маленькая позиция', text: 'Купи на споте любую монету на сумму не больше 10% демо-счёта.', go: { to: 'markets' }, check: { kind: 'max-position-pct', pct: 10 } },
  { id: 'rsi', title: 'Спидометр рынка', text: 'Включи RSI над графиком любой монеты и посмотри: он выше 50 или ниже?', go: { to: 'asset', market: 'spot', symbol: 'SOLUSDT' }, check: { kind: 'tool-on', ids: ['rsi'] } },
];

const MINSK_MS = 3 * 3600e3; // Минск — UTC+3 круглый год

export const dailyDay = (t = Date.now()) => Math.floor((t + MINSK_MS) / 86400e3);
export const dayStart = (day: number) => day * 86400e3 - MINSK_MS;
export const dailyTask = (day = dailyDay()) => DAILY[day % DAILY.length];
