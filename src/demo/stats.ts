// Статистика торговли по истории демо-счёта.

import { MAKER_FEE, type Account, type HistoryItem } from './model';

export interface TradeStats {
  closed: number;
  winRate: number; // %
  avgWin: number;
  avgLoss: number; // отрицательное число
  profitFactor: number | null; // сумма прибылей / сумма убытков
  total: number;
  maxDrawdown: number; // % от пика
  lossStreak: number; // текущая серия убытков подряд
}

// Сколько ушло на комиссии и сколько сэкономили бы лимитные ордера на фьючерсах (мейкер 0.02% вместо тейкер 0.055%).
export function feeStats(acc: Account) {
  let total = 0;
  let saving = 0;
  let takerTrades = 0;
  for (const h of acc.history) {
    total += h.fee;
    const notional = h.qty * h.price;
    if (h.market === 'fut' && notional > 0 && h.fee / notional > 0.0004) {
      saving += h.fee - notional * MAKER_FEE;
      takerTrades++;
    }
  }
  return { total, saving, takerTrades };
}

export const closedTrades = (h: HistoryItem[]) => h.filter((x) => x.pnl !== undefined);

export function tradeStats(acc: Account): TradeStats {
  const closed = closedTrades(acc.history); // от новых к старым
  const wins = closed.filter((x) => (x.pnl ?? 0) > 0);
  const losses = closed.filter((x) => (x.pnl ?? 0) <= 0);
  const sumWin = wins.reduce((s, x) => s + (x.pnl ?? 0), 0);
  const sumLoss = losses.reduce((s, x) => s + (x.pnl ?? 0), 0);

  let peak = acc.start;
  let eq = acc.start;
  let maxDd = 0;
  for (const x of [...closed].reverse()) {
    eq += x.pnl ?? 0;
    peak = Math.max(peak, eq);
    maxDd = Math.max(maxDd, peak > 0 ? ((peak - eq) / peak) * 100 : 0);
  }

  let lossStreak = 0;
  for (const x of closed) {
    if ((x.pnl ?? 0) < 0) lossStreak++;
    else break;
  }

  return {
    closed: closed.length,
    winRate: closed.length ? (wins.length / closed.length) * 100 : 0,
    avgWin: wins.length ? sumWin / wins.length : 0,
    avgLoss: losses.length ? sumLoss / losses.length : 0,
    profitFactor: sumLoss < 0 ? sumWin / -sumLoss : null,
    total: sumWin + sumLoss,
    maxDrawdown: maxDd,
    lossStreak,
  };
}
