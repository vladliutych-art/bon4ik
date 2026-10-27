// Карточки результата для историй и чатов: картинка по подписанной ссылке и готовое сообщение со ссылкой-приглашением.
import { createHmac } from 'node:crypto';
import { db } from './_lib/db.js';
import { renderCard, type CardData } from './_lib/cardart.js';
import { auth, fail, json, readJson } from './_lib/http.js';
import { inviteLink } from './_lib/invites.js';
import { weekNo } from './_lib/rating.js';
import { board, type EntryRow } from './_lib/tourney.js';
import { bot } from './_lib/tg.js';

const APP = () => process.env.APP_URL || 'https://bon4ik.vercel.app';

// Подпись: картинку нельзя нарисовать с чужим именем или выдуманным итогом турнира.
const sign = (d: string) => createHmac('sha256', `card:${process.env.BOT_TOKEN}`).update(d).digest('base64url').slice(0, 24);

const clip = (s: unknown, n: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const d = q.get('d') ?? '';
  if (!d || d.length > 600 || q.get('s') !== sign(d)) return fail(403, 'Неверная ссылка');
  try {
    const png = await renderCard(JSON.parse(Buffer.from(d, 'base64url').toString('utf8')) as CardData);
    // Ссылка подписана и не меняется — картинку можно кэшировать навсегда.
    return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  } catch (e) {
    console.error(e);
    return fail(500, 'Не удалось нарисовать карточку');
  }
}

type Body = { kind?: string; [k: string]: unknown };

const CAPTIONS: Record<CardData['k'], string> = {
  tourney: '🏆 Мой результат в турнире недели BON4IK. Сможешь лучше?',
  grade: '🅰️ Сделка на оценку A в BON4IK — по плану, со стопом.',
  badge: '🎖 Новое достижение в BON4IK!',
  ready: '🚀 Прошёл демо в BON4IK — готов к реальному счёту.',
  week: '📊 Моя неделя трейдинга в BON4IK.',
};

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const b = await readJson<Body>(req);
  if (!b) return fail(400, 'Пустой запрос');
  const n = clip(u.first_name, 24) || 'Трейдер';
  let data: CardData;
  try {
    switch (b.kind) {
      case 'tourney': {
        // Итог турнира берём из базы, а не из приложения.
        const week = weekNo();
        const [mine] = await db<EntryRow[]>(`tournament_entries?week=eq.${week}&tg_id=eq.${u.id}&finished_at=not.is.null`);
        if (!mine) return fail(400, 'Сначала доиграйте турнир');
        const list = await board(week);
        data = { k: 'tourney', n, r: Number(mine.r), place: list.findIndex((e) => e.tg_id === u.id) + 1, total: list.length };
        break;
      }
      case 'grade':
        data = { k: 'grade', n, sym: clip(b.sym, 16), side: clip(b.side, 6), g: ['A', 'B', 'C', 'D'].includes(String(b.g)) ? String(b.g) : 'A' };
        break;
      case 'badge':
        data = { k: 'badge', n, icon: clip(b.icon, 4), title: clip(b.title, 40) };
        break;
      case 'ready':
        data = { k: 'ready', n };
        break;
      case 'week':
        data = { k: 'week', n, trades: int(b.trades, 9999), win: int(b.win, 100), a: int(b.a, 999), b: int(b.b, 999), c: int(b.c, 999), d: int(b.d, 999) };
        break;
      default:
        return fail(400, 'Неизвестная карточка');
    }
    const d = Buffer.from(JSON.stringify(data)).toString('base64url');
    const image = `${APP()}/api/card?d=${d}&s=${sign(d)}`;
    const link = inviteLink(u.id);
    const caption = `${CAPTIONS[data.k]}\nУчись трейдингу на реальном рынке без риска 👇`;
    // Готовое сообщение для «Отправить другу»: картинка, подпись и кнопка со ссылкой-приглашением.
    const r = await bot<{ id: string }>('savePreparedInlineMessage', {
      user_id: u.id,
      result: {
        type: 'photo',
        id: d.slice(0, 32) + Date.now().toString(36),
        photo_url: image,
        thumbnail_url: image,
        caption,
        reply_markup: { inline_keyboard: [[{ text: 'Открыть BON4IK', url: link }]] },
      },
      allow_user_chats: true,
      allow_group_chats: true,
      allow_channel_chats: true,
    });
    return json({ image, link, caption, prepared: r.ok ? r.result?.id ?? null : null, preparedError: r.ok ? undefined : r.description });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
