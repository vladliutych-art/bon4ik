// Уведомления об исполнениях на реальном счёте Bybit: раз в минуту смотрим новые исполнения по каждому ключу.
import { decrypt, netOf, signed, type Creds, type Net } from './bybit.js';
import { db } from './db.js';
import { isNight } from './demo.js';
import { sendTo } from './send.js';
import { openAppButton } from './tg.js';

interface Row {
  tg_id: number;
  key_enc: string;
  secret_enc: string;
  exec_seen_at: number | null;
  exec_seen_spot: number | null;
  net?: Net; // нет колонки (миграция ещё не применена) — основная сеть
}

interface Exec {
  orderId: string;
  symbol: string;
  side: string;
  execQty: string;
  execPrice: string;
  execTime: string;
  execType: string;
  stopOrderType?: string;
  closedSize?: string;
}

const fmt = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: v >= 1000 ? 1 : v >= 1 ? 4 : 8 });

function line(category: string, e: { symbol: string; side: string; qty: number; price: number; stop: string; closing: boolean }) {
  const what = `${e.symbol}${category === 'spot' ? ' (спот)' : ''}: ${e.side === 'Buy' ? 'покупка' : 'продажа'} ${fmt(e.qty)} по ~${fmt(e.price)}`;
  if (e.stop === 'StopLoss' || e.stop === 'PartialStopLoss') return `🛑 Стоп-лосс — ${what}`;
  if (e.stop === 'TakeProfit' || e.stop === 'PartialTakeProfit') return `🎯 Тейк-профит — ${what}`;
  if (e.stop) return `⚡ Условный ордер — ${what}`;
  return `${e.closing ? '✅ Позиция закрыта' : '✅ Исполнено'} — ${what}`;
}

export async function runRealWatch(now = Date.now()) {
  const rows = await db<Row[]>('api_keys?select=*');
  let sent = 0;
  const silent = isNight(now);
  for (const r of rows) {
    // Первый запуск для ключа: просто запоминаем «сейчас», старые сделки не присылаем.
    if (!r.exec_seen_at) {
      await db(`api_keys?tg_id=eq.${r.tg_id}`, { method: 'PATCH', body: { exec_seen_at: now, exec_seen_spot: now } });
      continue;
    }
    let creds: Creds;
    try {
      creds = { key: decrypt(r.key_enc), secret: decrypt(r.secret_enc), net: netOf(r.net) };
    } catch {
      continue;
    }
    const lines: string[] = [];
    // У фьючерсов и спота свои отметки: сбой одного запроса не сдвигает отметку другого.
    const cursors = { linear: r.exec_seen_at, spot: r.exec_seen_spot ?? r.exec_seen_at };
    const patch: Record<string, number> = {};
    for (const category of ['linear', 'spot'] as const) {
      const from = cursors[category];
      try {
        // Все страницы, а не первые 100 исполнений: иначе после всплеска часть сделок не попала бы в уведомление.
        const all: Exec[] = [];
        let cursor = '';
        for (let page = 0; page < 10; page++) {
          const res = await signed<{ list: Exec[]; nextPageCursor?: string }>(creds, 'GET', '/v5/execution/list', {
            category,
            startTime: from + 1,
            limit: 100,
            ...(cursor ? { cursor } : {}),
          });
          all.push(...res.list);
          cursor = res.nextPageCursor ?? '';
          if (!cursor || res.list.length < 100) break;
        }
        // Несколько частичных исполнений одного ордера — одной строкой.
        const byOrder = new Map<string, { symbol: string; side: string; qty: number; cost: number; stop: string; closing: boolean; t: number }>();
        for (const e of all.filter((x) => x.execType === 'Trade')) {
          const g = byOrder.get(e.orderId) ?? { symbol: e.symbol, side: e.side, qty: 0, cost: 0, stop: e.stopOrderType || '', closing: false, t: 0 };
          g.qty += Number(e.execQty);
          g.cost += Number(e.execQty) * Number(e.execPrice);
          g.closing ||= Number(e.closedSize ?? 0) > 0;
          g.t = Math.max(g.t, Number(e.execTime));
          byOrder.set(e.orderId, g);
        }
        let seen = from;
        for (const g of [...byOrder.values()].sort((a, b) => a.t - b.t)) {
          lines.push(line(category, { ...g, price: g.qty ? g.cost / g.qty : 0 }));
          seen = Math.max(seen, g.t);
        }
        // Служебные исполнения (фандинг) тоже двигают отметку, чтобы не перечитывать их каждую минуту.
        for (const e of all) seen = Math.max(seen, Number(e.execTime));
        if (seen > from) patch[category === 'linear' ? 'exec_seen_at' : 'exec_seen_spot'] = seen;
      } catch {
        // ключ отключён или Bybit недоступен — эту категорию проверим в следующую минуту с той же отметки
      }
    }
    if (Object.keys(patch).length) await db(`api_keys?tg_id=eq.${r.tg_id}`, { method: 'PATCH', body: patch });
    if (lines.length) {
      const text = `💰 <b>Реальный счёт Bybit</b>\n\n${lines.slice(0, 15).join('\n')}${lines.length > 15 ? `\n…и ещё ${lines.length - 15}` : ''}\n\n<i>Подробности — в приложении Bybit или в BON4IK → «Реальный счёт».</i>`;
      if (await sendTo(r.tg_id, text, openAppButton(), { silent })) sent++;
    }
  }
  return { keys: rows.length, sent };
}
