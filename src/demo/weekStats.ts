// Сводка демо-сделок за текущую неделю для воскресных итогов от бота.
// История сделок живёт только в Telegram у пользователя, поэтому считаем здесь и отправляем на сервер готовые цифры.
import { dailyDay, dayStart } from '../learn/daily';
import { gradeTrade, reviewable } from '../review/grade';
import type { HistoryItem } from './model';

export const weekOf = (t = Date.now()) => Math.floor((dailyDay(t) + 3) / 7);
const weekStart = (week: number) => dayStart(week * 7 - 3);

const CLOSED: HistoryItem['kind'][] = ['close', 'tp', 'sl', 'liq', 'sell'];

export interface WeekStats {
  week: number;
  trades: number;
  wins: number;
  pnl: number;
  best: number;
  worst: number;
  avgR: number | null;
  grades: Record<string, number>;
  tip: string | null;
}

export function weekStats(history: HistoryItem[], now = Date.now()): WeekStats {
  const week = weekOf(now);
  const from = weekStart(week);
  const done = history.filter((h) => h.t >= from && CLOSED.includes(h.kind) && h.pnl !== undefined);
  const pnls = done.map((h) => h.pnl ?? 0); // pnl в истории уже за вычетом комиссии, как в журнале
  // R считаем только там, где был стоп: риск = расстояние до стопа × объём.
  const rs = done.filter((h) => h.sl !== undefined && h.entry !== undefined && h.entry !== h.sl).map((h) => (h.pnl ?? 0) / (Math.abs(h.entry! - h.sl!) * h.qty));
  const grades: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
  const tips = new Map<string, number>();
  for (const h of done.filter(reviewable)) {
    const g = gradeTrade(h, undefined);
    grades[g.grade]++;
    if (g.grade !== 'A') tips.set(g.tip, (tips.get(g.tip) ?? 0) + 1);
  }
  const tip = [...tips].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    week,
    trades: done.length,
    wins: pnls.filter((p) => p > 0).length,
    pnl: r2(pnls.reduce((s, p) => s + p, 0)),
    best: r2(pnls.length ? Math.max(...pnls) : 0),
    worst: r2(pnls.length ? Math.min(...pnls) : 0),
    avgR: rs.length ? r2(rs.reduce((s, v) => s + v, 0) / rs.length) : null,
    grades,
    tip,
  };
}
