// Уведомления об исполнениях на реальном счёте Bybit: раз в минуту смотрим новые исполнения по каждому ключу.
import { decrypt, signed, type Creds } from './bybit.js';
import { db } from './db.js';
import { isNight } from './demo.js';
import { sendTo } from './send.js';
import { openAppButton } from './tg.js';

interface Row {
  tg_id: number;
  key_enc: string;
  secret_enc: string;
  exec_seen_at: number | null;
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
  const rows = await db<Row[]>('api_keys?select=tg_id,key_enc,secret_enc,exec_seen_at');
  let sent = 0;
  const silent = isNight(now);
  for (const r of rows) {
    // Первый запуск для ключа: просто запоминаем «сейчас», старые сделки не присылаем.
    if (!r.exec_seen_at) {
      await db(`api_keys?tg_id=eq.${r.tg_id}`, { method: 'PATCH', body: { exec_seen_at: now } });
      continue;
    }
    let creds: Creds;
    try {
      creds = { key: decrypt(r.key_enc), secret: decrypt(r.secret_enc) };
    } catch {
      continue;
    }
    const lines: string[] = [];
    let seen = r.exec_seen_at;
    for (const category of ['linear', 'spot']) {
      try {
        const res = await signed<{ list: Exec[] }>(creds, 'GET', '/v5/execution/list', { category, startTime: r.exec_seen_at + 1, limit: 100 });
        // Несколько частичных исполнений одного ордера — одной строкой.
        const byOrder = new Map<string, { symbol: string; side: string; qty: number; cost: number; stop: string; closing: boolean; t: number }>();
        for (const e of res.list.filter((x) => x.execType === 'Trade')) {
          const g = byOrder.get(e.orderId) ?? { symbol: e.symbol, side: e.side, qty: 0, cost: 0, stop: e.stopOrderType || '', closing: false, t: 0 };
          g.qty += Number(e.execQty);
          g.cost += Number(e.execQty) * Number(e.execPrice);
          g.closing ||= Number(e.closedSize ?? 0) > 0;
          g.t = Math.max(g.t, Number(e.execTime));
          byOrder.set(e.orderId, g);
        }
        for (const g of [...byOrder.values()].sort((a, b) => a.t - b.t)) {
          lines.push(line(category, { ...g, price: g.qty ? g.cost / g.qty : 0 }));
          seen = Math.max(seen, g.t);
        }
      } catch {
        // ключ отключён или Bybit недоступен — попробуем в следующую минуту
      }
    }
    if (seen > r.exec_seen_at) await db(`api_keys?tg_id=eq.${r.tg_id}`, { method: 'PATCH', body: { exec_seen_at: seen } });
    if (lines.length) {
      const text = `💰 <b>Реальный счёт Bybit</b>\n\n${lines.slice(0, 15).join('\n')}${lines.length > 15 ? `\n…и ещё ${lines.length - 15}` : ''}\n\n<i>Подробности — в приложении Bybit или в BON4IK → «Реальный счёт».</i>`;
      if (await sendTo(r.tg_id, text, openAppButton(), { silent })) sent++;
    }
  }
  return { keys: rows.length, sent };
}
