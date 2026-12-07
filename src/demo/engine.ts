// Движок демо-торговли: сделки, лимитки, TP/SL и ликвидации. Чистые функции над копией счёта.

import { fmtNum, fmtQty } from '../format.js';
import {
  LIMITS,
  MAKER_FEE,
  equity,
  MIN_FUT_NOTIONAL,
  MIN_SPOT_USDT,
  SPOT_FEE,
  TAKER_FEE,
  liquidationPrice,
  newId,
  priceKey,
  unrealizedPnl,
  type Account,
  type FutSide,
  type HistoryItem,
  type Instr,
  type Position,
} from './model.js';

export class DemoError extends Error {}

export interface DemoEvent {
  tone: 'ok' | 'warn' | 'bad';
  text: string;
}

export interface Result {
  acc: Account;
  events: DemoEvent[];
}

// Свеча (или текущая цена как свеча из одной точки) для проверки срабатываний.
export interface Tick {
  t: number;
  high: number;
  low: number;
}

export type OrderType = 'market' | 'limit';

const EPS = 1e-12;
const usd = (v: number) => (v >= 0 ? '+' : '−') + fmtNum(Math.abs(v), 2) + ' USDT';
const sideRu = (s: FutSide) => (s === 'long' ? 'лонг' : 'шорт');

function addHistory(acc: Account, item: Omit<HistoryItem, 'id'>) {
  acc.history.unshift({ id: newId(), ...item });
  if (acc.history.length > LIMITS.history) acc.history.length = LIMITS.history;
}

function addHolding(acc: Account, instr: Instr, qty: number, price: number) {
  let h = acc.holdings.find((x) => x.symbol === instr.symbol);
  if (!h) {
    if (acc.holdings.length >= LIMITS.holdings) throw new DemoError(`Не больше ${LIMITS.holdings} разных монет в портфеле`);
    h = { ...instr, qty: 0, locked: 0, avg: price };
    acc.holdings.push(h);
  }
  const total = h.qty + h.locked;
  h.avg = (total * h.avg + qty * price) / (total + qty);
  h.qty += qty;
}

function dropEmptyHoldings(acc: Account) {
  acc.holdings = acc.holdings.filter((h) => h.qty + h.locked > EPS);
}

function checkOrderLimit(acc: Account) {
  if (acc.orders.length >= LIMITS.orders) throw new DemoError(`Не больше ${LIMITS.orders} лимитных ордеров одновременно`);
}

// ---------- Спот и акции ----------

export function spotBuy(src: Account, instr: Instr, type: OrderType, price: number, usdt: number, t = Date.now(), note?: string): Result {
  const acc = structuredClone(src);
  if (!(usdt >= MIN_SPOT_USDT)) throw new DemoError(`Минимальная сумма — ${MIN_SPOT_USDT} USDT`);
  if (!(price > 0)) throw new DemoError('Укажите цену');
  const fee = usdt * SPOT_FEE;
  if (usdt + fee > acc.balance + EPS) throw new DemoError('Недостаточно USDT на демо-счёте');
  const qty = usdt / price;
  acc.balance -= usdt + fee;
  if (type === 'market') {
    addHolding(acc, instr, qty, price);
    addHistory(acc, { ...instr, t, kind: 'buy', price, qty, fee, note });
    return { acc, events: [{ tone: 'ok', text: `Куплено ${fmtQty(qty)} ${instr.base} по ${fmtNum(price, instr.dp)}` }] };
  }
  checkOrderLimit(acc);
  acc.orders.push({ ...instr, id: newId(), side: 'buy', price, qty, reserved: usdt + fee, at: t, note });
  return { acc, events: [{ tone: 'ok', text: `Лимитный ордер на покупку ${instr.base} по ${fmtNum(price, instr.dp)} выставлен` }] };
}

export function spotSell(src: Account, instr: Instr, type: OrderType, price: number, qty: number, t = Date.now(), note?: string): Result {
  const acc = structuredClone(src);
  if (!(price > 0)) throw new DemoError('Укажите цену');
  if (!(qty > 0)) throw new DemoError('Укажите количество');
  if (qty * price < MIN_SPOT_USDT) throw new DemoError(`Минимальная сумма — ${MIN_SPOT_USDT} USDT`);
  const h = acc.holdings.find((x) => x.symbol === instr.symbol);
  if (!h || h.qty + EPS < qty) throw new DemoError(`Недостаточно ${instr.base} в портфеле`);
  if (type === 'market') {
    const events = [sellNow(acc, h, Math.min(qty, h.qty), price, t, false, note)];
    dropEmptyHoldings(acc);
    return { acc, events };
  }
  checkOrderLimit(acc);
  const q = Math.min(qty, h.qty);
  h.qty -= q;
  h.locked += q;
  acc.orders.push({ ...instr, id: newId(), side: 'sell', price, qty: q, reserved: 0, at: t, note });
  return { acc, events: [{ tone: 'ok', text: `Лимитный ордер на продажу ${instr.base} по ${fmtNum(price, instr.dp)} выставлен` }] };
}

function sellNow(acc: Account, h: Account['holdings'][number], qty: number, price: number, t: number, fromLocked = false, note?: string): DemoEvent {
  const proceeds = qty * price;
  const fee = proceeds * SPOT_FEE;
  // Итог с комиссиями с обеих сторон: за продажу и за покупку этих монет (та же ставка от цены покупки).
  const pnl = (price - h.avg) * qty - fee - h.avg * qty * SPOT_FEE;
  const eq = Math.round(equity(acc, {}));
  if (fromLocked) h.locked -= qty;
  else h.qty -= qty;
  acc.balance += proceeds - fee;
  addHistory(acc, { market: h.market, symbol: h.symbol, base: h.base, dp: h.dp, t, kind: 'sell', price, qty, fee, pnl, note, avg: h.avg, eq, plan: !!note || undefined });
  return { tone: pnl >= 0 ? 'ok' : 'warn', text: `Продано ${fmtQty(qty)} ${h.base} по ${fmtNum(price, h.dp)} · ${usd(pnl)}` };
}

// ---------- Фьючерсы ----------

export interface FutParams {
  side: FutSide;
  type: OrderType;
  price: number;
  margin: number;
  lev: number;
  tp?: number;
  sl?: number;
  note?: string;
}

export function validateTpSl(side: FutSide, price: number, lev: number, tp?: number, sl?: number) {
  const liq = liquidationPrice(side, price, lev);
  if (side === 'long') {
    if (tp !== undefined && tp <= price) throw new DemoError('Тейк-профит для лонга должен быть выше цены входа');
    if (sl !== undefined && sl >= price) throw new DemoError('Стоп-лосс для лонга должен быть ниже цены входа');
    if (sl !== undefined && sl <= liq) throw new DemoError('Стоп-лосс ниже цены ликвидации — он не успеет сработать');
  } else {
    if (tp !== undefined && tp >= price) throw new DemoError('Тейк-профит для шорта должен быть ниже цены входа');
    if (sl !== undefined && sl <= price) throw new DemoError('Стоп-лосс для шорта должен быть выше цены входа');
    if (sl !== undefined && sl >= liq) throw new DemoError('Стоп-лосс выше цены ликвидации — он не успеет сработать');
  }
}

export function futOpen(src: Account, instr: Instr, p: FutParams, t = Date.now()): Result {
  const acc = structuredClone(src);
  if (!(p.price > 0)) throw new DemoError('Укажите цену');
  if (!(p.margin > 0)) throw new DemoError('Укажите маржу');
  const notional = p.margin * p.lev;
  if (notional < MIN_FUT_NOTIONAL) throw new DemoError(`Минимальный размер позиции — ${MIN_FUT_NOTIONAL} USDT`);
  validateTpSl(p.side, p.price, p.lev, p.tp, p.sl);
  const fee = notional * (p.type === 'market' ? TAKER_FEE : MAKER_FEE);
  if (p.margin + fee > acc.balance + EPS) throw new DemoError('Недостаточно USDT на демо-счёте');
  const qty = notional / p.price;

  if (p.type === 'limit') {
    checkOrderLimit(acc);
    // Каждая фьючерсная лимитка станет позицией — считаем их вместе, иначе лимит позиций обходится.
    const futOrders = acc.orders.filter((o) => o.side === 'long' || o.side === 'short').length;
    if (acc.positions.length + futOrders >= LIMITS.positions)
      throw new DemoError(`Не больше ${LIMITS.positions} позиций вместе с лимитными ордерами на фьючерсы`);
    acc.balance -= p.margin + fee;
    acc.orders.push({ ...instr, id: newId(), side: p.side, price: p.price, qty, reserved: p.margin + fee, lev: p.lev, margin: p.margin, tp: p.tp, sl: p.sl, at: t, note: p.note });
    return { acc, events: [{ tone: 'ok', text: `Лимитный ${sideRu(p.side)} ${instr.base} по ${fmtNum(p.price, instr.dp)} выставлен` }] };
  }
  if (acc.positions.length >= LIMITS.positions) throw new DemoError(`Не больше ${LIMITS.positions} открытых позиций`);
  acc.balance -= p.margin + fee;
  const pos = openPosition(acc, instr, p.side, p.price, qty, p.lev, p.margin, fee, t, p.tp, p.sl, p.note);
  return { acc, events: [{ tone: 'ok', text: `Открыт ${sideRu(pos.side)} ${p.lev}x ${instr.base} по ${fmtNum(p.price, instr.dp)}` }] };
}

function openPosition(acc: Account, instr: Instr, side: FutSide, price: number, qty: number, lev: number, margin: number, fee: number, t: number, tp?: number, sl?: number, note?: string) {
  const eq = Math.round(equity(acc, {}) + margin); // маржа уже списана с баланса — возвращаем её в оценку счёта
  const pos: Position = { ...instr, id: newId(), side, qty, entry: price, lev, margin, liq: liquidationPrice(side, price, lev), tp, sl, at: t, eq, plan: !!note || undefined };
  acc.positions.push(pos);
  addHistory(acc, { ...instr, t, kind: 'open', side, price, qty, fee, note });
  return pos;
}

export type CloseKind = 'close' | 'tp' | 'sl' | 'liq';

export function closePosition(src: Account, id: string, price: number, kind: CloseKind = 'close', t = Date.now()): Result {
  const acc = structuredClone(src);
  const event = closeInPlace(acc, id, price, kind, t);
  return { acc, events: event ? [event] : [] };
}

function closeInPlace(acc: Account, id: string, price: number, kind: CloseKind, t: number): DemoEvent | null {
  const i = acc.positions.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const p = acc.positions[i];
  acc.positions.splice(i, 1);
  let fee = 0;
  let pnl: number;
  if (kind === 'liq') {
    pnl = -p.margin;
  } else {
    fee = p.qty * price * TAKER_FEE;
    const payout = Math.max(0, p.margin + unrealizedPnl(p, price) - fee);
    acc.balance += payout;
    pnl = payout - p.margin;
  }
  addHistory(acc, {
    market: p.market,
    symbol: p.symbol,
    base: p.base,
    dp: p.dp,
    t,
    kind,
    side: p.side,
    price,
    qty: p.qty,
    fee,
    pnl,
    entry: p.entry,
    lev: p.lev,
    margin: p.margin,
    sl: p.sl,
    tp: p.tp,
    opened: p.at,
    eq: p.eq,
    plan: p.plan,
  });
  const what = `${sideRu(p.side)} ${p.lev}x ${p.base}`;
  if (kind === 'liq') return { tone: 'bad', text: `Ликвидация: ${what} по ${fmtNum(price, p.dp)} · ${usd(pnl)}` };
  if (kind === 'tp') return { tone: 'ok', text: `Тейк-профит: ${what} · ${usd(pnl)}` };
  if (kind === 'sl') return { tone: 'warn', text: `Стоп-лосс: ${what} · ${usd(pnl)}` };
  return { tone: pnl >= 0 ? 'ok' : 'warn', text: `Закрыт ${what} · ${usd(pnl)}` };
}

export function cancelOrder(src: Account, id: string): Result {
  const acc = structuredClone(src);
  const i = acc.orders.findIndex((o) => o.id === id);
  if (i < 0) return { acc, events: [] };
  const o = acc.orders[i];
  acc.orders.splice(i, 1);
  if (o.side === 'sell') {
    const h = acc.holdings.find((x) => x.symbol === o.symbol);
    if (h) {
      h.locked -= o.qty;
      h.qty += o.qty;
    }
  } else {
    acc.balance += o.reserved;
  }
  return { acc, events: [{ tone: 'ok', text: `Ордер ${o.base} по ${fmtNum(o.price, o.dp)} отменён` }] };
}

// ---------- Срабатывания по рынку ----------

// Прогоняет свечи одного инструмента: исполняет лимитки, затем проверяет ликвидацию, стоп и тейк.
// Если в одной свече задеты и стоп, и тейк, считаем, что первым сработал стоп (осторожный вариант).
export function processTicks(src: Account, key: string, ticks: Tick[]): Result {
  const acc = structuredClone(src);
  const events: DemoEvent[] = [];
  for (const k of ticks) {
    for (const o of [...acc.orders]) {
      if (priceKey(o.market, o.symbol) !== key || k.t < o.at) continue;
      const hit = o.side === 'buy' || o.side === 'long' ? k.low <= o.price : k.high >= o.price;
      if (!hit) continue;
      acc.orders = acc.orders.filter((x) => x.id !== o.id);
      if (o.side === 'buy') {
        addHolding(acc, o, o.qty, o.price);
        addHistory(acc, { market: o.market, symbol: o.symbol, base: o.base, dp: o.dp, t: k.t, kind: 'buy', price: o.price, qty: o.qty, fee: o.reserved - o.qty * o.price, note: o.note });
        events.push({ tone: 'ok', text: `Лимитка исполнена: куплено ${fmtQty(o.qty)} ${o.base} по ${fmtNum(o.price, o.dp)}` });
      } else if (o.side === 'sell') {
        const h = acc.holdings.find((x) => x.symbol === o.symbol);
        if (h) {
          const ev = sellNow(acc, h, o.qty, o.price, k.t, true, o.note);
          events.push({ ...ev, text: `Лимитка исполнена: п${ev.text.slice(1)}` });
        }
      } else {
        const fee = o.reserved - (o.margin ?? 0);
        const pos = openPosition(acc, o, o.side, o.price, o.qty, o.lev ?? 1, o.margin ?? 0, fee, k.t, o.tp, o.sl, o.note);
        events.push({ tone: 'ok', text: `Лимитка исполнена: открыт ${sideRu(pos.side)} ${pos.lev}x ${o.base} по ${fmtNum(o.price, o.dp)}` });
      }
    }
    for (const p of [...acc.positions]) {
      if (priceKey(p.market, p.symbol) !== key || k.t < p.at) continue;
      const long = p.side === 'long';
      let ev: DemoEvent | null = null;
      if (long ? k.low <= p.liq : k.high >= p.liq) ev = closeInPlace(acc, p.id, p.liq, 'liq', k.t);
      else if (p.sl !== undefined && (long ? k.low <= p.sl : k.high >= p.sl)) ev = closeInPlace(acc, p.id, p.sl, 'sl', k.t);
      else if (p.tp !== undefined && (long ? k.high >= p.tp : k.low <= p.tp)) ev = closeInPlace(acc, p.id, p.tp, 'tp', k.t);
      if (ev) events.push(ev);
    }
  }
  dropEmptyHoldings(acc);
  return { acc, events };
}

// Инструменты, по которым есть что проверять (ордера или позиции).
export function watchedKeys(acc: Account) {
  const keys = new Set<string>();
  for (const o of acc.orders) keys.add(priceKey(o.market, o.symbol));
  for (const p of acc.positions) keys.add(priceKey(p.market, p.symbol));
  return keys;
}
