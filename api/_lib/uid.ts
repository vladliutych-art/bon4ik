// Заявки UID: подача пользователем и решение владельца (из бота или админ-панели).
import { db, type UidRequestRow, type UserRow } from './db.js';
import { sendTo } from './send.js';
import { bonusOpened, ownerRequest, uidRejected } from './texts.js';
import { bot, OWNER_ID, openAppButton, userLabel } from './tg.js';

export const UID_RE = /^\d{6,12}$/;
const MAX_PER_DAY = 3;

export type SubmitResult = { ok: true; request: UidRequestRow } | { ok: false; error: string; status: number };

export async function submitUid(user: UserRow, uid: string): Promise<SubmitResult> {
  if (!UID_RE.test(uid)) return { ok: false, status: 400, error: 'UID — это 6–12 цифр из профиля Bybit' };
  if (user.uid_status === 'approved') return { ok: false, status: 409, error: 'Бонусы уже открыты' };
  if (user.uid_status === 'pending') return { ok: false, status: 409, error: 'Заявка уже на проверке' };
  const since = new Date(Date.now() - 86400e3).toISOString();
  const recent = await db<{ id: number }[]>(`uid_requests?select=id&tg_id=eq.${user.tg_id}&created_at=gte.${since}`);
  if (recent.length >= MAX_PER_DAY) return { ok: false, status: 429, error: 'Слишком много попыток. Попробуйте завтра' };

  const [request] = await db<UidRequestRow[]>('uid_requests', {
    method: 'POST',
    body: { tg_id: user.tg_id, uid },
    prefer: 'return=representation',
  });
  await db(`users?tg_id=eq.${user.tg_id}`, { method: 'PATCH', body: { uid, uid_status: 'pending' } });

  // Подсказка владельцу: этот UID уже подтверждён у кого-то другого.
  const twins = await db<UserRow[]>(`users?uid=eq.${uid}&uid_status=eq.approved&tg_id=neq.${user.tg_id}&select=tg_id,first_name,username`);
  const warn = twins.length ? `Этот UID уже подтверждён у: ${twins.map(userLabel).join(', ')}` : null;
  await bot('sendMessage', {
    chat_id: OWNER_ID(),
    text: ownerRequest(request.id, userLabel(user), uid, warn),
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ Подтвердить', callback_data: `uid:ok:${request.id}` },
          { text: '❌ Отклонить', callback_data: `uid:no:${request.id}` },
        ],
      ],
    },
  });
  return { ok: true, request };
}

// Решение по заявке. Повторное нажатие кнопки ничего не меняет: обновляем только заявку «на проверке».
export async function decideUid(id: number, approve: boolean): Promise<{ request: UidRequestRow | null; already: boolean }> {
  const status = approve ? 'approved' : 'rejected';
  const now = new Date().toISOString();
  const [request] = await db<UidRequestRow[]>(`uid_requests?id=eq.${id}&status=eq.pending`, {
    method: 'PATCH',
    body: { status, decided_at: now },
    prefer: 'return=representation',
  });
  if (!request) {
    const [cur] = await db<UidRequestRow[]>(`uid_requests?id=eq.${id}`);
    return { request: cur ?? null, already: true };
  }
  await db(`users?tg_id=eq.${request.tg_id}`, {
    method: 'PATCH',
    body: approve ? { uid_status: 'approved', uid: request.uid, bonus_at: now } : { uid_status: 'rejected' },
  });
  await sendTo(request.tg_id, approve ? bonusOpened(request.uid) : uidRejected(request.uid), openAppButton());
  return { request, already: false };
}
