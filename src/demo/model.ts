import type { Tally } from './tally';
// Демо-счёт: типы, комиссии и формулы. Чистые данные, без React.

import type { Market } from '../bybit/hooks';
import type { Category } from '../bybit/rest';

export const SPOT_FEE = 0.001; // спот Bybit: 0.1%
export const MAKER_FEE = 0.0002; // фьючерсы, лимитный ордер: 0.02%
export const TAKER_FEE = 0.00055; // фьючерсы, рыночный ордер, TP/SL, ликвидация: 0.055%
export const MAINT_MARGIN = 0.005; // поддерживающая маржа 0.5% — для цены ликвидации

export const LIMITS = { positions: 10, orders: 10, holdings: 20, history: 30 }; // история — столько, сколько помещается в хранилище
export const MIN_SPOT_USDT = 1;
export const MIN_FUT_NOTIONAL = 5;

export interface Instr {
  market: Market;
  symbol: string;
  base: string;
  dp: number; // знаков после запятой в цене
}

export interface Holding extends Instr {
  qty: number; // свободное количество
  locked: number; // заблокировано в лимитных ордерах на продажу
  avg: number; // средняя цена покупки
}

export type FutSide = 'long' | 'short';

export interface Position extends Instr {
  id: string;
  side: FutSide;
  qty: number;
  entry: number;
  lev: number;
  margin: number;
  liq: number;
  tp?: number;
  sl?: number;
  at: number;
  plan?: boolean; // перед входом записан план сделки
  eq?: number; // примерная стоимость счёта в момент входа — для разбора риска
}

export type OrderSide = 'buy' | 'sell' | FutSide;

export interface Order extends Instr {
  id: string;
  side: OrderSide;
  price: number;
  qty: number;
  reserved: number; // USDT, списанные под ордер (покупка или маржа + комиссия)
  lev?: number;
  margin?: number;
  tp?: number;
  sl?: number;
  at: number;
  note?: string; // план сделки, записанный перед входом
}

export type HistoryKind = 'buy' | 'sell' | 'open' | 'close' | 'tp' | 'sl' | 'liq';

export interface HistoryItem extends Instr {
  id: string;
  t: number;
  kind: HistoryKind;
  side?: FutSide;
  price: number;
  qty: number;
  fee: number;
  pnl?: number;
  note?: string; // план сделки, записанный перед входом
  // Для разбора сделки (только у закрытий позиций и продаж на споте):
  entry?: number;
  lev?: number;
  margin?: number;
  sl?: number;
  tp?: number;
  opened?: number; // время входа
  eq?: number; // стоимость счёта при входе (у спота — при продаже)
  plan?: boolean;
  avg?: number; // средняя цена покупки (спот)
}

export interface Account {
  start: number;
  balance: number; // свободные USDT
  holdings: Holding[];
  positions: Position[];
  orders: Order[];
  history: HistoryItem[];
  syncedAt: number; // до какого момента проверены лимитки, стопы и ликвидации
  tally?: Tally; // итоги всех закрытых сделок для «Готов к реалу»
}

export const categoryOf = (market: Market): Category => (market === 'fut' ? 'linear' : 'spot');
export const priceKey = (market: Market, symbol: string) => `${categoryOf(market)}:${symbol}`;

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function newAccount(start: number): Account {
  return { start, balance: start, holdings: [], positions: [], orders: [], history: [], syncedAt: Date.now() };
}

export function liquidationPrice(side: FutSide, entry: number, lev: number) {
  const k = side === 'long' ? 1 - 1 / lev + MAINT_MARGIN : 1 + 1 / lev - MAINT_MARGIN;
  return Math.max(0, entry * k);
}

export function unrealizedPnl(p: Position, price: number) {
  return (p.side === 'long' ? price - p.entry : p.entry - price) * p.qty;
}

export type Prices = Record<string, number>;

// Стоимость счёта: свободные деньги + зарезервированное под ордера + монеты + маржа и прибыль позиций.
export function equity(acc: Account, prices: Prices) {
  let total = acc.balance;
  for (const o of acc.orders) total += o.reserved;
  for (const h of acc.holdings) total += (h.qty + h.locked) * (prices[priceKey(h.market, h.symbol)] ?? h.avg);
  for (const p of acc.positions) {
    const px = prices[priceKey(p.market, p.symbol)];
    total += p.margin + (px ? unrealizedPnl(p, px) : 0);
  }
  return total;
}
