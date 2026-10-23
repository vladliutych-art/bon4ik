// Telegram: проверка подписи данных Mini App и вызовы Bot API.
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

const MAX_AGE_S = 48 * 3600;

// initData подписан ботом: hash = HMAC(HMAC("WebAppData", token), строка проверки).
// Подделать пользователя без токена бота нельзя.
export function checkInitData(initData: string, token: string): TgUser | null {
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const check = [...p.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const calc = createHmac('sha256', secret).update(check).digest('hex');
  if (calc.length !== hash.length || !timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
  const at = Number(p.get('auth_date'));
  if (!at || Date.now() / 1000 - at > MAX_AGE_S) return null;
  try {
    const u = JSON.parse(p.get('user') ?? '') as TgUser;
    return typeof u.id === 'number' ? u : null;
  } catch {
    return null;
  }
}

export interface BotReply<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}

export async function bot<T = unknown>(method: string, params: object): Promise<BotReply<T>> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return (await r.json()) as BotReply<T>;
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

export const APP_URL = () => process.env.APP_URL || 'https://bon4ik.vercel.app';
export const OWNER_ID = () => Number(process.env.OWNER_ID || 5807402098);

export const openAppButton = (text = 'Открыть BON4IK') => ({ inline_keyboard: [[{ text, web_app: { url: APP_URL() } }]] });

export const userLabel = (u: { first_name?: string | null; username?: string | null; tg_id: number }) =>
  `${u.first_name || 'Без имени'}${u.username ? ` (@${u.username})` : ''} · id ${u.tg_id}`;

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
