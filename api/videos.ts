// Видео к курсу: какой урок или вопрос имеет видео-урок или разбор. Список — из таблицы videos, меняется без выкладки.
import { db } from './_lib/db.js';
import { auth, fail } from './_lib/http.js';

interface VideoRow {
  id: string;
  path: string;
  title: string;
  seconds: number | null;
}

export interface Video {
  url: string;
  title: string;
  seconds: number | null;
}

// Файл из хранилища videos или уже готовый https-адрес.
export const videoUrl = (path: string, base = process.env.SUPABASE_URL) =>
  /^https:\/\//.test(path) ? path : `${base}/storage/v1/object/public/videos/${path.split('/').map(encodeURIComponent).join('/')}`;

export async function GET(req: Request): Promise<Response> {
  if (!auth(req)) return fail(401, 'Откройте приложение в Telegram');
  try {
    const rows = await db<VideoRow[]>('videos?select=id,path,title,seconds&active=is.true');
    const videos: Record<string, Video> = {};
    for (const r of rows) videos[r.id] = { url: videoUrl(r.path), title: r.title, seconds: r.seconds };
    return new Response(JSON.stringify({ videos }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=300' },
    });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
