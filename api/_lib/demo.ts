// Уведомления о демо-сделках: копия позиций и ордеров пользователя + минутные свечи Bybit
// прогоняются через тот же движок, что и в приложении (src/demo/engine.ts).
import { processTicks, watchedKeys, type Tick } from '../../src/demo/engine.js';
import { priceKey, type Account, type Holding, type HistoryItem, type Order, type Position } from '../../src/demo/model.js';
import { fmtNum, fmtQty } from '../../src/format.js';
import { db } from './db.js';
import { sendTo } from './send.js';
import { openAppButton } from './tg.js';

export interface Snapshot {
  positions: Position[];
  orders: Order[];
  holdings: Holding[]; // только монеты под лимитками на продажу
  syncedAt: number;
}

interface WatchRow {
  tg_id: number;
  snapshot: Snapshot;
  armed_at: string;
  active_at: string | null;
  notified: Record<string, number>;
  updated_at: string;
}

const MAX_MINUTES = 900; // дольше — пропущенное покажет приложение при открытии
const ACTIVE_MS = 90e3; // приложение открыто — уведомлять не нужно
const WARN_SHARE = 0.75; // предупреждаем, когда цена прошла 75% пути от входа до ликвидации
const KEEP_NOTIFIED_MS = 7 * 86400e3;

// Проверка того, что прислало приложение: только ожидаемые поля и разумные размеры.
export function cleanSnapshot(s: unknown): Snapshot | null {
  const x = s as Partial<Snapshot> | null;
  if (!x || !Array.isArray(x.positions) || !Array.isArray(x.orders) || !Array.isArray(x.holdings) || typeof x.syncedAt !== 'number') return null;
  if (x.positions.length > 20 || x.orders.length > 20 || x.holdings.length > 20) return null;
  if (JSON.stringify(x).length > 30000) return null;
  return { positions: x.positions, orders: x.orders, holdings: x.holdings, syncedAt: x.syncedAt };
}

const sideRu = (s?: string) => (s === 'short' ? 'шорт' : 'лонг');
const usd = (v: number) => `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), 2)} USDT`;

type Kind = 'liq' | 'sl' | 'warn' | 'tp' | 'fill';
const ORDER: Kind[] = ['liq', 'sl', 'warn', 'tp', 'fill'];
const TIPS: Record<Kind, string> = {
  liq: 'Ликвидация забирает всю маржу. В следующий раз — меньше плечо и обязательно стоп.',
  sl: 'Стоп сработал — значит, он защитил счёт. Это нормальная часть торговли, а не провал.',
  warn: 'Цена близко к ликвидации. Поставь стоп или уменьши позицию, пока не поздно.',
  tp: 'Цель достигнута по плану. Запиши в журнал, что сработало.',
  fill: 'Лимитка исполнена — проверь, стоят ли стоп и тейк.',
};

function lineFor(h: HistoryItem): { kind: Kind; text: string } | null {
  const px = fmtNum(h.price, h.dp);
  switch (h.kind) {
    case 'sl':
      return { kind: 'sl', text: `🛑 Стоп-лосс: ${sideRu(h.side)} ${h.base} закрыт по ~${px} · ${usd(h.pnl ?? 0)}` };
    case 'tp':
      return { kind: 'tp', text: `🎯 Тейк-профит: ${sideRu(h.side)} ${h.base} закрыт по ~${px} · ${usd(h.pnl ?? 0)}` };
    case 'liq':
      return { kind: 'liq', text: `💥 Ликвидация: ${sideRu(h.side)} ${h.base} по ~${px} · ${usd(h.pnl ?? 0)}` };
    case 'buy':
      return { kind: 'fill', text: `✅ Лимитка исполнена: куплено ${fmtQty(h.qty)} ${h.base} по ${px}` };
    case 'sell':
      return { kind: 'fill', text: `✅ Лимитка исполнена: продано ${fmtQty(h.qty)} ${h.base} по ${px}${h.pnl !== undefined ? ` · ${usd(h.pnl)}` : ''}` };
    case 'open':
      return { kind: 'fill', text: `✅ Лимитка исполнена: открыт ${sideRu(h.side)} ${h.base} по ${px}` };
    default:
      return null;
  }
}

const warnPrice = (p: Position) => p.entry + (p.liq - p.entry) * WARN_SHARE;

// Ночью (23:00–8:00 по Минску) сообщения приходят без звука.
export function isNight(now: number) {
  const h = Number(new Date(now).toLocaleString('en-GB', { timeZone: 'Europe/Minsk', hour: '2-digit', hour12: false }));
  return h >= 23 || h < 8;
}

export async function fetchMinuteCandles(key: string, from: number, now: number): Promise<Tick[]> {
  const [category, symbol] = key.split(':');
  const start = Math.max(from - 60e3, now - MAX_MINUTES * 60e3);
  const url = `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}&interval=1&start=${start}&end=${now}&limit=1000`;
  const j = (await (await fetch(url)).json()) as { retCode: number; result?: { list: string[][] } };
  if (j.retCode !== 0 || !j.result) throw new Error(`Bybit ${key}`);
  return j.result.list.map((k) => ({ t: Number(k[0]), high: Number(k[2]), low: Number(k[3]) })).reverse();
}

export async function runDemoWatch(now = Date.now()) {
  const rows = await db<WatchRow[]>('demo_watch?select=tg_id,snapshot,armed_at,active_at,notified,updated_at,users!inner(can_write,demo_alerts)&users.can_write=is.true&users.demo_alerts=is.true');
  if (!rows.length) return { users: 0 };

  // Свечи по каждому инструменту — один запрос на всех пользователей.
  const from = new Map<string, number>();
  for (const r of rows) {
    const acc = toAccount(r.snapshot);
    for (const key of watchedKeys(acc)) from.set(key, Math.min(from.get(key) ?? Infinity, r.snapshot.syncedAt));
  }
  const candles = new Map<string, Tick[]>();
  await Promise.all(
    [...from].map(async ([key, f]) => {
      try {
        candles.set(key, await fetchMinuteCandles(key, f, now));
      } catch {
        // нет данных — проверим этот инструмент в следующую минуту
      }
    }),
  );

  let sent = 0;
  const preview: string[] = []; // тексты сообщений — только при локальной разработке, для проверки
  const silent = isNight(now);
  for (const r of rows) {
    const armed = Date.parse(r.armed_at);
    let acc = toAccount(r.snapshot);
    const lines: { kind: Kind; text: string; key: string }[] = [];
    let complete = true;
    for (const key of watchedKeys(acc)) {
      const list = candles.get(key);
      if (!list) {
        complete = false;
        continue;
      }
      const ticks = list.filter((k) => k.t + 60e3 > r.snapshot.syncedAt);
      const quiet = ticks.filter((k) => k.t + 60e3 <= armed);
      const loud = ticks.filter((k) => k.t + 60e3 > armed);
      // До момента, когда пришла копия, — молча (это уже видели в приложении), после — с уведомлением.
      acc = processTicks(acc, key, quiet).acc;
      const before = acc.positions;
      const res = processTicks({ ...acc, history: [] }, key, loud);
      for (const h of res.acc.history.slice().reverse()) {
        const l = lineFor(h);
        if (l) lines.push({ ...l, key: `${h.kind}:${h.symbol}:${h.t}:${h.price}` });
      }
      // Близко к ликвидации: позиция ещё открыта, а цена уже прошла 75% пути до ликвидации.
      for (const p of before) {
        if (priceKey(p.market, p.symbol) !== key || !res.acc.positions.some((x) => x.id === p.id)) continue;
        const w = warnPrice(p);
        const touched = loud.some((k) => k.t >= p.at && (p.side === 'long' ? k.low <= w : k.high >= w));
        if (touched)
          lines.push({ kind: 'warn', key: `warn:${p.id}`, text: `⚠️ Близко к ликвидации: ${sideRu(p.side)} ${p.lev}x ${p.base} — ликвидация ~${fmtNum(p.liq, p.dp)}` });
      }
      acc = { ...res.acc, history: [] };
    }

    const notified = Object.fromEntries(Object.entries(r.notified ?? {}).filter(([, t]) => now - t < KEEP_NOTIFIED_MS));
    const fresh = lines.filter((l) => !notified[l.key]);
    for (const l of fresh) notified[l.key] = now;
    const active = r.active_at && now - Date.parse(r.active_at) < ACTIVE_MS;
    if (fresh.length && !active) {
      const top = ORDER.find((k) => fresh.some((l) => l.kind === k))!;
      const text = `${fresh.map((l) => l.text).join('\n')}\n\n${TIPS[top]}\n<i>Примерно, по минутным свечам. Точный результат — в приложении.</i>`;
      if (process.env.BON4IK_DEV === '1') preview.push(text);
      if (await sendTo(r.tg_id, text, openAppButton(), { silent })) sent++;
    }

    // Сохраняем новое состояние, только если приложение не прислало копию свежее нашей.
    const next: Snapshot = {
      positions: acc.positions,
      orders: acc.orders,
      holdings: acc.holdings.filter((h) => acc.orders.some((o) => o.side === 'sell' && o.symbol === h.symbol)),
      syncedAt: complete ? now : r.snapshot.syncedAt,
    };
    const guard = `tg_id=eq.${r.tg_id}&updated_at=eq.${encodeURIComponent(r.updated_at)}`;
    if (!next.positions.length && !next.orders.length) await db(`demo_watch?${guard}`, { method: 'DELETE' });
    else await db(`demo_watch?${guard}`, { method: 'PATCH', body: { snapshot: next, notified, updated_at: new Date(now).toISOString() } });
  }
  return { users: rows.length, symbols: candles.size, sent, ...(preview.length ? { preview } : {}) };
}

function toAccount(s: Snapshot): Account {
  return { start: 0, balance: 0, holdings: s.holdings, positions: s.positions, orders: s.orders, history: [], syncedAt: s.syncedAt };
}
