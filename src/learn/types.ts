// Формат курса «Академия BON4IK». Контент модулей лежит в src/learn/content/*.ts.

import type { Market } from '../bybit/hooks';

// Готовые схемы, которые рисует приложение (см. components/LearnDiagram.tsx).
export type DiagramName =
  | 'candle' // устройство свечи OHLC: бычья и медвежья
  | 'orderbook' // стакан: продавцы сверху, покупатели снизу, спред посередине
  | 'order-types' // рыночный ордер исполняется сразу, лимитный ждёт свою цену
  | 'avg-price' // две покупки по разной цене и средняя цена между ними
  | 'dca' // регулярные покупки на падающем и растущем рынке
  | 'risk-reward' // вход, стоп ниже, тейк выше: риск 1 к прибыли 2–3
  | 'drawdown' // кривая счёта с просадкой и сколько нужно, чтобы отыграться
  | 'position-size'; // счёт → риск в % → расстояние до стопа → объём позиции

export type CardBlock =
  | { kind: 'text'; text: string } // обычный абзац
  | { kind: 'terms'; items: { term: string; def: string }[] } // определения терминов
  | { kind: 'formula'; text: string; note?: string } // формула моноширинным шрифтом + пояснение
  | { kind: 'example'; title?: string; text: string } // пример с цифрами
  | { kind: 'tip'; text: string } // подсказка Бончика (коротко, по-дружески)
  | { kind: 'warn'; text: string } // важное предупреждение о риске
  | { kind: 'diagram'; name: DiagramName; caption?: string };

export interface Card {
  id: string; // уникален во всём курсе, например 'm1-l2-c3'
  title: string;
  blocks: CardBlock[];
}

export interface Question {
  id: string; // уникален во всём курсе, например 'm1-l2-q1' или 'm1-ex-07'
  text: string;
  options: string[]; // 3–4 варианта
  correct: number; // индекс правильного варианта (0-based)
  explain: string; // рекомендация после ошибки: почему верно именно так и что повторить
  cardId: string; // карточка урока, к которой ведёт «путь к ошибкам»
}

// Куда ведёт кнопка «Выполнить» в практическом задании.
export type PracticeGo =
  | { to: 'markets'; market?: Market }
  | { to: 'asset'; market: Market; symbol: string }
  | { to: 'calculator' }
  | { to: 'journal' }
  | { to: 'whatnext' } // тренажёр «Что было дальше?»
  | { to: 'findlevel' } // тренажёр «Найди уровень»
  | { to: 'crashes' } // разборы обвалов
  | { to: 'readmoney' }; // тренажёр «Прочитай деньги» (ОИ, фандинг, лонги/шорты)

// Что приложение проверяет автоматически (только действия ПОСЛЕ начала задания).
export type PracticeCheck =
  | { kind: 'open-asset'; market?: Market } // открыть экран любой монеты (или рынка)
  | { kind: 'change-timeframe' } // переключить таймфрейм графика
  | { kind: 'open-orderbook' } // открыть вкладку «Стакан» или «Сделки» на экране монеты
  | { kind: 'add-favorite' } // добавить монету в избранное
  | { kind: 'spot-buy'; type?: 'market' | 'limit'; minUsdt?: number; maxUsdt?: number } // покупка на споте
  | { kind: 'limit-below-market' } // лимитка на покупку ниже текущей цены
  | { kind: 'spot-sell' } // продажа монет (полностью или частично)
  | { kind: 'repeat-buy' } // две покупки одной и той же монеты
  | { kind: 'max-position-pct'; pct: number } // покупка на сумму не больше pct% стоимости счёта
  | { kind: 'fut-open'; side?: 'long' | 'short'; maxLev?: number; needSl?: boolean; needTp?: boolean; maxRiskPct?: number; minRR?: number }
  | { kind: 'calculator'; solved: number } // решить N задач в тренажёре «Калькулятор позиции»
  | { kind: 'journal-note' } // записать причину входа к сделке в журнале
  | { kind: 'trainer-level'; solved: number } // точно найти N уровней в «Найди уровень»
  | { kind: 'trainer-next'; trades: number } // принять N решений (лонг/шорт) в «Что было дальше?»
  | { kind: 'crash-review'; n: number } // изучить N разборов обвалов до конца
  | { kind: 'trainer-money'; decisions: number } // принять N решений в «Прочитай деньги» (пропуск тоже решение)
  | { kind: 'tool-on'; ids: string[] } // включить на графике все эти инструменты (ema20, ema50, ema200, bb, rsi, levels)
  | { kind: 'hint'; id: string } // открыть подсказку «?» к инструменту
  | { kind: 'scanner' }; // открыть сканер рынка

export interface Practice {
  text: string; // формулировка задания
  go: PracticeGo;
  check: PracticeCheck;
}

export interface Lesson {
  id: string; // 'm1-l1'
  title: string;
  minutes: number;
  summary: string; // одно предложение: чему научится
  cards: Card[]; // 4–8 карточек
  quiz: Question[]; // 3–4 контрольных вопроса
  practice?: Practice;
  bonus?: boolean; // бонусный урок (после подтверждения рефки); не нужен для экзамена главы
}

export interface Module {
  id: string; // 'm1'
  n: number;
  title: string;
  summary: string;
  bonus?: boolean; // бонусный модуль (после подтверждения рефки)
  unlocks?: 'futures'; // что открывает сдача экзамена
  lessons: Lesson[];
  exam: { take: number; bank: Question[] }; // из банка случайно берётся take вопросов
}
