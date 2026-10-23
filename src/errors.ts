// Сбор ошибок приложения: отправляем владельцу, чтобы узнавать о поломках раньше пользователей.
import { api, canCallServer } from './account/api';
import { getPlatform } from './telegram';

let screen = 'start';
export const setErrorScreen = (name: string) => {
  screen = name;
};

const WINDOW_MS = 10 * 60e3;
const MAX_PER_WINDOW = 5;
const sentAt: number[] = [];
const seen = new Set<string>();

export function reportError(err: unknown) {
  // В разработке ошибки от горячей перезагрузки не шлём (проверить можно с ?report в адресе).
  if (!canCallServer || (import.meta.env.DEV && !location.search.includes('report'))) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const msg = (e.message || 'Неизвестная ошибка').slice(0, 300);
  if (seen.has(msg)) return; // одна и та же ошибка — один раз за запуск
  const now = Date.now();
  while (sentAt.length && now - sentAt[0] > WINDOW_MS) sentAt.shift();
  if (sentAt.length >= MAX_PER_WINDOW) return;
  seen.add(msg);
  sentAt.push(now);
  api('me', { action: 'error', msg, stack: e.stack?.slice(0, 1500), screen, version: __APP_VERSION__, platform: getPlatform() }).catch(() => {});
}

export function watchErrors() {
  window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason));
}
