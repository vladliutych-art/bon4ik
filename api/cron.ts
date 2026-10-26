// Расписание (вызывает pg_cron из Supabase): напоминания о событиях каждые 5 минут,
// утреннее сообщение (задание дня и события) в 9:00 по Минску (?digest=1), демо-сделки и ценовые оповещения каждую минуту (?demo=1).
import { loadCalendar } from './calendar.js';
import { runPriceAlerts } from './_lib/alerts.js';
import { runDemoWatch } from './_lib/demo.js';
import { runRealWatch } from './_lib/realwatch.js';
import { settleTourney } from './_lib/tourney.js';
import { sendWeekly } from './_lib/weekly.js';
import { db, inList, type ReminderRow, type UserRow } from './_lib/db.js';
import { fail, json } from './_lib/http.js';
import { sendMany, sendTo } from './_lib/send.js';
import { digest, reminder } from './_lib/texts.js';
import { openAppButton } from './_lib/tg.js';
import { DAILY_XP, dailyTask } from '../src/learn/daily.js';
import { lastWeekWinners } from './_lib/rating.js';
import { esc } from './_lib/tg.js';

const LEAD_MS = 15 * 60e3;
const STALE_MS = 30 * 60e3; // событие давно прошло (сервер не работал) — не напоминаем
const MINSK = 'Europe/Minsk';

export async function GET(req: Request): Promise<Response> {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return fail(401, 'нет доступа');
  const out: Record<string, unknown> = {};
  try {
    const q = new URL(req.url).searchParams;
    if (q.has('weekly')) return json({ weekly: await sendWeekly() });
    if (q.has('tourney')) return json({ tourney: await settleTourney() });
    if (new URL(req.url).searchParams.has('demo')) {
      const [demo, alerts, real] = await Promise.all([runDemoWatch(), runPriceAlerts(), runRealWatch().catch((e) => ({ error: String(e) }))]);
      return json({ demo, alerts, real });
    }
    out.reminders = await sendReminders();
    if (new URL(req.url).searchParams.has('digest')) {
      out.digest = await sendDigest();
      out.keys = await warnKeyExpiry();
    }
  } catch (e) {
    console.error(e);
    return fail(500, String(e));
  }
  return json(out);
}

async function sendReminders() {
  const now = Date.now();
  const due = await db<ReminderRow[]>(`reminders?sent=eq.false&at=lte.${new Date(now + LEAD_MS).toISOString()}&order=at&limit=300`);
  if (!due.length) return { sent: 0 };
  // Сначала помечаем отправленными: если функция упадёт посередине, лучше пропустить, чем прислать дважды.
  await db(`reminders?id=${inList(due.map((r) => r.id))}`, { method: 'PATCH', body: { sent: true } });
  let sent = 0;
  for (const r of due) {
    const left = Date.parse(r.at) - now;
    if (left < -STALE_MS) continue;
    if (await sendTo(r.tg_id, reminder(r.title, Math.max(0, Math.round(left / 60e3))), openAppButton())) sent++;
  }
  return { sent, due: due.length };
}

const minskDay = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: MINSK });
const minskTime = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { timeZone: MINSK, hour: '2-digit', minute: '2-digit' });

// Ключи Bybit без привязки к IP отключаются через 90 дней: за 7 дней напоминаем заменить.
async function warnKeyExpiry() {
  const soon = new Date(Date.now() + 7 * 86400e3).toISOString();
  const rows = await db<{ tg_id: number; last4: string; expires_at: string }[]>(
    `api_keys?select=tg_id,last4,expires_at&expires_at=lte.${soon}&expiry_warned_at=is.null`,
  );
  for (const r of rows) {
    const days = Math.max(0, Math.ceil((Date.parse(r.expires_at) - Date.now()) / 86400e3));
    await sendTo(
      r.tg_id,
      `🔑 <b>API-ключ Bybit …${r.last4} скоро перестанет работать</b>

Осталось дней: ${days}. Bybit сам отключает ключи без привязки к IP через 90 дней.

Создай новый ключ (только «Торговля», без «Вывода») и подключи его в Профиле → «Реальный счёт».`,
      openAppButton(),
    );
    await db(`api_keys?tg_id=eq.${r.tg_id}`, { method: 'PATCH', body: { expiry_warned_at: new Date().toISOString() } });
  }
  return { warned: rows.length };
}

// По понедельникам — победители прошлой недели в рейтинге (если участников хотя бы двое).
async function weeklyWinners() {
  const weekday = new Date().toLocaleDateString('en-US', { timeZone: MINSK, weekday: 'short' });
  if (weekday !== 'Mon') return '';
  const w = await lastWeekWinners().catch(() => null);
  if (!w || w.participants < 2 || (!w.xp.length && !w.ret.length)) return '';
  const medal = ['🥇', '🥈', '🥉'];
  const xp = w.xp.map((r, i) => `${medal[i]} ${esc(r.name)} — +${r.xp} XP`).join('\n');
  const ret = w.ret.map((r, i) => `${medal[i]} ${esc(r.name)} — ${r.ret >= 0 ? '+' : ''}${r.ret.toFixed(2)}%`).join('\n');
  return `
🏆 <b>Итоги недели</b>
${xp ? `По опыту:
${xp}
` : ''}${ret ? `По доходности демо-счёта:
${ret}
` : ''}Новая неделя уже началась — рейтинг в приложении.
`;
}

async function sendDigest() {
  const day = minskDay(Date.now());
  const events = (await loadCalendar().catch(() => [])).filter((e) => minskDay(e.at) === day);
  const lines = events.map((e) => `${minskTime(e.at)} ${e.impact === 'high' ? '🔴' : '🟠'} ${e.title}${e.forecast ? ` — прогноз ${e.forecast}` : ''}`);
  // Сообщение приходит каждый день: задание дня есть всегда, события — когда они есть.
  const task = dailyTask();
  const text = digest({ title: task.title, text: task.text, xp: DAILY_XP }, lines, await weeklyWinners());
  // Одна запись на день: повторный вызов в тот же день ничего не отправит.
  const [row] = await db<{ id: number }[]>('broadcasts?on_conflict=day', {
    method: 'POST',
    body: { kind: 'digest', day, text },
    prefer: 'resolution=ignore-duplicates,return=representation',
  });
  if (!row) return { day, events: events.length, skipped: 'уже отправлено' };
  const users = await db<Pick<UserRow, 'tg_id'>[]>('users?select=tg_id&digest=eq.true&can_write=eq.true');
  const r = await sendMany(
    users.map((u) => u.tg_id),
    text,
    openAppButton(),
  );
  await db(`broadcasts?id=eq.${row.id}`, { method: 'PATCH', body: r });
  return { day, events: events.length, ...r };
}
