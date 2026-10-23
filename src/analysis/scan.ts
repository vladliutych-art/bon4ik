// Сканер рынка: топ-40 монет по обороту, часовой график, необычные события.

import { fetchKlines, type Category, type Kline } from '../bybit/rest';
import { ema, lastOf, rsi } from './indicators';

export type SignalKind = 'volume' | 'breakout-up' | 'breakout-down' | 'overbought' | 'oversold' | 'trend-up' | 'trend-down';

export interface Signal {
  kind: SignalKind;
  text: string;
  tone: 'up' | 'down' | 'warn';
}

export interface ScanRow {
  symbol: string;
  base: string;
  price: string;
  pct: number;
  signals: Signal[];
}

export const SCAN_TOP = 40;
const LOOKBACK = 48; // двое суток часовых свечей
const TTL = 5 * 60e3;

export function scanCandles(candles: Kline[]): Signal[] {
  if (candles.length < LOOKBACK + 5) return [];
  const closes = candles.map((c) => c.close);
  const last = candles[candles.length - 1];
  const prior = candles.slice(-(LOOKBACK + 1), -1);
  const out: Signal[] = [];

  const avgVol = prior.slice(-24).reduce((s, c) => s + c.volume, 0) / 24;
  // Текущая свеча ещё не закрыта: сравниваем и её, и прошлую закрытую.
  const vol = Math.max(last.volume, candles[candles.length - 2].volume);
  if (avgVol > 0 && vol / avgVol >= 3) out.push({ kind: 'volume', tone: 'warn', text: `Объём ×${(vol / avgVol).toFixed(1)}` });

  const hi = Math.max(...prior.map((c) => c.high));
  const lo = Math.min(...prior.map((c) => c.low));
  if (last.close > hi) out.push({ kind: 'breakout-up', tone: 'up', text: 'Пробой максимума 2 суток' });
  else if (last.close < lo) out.push({ kind: 'breakout-down', tone: 'down', text: 'Пробой минимума 2 суток' });

  const r = lastOf(rsi(closes));
  if (r !== null && r >= 70) out.push({ kind: 'overbought', tone: 'warn', text: `Перегрев · RSI ${Math.round(r)}` });
  else if (r !== null && r <= 30) out.push({ kind: 'oversold', tone: 'warn', text: `Перепроданность · RSI ${Math.round(r)}` });

  const e20 = lastOf(ema(closes, 20));
  const e50 = lastOf(ema(closes, 50));
  const e20ago = ema(closes, 20)[closes.length - 6];
  if (e20 !== null && e50 !== null && e20ago != null) {
    const slope = (e20 / e20ago - 1) * 100;
    if (last.close > e20 && e20 > e50 && slope > 1) out.push({ kind: 'trend-up', tone: 'up', text: 'Сильный рост' });
    else if (last.close < e20 && e20 < e50 && slope < -1) out.push({ kind: 'trend-down', tone: 'down', text: 'Сильное падение' });
  }
  return out;
}

const cache = new Map<Category, { at: number; rows: ScanRow[] }>();

// Не больше 8 запросов одновременно — чтобы не упереться в лимиты Bybit.
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

export async function scanMarket(category: Category, top: { symbol: string; base: string; price: string; pct: number }[], force = false): Promise<{ at: number; rows: ScanRow[] }> {
  const hit = cache.get(category);
  if (hit && !force && Date.now() - hit.at < TTL) return hit;
  const rows = await pool(top.slice(0, SCAN_TOP), 8, async (t) => {
    try {
      const candles = await fetchKlines(category, t.symbol, '60', 120);
      return { ...t, signals: scanCandles(candles) };
    } catch {
      return { ...t, signals: [] };
    }
  });
  const res = { at: Date.now(), rows };
  cache.set(category, res);
  return res;
}
