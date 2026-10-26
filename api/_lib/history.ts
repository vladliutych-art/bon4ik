// Отрезки истории Bybit для «Что было дальше?» на сервере: общие для дуэли и турнира недели.
import { simulate, type Dir } from '../../src/learn/sim.js';

export const VISIBLE = 80;
export const TOTAL = 120;
export const STOP_PCT = 2; // одинаковые правила для всех: стоп 2%, цель 2R
export const R_MULT = 2;
export const ROUNDS = 10;
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS = ['60', '240'];
const STEP_MS: Record<string, number> = { '60': 3600e3, '240': 4 * 3600e3 };

export interface Round {
  symbol: string;
  interval: string;
  end: number;
}

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export async function candlesOf(r: Round): Promise<Candle[]> {
  const j = (await (
    await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${r.symbol}&interval=${r.interval}&end=${r.end}&limit=${TOTAL}`)
  ).json()) as { result?: { list: string[][] } };
  return (j.result?.list ?? []).map((k) => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).reverse();
}

// Отрезок без дыр: при создании проверяем каждый график, чтобы никому не попался обрезанный.
export async function newRounds(): Promise<Round[]> {
  const now = Date.now();
  const out: Round[] = [];
  for (let tries = 0; out.length < ROUNDS && tries < ROUNDS * 3; tries++) {
    const r = { symbol: pick(SYMBOLS), interval: pick(INTERVALS), end: Math.floor(now - 30 * 86400e3 - Math.random() * 640 * 86400e3) };
    try {
      if ((await candlesOf(r)).length >= TOTAL) out.push(r);
    } catch {
      // Bybit не ответил — попробуем другой отрезок
    }
  }
  if (out.length < ROUNDS) throw new Error('bybit');
  return out;
}

// Время свечей заменяем на условное: по меткам времени можно было бы найти настоящий график.
export const hideTime = (list: Candle[], interval: string) => list.map((k, i) => ({ ...k, time: 1_600_000_000_000 + i * (STEP_MS[interval] ?? 3600e3) }));

// Начало графика для текущего хода: только видимая часть, без даты.
export async function roundStart(r: Round) {
  const list = await candlesOf(r);
  return list.length > VISIBLE ? hideTime(list.slice(0, VISIBLE), r.interval) : null;
}

// Решение по графику: итог в R и полный график с монетой и датой — их можно показать только после хода.
export async function playRound(r: Round, i: number, dir: Dir) {
  const list = await candlesOf(r);
  // Если Bybit отдал обрезанный график — ход засчитывается как 0R, чтобы игра не застряла.
  const o = list.length > VISIBLE ? simulate(list, VISIBLE, dir, STOP_PCT, R_MULT) : { r: 0, how: 'none', exitIdx: VISIBLE - 1 };
  return { i, r: o.r, how: o.how, exitIdx: o.exitIdx, symbol: r.symbol, interval: r.interval, date: list[VISIBLE - 1]?.time ?? r.end, candles: hideTime(list, r.interval) };
}

export const isDir = (d: unknown): d is Dir => d === 'long' || d === 'short' || d === 'skip';
export const round2 = (v: number) => Math.round(v * 100) / 100;
