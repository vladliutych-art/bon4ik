// Проверка практических заданий по действиям после начала задания.

import type { StampedEvent } from './track';
import type { PracticeCheck } from './types';

export function practiceDone(check: PracticeCheck, since: number, events: StampedEvent[]): boolean {
  const after = events.filter((e) => e.at >= since);
  const trades = after.flatMap((e) => (e.k === 'trade' ? [e.d] : []));
  const spotBuys = trades.filter((t) => t.side === 'buy' && t.m !== 'fut');

  switch (check.kind) {
    case 'open-asset':
      return after.some((e) => e.k === 'open-asset' && (!check.market || e.m === check.market));
    case 'change-timeframe':
      return after.some((e) => e.k === 'tf');
    case 'open-orderbook':
      return after.some((e) => e.k === 'book');
    case 'add-favorite':
      return after.some((e) => e.k === 'fav');
    case 'spot-buy':
      return spotBuys.some(
        (t) => (!check.type || t.type === check.type) && (check.minUsdt === undefined || t.usd >= check.minUsdt) && (check.maxUsdt === undefined || t.usd <= check.maxUsdt),
      );
    case 'limit-below-market':
      return spotBuys.some((t) => t.type === 'limit' && t.below);
    case 'spot-sell':
      return trades.some((t) => t.side === 'sell' && t.m !== 'fut');
    case 'repeat-buy': {
      const bySym = new Map<string, number>();
      for (const t of spotBuys) bySym.set(t.sym, (bySym.get(t.sym) || 0) + 1);
      return [...bySym.values()].some((n) => n >= 2);
    }
    case 'max-position-pct':
      return spotBuys.some((t) => t.pct <= check.pct);
    case 'fut-open':
      return trades.some(
        (t) =>
          t.m === 'fut' &&
          (t.side === 'long' || t.side === 'short') &&
          (!check.side || t.side === check.side) &&
          (check.maxLev === undefined || (t.lev ?? 1) <= check.maxLev) &&
          (!check.needSl || t.sl) &&
          (!check.needTp || t.tp) &&
          (check.maxRiskPct === undefined || (t.risk !== undefined && t.risk <= check.maxRiskPct)) &&
          (check.minRR === undefined || (t.rr !== undefined && t.rr >= check.minRR)),
      );
    case 'calculator':
      return after.filter((e) => e.k === 'calc').length >= check.solved;
    case 'journal-note':
      return after.some((e) => e.k === 'note');
    case 'trainer-level':
      return after.filter((e) => e.k === 'lvl').length >= check.solved;
    case 'trainer-next':
      return after.filter((e) => e.k === 'next').length >= check.trades;
    case 'trainer-money':
      return after.filter((e) => e.k === 'money').length >= check.decisions;
    case 'crash-review':
      return new Set(after.flatMap((e) => (e.k === 'crash' ? [e.id] : []))).size >= check.n;
    case 'tool-on': {
      const on = new Set(after.flatMap((e) => (e.k === 'ind' ? [e.id] : [])));
      return check.ids.every((id) => on.has(id));
    }
    case 'hint':
      return after.some((e) => e.k === 'hint' && e.id === check.id);
    case 'scanner':
      return after.some((e) => e.k === 'scan');
  }
}

// Сколько уже сделано — для заданий, где нужно несколько действий.
export function practiceProgress(check: PracticeCheck, since: number, events: StampedEvent[]): string | null {
  const count = (k: string) => events.filter((e) => e.at >= since && e.k === k).length;
  if (check.kind === 'calculator') return `Решено задач: ${Math.min(count('calc'), check.solved)} из ${check.solved}`;
  if (check.kind === 'trainer-level') return `Точных уровней: ${Math.min(count('lvl'), check.solved)} из ${check.solved}`;
  if (check.kind === 'trainer-money') return `Решений: ${Math.min(count('money'), check.decisions)} из ${check.decisions}`;
  if (check.kind === 'trainer-next') return `Решений: ${Math.min(count('next'), check.trades)} из ${check.trades}`;
  if (check.kind === 'crash-review') {
    const n = new Set(events.flatMap((e) => (e.at >= since && e.k === 'crash' ? [e.id] : []))).size;
    return `Изучено разборов: ${Math.min(n, check.n)} из ${check.n}`;
  }
  return null;
}
