// Случайные отрезки реальной истории Bybit для тренажёров.

import { fetchKlines, type Kline } from '../bybit/rest';

export interface Sample {
  symbol: string;
  base: string;
  dp: number;
  interval: string;
  intervalLabel: string;
  candles: Kline[]; // всё окно (видимая часть + продолжение)
}

const ASSETS = [
  { symbol: 'BTCUSDT', base: 'BTC', dp: 1 },
  { symbol: 'ETHUSDT', base: 'ETH', dp: 2 },
  { symbol: 'SOLUSDT', base: 'SOL', dp: 3 },
];
const INTERVALS = [
  { interval: '60', label: '1ч', ms: 3600e3 },
  { interval: '240', label: '4ч', ms: 4 * 3600e3 },
];

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

// Окно из total свечей, закончившееся случайно в последние ~2 года (не позже чем месяц назад).
export async function randomSample(total: number): Promise<Sample> {
  const a = pick(ASSETS);
  const iv = pick(INTERVALS);
  const now = Date.now();
  const end = now - 30 * 86400e3 - Math.random() * 640 * 86400e3;
  const candles = await fetchKlines('linear', a.symbol, iv.interval, total, Math.floor(end));
  if (candles.length < total * 0.9) throw new Error('Недостаточно истории');
  return { ...a, interval: iv.interval, intervalLabel: iv.label, candles };
}

// Дату показываем только после ответа — чтобы не подсказывать исход тем, кто помнит историю.
export function sampleTitle(s: Sample, withDate: boolean) {
  const d = new Date(s.candles[0].time);
  return `${s.base}/USDT · ${s.intervalLabel}${withDate ? ` · ${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}`;
}

export interface Level {
  price: number;
  touches: number;
  kind: 'support' | 'resistance';
}

// Уровни по локальным экстремумам: минимум/максимум среди k свечей слева и справа,
// близкие экстремумы (в пределах tol) склеиваются в один уровень.
export function findLevels(candles: Kline[], k = 3, tol = 0.006): Level[] {
  const last = candles[candles.length - 1].close;
  const pivots: { price: number; type: 'low' | 'high' }[] = [];
  for (let i = k; i < candles.length - k; i++) {
    const win = candles.slice(i - k, i + k + 1);
    if (win.every((c) => c.low >= candles[i].low)) pivots.push({ price: candles[i].low, type: 'low' });
    if (win.every((c) => c.high <= candles[i].high)) pivots.push({ price: candles[i].high, type: 'high' });
  }
  const clusters: { sum: number; n: number }[] = [];
  for (const p of pivots.map((x) => x.price).sort((a, b) => a - b)) {
    const c = clusters.find((x) => Math.abs(x.sum / x.n - p) / p <= tol);
    if (c) {
      c.sum += p;
      c.n++;
    } else clusters.push({ sum: p, n: 1 });
  }
  return clusters
    .map((c) => {
      const price = c.sum / c.n;
      return { price, touches: c.n, kind: (price < last ? 'support' : 'resistance') as Level['kind'] };
    })
    .sort((a, b) => b.touches - a.touches);
}
