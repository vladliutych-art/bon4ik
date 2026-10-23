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
    const [users, pending, decided, broadcasts] = await Promise.all([
      db<UserRow[]>('users?order=last_seen.desc&limit=300'),
      db<UidRequestRow[]>('uid_requests?status=eq.pending&order=created_at'),
      db<UidRequestRow[]>('uid_requests?status=neq.pending&order=decided_at.desc&limit=20'),
      db<{ id: number; kind: string; text: string; created_at: string; sent: number; failed: number }[]>(
        'broadcasts?order=created_at.desc&limit=10',
      ),
    ]);
    const week = Date.now() - 7 * 86400e3;
    const stats = {
      total: users.length,
      active7d: users.filter((x) => Date.parse(x.last_seen) > week).length,
      partners: users.filter((x) => x.uid_status === 'approved').length,
      reachable: users.filter((x) => x.can_write).length,
    };
    return json({ stats, users, pending, decided, broadcasts });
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
