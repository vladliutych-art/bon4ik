// «Деньги» за ценой на фьючерсах Bybit: открытый интерес, фандинг, доля лонгов. Все данные — публичные, по истории.

import type { Kline } from '../bybit/rest';

const BASE = 'https://api.bybit.com';

export interface Point {
  t: number;
  v: number;
}

export interface MoneyData {
  oi: Point[]; // открытый интерес, в монетах
  funding: Point[]; // ставка фандинга, доля (0.0001 = 0.01%)
  longs: Point[]; // доля аккаунтов в лонге, 0..1
}

const PERIOD: Record<string, string> = { '60': '1h', '240': '4h' };

async function get(path: string, params: Record<string, string | number>) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const j = await (await fetch(url)).json();
  return (j?.result?.list ?? []) as Record<string, string>[];
}

export async function fetchMoney(symbol: string, interval: string, candles: Kline[]): Promise<MoneyData> {
  const start = candles[0].time;
  const end = candles[candles.length - 1].time;
  const period = PERIOD[interval] ?? '1h';
  const [oi, funding, ratio] = await Promise.all([
    get('/v5/market/open-interest', { category: 'linear', symbol, intervalTime: period, startTime: start, endTime: end, limit: 200 }).catch(() => []),
    get('/v5/market/funding/history', { category: 'linear', symbol, startTime: start - 8 * 3600e3, endTime: end, limit: 200 }).catch(() => []),
    get('/v5/market/account-ratio', { category: 'linear', symbol, period, startTime: start, endTime: end, limit: 500 }).catch(() => []),
  ]);
  const asc = (xs: Point[]) => xs.filter((p) => Number.isFinite(p.v)).sort((a, b) => a.t - b.t);
  return {
    oi: asc(oi.map((x) => ({ t: +x.timestamp, v: +x.openInterest }))),
    funding: asc(funding.map((x) => ({ t: +x.fundingRateTimestamp, v: +x.fundingRate }))),
    longs: asc(ratio.map((x) => ({ t: +x.timestamp, v: +x.buyRatio }))),
  };
}

// Значение ряда на момент t (последнее известное).
export function valueAt(points: Point[], t: number) {
  let v: number | undefined;
  for (const p of points) {
    if (p.t > t) break;
    v = p.v;
  }
  return v;
}

// Что «говорили деньги» к моменту решения — простыми словами, без сигнала «жми кнопку».
export function readMoney(candles: Kline[], visible: number, m: MoneyData, lookback = 12) {
  const now = candles[visible - 1];
  const past = candles[Math.max(0, visible - 1 - lookback)];
  const pricePct = (now.close / past.close - 1) * 100;
  const oiNow = valueAt(m.oi, now.time);
  const oiPast = valueAt(m.oi, past.time);
  const oiPct = oiNow && oiPast ? (oiNow / oiPast - 1) * 100 : undefined;
  const funding = valueAt(m.funding, now.time);
  const longs = valueAt(m.longs, now.time);
  const vols = candles.slice(0, visible).map((c) => c.volume);
  const avgVol = vols.slice(-30).reduce((s, v) => s + v, 0) / Math.min(30, vols.length);
  const lastVol = vols.slice(-3).reduce((s, v) => s + v, 0) / 3;
  const volX = avgVol ? lastVol / avgVol : 1;

  const notes: string[] = [];
  if (oiPct !== undefined) {
    if (pricePct > 0.5 && oiPct > 1) notes.push('Цена росла вместе с открытым интересом — в движение заходили новые деньги.');
    else if (pricePct > 0.5 && oiPct < -1) notes.push('Цена росла, а открытый интерес падал — это закрывались шорты. Такой рост может быстро выдохнуться.');
    else if (pricePct < -0.5 && oiPct > 1) notes.push('Цена падала при растущем открытом интересе — набирались новые шорты.');
    else if (pricePct < -0.5 && oiPct < -1) notes.push('Падение шло с уменьшением открытого интереса — закрывались лонги и были ликвидации.');
    else notes.push('Цена и открытый интерес почти не менялись — рынок в ожидании, явного перевеса нет.');
  }
  if (funding !== undefined) {
    if (funding > 0.0003) notes.push('Фандинг высокий — толпа набрала лонгов с плечом, рынок перегрет.');
    else if (funding < 0) notes.push('Фандинг отрицательный — толпа в шортах. Если цена пойдёт вверх, возможен шорт-сквиз.');
    else notes.push('Фандинг обычный — сильного перекоса в лонги или шорты нет.');
  }
  if (longs !== undefined) {
    if (longs > 0.65) notes.push(`В лонгах ${Math.round(longs * 100)}% аккаунтов — большинство уже купило.`);
    else if (longs < 0.4) notes.push(`В лонгах только ${Math.round(longs * 100)}% аккаунтов — большинство ставит на падение.`);
  }
  if (volX > 1.8) notes.push(`Объём последних свечей в ${volX.toFixed(1)} раза выше среднего — что-то происходит, движение подтверждено деньгами.`);
  else if (volX < 0.6) notes.push('Объём низкий — движению не хватает подтверждения.');
  if (!notes.length) notes.push('Данных по фьючерсам за этот отрезок мало — опирайтесь на цену и объём.');

  return { pricePct, oiPct, funding, longs, volX, notes };
}
