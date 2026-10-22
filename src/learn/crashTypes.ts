// Формат разборов обвалов. Контент — src/learn/content/crashes.ts.

import type { Card, Question } from './types';

export interface CrashEpisode {
  id: string; // 'crash-2022-ftx'
  title: string; // «Крах FTX»
  dateLabel: string; // «8–9 ноября 2022»
  symbol: 'BTCUSDT' | 'ETHUSDT' | 'SOLUSDT'; // бессрочный фьючерс Bybit (category=linear)
  interval: '60' | '240' | 'D'; // таймфрейм свечей на графике
  from: string; // начало окна графика, ISO UTC, например '2022-11-01T00:00:00Z'
  to: string; // конец окна графика, ISO UTC (не больше ~200 свечей выбранного таймфрейма)
  summary: string; // 1–2 предложения: что случилось
  marks: { at: string; text: string }[]; // 2–4 ключевых момента (ISO UTC) — отметки на графике
  cards: Card[]; // 4–6 карточек разбора: контекст, что было видно заранее, сам обвал, где стоял бы стоп, уроки
  quiz: Question[]; // 2–3 вопроса на вывод (cardId — карточки этого разбора)
}
