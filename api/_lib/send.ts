// Отправка сообщений пользователям с учётом того, что бота могут заблокировать.
import { db, inList } from './db.js';
import { bot } from './tg.js';

// true — доставлено. Если пользователь запретил боту писать, помечаем это в базе.
export async function sendTo(tgId: number, text: string, markup?: object, opts: { silent?: boolean } = {}): Promise<boolean> {
  const r = await bot('sendMessage', {
    chat_id: tgId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(opts.silent ? { disable_notification: true } : {}),
    ...(markup ? { reply_markup: markup } : {}),
  });
  if (!r.ok && r.error_code === 403) await db(`users?tg_id=eq.${tgId}`, { method: 'PATCH', body: { can_write: false } });
  return r.ok;
}

// Рассылка по списку: не быстрее ~25 сообщений в секунду (лимит Telegram — 30).
export async function sendMany(ids: number[], text: string, markup?: object, html = true) {
  let sent = 0;
  const blocked: number[] = [];
  for (const id of ids) {
    const r = await bot('sendMessage', {
      chat_id: id,
      text,
      ...(html ? { parse_mode: 'HTML' } : {}),
      link_preview_options: { is_disabled: true },
      ...(markup ? { reply_markup: markup } : {}),
    });
    if (r.ok) sent++;
    else if (r.error_code === 403) blocked.push(id);
    await new Promise((res) => setTimeout(res, 40));
  }
  if (blocked.length) await db(`users?tg_id=${inList(blocked)}`, { method: 'PATCH', body: { can_write: false } });
  return { sent, failed: ids.length - sent };
}
