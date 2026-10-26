// Ценовые оповещения: «сообщи, когда BTC дойдёт до 85 000». Разовые, проверяются раз в минуту по минутным свечам.
import { fmtNum } from '../../src/format.js';
import { db, inList } from './db.js';
import { fetchMinuteCandles, isNight } from './demo.js';
import { sendTo } from './send.js';
import { openAppButton } from './tg.js';

export interface AlertRow {
  id: number;
  tg_id: number;
  category: 'spot' | 'linear';
  symbol: string;
  base: string;
  dp: number;
  price: number;
  dir: 'above' | 'below';
  created_at: string;
}

export const MAX_ALERTS = 10;
const STALE_MS = 15 * 60e3; // если сервер долго не проверял — смотрим не дальше 15 минут назад

// Проверка того, что прислало приложение.
export function cleanAlert(b: Record<string, unknown>) {
  const category = b.category === 'spot' || b.category === 'linear' ? b.category : null;
  const symbol = typeof b.symbol === 'string' && /^[A-Z0-9]{2,24}$/.test(b.symbol) ? b.symbol : null;
  const base = typeof b.base === 'string' ? b.base.slice(0, 16) : null;
  const price = Number(b.price);
  const dp = Math.max(0, Math.min(10, Math.round(Number(b.dp) || 2)));
  const dir = b.dir === 'above' || b.dir === 'below' ? b.dir : null;
  if (!category || !symbol || !base || !(price > 0) || !Number.isFinite(price) || !dir) return null;
  return { category, symbol, base, price, dp, dir };
}

export async function runPriceAlerts(now = Date.now()) {
  const rows = await db<AlertRow[]>('price_alerts?select=*,users!inner(can_write)&users.can_write=is.true&order=created_at');
  if (!rows.length) return { alerts: 0 };
  const keys = new Map<string, number>();
  for (const a of rows) {
    const key = `${a.category}:${a.symbol}`;
    keys.set(key, Math.min(keys.get(key) ?? Infinity, Math.max(Date.parse(a.created_at), now - STALE_MS)));
  }
  const candles = new Map<string, Awaited<ReturnType<typeof fetchMinuteCandles>>>();
  await Promise.all(
    [...keys].map(async ([key, from]) => {
      try {
        candles.set(key, await fetchMinuteCandles(key, from, now));
      } catch {
        // нет данных — проверим в следующую минуту
      }
    }),
  );

  const fired: AlertRow[] = [];
  for (const a of rows) {
    const list = candles.get(`${a.category}:${a.symbol}`);
    if (!list) continue;
    const since = Math.max(Date.parse(a.created_at), now - STALE_MS);
    const price = Number(a.price);
    // Только свечи, начавшиеся после создания: у свечи, открытой раньше, максимум мог быть ещё до оповещения.
    const hit = list.some((k) => k.t >= since && (a.dir === 'above' ? k.high >= price : k.low <= price));
    if (hit) fired.push(a);
  }
  if (!fired.length) return { alerts: rows.length, fired: 0 };
  // Сначала удаляем: лучше пропустить одно сообщение при сбое, чем прислать дважды.
  await db(`price_alerts?id=${inList(fired.map((a) => a.id))}`, { method: 'DELETE' });

  const silent = isNight(now);
  const byUser = new Map<number, AlertRow[]>();
  for (const a of fired) byUser.set(a.tg_id, [...(byUser.get(a.tg_id) ?? []), a]);
  let sent = 0;
  for (const [tgId, list] of byUser) {
    const lines = list.map((a) => `🔔 ${a.base}${a.category === 'linear' ? ' (фьючерс)' : ''} ${a.dir === 'above' ? 'поднялся' : 'опустился'} до ${fmtNum(Number(a.price), a.dp)}`);
    const text = `${lines.join('\n')}\n\nСработавшее оповещение удалено. Новое можно поставить кнопкой 🔔 на экране монеты.`;
    if (await sendTo(tgId, text, openAppButton(), { silent })) sent++;
  }
  return { alerts: rows.length, fired: fired.length, sent };
}
