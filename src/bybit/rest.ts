// Публичный REST API Bybit v5. Ключи не нужны.

export type Category = 'spot' | 'linear';

const BASE = 'https://api.bybit.com';

async function get<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
  const json = await res.json();
  if (json.retCode !== 0) throw new Error(json.retMsg || 'Bybit error');
  return json.result as T;
}

export interface Ticker {
  symbol: string;
  lastPrice: string;
  price24hPcnt: string;
  highPrice24h: string;
  lowPrice24h: string;
  turnover24h: string;
  volume24h: string;
  fundingRate?: string;
}

export interface Instrument {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  status: string;
  symbolType?: string;
  contractType?: string;
  priceFilter: { tickSize: string };
  leverageFilter?: { maxLeverage: string };
}

export interface Kline {
  time: number; // мс, начало свечи
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Trade {
  id: string;
  price: string;
  size: string;
  side: 'Buy' | 'Sell';
  time: number;
}

export type BookLevel = [price: string, size: string];

export function fetchTickers(category: Category) {
  return get<{ list: Ticker[] }>('/v5/market/tickers', { category }).then((r) => r.list);
}

export function fetchTicker(category: Category, symbol: string) {
  return get<{ list: Ticker[] }>('/v5/market/tickers', { category, symbol }).then((r) => r.list[0]);
}

export async function fetchInstruments(category: Category): Promise<Instrument[]> {
  const all: Instrument[] = [];
  let cursor = '';
  do {
    const params: Record<string, string | number> = { category, limit: 1000 };
    if (cursor) params.cursor = cursor;
    const r = await get<{ list: Instrument[]; nextPageCursor?: string }>('/v5/market/instruments-info', params);
    all.push(...r.list);
    cursor = r.nextPageCursor || '';
  } while (cursor);
  return all;
}

// end — подгрузка истории: свечи, начавшиеся не позже этого времени (мс); start — не раньше.
export function fetchKlines(category: Category, symbol: string, interval: string, limit = 500, end?: number, start?: number) {
  const params: Record<string, string | number> = { category, symbol, interval, limit };
  if (end !== undefined) params.end = end;
  if (start !== undefined) params.start = start;
  return get<{ list: string[][] }>('/v5/market/kline', params).then((r) =>
    r.list
      .map(
        (k): Kline => ({
          time: Number(k[0]),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        }),
      )
      .reverse(),
  );
}

export function fetchRecentTrades(category: Category, symbol: string, limit = 40) {
  return get<{ list: { execId: string; price: string; size: string; side: 'Buy' | 'Sell'; time: string }[] }>(
    '/v5/market/recent-trade',
    { category, symbol, limit },
  ).then((r) => r.list.map((t): Trade => ({ id: t.execId, price: t.price, size: t.size, side: t.side, time: Number(t.time) })));
}
