// Серверная функция: статус пользователя, заявка UID, настройки, прогресс и напоминания о событиях.
import { db, upsertUser, type ReminderRow, type UserRow, type WeekStats } from './_lib/db.js';
import { auth, fail, isOwnerId, json, readJson } from './_lib/http.js';
import { cleanAlert, MAX_ALERTS, type AlertRow } from './_lib/alerts.js';
import { cleanSnapshot } from './_lib/demo.js';
import { submitUid } from './_lib/uid.js';
import { checkRefBonus, claimPending, inviteStats, REF_XP } from './_lib/invites.js';
import { leaderboard, rollWeek, weekNo } from './_lib/rating.js';
import { bot, esc, OWNER_ID, userLabel } from './_lib/tg.js';
import type { TgUser } from './_lib/tg.js';

const MAX_REMINDERS = 30;

// Имя обновляем только из настоящих данных Telegram (при локальной разработке его нет).
const touch = (u: TgUser) =>
  upsertUser({
    tg_id: u.id,
    ...(u.first_name !== undefined ? { first_name: u.first_name, username: u.username ?? null } : {}),
    last_seen: new Date().toISOString(),
  });

async function status(user: UserRow) {
  const now = new Date().toISOString();
  const [reminders, alerts, invite] = await Promise.all([
    db<Pick<ReminderRow, 'event_id'>[]>(`reminders?select=event_id&tg_id=eq.${user.tg_id}&sent=eq.false&at=gte.${now}`),
    db<AlertRow[]>(`price_alerts?select=id,category,symbol,base,dp,price,dir&tg_id=eq.${user.tg_id}&order=created_at`),
    inviteStats(user.tg_id),
  ]);
  return {
    uid: user.uid,
    uidStatus: user.uid_status,
    digest: user.digest,
    demoAlerts: user.demo_alerts,
    canWrite: user.can_write,
    owner: isOwnerId(user.tg_id),
    reminders: reminders.map((r) => r.event_id),
    alerts: alerts.map((a) => ({ ...a, price: Number(a.price) })),
    rating: user.rating,
    duelWins: user.duel_wins ?? 0,
    champCount: user.champ_count ?? 0,
    xpPending: user.xp_pending ?? 0,
    invite: { ...invite, xp: REF_XP },
  };
}

export async function GET(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  try {
    return json(await status(await touch(u)));
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}

type Body =
  | { action: 'sync'; xp?: number; lessons?: number; equity?: number; pnl?: number; academy?: boolean | null; badges?: number; steps?: Record<string, boolean>; week?: unknown }
  | { action: 'rating' }
  | { action: 'claim'; n?: number }
  | { action: 'uid'; uid?: string }
  | { action: 'settings'; digest?: boolean; demoAlerts?: boolean; rating?: boolean; canWrite?: boolean }
  | { action: 'demo'; snapshot?: unknown; active?: boolean }
  | { action: 'alert'; op?: 'add' | 'del'; id?: number; [k: string]: unknown }
  | { action: 'error'; msg?: string; stack?: string; screen?: string; version?: string; platform?: string }
  | { action: 'remind'; id?: string; title?: string; at?: number; on?: boolean };

// Шаги воронки: запоминаем время, когда каждый пройден впервые.
const STEPS = ['tour', 'trade', 'lesson', 'risk'];
function mergeSteps(cur: Record<string, string> | null, steps: Record<string, boolean> | undefined) {
  const out = { ...(cur ?? {}) };
  for (const k of STEPS) if (steps?.[k] && !out[k]) out[k] = new Date().toISOString();
  return out;
}

// Сводка недели из приложения: только числа в разумных пределах и короткий совет.
function cleanWeek(v: unknown): WeekStats | null {
  if (!v || typeof v !== 'object') return null;
  const w = v as Record<string, unknown>;
  const n = (x: unknown, lim = 1e9) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(-lim, Math.min(lim, Math.round(x * 100) / 100)) : 0);
  if (n(w.week) !== weekNo()) return null;
  const g = (w.grades && typeof w.grades === 'object' ? w.grades : {}) as Record<string, unknown>;
  return {
    week: weekNo(),
    trades: Math.max(0, Math.round(n(w.trades, 1e5))),
    wins: Math.max(0, Math.round(n(w.wins, 1e5))),
    pnl: n(w.pnl),
    best: n(w.best),
    worst: n(w.worst),
    avgR: w.avgR === null ? null : n(w.avgR, 1000),
    grades: { A: n(g.A, 1e5), B: n(g.B, 1e5), C: n(g.C, 1e5), D: n(g.D, 1e5) },
    tip: typeof w.tip === 'string' ? w.tip.slice(0, 300) : null,
  };
}

const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : undefined);

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const body = await readJson<Body>(req);
  if (!body) return fail(400, 'Пустой запрос');
  try {
    const user = await touch(u);
    switch (body.action) {
      case 'sync': {
        const xp = num(body.xp, 1e7) ?? user.xp;
        const lessons = num(body.lessons, 1000) ?? user.lessons;
        const equity = num(body.equity, 1e12) ?? user.equity;
        const pnl = typeof body.pnl === 'number' && Number.isFinite(body.pnl) ? Math.round(body.pnl * 100) / 100 : user.pnl;
        await db(`users?tg_id=eq.${u.id}`, {
          method: 'PATCH',
          body: {
            ...rollWeek(user, xp, pnl, equity),
            xp,
            lessons,
            equity,
            pnl,
            badges: num(body.badges, 100) ?? user.badges ?? 0,
            academy: typeof body.academy === 'boolean' ? body.academy : user.academy,
            milestones: mergeSteps(user.milestones, body.steps),
            ...(cleanWeek(body.week) ? { week_stats: cleanWeek(body.week) } : {}),
          },
        });
        await checkRefBonus(user, lessons);
        return json({ ok: true });
      }
      case 'rating':
        return json(await leaderboard(u.id));
      case 'claim': {
        await claimPending(user, Number(body.n) || 0);
        return json(await status({ ...user, xp_pending: Math.max(0, (user.xp_pending ?? 0) - (Number(body.n) || 0)) }));
      }
      case 'uid': {
        const r = await submitUid(user, String(body.uid ?? '').replace(/\s/g, ''));
        if (!r.ok) return fail(r.status, r.error);
        return json(await status({ ...user, uid: r.request.uid, uid_status: 'pending' }));
      }
      case 'settings': {
        const patch: Partial<UserRow> = {};
        if (typeof body.digest === 'boolean') patch.digest = body.digest;
        if (typeof body.demoAlerts === 'boolean') patch.demo_alerts = body.demoAlerts;
        if (typeof body.rating === 'boolean') patch.rating = body.rating;
        // Разрешение писать даёт сам Telegram; снимаем его только по ошибке 403 при отправке.
        if (body.canWrite === true) patch.can_write = true;
        const [next] = await db<UserRow[]>(`users?tg_id=eq.${u.id}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
        return json(await status(next));
      }
      case 'remind': {
        const id = String(body.id ?? '').slice(0, 200);
        if (!id) return fail(400, 'Нет события');
        if (!body.on) {
          await db(`reminders?tg_id=eq.${u.id}&event_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
          return json(await status(user));
        }
        const at = Number(body.at);
        const title = String(body.title ?? '').trim().slice(0, 140);
        if (!title || !Number.isFinite(at) || at < Date.now() || at > Date.now() + 21 * 86400e3) return fail(400, 'Событие уже прошло');
        const active = await db<{ id: number }[]>(`reminders?select=id&tg_id=eq.${u.id}&sent=eq.false`);
        if (active.length >= MAX_REMINDERS) return fail(429, `Не больше ${MAX_REMINDERS} напоминаний`);
        await db('reminders?on_conflict=tg_id,event_id', {
          method: 'POST',
          body: { tg_id: u.id, event_id: id, title, at: new Date(at).toISOString(), sent: false },
          prefer: 'resolution=merge-duplicates',
        });
        return json(await status(user));
      }
      case 'demo': {
        // Копия открытых позиций и ордеров для уведомлений о сделках; active — приложение сейчас открыто.
        const now = new Date().toISOString();
        if (body.snapshot !== undefined) {
          const snap = cleanSnapshot(body.snapshot);
          if (!snap) return fail(400, 'Неверные данные счёта');
          if (!snap.positions.length && !snap.orders.length) {
            await db(`demo_watch?tg_id=eq.${u.id}`, { method: 'DELETE' });
            return json({ ok: true });
          }
          await db('demo_watch?on_conflict=tg_id', {
            method: 'POST',
            body: { tg_id: u.id, snapshot: snap, armed_at: now, updated_at: now, ...(body.active ? { active_at: now } : {}) },
            prefer: 'resolution=merge-duplicates',
          });
        } else if (body.active) {
          await db(`demo_watch?tg_id=eq.${u.id}`, { method: 'PATCH', body: { active_at: now } });
        }
        return json({ ok: true });
      }
      case 'error': {
        // Ошибка приложения у пользователя. О новой (такой не было месяц) сразу пишем владельцу.
        const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : null);
        const msg = str(body.msg, 300);
        if (!msg) return fail(400, 'Пустая ошибка');
        const since = new Date(Date.now() - 30 * 86400e3).toISOString();
        const seen = await db<{ id: number }[]>(`client_errors?select=id&msg=eq.${encodeURIComponent(msg)}&created_at=gte.${since}&limit=1`);
        await db('client_errors', {
          method: 'POST',
          body: { tg_id: u.id, msg, stack: str(body.stack, 1500), screen: str(body.screen, 40), version: str(body.version, 20), platform: str(body.platform, 60) },
        });
        if (!seen.length) {
          await bot('sendMessage', {
            chat_id: OWNER_ID(),
            parse_mode: 'HTML',
            text: `🐞 <b>Новая ошибка в приложении</b>

<code>${esc(msg)}</code>
Экран: ${esc(String(body.screen ?? '—'))} · ${esc(String(body.platform ?? ''))}
Кто: ${esc(userLabel(user))}

Подробности — в админ-панели, вкладка «Ошибки».`,
          });
        }
        return json({ ok: true });
      }
      case 'alert': {
        if (body.op === 'del') {
          await db(`price_alerts?tg_id=eq.${u.id}&id=eq.${Number(body.id)}`, { method: 'DELETE' });
          return json(await status(user));
        }
        const a = cleanAlert(body);
        if (!a) return fail(400, 'Проверьте цену оповещения');
        const mine = await db<{ id: number }[]>(`price_alerts?select=id&tg_id=eq.${u.id}`);
        if (mine.length >= MAX_ALERTS) return fail(429, `Не больше ${MAX_ALERTS} оповещений. Удалите лишние`);
        await db('price_alerts', { method: 'POST', body: { tg_id: u.id, ...a } });
        return json(await status(user));
      }
      default:
        return fail(400, 'Неизвестное действие');
    }
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
