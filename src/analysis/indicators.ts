// Классические индикаторы по свечам. null — для первых свечей, где данных ещё мало.

import type { Kline } from '../bybit/rest';

export type Series = (number | null)[];

export function sma(values: number[], n: number): Series {
  const out: Series = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

// EMA: первое значение — обычное среднее за n свечей, дальше свежим ценам больше веса.
export function ema(values: number[], n: number): Series {
  const out: Series = [];
  const k = 2 / (n + 1);
  let prev: number | null = null;
  let seed = 0;
  for (let i = 0; i < values.length; i++) {
    if (prev === null) {
      seed += values[i];
      if (i === n - 1) prev = seed / n;
      out.push(prev);
    } else {
      prev = prev + k * (values[i] - prev);
      out.push(prev);
    }
  }
  return out;
}

// Полосы Боллинджера: средняя за n свечей ± k стандартных отклонений.
export function bollinger(values: number[], n = 20, k = 2) {
  const mid = sma(values, n);
  const up: Series = [];
  const low: Series = [];
  for (let i = 0; i < values.length; i++) {
    const m = mid[i];
    if (m === null) {
      up.push(null);
      low.push(null);
      continue;
    }
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (values[j] - m) ** 2;
    const sd = Math.sqrt(s / n);
    up.push(m + k * sd);
    low.push(m - k * sd);
  }
  return { mid, up, low };
}

// RSI по Уайлдеру: сила ростов против падений, от 0 до 100.
export function rsi(values: number[], n = 14): Series {
  const out: Series = [null];
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    const g = Math.max(d, 0);
    const l = Math.max(-d, 0);
    if (i <= n) {
      gain += g;
      loss += l;
      if (i < n) {
        out.push(null);
        continue;
      }
      gain /= n;
      loss /= n;
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
    }
    out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  }
  return out;
}

// ATR — средний размах свечи с учётом гэпов.
export function atr(candles: Kline[], n = 14): Series {
  const tr = candles.map((c, i) => {
    const prev = i > 0 ? candles[i - 1].close : c.close;
    return Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
  });
  const out: Series = [];
  let prev: number | null = null;
  for (let i = 0; i < tr.length; i++) {
    if (i < n - 1) out.push(null);
    else if (prev === null) {
      prev = tr.slice(0, n).reduce((s, v) => s + v, 0) / n;
      out.push(prev);
    } else {
      prev = (prev * (n - 1) + tr[i]) / n;
      out.push(prev);
    }
  }
  return out;
}

export const lastOf = (s: Series) => {
  for (let i = s.length - 1; i >= 0; i--) if (s[i] !== null) return s[i] as number;
  return null;
};

// Объём последних свечей против обычного (среднее за 30 предыдущих).
export function relVolume(candles: Kline[], recent = 3, base = 30) {
  if (candles.length < recent + 5) return null;
  const tail = candles.slice(-recent);
  const prior = candles.slice(-(recent + base), -recent);
  const avg = prior.reduce((s, c) => s + c.volume, 0) / prior.length;
  if (!avg) return null;
  return tail.reduce((s, c) => s + c.volume, 0) / recent / avg;
}
