// Реальные ордера: расчёт объёма по правилам инструмента Bybit и проверка лимитов на сервере.
// Лимиты нельзя обойти из приложения: сервер пересчитывает и проверяет всё сам перед каждым ордером.
import { dailyDay } from '../../src/learn/daily.js';
import { BybitError, signed, type Creds } from './bybit.js';
import { db } from './db.js';

export const DEFAULT_LIMITS = { lev: 10, pct: 20, dailyLoss: 5 };
export type Limits = typeof DEFAULT_LIMITS;

// Пользователь может только ужесточить лимиты.
export function effectiveLimits(saved: Partial<Limits> | null | undefined): Limits {
  const clamp = (v: unknown, def: number, min: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(def, v)) : def);
  return {
    lev: Math.round(clamp(saved?.lev, DEFAULT_LIMITS.lev, 1)),
    pct: clamp(saved?.pct, DEFAULT_LIMITS.pct, 1),
    dailyLoss: clamp(saved?.dailyLoss, DEFAULT_LIMITS.dailyLoss, 1),
  };
}

export interface OrderReq {
  category: 'spot' | 'linear';
  symbol: string;
  side: 'Buy' | 'Sell';
  type: 'Market' | 'Limit';
  price?: number; // для лимитного
  usdt: number; // сумма: для спота — сколько USDT тратим (покупка) или на сколько продаём; для фьючерсов — маржа
  lev?: number;
  sl?: number;
  tp?: number;
}

export interface OrderPlan {
  ok: boolean;
  problems: string[];
  qty: string; // как уйдёт в Bybit
  qtyIsQuote: boolean; // спот-покупка по рынку: количество в USDT
  price: number; // цена расчёта (лимитная или текущая)
  notional: number; // размер позиции в USDT
  margin: number;
  lev: number;
  fee: number; // примерная комиссия входа
  risk: number | null; // примерный убыток до стопа, USDT
  riskPct: number | null; // от стоимости счёта, %
  equity: number;
  base: string;
  limits: Limits;
  dayLeft: number | null; // сколько ещё можно потерять сегодня, USDT
}

interface Instrument {
  baseCoin: string;
  priceFilter: { tickSize: string };
  lotSizeFilter: { qtyStep?: string; basePrecision?: string; minOrderQty: string; minNotionalValue?: string; minOrderAmt?: string };
  leverageFilter?: { maxLeverage: string };
  status: string;
}

async function pub<T>(path: string): Promise<T> {
  const j = (await (await fetch(`https://api.bybit.com${path}`)).json()) as { retCode: number; retMsg: string; result: T };
  if (j.retCode !== 0) throw new BybitError(j.retMsg, j.retCode);
  return j.result;
}

const decimals = (step: string) => (step.includes('.') ? step.split('.')[1].replace(/0+$/, '').length : 0);
const floorTo = (v: number, step: string) => {
  const s = Number(step);
  const d = decimals(step);
  return (Math.floor(v / s + 1e-9) * s).toFixed(d);
};
const roundTo = (v: number, step: string) => {
  const s = Number(step);
  return (Math.round(v / s) * s).toFixed(decimals(step));
};

const FEE = { spot: 0.001, linear: 0.00055 };

export async function planOrder(c: Creds, row: { limits: Partial<Limits>; day_no: number | null; day_eq0: number | null }, r: OrderReq): Promise<OrderPlan & { tick: string }> {
  const limits = effectiveLimits(row.limits);
  const problems: string[] = [];
  const [info, tick, wallet] = await Promise.all([
    pub<{ list: Instrument[] }>(`/v5/market/instruments-info?category=${r.category}&symbol=${r.symbol}`),
    pub<{ list: { lastPrice: string }[] }>(`/v5/market/tickers?category=${r.category}&symbol=${r.symbol}`),
    signed<{ list: { totalEquity: string; totalAvailableBalance: string; coin: { coin: string; walletBalance: string }[] }[] }>(c, 'GET', '/v5/account/wallet-balance', {
      accountType: 'UNIFIED',
    }),
  ]);
  const ins = info.list[0];
  if (!ins || ins.status !== 'Trading') throw new BybitError('Инструмент сейчас не торгуется', -2);
  const last = Number(tick.list[0]?.lastPrice);
  const price = r.type === 'Limit' ? Number(r.price) : last;
  if (!(price > 0)) problems.push('Укажите цену');
  const equity = Number(wallet.list[0]?.totalEquity) || 0;
  const available = Number(wallet.list[0]?.totalAvailableBalance) || 0;

  // Дневной лимит убытка: от стоимости счёта в начале дня.
  const day = dailyDay();
  const eq0 = row.day_no === day && row.day_eq0 ? Number(row.day_eq0) : equity;
  const dayLeft = eq0 * (limits.dailyLoss / 100) - Math.max(0, eq0 - equity);
  if (dayLeft <= 0) problems.push(`Дневной лимит убытка ${limits.dailyLoss}% исчерпан — торговля откроется завтра в 00:00 по Минску`);

  const fut = r.category === 'linear';
  const lev = fut ? Math.round(r.lev ?? 1) : 1;
  const maxLev = Math.min(limits.lev, Number(ins.leverageFilter?.maxLeverage ?? limits.lev));
  if (fut && (lev < 1 || lev > maxLev)) problems.push(`Плечо не больше ${maxLev}x`);

  const usdt = Number(r.usdt);
  if (!(usdt > 0)) problems.push('Укажите сумму');
  const margin = usdt;
  const notional = fut ? margin * lev : usdt;
  const maxSpend = (equity * limits.pct) / 100;
  // Продажа монет на споте не увеличивает риск — лимит доли для неё не нужен.
  const opening = fut || r.side === 'Buy';
  if (opening && margin > maxSpend + 1e-9) problems.push(`На одну сделку — не больше ${limits.pct}% счёта (${maxSpend.toFixed(2)} USDT)`);
  if (opening && margin > available + 1e-9) problems.push(`Недостаточно свободных средств: доступно ${available.toFixed(2)} USDT`);

  // Стоп: на фьючерсах обязателен и должен стоять с правильной стороны.
  const long = r.side === 'Buy';
  if (fut && !(r.sl && r.sl > 0)) problems.push('Поставьте стоп-лосс — без него сделка не откроется');
  if (r.sl && price > 0 && (long ? r.sl >= price : r.sl <= price)) problems.push(long ? 'Стоп для покупки должен быть ниже цены входа' : 'Стоп для шорта должен быть выше цены входа');
  if (r.tp && price > 0 && (long ? r.tp <= price : r.tp >= price)) problems.push(long ? 'Тейк для покупки должен быть выше цены входа' : 'Тейк для шорта должен быть ниже цены входа');
  if (!fut && r.type === 'Market' && (r.sl || r.tp)) problems.push('На споте стоп и тейк ставятся только к лимитному ордеру — выберите «Лимитный»');

  // Объём по шагу инструмента.
  const lot = ins.lotSizeFilter;
  // Лимитная продажа ниже рынка исполнится сразу по рынку — объём считаем от большей цены,
  // иначе позиция выйдет больше лимита доли счёта.
  const sizePx = r.side === 'Sell' && r.type === 'Limit' ? Math.max(price, last) : price;
  let qty = '0';
  let qtyIsQuote = false;
  if (fut) qty = floorTo(notional / sizePx, lot.qtyStep ?? '0.001');
  else if (r.side === 'Buy' && r.type === 'Market') {
    qty = usdt.toFixed(2); // спот-покупка по рынку: сумма в USDT
    qtyIsQuote = true;
  } else qty = floorTo(usdt / price, lot.basePrecision ?? lot.qtyStep ?? '0.000001');
  if (!qtyIsQuote && Number(qty) < Number(lot.minOrderQty)) problems.push(`Слишком маленький объём: минимум ${lot.minOrderQty} ${ins.baseCoin}`);
  const minNotional = Number(lot.minNotionalValue ?? lot.minOrderAmt ?? 0);
  if (minNotional && notional < minNotional) problems.push(`Минимальная сумма сделки — ${minNotional} USDT`);
  if (!fut && r.side === 'Sell') {
    const have = Number(wallet.list[0]?.coin.find((x) => x.coin === ins.baseCoin)?.walletBalance ?? 0);
    if (Number(qty) > have + 1e-12) problems.push(`На счёте только ${have} ${ins.baseCoin}`);
  }

  const realQty = qtyIsQuote ? usdt / price : Number(qty);
  const risk = r.sl ? Math.abs(price - r.sl) * realQty + notional * FEE[r.category] * 2 : fut ? null : null;
  if (risk !== null && dayLeft > 0 && risk > dayLeft) problems.push(`Убыток до стопа (${risk.toFixed(2)} USDT) больше остатка дневного лимита (${dayLeft.toFixed(2)} USDT)`);

  return {
    ok: problems.length === 0,
    problems,
    qty,
    qtyIsQuote,
    price,
    notional,
    margin,
    lev,
    fee: notional * FEE[r.category],
    risk,
    riskPct: risk !== null && equity ? (risk / equity) * 100 : null,
    equity,
    base: ins.baseCoin,
    limits,
    dayLeft: Math.max(0, dayLeft),
    tick: ins.priceFilter.tickSize,
  };
}

// Выставляет ордер. orderLinkId из приложения защищает от двойной отправки одного и того же ордера.
export async function placeOrder(c: Creds, r: OrderReq, plan: OrderPlan & { tick: string }, linkId: string) {
  if (r.category === 'linear') {
    try {
      await signed(c, 'POST', '/v5/position/set-leverage', { category: 'linear', symbol: r.symbol, buyLeverage: String(plan.lev), sellLeverage: String(plan.lev) });
    } catch (e) {
      if (!(e instanceof BybitError && e.code === 110043)) throw e; // 110043 — плечо уже такое
    }
  }
  const body: Record<string, string | number> = {
    category: r.category,
    symbol: r.symbol,
    side: r.side,
    orderType: r.type,
    qty: plan.qty,
    orderLinkId: linkId,
  };
  if (r.type === 'Limit') {
    body.price = roundTo(plan.price, plan.tick);
    body.timeInForce = 'GTC';
  }
  if (r.category === 'spot' && plan.qtyIsQuote) body.marketUnit = 'quoteCoin';
  if (r.sl) body.stopLoss = roundTo(r.sl, plan.tick);
  if (r.tp) body.takeProfit = roundTo(r.tp, plan.tick);
  if (r.category === 'linear' && (r.sl || r.tp)) body.tpslMode = 'Full';
  return signed<{ orderId: string; orderLinkId: string }>(c, 'POST', '/v5/order/create', body);
}

// Отсчёт дневного убытка: стоимость счёта на начало дня запоминается при первом ордере дня.
export async function markDay(tgId: number, row: { day_no: number | null }, equity: number) {
  const day = dailyDay();
  if (row.day_no === day) return;
  await db(`api_keys?tg_id=eq.${tgId}`, { method: 'PATCH', body: { day_no: day, day_eq0: equity } });
}
