// Реальные ордера: расчёт объёма по правилам инструмента Bybit и проверка лимитов на сервере.
// Лимиты нельзя обойти из приложения: сервер пересчитывает и проверяет всё сам перед каждым ордером.
import { dailyDay } from '../../src/learn/daily.js';
import { baseOf, BybitError, signed, type Creds, type Net } from './bybit.js';

// У демо-торговли цены и инструменты основной сети; свои — только у тестовой сети.
const marketNet = (net?: Net): Net => (net === 'test' ? 'test' : 'main');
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

// Публичные данные — из той же сети, что и ключ: у тестовой сети свои цены и инструменты.
async function pub<T>(path: string, net?: Net): Promise<T> {
  const j = (await (await fetch(`${baseOf(marketNet(net))}${path}`)).json()) as { retCode: number; retMsg: string; result: T };
  if (j.retCode !== 0) throw new BybitError(j.retMsg, j.retCode);
  return j.result;
}

// Текущая цена в сети ключа — для экрана ордера на тестовой сети, где цены свои.
export async function lastPrice(net: Net | undefined, category: 'spot' | 'linear', symbol: string) {
  const t = await pub<{ list: { lastPrice: string }[] }>(`/v5/market/tickers?category=${category}&symbol=${symbol}`, net);
  return Number(t.list[0]?.lastPrice) || 0;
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

type Wallet = { list: { totalEquity: string; totalAvailableBalance: string; coin: { coin: string; walletBalance: string }[] }[] };

// Всё, что нужно от биржи для расчёта: правила инструмента, текущая цена и кошелёк пользователя — одновременно.
async function loadMarket(c: Creds, r: OrderReq) {
  const [info, tick, wallet] = await Promise.all([
    pub<{ list: Instrument[] }>(`/v5/market/instruments-info?category=${r.category}&symbol=${r.symbol}`, c.net),
    pub<{ list: { lastPrice: string }[] }>(`/v5/market/tickers?category=${r.category}&symbol=${r.symbol}`, c.net),
    signed<Wallet>(c, 'GET', '/v5/account/wallet-balance', { accountType: 'UNIFIED' }),
  ]);
  const ins = info.list[0];
  // Код -2 — наш: api/real.ts показывает его текст человеку как есть.
  if (!ins || ins.status !== 'Trading') throw new BybitError('Инструмент сейчас не торгуется', -2);
  const w = wallet.list[0];
  return {
    ins,
    last: Number(tick.list[0]?.lastPrice),
    equity: Number(w?.totalEquity) || 0,
    available: Number(w?.totalAvailableBalance) || 0,
    coinBalance: (coin: string) => Number(w?.coin.find((x) => x.coin === coin)?.walletBalance ?? 0),
  };
}

// Дневной лимит убытка: от стоимости счёта в начале дня. Если сегодня ещё не торговали — начало дня сейчас.
function dayLossLeft(row: { day_no: number | null; day_eq0: number | null }, equity: number, limits: Limits) {
  const eq0 = row.day_no === dailyDay() && row.day_eq0 ? Number(row.day_eq0) : equity;
  return eq0 * (limits.dailyLoss / 100) - Math.max(0, eq0 - equity);
}

// Размер сделки: плечо в пределах лимита и инструмента, доля счёта и свободные деньги.
function checkSize(r: OrderReq, ins: Instrument, limits: Limits, equity: number, available: number, problems: string[]) {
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
  // 1e-9 — запас на погрешность float: ровно 20% счёта должно проходить.
  if (opening && margin > maxSpend + 1e-9) problems.push(`На одну сделку — не больше ${limits.pct}% счёта (${maxSpend.toFixed(2)} USDT)`);
  if (opening && margin > available + 1e-9) problems.push(`Недостаточно свободных средств: доступно ${available.toFixed(2)} USDT`);
  return { lev, usdt, margin, notional };
}

// Стоп и тейк: на фьючерсах стоп обязателен, и оба должны стоять с правильной стороны от цены входа.
function checkStops(r: OrderReq, price: number, problems: string[]) {
  const fut = r.category === 'linear';
  const long = r.side === 'Buy';
  if (fut && !(r.sl && r.sl > 0)) problems.push('Поставьте стоп-лосс — без него сделка не откроется');
  if (r.sl && price > 0 && (long ? r.sl >= price : r.sl <= price)) problems.push(long ? 'Стоп для покупки должен быть ниже цены входа' : 'Стоп для шорта должен быть выше цены входа');
  if (r.tp && price > 0 && (long ? r.tp <= price : r.tp >= price)) problems.push(long ? 'Тейк для покупки должен быть выше цены входа' : 'Тейк для шорта должен быть ниже цены входа');
  if (!fut && r.type === 'Market' && (r.sl || r.tp)) problems.push('На споте стоп и тейк ставятся только к лимитному ордеру — выберите «Лимитный»');
}

// Объём в том виде, как его примет Bybit: по шагу инструмента и вниз — чтобы не выйти за сумму.
function orderQty(r: OrderReq, lot: Instrument['lotSizeFilter'], price: number, last: number, usdt: number, notional: number) {
  if (r.category === 'linear') {
    // Лимитная продажа ниже рынка исполнится сразу по рынку — объём считаем от большей цены,
    // иначе позиция выйдет больше лимита доли счёта.
    const sizePx = r.side === 'Sell' && r.type === 'Limit' ? Math.max(price, last) : price;
    return { qty: floorTo(notional / sizePx, lot.qtyStep ?? '0.001'), qtyIsQuote: false };
  }
  // Спот-покупка по рынку: Bybit принимает сумму в USDT, количество монет посчитает сам.
  if (r.side === 'Buy' && r.type === 'Market') return { qty: usdt.toFixed(2), qtyIsQuote: true };
  return { qty: floorTo(usdt / price, lot.basePrecision ?? lot.qtyStep ?? '0.000001'), qtyIsQuote: false };
}

// Минимумы биржи и, для продажи на споте, сколько монет реально есть.
function checkQty(r: OrderReq, ins: Instrument, q: { qty: string; qtyIsQuote: boolean }, notional: number, have: number, problems: string[]) {
  const lot = ins.lotSizeFilter;
  if (!q.qtyIsQuote && Number(q.qty) < Number(lot.minOrderQty)) problems.push(`Слишком маленький объём: минимум ${lot.minOrderQty} ${ins.baseCoin}`);
  const minNotional = Number(lot.minNotionalValue ?? lot.minOrderAmt ?? 0);
  if (minNotional && notional < minNotional) problems.push(`Минимальная сумма сделки — ${minNotional} USDT`);
  if (r.category === 'spot' && r.side === 'Sell' && Number(q.qty) > have + 1e-12) problems.push(`На счёте только ${have} ${ins.baseCoin}`);
}

// Убыток до стопа с комиссиями входа и выхода; без стопа риск не определён.
function riskToStop(r: OrderReq, price: number, realQty: number, notional: number) {
  return r.sl ? Math.abs(price - r.sl) * realQty + notional * FEE[r.category] * 2 : null;
}

// Расчёт и проверка ордера. Нарушения не бросаются, а собираются в problems — приложение покажет их все сразу.
// Бросаются только ошибки биржи и связи: текст для человека из них делает api/real.ts.
export async function planOrder(c: Creds, row: { limits: Partial<Limits>; day_no: number | null; day_eq0: number | null }, r: OrderReq): Promise<OrderPlan & { tick: string }> {
  const limits = effectiveLimits(row.limits);
  const problems: string[] = [];
  const { ins, last, equity, available, coinBalance } = await loadMarket(c, r);
  const price = r.type === 'Limit' ? Number(r.price) : last;
  if (!(price > 0)) problems.push('Укажите цену');

  const dayLeft = dayLossLeft(row, equity, limits);
  if (dayLeft <= 0) problems.push(`Дневной лимит убытка ${limits.dailyLoss}% исчерпан — торговля откроется завтра в 00:00 по Минску`);

  const { lev, usdt, margin, notional } = checkSize(r, ins, limits, equity, available, problems);
  checkStops(r, price, problems);
  const q = orderQty(r, ins.lotSizeFilter, price, last, usdt, notional);
  checkQty(r, ins, q, notional, coinBalance(ins.baseCoin), problems);

  // Для спот-покупки по рынку объём в USDT — для риска переводим в монеты по цене.
  const risk = riskToStop(r, price, q.qtyIsQuote ? usdt / price : Number(q.qty), notional);
  if (risk !== null && dayLeft > 0 && risk > dayLeft) problems.push(`Убыток до стопа (${risk.toFixed(2)} USDT) больше остатка дневного лимита (${dayLeft.toFixed(2)} USDT)`);

  return {
    ok: problems.length === 0,
    problems,
    qty: q.qty,
    qtyIsQuote: q.qtyIsQuote,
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
