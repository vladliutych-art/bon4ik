// Итоги недели от бота: воскресенье 19:00 по Минску, только тем, у кого за неделю были сделки.
import { decrypt, netOf, signed, type Net } from './bybit.js';
import { db, type UserRow, type WeekStats } from './db.js';
import { weekNo } from './rating.js';
import { sendTo } from './send.js';
import { APP_URL, openAppButton } from './tg.js';

interface Real {
  trades: number;
  wins: number;
  pnl: number;
}

const usd = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} USDT`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// Закрытые позиции реального счёта за 7 дней (фьючерсы USDT). Спот у Bybit не даёт готового результата сделки.
async function realWeek(key: { key_enc: string; secret_enc: string; net?: Net }, since: number): Promise<Real | null> {
  try {
    const creds = { key: decrypt(key.key_enc), secret: decrypt(key.secret_enc), net: netOf(key.net) };
    const list: { closedPnl: string }[] = [];
    let cursor = '';
    for (let page = 0; page < 5; page++) {
      const r = await signed<{ list: { closedPnl: string }[]; nextPageCursor?: string }>(creds, 'GET', '/v5/position/closed-pnl', {
        category: 'linear',
        startTime: since,
        limit: 100,
        ...(cursor ? { cursor } : {}),
      });
      list.push(...r.list);
      cursor = r.nextPageCursor ?? '';
      if (!cursor || r.list.length < 100) break;
    }
    const pnls = list.map((x) => Number(x.closedPnl));
    return { trades: pnls.length, wins: pnls.filter((p) => p > 0).length, pnl: Math.round(pnls.reduce((s, p) => s + p, 0) * 100) / 100 };
  } catch {
    return null; // ключ отключён или Bybit недоступен — пришлём только демо
  }
}

export function weeklyText(demo: WeekStats | null, real: Real | null) {
  const parts = ['📊 <b>Твоя неделя в BON4IK</b>'];
  if (demo && demo.trades) {
    const g = demo.grades;
    const graded = g.A + g.B + g.C + g.D;
    parts.push(
      [
        '<b>Демо-счёт</b>',
        `Сделок: ${demo.trades} · в плюс: ${demo.wins} (${pct(demo.wins, demo.trades)}%)`,
        `Итог: ${usd(demo.pnl)}`,
        demo.avgR !== null ? `Средний результат: ${demo.avgR >= 0 ? '+' : ''}${demo.avgR.toFixed(2).replace('.', ',')}R` : '',
        demo.trades > 1 ? `Лучшая: ${usd(demo.best)} · худшая: ${usd(demo.worst)}` : '',
        graded ? `Разборы: A — ${g.A}, B — ${g.B}, C — ${g.C}, D — ${g.D}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    if (demo.tip) parts.push(`💡 <b>Над чем поработать:</b> ${demo.tip}`);
  }
  if (real && real.trades) {
    parts.push(['<b>Реальный счёт Bybit</b> (фьючерсы)', `Закрыто позиций: ${real.trades} · в плюс: ${real.wins} (${pct(real.wins, real.trades)}%)`, `Итог: ${usd(real.pnl)}`].join('\n'));
  }
  parts.push('Подробности по каждой сделке — в журнале приложения. Хорошей новой недели!');
  return parts.join('\n\n');
}

export async function sendWeekly(now = Date.now()) {
  const week = weekNo(now);
  const users = await db<Pick<UserRow, 'tg_id' | 'week_stats' | 'weekly_sent_week'>[]>(
    `users?select=tg_id,week_stats,weekly_sent_week&can_write=is.true&or=(weekly_sent_week.is.null,weekly_sent_week.neq.${week})`,
  );
  const keys = new Map(
    (await db<{ tg_id: number; key_enc: string; secret_enc: string; net?: Net }[]>('api_keys?select=*')).map((k) => [k.tg_id, k]),
  );
  const since = now - 7 * 86400e3;
  let sent = 0;
  let skipped = 0;
  for (const u of users) {
    const demo = u.week_stats?.week === week && u.week_stats.trades > 0 ? u.week_stats : null;
    const key = keys.get(u.tg_id);
    const real = key ? await realWeek(key, since) : null;
    if (!demo && !real?.trades) {
      skipped++;
      continue;
    }
    // Сначала отмечаем неделю: при повторном запуске второе сообщение не уйдёт.
    const [marked] = await db<{ tg_id: number }[]>(`users?tg_id=eq.${u.tg_id}&or=(weekly_sent_week.is.null,weekly_sent_week.neq.${week})`, {
      method: 'PATCH',
      body: { weekly_sent_week: week },
      prefer: 'return=representation',
    });
    if (!marked) continue;
    // Поделиться можно только демо-неделей: карточка строится по истории сделок в приложении.
    const markup = demo
      ? { inline_keyboard: [[{ text: '📤 Поделиться неделей', web_app: { url: `${APP_URL()}/?share=week` } }], [{ text: 'Открыть журнал', web_app: { url: APP_URL() } }]] }
      : openAppButton('Открыть журнал');
    if (await sendTo(u.tg_id, weeklyText(demo, real), markup)) sent++;
    await new Promise((r) => setTimeout(r, 40));
  }
  return { week, users: users.length, sent, skipped };
}
