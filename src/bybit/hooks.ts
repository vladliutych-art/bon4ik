import { useEffect, useState } from 'react';
import {
  fetchInstruments,
  fetchRecentTrades,
  fetchTicker,
  fetchTickers,
  type BookLevel,
  type Category,
  type Instrument,
  type Ticker,
  type Trade,
} from './rest';
import { sockets } from './ws';

export type Market = 'spot' | 'fut' | 'stocks';

export const marketCategory: Record<Market, Category> = { spot: 'spot', fut: 'linear', stocks: 'spot' };

export interface MarketRow {
  symbol: string;
  base: string;
  market: Market;
  price: string;
  pct: number;
  turnover: number;
  fundingRate?: number;
  maxLeverage?: number;
}

// Справочник инструментов меняется редко: грузим один раз на категорию.
const instrumentCache: Partial<Record<Category, Promise<Map<string, Instrument>>>> = {};

export function getInstruments(category: Category) {
  let p = instrumentCache[category];
  if (!p) {
    p = fetchInstruments(category).then((list) => new Map(list.map((i) => [i.symbol, i])));
    p.catch(() => delete instrumentCache[category]);
    instrumentCache[category] = p;
  }
  return p;
}

// Стейблкоины к USDT почти не двигаются — в списке для обучения они только мешают.
const STABLECOINS = new Set(['USDC', 'USDE', 'FDUSD', 'DAI', 'PYUSD', 'USD1', 'TUSD', 'RLUSD', 'USDD', 'USDQ', 'USDR', 'EUSD', 'BUSD', 'USDP']);

function belongsTo(market: Market, i: Instrument) {
  if (i.status !== 'Trading' || i.quoteCoin !== 'USDT' || STABLECOINS.has(i.baseCoin)) return false;
  if (market === 'fut') return i.contractType === 'LinearPerpetual';
  if (market === 'stocks') return i.symbolType === 'xstocks';
  return i.symbolType !== 'xstocks';
}

const POLL_MS = 3000;

// Предзагрузка на заставке: первый запрос списка рынков забирает готовые тикеры, если они свежие.
let prefetched: { category: Category; at: number; takenAt?: number; tickers: Promise<Ticker[]> } | null = null;

export function prefetchMarkets(market: Market = 'spot') {
  const category = marketCategory[market];
  const tickers = fetchTickers(category);
  prefetched = { category, at: Date.now(), tickers };
  return Promise.all([getInstruments(category), tickers]).then(() => undefined);
}

function takeTickers(category: Category) {
  const p = prefetched;
  const now = Date.now();
  if (p && p.category === category && now - p.at < 10000) {
    // Отдаём предзагрузку только в первые мгновения после первого запроса (двойной запуск эффекта в StrictMode),
    // дальше опрос каждые 3 с идёт за свежими данными.
    p.takenAt ??= now;
    if (now - p.takenAt < 500) return p.tickers.catch(() => fetchTickers(category));
  }
  return fetchTickers(category);
}

// Список рынков: справочник + все тикеры категории одним запросом каждые 3 с.
export function useMarketList(market: Market) {
  const [rows, setRows] = useState<MarketRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const category = marketCategory[market];
    let alive = true;
    let timer: number | undefined;
    setRows(null);
    setError(null);

    async function load() {
      try {
        const [instruments, tickers] = await Promise.all([getInstruments(category), takeTickers(category)]);
        if (!alive) return;
        const next: MarketRow[] = [];
        for (const t of tickers) {
          const inst = instruments.get(t.symbol);
          if (!inst || !belongsTo(market, inst)) continue;
          next.push({
            symbol: t.symbol,
            base: inst.baseCoin,
            market,
            price: t.lastPrice,
            pct: Number(t.price24hPcnt) * 100,
            turnover: Number(t.turnover24h),
            fundingRate: t.fundingRate ? Number(t.fundingRate) * 100 : undefined,
            maxLeverage: inst.leverageFilter ? Number(inst.leverageFilter.maxLeverage) : undefined,
          });
        }
        setRows(next);
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Ошибка сети');
      } finally {
        if (alive) timer = window.setTimeout(load, POLL_MS);
      }
    }

    load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [market]);

  return { rows, error };
}

export function useInstrument(category: Category, symbol: string) {
  const [inst, setInst] = useState<Instrument | null>(null);
  useEffect(() => {
    let alive = true;
    getInstruments(category).then((m) => alive && setInst(m.get(symbol) || null), () => {});
    return () => {
      alive = false;
    };
  }, [category, symbol]);
  return inst;
}

// Тикер одного инструмента: снимок по REST, дальше обновления по WebSocket.
export function useTicker(category: Category, symbol: string) {
  const [ticker, setTicker] = useState<Ticker | null>(null);
  useEffect(() => {
    let alive = true;
    setTicker(null);
    fetchTicker(category, symbol).then((t) => alive && t && setTicker((prev) => ({ ...t, ...prev })), () => {});
    // Фьючерсы присылают только изменившиеся поля — сливаем с прошлым состоянием.
    const off = sockets[category].subscribe(`tickers.${symbol}`, (m) =>
      setTicker((prev) => ({ ...(prev || ({} as Ticker)), ...m.data })),
    );
    return () => {
      alive = false;
      off();
    };
  }, [category, symbol]);
  // Пока не пришёл полный снимок (только частичные обновления), тикер считаем незагруженным.
  return ticker && ticker.lastPrice && ticker.highPrice24h && ticker.lowPrice24h && ticker.price24hPcnt ? ticker : null;
}

export interface OrderBook {
  bids: BookLevel[];
  asks: BookLevel[];
}

// Стакан глубиной 50 по WebSocket; на экран отдаём верхние уровни не чаще 4 раз в секунду.
export function useOrderBook(category: Category, symbol: string, levels = 8) {
  const [book, setBook] = useState<OrderBook | null>(null);
  useEffect(() => {
    const bids = new Map<string, string>();
    const asks = new Map<string, string>();
    let dirty = false;
    setBook(null);

    const apply = (side: Map<string, string>, list: BookLevel[]) => {
      for (const [p, s] of list) {
        if (Number(s) === 0) side.delete(p);
        else side.set(p, s);
      }
    };

    const off = sockets[category].subscribe(`orderbook.50.${symbol}`, (m) => {
      if (m.type === 'snapshot') {
        bids.clear();
        asks.clear();
      }
      apply(bids, m.data.b);
      apply(asks, m.data.a);
      dirty = true;
    });

    const timer = window.setInterval(() => {
      if (!dirty) return;
      dirty = false;
      const top = (side: Map<string, string>, desc: boolean) =>
        [...side.entries()].sort((x, y) => (desc ? Number(y[0]) - Number(x[0]) : Number(x[0]) - Number(y[0]))).slice(0, levels);
      setBook({ bids: top(bids, true), asks: top(asks, false) });
    }, 250);

    return () => {
      off();
      window.clearInterval(timer);
    };
  }, [category, symbol, levels]);
  return book;
}

// Лента сделок: последние сделки по REST, новые — по WebSocket.
export function useTrades(category: Category, symbol: string, keep = 30) {
  const [trades, setTrades] = useState<Trade[] | null>(null);
  useEffect(() => {
    let alive = true;
    setTrades(null);
    fetchRecentTrades(category, symbol, keep).then(
      (list) =>
        alive &&
        setTrades((prev) => {
          const seen = new Set((prev || []).map((t) => t.id));
          return [...(prev || []), ...list.filter((t) => !seen.has(t.id))].slice(0, keep);
        }),
      () => alive && setTrades((prev) => prev || []),
    );
    const off = sockets[category].subscribe(`publicTrade.${symbol}`, (m) => {
      const fresh: Trade[] = (m.data as { i: string; p: string; v: string; S: 'Buy' | 'Sell'; T: number }[])
        .map((t) => ({ id: t.i, price: t.p, size: t.v, side: t.S, time: t.T }))
        .sort((a, b) => b.time - a.time);
      setTrades((prev) => [...fresh, ...(prev || [])].slice(0, keep));
    });
    return () => {
      alive = false;
      off();
    };
  }, [category, symbol, keep]);
  return trades;
}
