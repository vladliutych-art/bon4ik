// Каталог игр-ботов: список берётся из таблицы games, чтобы его можно было менять без выкладки.
import { db } from './_lib/db.js';
import { auth, fail } from './_lib/http.js';

export interface GameRow {
  id: string;
  name: string;
  about: string;
  earn: string;
  risk: string;
  url: string;
}

export async function GET(req: Request): Promise<Response> {
  if (!auth(req)) return fail(401, 'Откройте приложение в Telegram');
  try {
    const games = await db<GameRow[]>('games?select=id,name,about,earn,risk,url&active=is.true&order=sort');
    // Список меняется редко: пять минут кэша на CDN, чтобы не ходить в базу на каждое открытие.
    return new Response(JSON.stringify({ games }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=300' },
    });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
