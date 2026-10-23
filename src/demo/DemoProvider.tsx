import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { hasFullAccess } from '../access';
import { fetchKlines, fetchTickers, type Category } from '../bybit/rest';
import { hapticNotify, storageGet, storageSet } from '../telegram';
import { processTicks, watchedKeys, type DemoEvent, type Result, type Tick } from './engine';
import { newAccount, priceKey, type Account, type Prices } from './model';
import './toasts.css';

interface DemoContext {
  acc: Account | null;
  prices: Prices;
  // Выполняет действие над счётом; ошибки (DemoError) пробрасываются вызывающему.
  act(fn: (acc: Account) => Result): void;
  reset(): void;
}

const Ctx = createContext<DemoContext | null>(null);

export function useDemo() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDemo вне DemoProvider');
  return v;
}

const POLL_MS = 3000;
const SAVE_SYNC_MS = 30000;
// Владелец и партнёры начинают с 50 000, остальные — с 10 000.
export const PARTNER_BONUS = 40000;
const startBalance = () => (hasFullAccess() ? 10000 + PARTNER_BONUS : 10000);

// ---------- Хранение: ключи по ≤4 КБ (лимит CloudStorage Telegram); история — в двух ключах ----------

const KEYS = { main: 'demo_main', pos: 'demo_pos', hist: 'demo_hist', hist2: 'demo_hist2' };
const MAX_VALUE = 3900;
const compact = (_k: string, v: unknown) => (typeof v === 'number' ? Number(v.toPrecision(12)) : v);

function save(acc: Account) {
  storageSet(KEYS.main, JSON.stringify({ start: acc.start, balance: acc.balance, holdings: acc.holdings, syncedAt: acc.syncedAt }, compact));
  storageSet(KEYS.pos, JSON.stringify({ positions: acc.positions, orders: acc.orders }, compact));
  // Свежие сделки — в первый ключ, сколько влезет; остальные — во второй; что не влезло, отбрасываем.
  const fit = (items: Account['history']) => {
    let n = items.length;
    while (n > 0 && JSON.stringify(items.slice(0, n), compact).length > MAX_VALUE) n--;
    return n;
  };
  const first = fit(acc.history);
  const rest = acc.history.slice(first);
  storageSet(KEYS.hist, JSON.stringify(acc.history.slice(0, first), compact));
  storageSet(KEYS.hist2, JSON.stringify(rest.slice(0, fit(rest)), compact));
}

async function load(): Promise<Account> {
  const [main, pos, hist, hist2] = await Promise.all([storageGet(KEYS.main), storageGet(KEYS.pos), storageGet(KEYS.hist), storageGet(KEYS.hist2)]);
  try {
    if (main) {
      const m = JSON.parse(main);
      const p = pos ? JSON.parse(pos) : {};
      return {
        start: m.start,
        balance: m.balance,
        holdings: m.holdings || [],
        syncedAt: m.syncedAt || Date.now(),
        positions: p.positions || [],
        orders: p.orders || [],
        history: [...(hist ? JSON.parse(hist) : []), ...(hist2 ? JSON.parse(hist2) : [])],
      };
    }
  } catch {
    // повреждённые данные — начинаем с нового счёта
  }
  return newAccount(startBalance());
}

// ---------- Догонялка: что случилось, пока приложение было закрыто ----------

const INTERVALS: [string, number][] = [
  ['1', 60e3],
  ['5', 300e3],
  ['15', 900e3],
  ['60', 3600e3],
  ['240', 14400e3],
  ['D', 86400e3],
];

async function catchUp(acc: Account, now: number): Promise<Result> {
  const from = acc.syncedAt;
  const range = now - from;
  const [interval] = INTERVALS.find(([, ms]) => range / ms <= 1000) || INTERVALS[INTERVALS.length - 1];
  let cur = acc;
  const events: DemoEvent[] = [];
  for (const key of watchedKeys(acc)) {
    const [category, symbol] = key.split(':') as [Category, string];
    try {
      const candles = await fetchKlines(category, symbol, interval, 1000, now, from);
      const ticks: Tick[] = candles.filter((k) => k.time >= from).map((k) => ({ t: k.time, high: k.high, low: k.low }));
      const r = processTicks(cur, key, ticks);
      cur = r.acc;
      events.push(...r.events);
    } catch {
      // нет сети — проверим при следующей попытке, syncedAt не сдвигаем
      return { acc: cur, events };
    }
  }
  return { acc: { ...cur, syncedAt: now }, events };
}

// ---------- Провайдер ----------

export function DemoProvider({ children }: { children: ReactNode }) {
  const [acc, setAcc] = useState<Account | null>(null);
  const [prices, setPrices] = useState<Prices>({});
  const [toasts, setToasts] = useState<(DemoEvent & { id: number })[]>([]);
  const accRef = useRef<Account | null>(null);
  const lastSave = useRef(0);
  const busy = useRef(false);

  const notify = useCallback((events: DemoEvent[]) => {
    if (!events.length) return;
    const worst = events.some((e) => e.tone === 'bad') ? 'error' : events.some((e) => e.tone === 'warn') ? 'warning' : 'success';
    hapticNotify(worst);
    const stamped = events.map((e, i) => ({ ...e, id: Date.now() + i + Math.random() }));
    setToasts((t) => [...t, ...stamped].slice(-3));
    for (const s of stamped) window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== s.id)), 4000);
  }, []);

  const commit = useCallback((next: Account) => {
    accRef.current = next;
    setAcc(next);
    lastSave.current = Date.now();
    save(next);
  }, []);

  const runCatchUp = useCallback(async () => {
    const cur = accRef.current;
    if (!cur || busy.current) return;
    const now = Date.now();
    if (now - cur.syncedAt < 30000 || watchedKeys(cur).size === 0) return;
    busy.current = true;
    try {
      const r = await catchUp(cur, now);
      // Пока ждали свечи, пользователь мог что-то сделать — тогда пересчитаем заново чуть позже.
      if (accRef.current === cur) {
        commit(r.acc);
        notify(r.events);
      } else {
        window.setTimeout(() => runCatchUpRef.current(), 1000);
      }
    } finally {
      busy.current = false;
    }
  }, [commit, notify]);
  const runCatchUpRef = useRef(runCatchUp);
  runCatchUpRef.current = runCatchUp;

  const loaded = useRef(false);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      load().then((a) => {
        accRef.current = a;
        setAcc(a);
        runCatchUp();
      });
    }
    const onVisible = () => document.visibilityState === 'visible' && runCatchUp();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [runCatchUp]);

  // Живые цены каждые 3 с: пересчёт прибыли, исполнение лимиток, стопов, тейков и ликвидаций.
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    async function tick() {
      const cur = accRef.current;
      const watched = cur ? watchedKeys(cur) : new Set<string>();
      const keys = new Set([...watched, ...(cur?.holdings.map((h) => priceKey(h.market, h.symbol)) ?? [])]);
      if (cur && !busy.current && keys.size > 0) {
        const cats = new Set([...keys].map((k) => k.split(':')[0] as Category));
        try {
          const lists = await Promise.all([...cats].map((c) => fetchTickers(c).then((l) => [c, l] as const)));
          if (!alive) return;
          const next: Prices = {};
          for (const [c, list] of lists) for (const t of list) if (keys.has(`${c}:${t.symbol}`)) next[`${c}:${t.symbol}`] = Number(t.lastPrice);
          setPrices(next);
          const now = Date.now();
          let working = accRef.current!;
          const events: DemoEvent[] = [];
          for (const key of watched) {
            const px = next[key];
            if (!px) continue;
            const r = processTicks(working, key, [{ t: now, high: px, low: px }]);
            if (r.events.length) {
              working = r.acc;
              events.push(...r.events);
            }
          }
          if (events.length) {
            commit({ ...working, syncedAt: now });
            notify(events);
          } else if (accRef.current) {
            accRef.current = { ...accRef.current, syncedAt: now };
            if (now - lastSave.current > SAVE_SYNC_MS) {
              lastSave.current = now;
              save(accRef.current);
            }
          }
        } catch {
          // нет сети — попробуем на следующем тике
        }
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    }
    tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [commit, notify]);

  const act = useCallback(
    (fn: (a: Account) => Result) => {
      if (!accRef.current) return;
      const r = fn(accRef.current);
      commit(r.acc);
      notify(r.events);
    },
    [commit, notify],
  );

  const reset = useCallback(() => commit(newAccount(startBalance())), [commit]);

  return (
    <Ctx.Provider value={{ acc, prices, act, reset }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
