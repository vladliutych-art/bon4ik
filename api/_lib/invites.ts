// «Пригласи друга»: ссылка на бота с кодом приглашения. Бонус +200 XP обоим, когда друг прошёл первый урок.
import { db, type UserRow } from './db.js';
import { sendTo } from './send.js';
import { esc, openAppButton } from './tg.js';

export const REF_XP = 200;
const BOT = () => process.env.BOT_USERNAME || 'bon4ik_tradebot';

export const inviteLink = (tgId: number) => `https://t.me/${BOT()}?start=ref_${tgId}`;

// Код из /start ref_123 → id пригласившего (не сам себя).
export function refFrom(text: string, selfId: number) {
  const m = /^\/start\s+ref_(\d{3,15})$/.exec(text.trim());
  const id = m ? Number(m[1]) : null;
  return id && id !== selfId ? id : null;
}

async function addPending(tgId: number, n: number) {
  const [u] = await db<Pick<UserRow, 'xp_pending'>[]>(`users?select=xp_pending&tg_id=eq.${tgId}`);
  if (!u) return false;
  await db(`users?tg_id=eq.${tgId}`, { method: 'PATCH', body: { xp_pending: (u.xp_pending ?? 0) + n } });
  return true;
}

// Друг прошёл первый урок — начисляем бонус обоим (один раз).
export async function checkRefBonus(u: UserRow, lessons: number) {
  if (!u.referred_by || u.ref_bonus_at || lessons < 1) return;
  const [marked] = await db<UserRow[]>(`users?tg_id=eq.${u.tg_id}&ref_bonus_at=is.null`, {
    method: 'PATCH',
    body: { ref_bonus_at: new Date().toISOString() },
    prefer: 'return=representation',
  });
  if (!marked) return; // уже начислено параллельным запросом
  await addPending(u.tg_id, REF_XP);
  if (await addPending(u.referred_by, REF_XP)) {
    await sendTo(
      u.referred_by,
      `🎉 Твой друг ${esc(u.first_name || '')} прошёл первый урок в BON4IK!\n\nТебе +${REF_XP} XP — открой приложение, чтобы их забрать.`,
      openAppButton(),
    );
  }
}

// Списываем XP, которые приложение забрало.
export async function claimPending(u: UserRow, n: number) {
  const left = Math.max(0, (u.xp_pending ?? 0) - Math.max(0, Math.round(n)));
  await db(`users?tg_id=eq.${u.tg_id}`, { method: 'PATCH', body: { xp_pending: left } });
}

export async function inviteStats(tgId: number) {
  const rows = await db<Pick<UserRow, 'ref_bonus_at'>[]>(`users?select=ref_bonus_at&referred_by=eq.${tgId}`);
  return { link: inviteLink(tgId), invited: rows.length, learning: rows.filter((r) => r.ref_bonus_at).length };
}
