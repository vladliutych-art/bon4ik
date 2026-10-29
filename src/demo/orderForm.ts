// Расчёты формы демо-ордера: из того, что ввёл человек, — суммы, риск, предупреждения, сводка и проверка.
// Чистые функции без React, чтобы их можно было проверить тестами.
import { fmtNum, fmtPct, fmtQty } from '../format';
import { MAKER_FEE, SPOT_FEE, TAKER_FEE, liquidationPrice, type FutSide, type Holding } from './model';
import type { OrderType } from './engine';

export type Side = 'buy' | 'sell';

// Число из поля ввода: пробелы и запятая допускаются. Не число — NaN (дальше проверки «> 0» его отсекут).
export const parseNum = (s: string) => {
  const v = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
// Необязательное поле: пустое — undefined, иначе число или NaN.
export const parseOptNum = (s: string) => (s.trim() ? parseNum(s) : undefined);

export interface FormShape {
  fut: boolean;
  side: Side;
  type: OrderType;
}

// Что вводим: сумму в USDT (покупка спот), количество монет (продажа спот) или маржу (фьючерсы).
export const amountInUsdt = ({ fut, side }: FormShape) => fut || side === 'buy';

// Сумма для кнопки «N%» от доступного. Комиссию вычитаем заранее, иначе 100% не пройдёт по балансу.
export function percentAmount(f: FormShape & { available: number; pct: number; lev: number }) {
  const part = f.available * (f.pct / 100);
  let v: number;
  if (!f.fut && f.side === 'sell') v = part;
  else if (f.fut) v = part / (1 + f.lev * (f.type === 'market' ? TAKER_FEE : MAKER_FEE)); // комиссия берётся со всего объёма с плечом
  else v = part / (1 + SPOT_FEE);
  if (!(v > 0)) return '';
  // USDT — вниз до центов; монеты — 8 значащих цифр, без хвоста из float.
  return (amountInUsdt(f) ? Math.floor(v * 100) / 100 : Number(v.toPrecision(8))).toString();
}

export interface Metrics {
  positionUsd: number;
  pctOfEq: number;
  riskPct: number | undefined;
  rr: number | undefined;
}

// Метрики сделки: доля от счёта, риск до стопа, соотношение прибыль/риск (риск и R — только для фьючерсов).
export function orderMetrics(f: FormShape & { amount: number; price: number; lev: number; sl?: number; tp?: number; eq: number }): Metrics {
  const { fut, side, amount, price, lev, sl, tp, eq } = f;
  const positionUsd = fut ? amount * lev : side === 'buy' ? amount : amount * price;
  const pctOfEq = eq > 0 && positionUsd > 0 ? (positionUsd / eq) * 100 : 0;
  const qtyFut = fut && price > 0 ? (amount * lev) / price : 0;
  const riskUsd = fut && sl && sl > 0 ? Math.abs(price - sl) * qtyFut : undefined;
  const riskPct = riskUsd !== undefined && eq > 0 ? (riskUsd / eq) * 100 : undefined;
  const rr = fut && sl && tp && Math.abs(price - sl) > 0 ? Math.abs(tp - price) / Math.abs(price - sl) : undefined;
  return { positionUsd, pctOfEq, riskPct, rr };
}

// Мягкие предупреждения: сделку не запрещают, а объясняют риск по правилам из уроков.
export function orderWarnings(f: FormShape & { amount: number; price: number; lev: number; sl?: number; lossStreak: number } & Metrics) {
  const w: string[] = [];
  if (!(f.amount > 0) || !(f.price > 0)) return w;
  if (f.fut && !f.sl) w.push('Без стоп-лосса убыток ограничен только ликвидацией — это вся маржа.');
  if (f.riskPct !== undefined && f.riskPct > 2) w.push(`Риск до стопа — ${f.riskPct.toFixed(1)}% счёта. Рекомендуемый максимум — 1–2%.`);
  if (f.rr !== undefined && f.rr < 1.5) w.push(`Прибыль/риск 1:${f.rr.toFixed(1)} — меньше рекомендуемых 1:2.`);
  if (f.fut && f.lev >= 20) w.push(`Плечо ${f.lev}x: ликвидация уже при движении ~${(100 / f.lev).toFixed(1)}% против вас.`);
  if (!f.fut && f.side === 'buy' && f.pctOfEq > 25) w.push(`В одну монету уходит ${f.pctOfEq.toFixed(0)}% счёта — подумайте о диверсификации.`);
  if (f.lossStreak >= 3) w.push('Три убытка подряд. Может, сделать паузу и перечитать торговый план?');
  return w;
}

export type SummaryRow = [label: string, value: string, tone?: string];

// Сводка перед отправкой: что получите, комиссия, ликвидация, риск и прибыль до стопа/тейка.
export function orderSummary(
  f: FormShape & { amount: number; price: number; lev: number; sl?: number; tp?: number; shown: string; dp: number; holding?: Holding },
): SummaryRow[] {
  const { amount, price } = f;
  if (!(price > 0) || !(amount > 0)) return [];
  if (f.fut) return futSummary(f);
  if (f.side === 'buy')
    return [
      ['Получите', `≈ ${fmtQty(amount / price)} ${f.shown}`],
      ['Комиссия 0.1%', `${fmtNum(amount * SPOT_FEE, 2)} USDT`],
      ['Спишется', `${fmtNum(amount * (1 + SPOT_FEE), 2)} USDT`],
    ];
  const proceeds = amount * price;
  const rows: SummaryRow[] = [
    ['Получите', `≈ ${fmtNum(proceeds * (1 - SPOT_FEE), 2)} USDT`],
    ['Комиссия 0.1%', `${fmtNum(proceeds * SPOT_FEE, 2)} USDT`],
  ];
  if (f.holding) {
    const pnl = (price - f.holding.avg) * amount - proceeds * SPOT_FEE - f.holding.avg * amount * SPOT_FEE;
    rows.push(['Результат сделки', `${pnl >= 0 ? '+' : '−'}${fmtNum(Math.abs(pnl), 2)} USDT`, pnl >= 0 ? 'up' : 'down']);
  }
  return rows;
}

function futSummary(f: { side: Side; type: OrderType; amount: number; price: number; lev: number; sl?: number; tp?: number; shown: string; dp: number }): SummaryRow[] {
  const { amount, price, lev, sl, tp } = f;
  const futSide: FutSide = f.side === 'buy' ? 'long' : 'short';
  const notional = amount * lev;
  const qty = notional / price;
  const fee = notional * (f.type === 'market' ? TAKER_FEE : MAKER_FEE);
  const rows: SummaryRow[] = [
    ['Размер позиции', `${fmtNum(notional, 2)} USDT ≈ ${fmtQty(qty)} ${f.shown}`],
    ['Комиссия', `${fmtNum(fee, 2)} USDT`],
    ['Цена ликвидации', fmtNum(liquidationPrice(futSide, price, lev), f.dp), 'warn'],
  ];
  if (sl && sl > 0) {
    const loss = Math.abs(sl - price) * qty;
    rows.push(['Риск до стоп-лосса', `−${fmtNum(loss, 2)} USDT (${fmtPct((loss / amount) * 100).replace('+', '')} маржи)`, 'down']);
  }
  if (tp && tp > 0) rows.push(['Прибыль до тейк-профита', `+${fmtNum(Math.abs(tp - price) * qty, 2)} USDT`, 'up']);
  return rows;
}

// Подсказка внизу формы: главный риск именно этого вида сделки.
export function orderHint({ fut, side, type, lev }: FormShape & { lev: number }) {
  if (fut) return `С плечом ${lev}x движение цены на ~${(100 / lev).toFixed(lev >= 10 ? 1 : 0)}% против вас съест всю маржу. Ставьте стоп-лосс.`;
  if (side === 'sell') return 'Продавая дешевле цены покупки, вы фиксируете убыток.';
  return type === 'limit' ? 'Лимитный ордер ждёт вашу цену. Не дошла цена — деньги вернутся при отмене.' : 'Спот — вы покупаете саму монету. Ликвидации нет, но цена может упасть.';
}

// Проверка перед отправкой: текст ошибки для человека или null. Порядок важен — показываем первую проблему.
export function orderProblem(f: FormShape & { ready: boolean; price: number; amount: number; sl?: number; tp?: number; planRequired: boolean; plan: string }): string | null {
  if (!f.ready) return 'Демо-счёт ещё загружается';
  if (!(f.price > 0)) return f.type === 'limit' ? 'Укажите цену' : 'Нет текущей цены — проверьте связь';
  if (!(f.amount > 0)) return f.fut ? 'Укажите маржу' : f.side === 'buy' ? 'Укажите сумму' : 'Укажите количество';
  if (f.tp !== undefined && !(f.tp > 0)) return 'Проверьте тейк-профит';
  if (f.sl !== undefined && !(f.sl > 0)) return 'Проверьте стоп-лосс';
  // В режиме академии фьючерсная сделка — только с планом и стоп-лоссом.
  if (f.planRequired && f.sl === undefined) return 'В режиме академии поставьте стоп-лосс — где ваша идея отменяется';
  if (f.planRequired && f.plan.trim().length < 10) return 'Запишите план сделки: почему входите и что делаете, если цена пойдёт против';
  return null;
}
