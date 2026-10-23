// Разбор сделки: оценка процесса, а не результата. Без нейросети — по правилам из уроков.

import { ema, lastOf } from '../analysis/indicators';
import { fetchKlines } from '../bybit/rest';
import type { HistoryItem } from '../demo/model';
import { fmtNum } from '../format';
import type { CalEvent } from '../news/data';

export type Grade = 'A' | 'B' | 'C' | 'D';

// Данные рынка на момент входа: тренд по EMA 200 (1ч) и важное событие рядом. Хранятся у сделки.
export interface ReviewCtx {
  trend?: 1 | -1 | 0; // 1 — вход по тренду, −1 — против, 0 — тренда нет
  event?: boolean; // в пределах часа от входа было важное событие
}

export interface Check {
  ok: boolean | null; // null — нейтрально (просто факт)
  text: string;
}

export interface Review {
  grade: Grade;
  title: string;
  checks: Check[];
  tip: string;
}

const CLOSES: HistoryItem['kind'][] = ['close', 'tp', 'sl', 'liq'];

export const reviewable = (h: HistoryItem) => (CLOSES.includes(h.kind) && h.entry !== undefined) || (h.kind === 'sell' && h.avg !== undefined);

const pct = (v: number) => `${fmtNum(v, v < 10 ? 1 : 0)}%`;
const sideRu = (s?: string) => (s === 'short' ? 'шорт' : 'лонг');

const TIPS = {
  liq: 'Ликвидация — плечо было слишком большим для такого движения. Ставь стоп раньше ликвидации и бери плечо меньше.',
  stop: 'Без стопа убыток ничем не ограничен. Даже удачная сделка без стопа — это везение, а не система.',
  risk: 'Риск больше 2% счёта. Уменьши объём, чтобы до стопа терять не больше 1%.',
  rr: 'Цель слишком близко к стопу или её не было. Ищи сделки, где прибыль хотя бы в 1,5–2 раза больше риска.',
  lev: 'Плечо выше 10x: малейший шум ведёт к ликвидации. Новичку хватит 2–5x.',
  trend: 'Вход против большого тренда по EMA 200. Такие сделки срабатывают реже — бери их только с чётким планом.',
  event: 'Вход рядом с важным событием. В эти минуты цена дёргается в обе стороны — лучше переждать.',
  plan: 'Плана не было. Перед входом запиши: почему вхожу, где стоп, где цель.',
  size: 'Слишком большая доля счёта в одной монете. Держи в одной позиции не больше 10–20% счёта.',
  good: 'Сделка по плану — так и торгуют профи. Результат одной сделки — случайность, а процесс — твой.',
};

export function gradeTrade(h: HistoryItem, ctx: ReviewCtx | undefined): Review {
  return h.kind === 'sell' ? gradeSpot(h) : gradeFut(h, ctx);
}

function gradeFut(h: HistoryItem, ctx: ReviewCtx | undefined): Review {
  const checks: Check[] = [];
  const misses: (keyof typeof TIPS)[] = [];
  let pts = 0;
  const entry = h.entry!;
  const eq = h.eq || 0;

  if (h.sl !== undefined) {
    pts += 2;
    checks.push({ ok: true, text: `Стоп стоял: ${fmtNum(h.sl, h.dp)}` });
    const risk = eq ? (Math.abs(entry - h.sl) * h.qty * 100) / eq : null;
    if (risk !== null) {
      if (risk <= 1) pts += 2;
      else if (risk <= 2) pts += 1;
      else misses.push('risk');
      checks.push({ ok: risk <= 1 ? true : risk <= 2 ? null : false, text: `Риск до стопа — ${pct(risk)} счёта${risk <= 1 ? '' : risk <= 2 ? ' (допустимо, лучше до 1%)' : ' (больше 2%)'}` });
    }
    if (h.tp !== undefined) {
      const rr = Math.abs(h.tp - entry) / Math.abs(entry - h.sl);
      if (rr >= 2) pts += 2;
      else if (rr >= 1.5) pts += 1;
      else misses.push('rr');
      checks.push({ ok: rr >= 2 ? true : rr >= 1.5 ? null : false, text: `Прибыль к риску — 1 к ${fmtNum(rr, 1)}` });
    } else {
      misses.push('rr');
      checks.push({ ok: false, text: 'Цели (тейк-профита) не было' });
    }
  } else {
    misses.push('stop');
    const risk = eq && h.margin ? (h.margin * 100) / eq : null;
    checks.push({ ok: false, text: `Стопа не было${risk !== null ? ` — под риском вся маржа, ${pct(risk)} счёта` : ''}` });
  }

  if ((h.lev ?? 1) <= 10) pts += 1;
  else misses.push('lev');
  checks.push({ ok: (h.lev ?? 1) <= 10, text: `Плечо ${h.lev ?? 1}x${(h.lev ?? 1) > 10 ? ' — слишком большое' : ''}` });

  if (ctx?.trend !== undefined) {
    if (ctx.trend > 0) pts += 1;
    else if (ctx.trend < 0) misses.push('trend');
    checks.push({ ok: ctx.trend > 0 ? true : ctx.trend < 0 ? false : null, text: ctx.trend > 0 ? 'Вход по большому тренду (EMA 200, 1ч)' : ctx.trend < 0 ? 'Вход против большого тренда (EMA 200, 1ч)' : 'Явного тренда на входе не было' });
  }
  if (ctx?.event !== undefined) {
    if (!ctx.event) pts += 1;
    else misses.push('event');
    checks.push({ ok: !ctx.event, text: ctx.event ? 'Вход рядом с важным событием (±1 ч)' : 'Важных событий рядом не было' });
  }

  if (h.plan) pts += 1;
  else misses.push('plan');
  checks.push({ ok: !!h.plan, text: h.plan ? 'План записан до входа' : 'План перед входом не записан' });

  const exit =
    h.kind === 'tp' ? 'Вышел по тейку — по плану' : h.kind === 'sl' ? 'Вышел по стопу — по плану' : h.kind === 'liq' ? 'Позицию ликвидировало' : 'Закрыл вручную';
  if (h.kind === 'tp' || h.kind === 'sl') pts += 1;
  checks.push({ ok: h.kind === 'liq' ? false : h.kind === 'close' ? null : true, text: exit });

  let grade: Grade = pts >= 8 ? 'A' : pts >= 5 ? 'B' : 'C';
  if (h.sl === undefined && grade !== 'C') grade = 'C';
  if (h.kind === 'liq') grade = 'D';
  const order: (keyof typeof TIPS)[] = ['stop', 'risk', 'rr', 'lev', 'trend', 'event', 'plan'];
  const tip = h.kind === 'liq' ? TIPS.liq : TIPS[order.find((k) => misses.includes(k)) ?? 'good'];
  return { grade, title: `${sideRu(h.side)} ${h.lev ?? 1}x ${h.base}`, checks, tip };
}

function gradeSpot(h: HistoryItem): Review {
  const checks: Check[] = [];
  let pts = 0;
  const share = h.eq ? ((h.avg ?? h.price) * h.qty * 100) / h.eq : null;
  if (share !== null) {
    if (share <= 20) pts += 2;
    else if (share <= 35) pts += 1;
    checks.push({ ok: share <= 20 ? true : share <= 35 ? null : false, text: `Доля счёта в сделке — ${pct(share)}` });
  }
  if (h.plan) pts += 1;
  checks.push({ ok: !!h.plan, text: h.plan ? 'План продажи записан' : 'План не записан' });
  if (h.avg) checks.push({ ok: null, text: `Купил в среднем по ${fmtNum(h.avg, h.dp)}, продал по ${fmtNum(h.price, h.dp)}` });
  const grade: Grade = pts >= 3 ? 'A' : pts >= 2 ? 'B' : 'C';
  const tip = share !== null && share > 20 ? TIPS.size : !h.plan ? TIPS.plan : TIPS.good;
  return { grade, title: `спот ${h.base}`, checks, tip };
}

// Тренд на часовом графике и события календаря в момент входа (для фьючерсных сделок).
export async function marketContext(h: HistoryItem, events: CalEvent[] | null): Promise<ReviewCtx> {
  const ctx: ReviewCtx = {};
  if (h.kind === 'sell' || !h.opened || h.entry === undefined) return ctx;
  try {
    const candles = await fetchKlines('linear', h.symbol, '60', 260, h.opened);
    const e200 = candles.length >= 200 ? lastOf(ema(candles.map((c) => c.close), 200)) : null;
    if (e200 !== null) {
      const diff = (h.entry - e200) / e200;
      const dir = Math.abs(diff) < 0.002 ? 0 : diff > 0 ? 1 : -1;
      ctx.trend = dir === 0 ? 0 : (dir > 0) === (h.side !== 'short') ? 1 : -1;
    }
  } catch {
    // нет связи — тренд не оцениваем
  }
  const macro = events?.filter((e) => e.impact !== 'bybit') ?? [];
  // Календарь знает только эту и следующую неделю: раньше — событие не оцениваем.
  if (macro.length && Math.min(...macro.map((e) => e.at)) <= h.opened) ctx.event = macro.some((e) => e.impact === 'high' && Math.abs(e.at - h.opened!) <= 3600e3);
  return ctx;
}
