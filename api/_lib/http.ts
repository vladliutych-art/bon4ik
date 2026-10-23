// Общие ответы и вход: каждый запрос из приложения несёт подписанные данные Telegram.
import { checkInitData, OWNER_ID, type TgUser } from './tg.js';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export const fail = (status: number, error: string) => json({ error }, status);

export function auth(req: Request): TgUser | null {
  const init = req.headers.get('x-init-data');
  if (init) return checkInitData(init, process.env.BOT_TOKEN!);
  // Только для npm run dev в браузере (вне Telegram подписи нет). На Vercel BON4IK_DEV не задан.
  const dev = req.headers.get('x-dev-user');
  if (process.env.BON4IK_DEV === '1' && dev) return { id: Number(dev), first_name: 'Dev' };
  return null;
}

export const isOwnerId = (id: number) => id === OWNER_ID();

export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
