// Постоянный счёт демо-сделок для чек-листа «Готов к реалу». История хранит лишь последние записи,
// поэтому итоги копятся здесь и живут вместе со счётом (сбрасываются вместе с ним).
import { gradeTrade, reviewable } from '../review/grade';
import type { Account, HistoryItem } from './model';

export interface Tally {
  closed: number; // закрытые сделки: закрытия фьючерсов и продажи на споте
  fut: number; // из них фьючерсы
  stops: number; // фьючерсы, у которых стоял стоп-лосс
  gradePts: number; // сумма оценок разборов: A=4 … D=1
  graded: number;
  recent: string; // последние 20 закрытий: L — ликвидация, . — остальное (свежие слева)
}

const PTS = { A: 4, B: 3, C: 2, D: 1 };
const CLOSES: HistoryItem['kind'][] = ['close', 'tp', 'sl', 'liq'];

export const emptyTally = (): Tally => ({ closed: 0, fut: 0, stops: 0, gradePts: 0, graded: 0, recent: '' });

// Добавляет закрытия (от старых к новым) к итогам.
export function addToTally(t: Tally, items: HistoryItem[]): Tally {
  const out = { ...t };
  for (const h of items) {
    const fut = CLOSES.includes(h.kind);
    if (!fut && !(h.kind === 'sell' && h.pnl !== undefined)) continue;
    out.closed++;
    if (fut) {
      out.fut++;
      if (h.sl !== undefined) out.stops++;
    }
    if (reviewable(h)) {
      out.gradePts += PTS[gradeTrade(h, undefined).grade];
      out.graded++;
    }
    out.recent = ((h.kind === 'liq' ? 'L' : '.') + out.recent).slice(0, 20);
  }
  return out;
}

// Добавляет к итогам записи истории, которых не было в прошлом состоянии счёта.
// Сброс счёта приходит с пустыми итогами и пустой историей, поэтому начинается с нуля.
export function withTally(prev: Account | null, next: Account): Account {
  if (!prev) return next.tally ? next : { ...next, tally: addToTally(emptyTally(), [...next.history].reverse()) };
  const base = next.tally ?? prev.tally ?? emptyTally();
  if (next.history === prev.history) return next.tally === base ? next : { ...next, tally: base };
  const seen = new Set(prev.history.map((h) => h.id));
  const fresh = next.history.filter((h) => !seen.has(h.id)).reverse();
  return { ...next, tally: addToTally(base, fresh) };
}
