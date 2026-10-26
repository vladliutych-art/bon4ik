// Вебхук бота @bon4ik_tradebot: /start, кнопки владельца по заявкам UID, блокировка бота пользователем.
import { db, upsertUser } from './_lib/db.js';
import { json } from './_lib/http.js';
import { sendTo } from './_lib/send.js';
import { fallback, greeting } from './_lib/texts.js';
import { decideUid } from './_lib/uid.js';
import { REF_XP, refFrom } from './_lib/invites.js';
import { APP_URL, bot, OWNER_ID, openAppButton, type TgUser } from './_lib/tg.js';

interface Update {
  message?: { chat: { id: number; type: string }; from?: TgUser; text?: string };
  callback_query?: { id: string; from: TgUser; data?: string; message?: { chat: { id: number }; message_id: number; text?: string } };
  my_chat_member?: { chat: { type: string }; from: TgUser; new_chat_member: { status: string } };
}

export async function POST(req: Request): Promise<Response> {
  // Telegram присылает секрет, заданный в setWebhook: чужие запросы отбрасываем.
  if (!process.env.WEBHOOK_SECRET || req.headers.get('x-telegram-bot-api-secret-token') !== process.env.WEBHOOK_SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  let u: Update;
  try {
    u = (await req.json()) as Update;
  } catch {
    return json({ ok: true });
  }
  try {
    await handle(u);
  } catch (e) {
    // Ошибку пишем в лог, но отвечаем 200 — иначе Telegram будет повторять это обновление.
    console.error(e);
  }
  return json({ ok: true });
}

async function handle(u: Update) {
  const m = u.message;
  if (m?.from && m.chat.type === 'private') {
    const from = m.from;
    // Пришёл по ссылке друга и раньше в BON4IK не был — запоминаем, кто пригласил.
    const duel = /^\/start\s+duel_([a-z0-9]{10})$/.exec((m.text ?? '').trim());
    // Ссылка на дуэль тоже приглашение: новый человек засчитывается создателю дуэли.
    const duelCreator = duel ? (await db<{ creator: number }[]>(`duels?select=creator&id=eq.${duel[1]}`))[0]?.creator : undefined;
    const ref = refFrom(m.text ?? '', from.id) ?? (duelCreator && duelCreator !== from.id ? duelCreator : null);
    const isNew = ref ? !(await db<{ tg_id: number }[]>(`users?select=tg_id&tg_id=eq.${from.id}`)).length : false;
    const inviterExists = ref && isNew ? (await db<{ tg_id: number }[]>(`users?select=tg_id&tg_id=eq.${ref}`)).length > 0 : false;
    await upsertUser({
      tg_id: from.id,
      username: from.username ?? null,
      first_name: from.first_name ?? null,
      last_seen: new Date().toISOString(),
      can_write: true,
      ...(inviterExists ? { referred_by: ref } : {}),
    });
    const isStart = (m.text ?? '').startsWith('/start');
    if (duel) {
      await sendTo(
        from.id,
        `⚔️ <b>Тебя вызвали на дуэль!</b>

10 настоящих графиков из истории Bybit: решай — лонг, шорт или пропуск. У кого больше итог в R, тот победил.`,
        { inline_keyboard: [[{ text: 'Принять вызов', web_app: { url: `${APP_URL()}/?duel=${duel[1]}` } }]] },
      );
      return;
    }
    const invited = inviterExists ? `

🤝 Тебя пригласил друг: пройди первый урок — и вы оба получите +${REF_XP} XP.` : '';
    await sendTo(from.id, isStart ? greeting(from.first_name || 'друг') + invited : fallback, openAppButton());
    return;
  }

  const cb = u.callback_query;
  if (cb?.data) {
    const [kind, verdict, rawId] = cb.data.split(':');
    if (kind !== 'uid' || cb.from.id !== OWNER_ID()) {
      await bot('answerCallbackQuery', { callback_query_id: cb.id, text: 'Недоступно' });
      return;
    }
    const approve = verdict === 'ok';
    const { request, already } = await decideUid(Number(rawId), approve);
    const result = !request
      ? 'Заявка не найдена'
      : already
        ? `Уже решено ранее: ${request.status === 'approved' ? '✅ подтверждено' : '❌ отклонено'}`
        : approve
          ? '✅ Подтверждено — пользователю открыты бонусы'
          : '❌ Отклонено — пользователь получил объяснение';
    await bot('answerCallbackQuery', { callback_query_id: cb.id, text: result });
    if (cb.message) {
      await bot('editMessageText', {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        text: `${cb.message.text ?? ''}\n\n${result}`,
      });
    }
    return;
  }

  const cm = u.my_chat_member;
  if (cm && cm.chat.type === 'private') {
    const st = cm.new_chat_member.status;
    if (st === 'kicked' || st === 'member') {
      await db(`users?tg_id=eq.${cm.from.id}`, { method: 'PATCH', body: { can_write: st === 'member' } });
    }
  }
}
