// Серверная функция: статус пользователя, заявка UID, настройки, прогресс и напоминания о событиях.
import { db, upsertUser, type ReminderRow, type UserRow } from './_lib/db.js';
import { auth, fail, isOwnerId, json, readJson } from './_lib/http.js';
import { cleanAlert, MAX_ALERTS, type AlertRow } from './_lib/alerts.js';
import { cleanSnapshot } from './_lib/demo.js';
import { submitUid } from './_lib/uid.js';
import type { TgUser } from './_lib/tg.js';

const MAX_REMINDERS = 30;

const touch = (u: TgUser) =>
  upsertUser({ tg_id: u.id, username: u.username ?? null, first_name: u.first_name ?? null, last_seen: new Date().toISOString() });

async function status(user: UserRow) {
  const now = new Date().toISOString();
  const [reminders, alerts] = await Promise.all([
    db<Pick<ReminderRow, 'event_id'>[]>(`reminders?select=event_id&tg_id=eq.${user.tg_id}&sent=eq.false&at=gte.${now}`),
    db<AlertRow[]>(`price_alerts?select=id,category,symbol,base,dp,price,dir&tg_id=eq.${user.tg_id}&order=created_at`),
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
  | { action: 'sync'; xp?: number; lessons?: number; equity?: number; academy?: boolean | null }
  | { action: 'uid'; uid?: string }
  | { action: 'settings'; digest?: boolean; demoAlerts?: boolean; canWrite?: boolean }
  | { action: 'demo'; snapshot?: unknown; active?: boolean }
  | { action: 'alert'; op?: 'add' | 'del'; id?: number; [k: string]: unknown }
  | { action: 'remind'; id?: string; title?: string; at?: number; on?: boolean };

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
        await db(`users?tg_id=eq.${u.id}`, {
          method: 'PATCH',
          body: {
            xp: num(body.xp, 1e7) ?? user.xp,
            lessons: num(body.lessons, 1000) ?? user.lessons,
            equity: num(body.equity, 1e12) ?? user.equity,
            academy: typeof body.academy === 'boolean' ? body.academy : user.academy,
          },
        });
        return json({ ok: true });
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
