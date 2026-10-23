// Симуляция решения на исторической свече: где сработал бы стоп или тейк.

import type { Kline } from '../bybit/rest';

export type Dir = 'long' | 'short' | 'skip';

export interface Outcome {
  r: number; // результат в R (риск = 1)
  exitIdx: number; // индекс свечи выхода в полном окне
  exitPrice: number;
  how: 'tp' | 'sl' | 'time' | 'skip';
  maxUp: number; // % от входа
  maxDown: number;
}

export function simulate(candles: Kline[], visible: number, dir: Dir, stopPct: number, rMult: number): Outcome {
  const entry = candles[visible - 1].close;
  const future = candles.slice(visible);
  const maxUp = (Math.max(...future.map((c) => c.high)) / entry - 1) * 100;
  const maxDown = (Math.min(...future.map((c) => c.low)) / entry - 1) * 100;
  const lastIdx = candles.length - 1;
  if (dir === 'skip') return { r: 0, exitIdx: lastIdx, exitPrice: candles[lastIdx].close, how: 'skip', maxUp, maxDown };
  const long = dir === 'long';
  const sl = entry * (1 + ((long ? -1 : 1) * stopPct) / 100);
  const tp = entry * (1 + ((long ? 1 : -1) * stopPct * rMult) / 100);
  for (let i = 0; i < future.length; i++) {
    const c = future[i];
    // Стоп проверяем первым — осторожная оценка, если в одной свече задеты оба уровня.
    if (long ? c.low <= sl : c.high >= sl) return { r: -1, exitIdx: visible + i, exitPrice: sl, how: 'sl', maxUp, maxDown };
    if (long ? c.high >= tp : c.low <= tp) return { r: rMult, exitIdx: visible + i, exitPrice: tp, how: 'tp', maxUp, maxDown };
  }
  const close = candles[lastIdx].close;
  const movePct = (close / entry - 1) * 100 * (long ? 1 : -1);
  return { r: movePct / stopPct, exitIdx: lastIdx, exitPrice: close, how: 'time', maxUp, maxDown };
}

// Пропуск — тоже решение: сравниваем с тем, что дали бы лонг и шорт с теми же стопом и целью.
export function skipVerdict(candles: Kline[], visible: number, stopPct: number, rMult: number) {
  const long = simulate(candles, visible, 'long', stopPct, rMult).r;
  const short = simulate(candles, visible, 'short', stopPct, rMult).r;
  const best = Math.max(long, short);
  const fmt = (r: number) => `${r >= 0 ? '+' : ''}${r.toFixed(1)}R`;
  if (best <= 0.2)
    return { good: true, text: `Правильный пропуск! Лонг дал бы ${fmt(long)}, шорт ${fmt(short)} — вы сберегли депозит.` };
  return { good: false, text: `Пропуск без потерь, но возможность была: лонг ${fmt(long)}, шорт ${fmt(short)}. Ничего страшного — лучше пропустить, чем угадывать.` };
}
