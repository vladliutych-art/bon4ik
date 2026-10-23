// Админ-панель владельца: пользователи, заявки UID, рассылки. Доступ — только по подписи Telegram владельца.
import { db, type UidRequestRow, type UserRow } from './_lib/db.js';
import { auth, fail, isOwnerId, json, readJson } from './_lib/http.js';
import { sendMany } from './_lib/send.js';
import { decideUid } from './_lib/uid.js';
import { openAppButton } from './_lib/tg.js';

const MAX_TEXT = 3500;

function owner(req: Request) {
  const u = auth(req);
  return u && isOwnerId(u.id) ? u : null;
}

export async function GET(req: Request): Promise<Response> {
  const u = owner(req);
  if (!u) return fail(403, 'Только для владельца');
  try {
    const since = new Date(Date.now() - 30 * 86400e3).toISOString();
    const [users, pending, decided, broadcasts, errors] = await Promise.all([
      db<UserRow[]>('users?order=last_seen.desc&limit=300'),
      db<UidRequestRow[]>('uid_requests?status=eq.pending&order=created_at'),
      db<UidRequestRow[]>('uid_requests?status=neq.pending&order=decided_at.desc&limit=20'),
      db<{ id: number; kind: string; text: string; created_at: string; sent: number; failed: number }[]>(
        'broadcasts?order=created_at.desc&limit=10',
      ),
      db<{ msg: string; stack: string | null; screen: string | null; platform: string | null; tg_id: number | null; created_at: string }[]>(
        `client_errors?select=msg,stack,screen,platform,tg_id,created_at&created_at=gte.${since}&order=created_at.desc&limit=500`,
      ),
    ]);
    // Ошибки за 30 дней, сгруппированные по тексту.
    const groups = new Map<string, { msg: string; count: number; users: Set<number>; last: string; screen: string | null; platform: string | null; stack: string | null }>();
    for (const e of errors) {
      const g = groups.get(e.msg) ?? { msg: e.msg, count: 0, users: new Set<number>(), last: e.created_at, screen: e.screen, platform: e.platform, stack: e.stack };
      g.count++;
      if (e.tg_id) g.users.add(e.tg_id);
      groups.set(e.msg, g);
    }
    const errorList = [...groups.values()].map((g) => ({ ...g, users: g.users.size }));
    const funnel = [
      { id: 'all', label: 'Открыли приложение', n: users.length },
      { id: 'tour', label: 'Прошли знакомство', n: users.filter((x) => x.milestones?.tour).length },
      { id: 'trade', label: 'Сделали первую сделку', n: users.filter((x) => x.milestones?.trade).length },
      { id: 'lesson', label: 'Прошли первый урок', n: users.filter((x) => x.lessons > 0).length },
      { id: 'risk', label: 'Сдали главу «Риск»', n: users.filter((x) => x.milestones?.risk).length },
      { id: 'uid', label: 'Прислали UID', n: users.filter((x) => x.uid_status !== 'none').length },
      { id: 'partner', label: 'Стали партнёрами', n: users.filter((x) => x.uid_status === 'approved').length },
    ];
    const week = Date.now() - 7 * 86400e3;
    const stats = {
      total: users.length,
      active7d: users.filter((x) => Date.parse(x.last_seen) > week).length,
      partners: users.filter((x) => x.uid_status === 'approved').length,
      reachable: users.filter((x) => x.can_write).length,
    };
    return json({ stats, users, pending, decided, broadcasts, funnel, errors: errorList });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}

type Body = { action: 'decide'; id?: number; ok?: boolean } | { action: 'broadcast'; text?: string; test?: boolean };

export async function POST(req: Request): Promise<Response> {
  const u = owner(req);
  if (!u) return fail(403, 'Только для владельца');
  const body = await readJson<Body>(req);
  if (!body) return fail(400, 'Пустой запрос');
  try {
    if (body.action === 'decide') {
      const r = await decideUid(Number(body.id), !!body.ok);
      if (!r.request) return fail(404, 'Заявка не найдена');
      return json(r);
    }
    if (body.action === 'broadcast') {
      const text = String(body.text ?? '').trim();
      if (!text) return fail(400, 'Пустой текст');
      if (text.length > MAX_TEXT) return fail(400, `Не длиннее ${MAX_TEXT} символов`);
      // Текст владельца отправляем как есть, без разметки: так никакой символ не сломает сообщение.
      if (body.test) return json(await sendMany([u.id], text, openAppButton(), false));
      const users = await db<Pick<UserRow, 'tg_id'>[]>('users?select=tg_id&can_write=eq.true');
      const [row] = await db<{ id: number }[]>('broadcasts', { method: 'POST', body: { kind: 'manual', text }, prefer: 'return=representation' });
      const r = await sendMany(
        users.map((x) => x.tg_id),
        text,
        openAppButton(),
        false,
      );
      await db(`broadcasts?id=eq.${row.id}`, { method: 'PATCH', body: r });
      return json(r);
    }
    return fail(400, 'Неизвестное действие');
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
