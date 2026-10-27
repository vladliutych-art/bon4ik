// Тонкая обёртка над Telegram Mini App SDK (telegram-web-app.js).
// Вне Telegram (обычный браузер) всё работает через запасные варианты.

type TgUser = { id: number; first_name: string; last_name?: string; username?: string };

interface TgWebApp {
  platform: string;
  version: string;
  initData: string;
  initDataUnsafe: { user?: TgUser };
  ready(): void;
  expand(): void;
  isVersionAtLeast(v: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  openLink(url: string): void;
  openTelegramLink?(url: string): void;
  shareToStory?(mediaUrl: string, params?: { text?: string; widget_link?: { url: string; name?: string } }): void;
  shareMessage?(id: string, cb?: (sent: boolean) => void): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: { selectionChanged(): void; notificationOccurred(type: 'success' | 'warning' | 'error'): void };
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
  requestWriteAccess?(cb: (granted: boolean) => void): void;
  CloudStorage: {
    getItem(key: string, cb: (err: unknown, value?: string) => void): void;
    setItem(key: string, value: string, cb?: (err: unknown, ok?: boolean) => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const tg = window.Telegram?.WebApp;

// Скрипт Telegram создаёт WebApp и в обычном браузере, но с platform = 'unknown'.
export const inTelegram = !!tg && tg.platform !== 'unknown';

export function initTelegram() {
  if (!inTelegram || !tg) return;
  tg.ready();
  tg.expand();
  if (tg.isVersionAtLeast('6.1')) {
    tg.setHeaderColor('#0C0E12');
    tg.setBackgroundColor('#0C0E12');
  }
}

export function getUserName(): string | null {
  const u = inTelegram ? tg?.initDataUnsafe.user : undefined;
  if (!u) return null;
  return [u.first_name, u.last_name].filter(Boolean).join(' ');
}

export function getUserId(): number | null {
  return (inTelegram && tg?.initDataUnsafe.user?.id) || null;
}

// Подписанные данные запуска: по ним сервер узнаёт пользователя.
export function getInitData(): string {
  return (inTelegram && tg?.initData) || '';
}

// Разрешение боту писать пользователю (для напоминаний и утреннего календаря).
export function requestWriteAccess(): Promise<boolean> {
  if (!inTelegram || !tg?.requestWriteAccess || !tg.isVersionAtLeast('6.9')) return Promise.resolve(false);
  return new Promise((resolve) => tg.requestWriteAccess!(resolve));
}

export function getPlatform() {
  return inTelegram && tg ? `Telegram ${tg.platform} · Bot API ${tg.version}` : 'Браузер';
}

export function openExternal(url: string) {
  if (inTelegram && tg) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

// Ссылка t.me открывается внутри Telegram (бот или мини-приложение), а не во внешнем браузере.
export function openTelegram(url: string) {
  if (inTelegram && tg?.openTelegramLink) tg.openTelegramLink(url);
  else openExternal(url);
}

// Истории — с Bot API 7.8, готовые сообщения — с 8.0. На старых клиентах кнопок просто не будет.
export const canShareStory = () => inTelegram && !!tg?.shareToStory && tg.isVersionAtLeast('7.8');
export const canShareMessage = () => inTelegram && !!tg?.shareMessage && tg.isVersionAtLeast('8.0');

export function shareStory(mediaUrl: string, text: string, link: string) {
  tg?.shareToStory?.(mediaUrl, { text: text.slice(0, 200), widget_link: { url: link, name: 'BON4IK' } });
}

export function sharePrepared(id: string): Promise<boolean> {
  return new Promise((resolve) => (tg?.shareMessage ? tg.shareMessage(id, (sent) => resolve(sent)) : resolve(false)));
}

export function haptic() {
  if (inTelegram) tg?.HapticFeedback?.selectionChanged();
}

export function hapticNotify(type: 'success' | 'warning' | 'error') {
  if (inTelegram) tg?.HapticFeedback?.notificationOccurred(type);
}

// Подтверждение: нативный диалог Telegram или обычный confirm в браузере.
export function confirmDialog(message: string): Promise<boolean> {
  if (inTelegram && tg?.showConfirm && tg.isVersionAtLeast('6.2')) {
    return new Promise((resolve) => tg.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

export function setBackButton(handler: (() => void) | null): () => void {
  if (!inTelegram || !tg || !tg.isVersionAtLeast('6.1')) return () => {};
  if (!handler) {
    tg.BackButton.hide();
    return () => {};
  }
  tg.BackButton.onClick(handler);
  tg.BackButton.show();
  return () => tg.BackButton.offClick(handler);
}

const cloud = inTelegram && tg && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;

// Если чтение облака не удалось даже после повторов, больше ничего не записываем в этом запуске:
// иначе пустое состояние перезапишет настоящий прогресс пользователя.
let storageBroken = false;

// Облачное хранилище Telegram (привязано к аккаунту) или localStorage в браузере.
export function storageGet(key: string): Promise<string | null> {
  if (cloud) {
    const once = () => new Promise<{ err: boolean; value: string | null }>((resolve) => cloud.getItem(key, (err, value) => resolve({ err: !!err, value: value || null })));
    return (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await once();
        if (!r.err) return r.value;
        await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
      }
      storageBroken = true;
      return null;
    })();
  }
  try {
    return Promise.resolve(localStorage.getItem(key));
  } catch {
    return Promise.resolve(null);
  }
}

// Лимит CloudStorage — 4096 символов на значение.
export const STORAGE_MAX = 3900;

// Сколько первых элементов массива помещается в одно значение хранилища.
export function fitCount<T>(items: T[], replacer?: (k: string, v: unknown) => unknown, max = STORAGE_MAX) {
  let n = items.length;
  while (n > 0 && JSON.stringify(items.slice(0, n), replacer as never).length > max) n--;
  return n;
}

export function storageSet(key: string, value: string) {
  if (storageBroken) return;
  if (cloud) {
    cloud.setItem(key, value);
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // приватный режим или запрет хранилища — просто не запоминаем
  }
}
