// Сводка «Что сейчас происходит»: признаки за рост и против, автоуровни и итоговый настрой.
// Это учебная оценка по простым правилам, не торговый сигнал.

import { fetchTicker, type Kline } from '../bybit/rest';
import { findLevels, type Level } from '../learn/history';
import type { HintId } from './hints';
import { atr, ema, lastOf, relVolume, rsi } from './indicators';

export interface Sign {
  id: HintId;
  dir: 1 | -1 | 0; // за рост, против роста, нейтрально
  text: string;
  warn?: boolean; // повод для осторожности
}

export interface MoneyNow {
  pricePct?: number; // изменение цены за 24 ч, %
  oiPct?: number; // изменение открытого интереса за 24 ч, %
  funding?: number; // текущая ставка, доля (0.0001 = 0.01%)
  longs?: number; // доля аккаунтов в лонге, 0..1
}

export type Mood = 'bull' | 'bear' | 'neutral';

export interface Analysis {
  price: number;
  mood: Mood;
  plus: number;
  minus: number;
  signs: Sign[];
  supports: Level[];
  resistances: Level[];
  rsi: number | null;
  atrPct: number | null;
}

export const MIN_CANDLES = 60;

const pct = (a: number, b: number) => (a / b - 1) * 100;
const f1 = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const f2 = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 2 });

// Ближайшие уровни: до двух поддержек ниже цены и двух сопротивлений выше.
export function chartLevels(candles: Kline[], atrPct: number | null) {
  const recent = candles.slice(-300);
  const price = recent[recent.length - 1].close;
  const tol = Math.min(0.02, Math.max(0.002, ((atrPct ?? 1) / 100) * 0.6));
  const all = findLevels(recent, 3, tol);
  const pickSide = (side: Level[], byNear: (a: Level, b: Level) => number) => {
    const strong = side.filter((l) => l.touches >= 2);
    return (strong.length ? strong : side).sort(byNear).slice(0, 2);
  };
  const supports = pickSide(
    all.filter((l) => l.price < price),
    (a, b) => b.price - a.price,
  );
  const resistances = pickSide(
    all.filter((l) => l.price > price),
    (a, b) => a.price - b.price,
  );
  return { supports, resistances };
}

export function analyze(candles: Kline[], money: MoneyNow | null, event: { title: string; at: number } | null, fmt: (p: number) => string): Analysis | null {
  if (candles.length < MIN_CANDLES) return null;
  const closes = candles.map((c) => c.close);
  const price = closes[closes.length - 1];
  const e20 = lastOf(ema(closes, 20));
  const e50 = lastOf(ema(closes, 50));
  const e200 = closes.length >= 200 ? lastOf(ema(closes, 200)) : null;
  const r = lastOf(rsi(closes));
  const a = lastOf(atr(candles));
  const atrPct = a !== null ? (a / price) * 100 : null;
  const volX = relVolume(candles);
  const { supports, resistances } = chartLevels(candles, atrPct);
  const signs: Sign[] = [];

  // Большой тренд
  if (e200 !== null && e50 !== null) {
    if (price > e200 && e50 > e200) signs.push({ id: 'ema', dir: 1, text: 'Цена выше EMA 200, и EMA 50 выше неё — большой тренд вверх.' });
    else if (price < e200 && e50 < e200) signs.push({ id: 'ema', dir: -1, text: 'Цена ниже EMA 200, и EMA 50 ниже неё — большой тренд вниз.' });
    else signs.push({ id: 'ema', dir: 0, text: 'Цена и средние переплетены вокруг EMA 200 — большого тренда нет.' });
  } else if (e50 !== null) {
    signs.push({
      id: 'ema',
      dir: price > e50 ? 1 : -1,
      text: `Истории мало для EMA 200, смотрим на EMA 50: цена ${price > e50 ? 'выше' : 'ниже'} неё.`,
    });
  }

  // Последние свечи
  if (e20 !== null && e50 !== null) {
    signs.push(
      e20 > e50
        ? { id: 'ema', dir: 1, text: 'EMA 20 выше EMA 50 — последние свечи за покупателями.' }
        : { id: 'ema', dir: -1, text: 'EMA 20 ниже EMA 50 — последние свечи за продавцами.' },
    );
  }

  // Сила движения
  if (r !== null) {
    const v = Math.round(r);
    if (r >= 70) signs.push({ id: 'rsi', dir: 0, warn: true, text: `RSI ${v} — перегрев: рост мог зайти слишком далеко, возможен откат.` });
    else if (r <= 30) signs.push({ id: 'rsi', dir: 0, warn: true, text: `RSI ${v} — перепроданность: падение могло зайти слишком далеко.` });
    else if (r >= 55) signs.push({ id: 'rsi', dir: 1, text: `RSI ${v} — сила на стороне покупателей.` });
    else if (r <= 45) signs.push({ id: 'rsi', dir: -1, text: `RSI ${v} — сила на стороне продавцов.` });
    else signs.push({ id: 'rsi', dir: 0, text: `RSI ${v} — около середины, явного перевеса нет.` });
  }

  // Объём
  if (volX !== null) {
    const moveUp = price >= closes[closes.length - 4];
    if (volX >= 1.8)
      signs.push({
        id: 'volume',
        dir: moveUp ? 1 : -1,
        text: `Объём ×${f1(volX)} от обычного на ${moveUp ? 'росте — покупки поддержаны деньгами' : 'падении — продавцы давят всерьёз'}.`,
      });
    else if (volX <= 0.6) signs.push({ id: 'volume', dir: 0, text: 'Объём ниже обычного — движению не хватает подтверждения.' });
    else signs.push({ id: 'volume', dir: 0, text: 'Объём обычный — без всплесков.' });
  }

  // Уровни
  const near = Math.max(1, (atrPct ?? 0.7) * 1.5);
  const res = resistances[0];
  const sup = supports[0];
  const dRes = res ? pct(res.price, price) : null;
  const dSup = sup ? -pct(sup.price, price) : null;
  if (res && dRes !== null && dRes < near)
    signs.push({ id: 'levels', dir: 0, warn: true, text: `До сопротивления ${fmt(res.price)} всего ${f2(dRes)}% — рост может упереться.` });
  else if (sup && dSup !== null && dSup < near)
    signs.push({ id: 'levels', dir: 0, text: `Рядом поддержка ${fmt(sup.price)} (−${f2(dSup)}%) — там раньше появлялись покупатели.` });
  else if (res || sup) {
    const parts = [sup && dSup !== null ? `поддержка ${fmt(sup.price)} (−${f2(dSup)}%)` : '', res && dRes !== null ? `сопротивление ${fmt(res.price)} (+${f2(dRes)}%)` : ''];
    signs.push({ id: 'levels', dir: 0, text: `Ближайшие уровни: ${parts.filter(Boolean).join(', ')}.` });
  }

  // Шум
  if (atrPct !== null)
    signs.push({ id: 'atr', dir: 0, text: `Средний размах свечи ${f2(atrPct)}% — стоп ближе ${f2(atrPct * 1.5)}% может выбить обычным шумом.` });

  // Деньги на фьючерсах
  if (money?.oiPct !== undefined && money.pricePct !== undefined) {
    const p = money.pricePct;
    const o = money.oiPct;
    if (Math.abs(o) < 2 || Math.abs(p) < 0.5) signs.push({ id: 'oi', dir: 0, text: `Открытый интерес за сутки ${o >= 0 ? '+' : ''}${f1(o)}% — заметного притока или оттока денег нет.` });
    else if (p > 0 && o > 0) signs.push({ id: 'oi', dir: 1, text: `Цена и открытый интерес растут (${o > 0 ? '+' : ''}${f1(o)}%) — в рост заходят новые деньги.` });
    else if (p < 0 && o > 0) signs.push({ id: 'oi', dir: -1, text: `Цена падает, а открытый интерес растёт (+${f1(o)}%) — набираются новые шорты.` });
    else if (p > 0) signs.push({ id: 'oi', dir: 0, warn: true, text: `Цена растёт, а открытый интерес падает (${f1(o)}%) — это закрываются шорты. Такой рост бывает недолгим.` });
    else signs.push({ id: 'oi', dir: 0, text: `Цена и открытый интерес падают (${f1(o)}%) — закрываются лонги, давление может ослабнуть.` });
  }
  if (money?.funding !== undefined) {
    const fp = money.funding * 100;
    const f4 = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
    if (money.funding > 0.0003) signs.push({ id: 'funding', dir: -1, warn: true, text: `Фандинг ${f4(fp)}% — толпа в лонгах с плечом, рынок перегрет.` });
    else if (money.funding < 0) signs.push({ id: 'funding', dir: 0, text: `Фандинг ${f4(fp)}% — толпа в шортах. Если цена пойдёт вверх, возможен шорт-сквиз.` });
    else signs.push({ id: 'funding', dir: 0, text: `Фандинг ${f4(fp)}% — обычный, сильного перекоса нет.` });
  }
  if (money?.longs !== undefined) {
    const l = Math.round(money.longs * 100);
    if (l > 65) signs.push({ id: 'longs', dir: 0, warn: true, text: `В лонгах ${l}% аккаунтов — большинство уже купило.` });
    else if (l < 40) signs.push({ id: 'longs', dir: 0, text: `В лонгах только ${l}% аккаунтов — большинство ставит на падение.` });
  }

  // Событие
  if (event && event.at - Date.now() < 24 * 3600e3) {
    const h = Math.max(0, Math.round((event.at - Date.now()) / 3600e3));
    signs.push({ id: 'event', dir: 0, warn: true, text: `${h > 0 ? `Через ${h} ч` : 'Скоро'}: ${event.title}. Возможны резкие движения в обе стороны.` });
  }

  const plus = signs.filter((s) => s.dir > 0).length;
  const minus = signs.filter((s) => s.dir < 0).length;
  const score = plus - minus;
  return { price, mood: score >= 2 ? 'bull' : score <= -2 ? 'bear' : 'neutral', plus, minus, signs, supports, resistances, rsi: r, atrPct };
}

// Текущие деньги на фьючерсах Bybit: открытый интерес за сутки, фандинг, доля лонгов.
export async function fetchMoneyNow(symbol: string): Promise<MoneyNow> {
  const get = async (path: string) => {
    const j = await (await fetch(`https://api.bybit.com${path}`)).json();
    return (j?.result?.list ?? []) as Record<string, string>[];
  };
  const [ticker, oi, ratio] = await Promise.all([
    fetchTicker('linear', symbol).catch(() => null),
    get(`/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=1h&limit=25`).catch(() => []),
    get(`/v5/market/account-ratio?category=linear&symbol=${symbol}&period=1h&limit=1`).catch(() => []),
  ]);
  const out: MoneyNow = {};
  if (ticker) {
    out.pricePct = Number(ticker.price24hPcnt) * 100;
    if (ticker.fundingRate) out.funding = Number(ticker.fundingRate);
  }
  if (oi.length >= 2) out.oiPct = pct(+oi[0].openInterest, +oi[oi.length - 1].openInterest);
  if (ratio[0]) out.longs = Number(ratio[0].buyRatio);
  return out;
}
