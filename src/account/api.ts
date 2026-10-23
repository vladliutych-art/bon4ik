// Запросы к серверу BON4IK. Каждый несёт подписанные данные Telegram — по ним сервер узнаёт пользователя.
import { getInitData, getUserId, inTelegram } from '../telegram';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// В браузере при npm run dev подписи Telegram нет: сервер разработки пускает по X-Dev-User.
// ?as=123 — посмотреть приложение глазами другого пользователя.
const devUser = () => new URLSearchParams(location.search).get('as') || String(getUserId() ?? 5807402098);

export const canCallServer = inTelegram || import.meta.env.DEV;

export async function api<T>(path: string, body?: object): Promise<T> {
  const headers: Record<string, string> = {};
  if (inTelegram) headers['X-Init-Data'] = getInitData();
  else if (import.meta.env.DEV) headers['X-Dev-User'] = devUser();
  if (body) headers['Content-Type'] = 'application/json';
  let r: Response;
  try {
    r = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Нет связи с сервером', 0);
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(data?.error || 'Сервер недоступен', r.status);
  return data as T;
}
