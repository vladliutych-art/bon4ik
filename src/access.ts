// Режим владельца и партнёрский доступ.
// Это удобство интерфейса, не защита: всё, что меняет данные пользователей (подтверждение UID,
// рассылки), проверяется на сервере по подписи Telegram.
import { useSyncExternalStore } from 'react';
import { getUserId } from './telegram';

const OWNER_IDS = [5807402098];

// В режиме разработки (npm run dev) владелец — всегда, чтобы проверять закрытые экраны в браузере;
// адрес с ?guest показывает приложение глазами обычного пользователя.
const devOwner = import.meta.env.DEV && !location.search.includes('guest');
export const isOwner = devOwner || OWNER_IDS.includes(getUserId() ?? -1);

// Партнёр — пользователь с подтверждённым UID (регистрация на Bybit по ссылке BON4IK).
let partner = false;
const subs = new Set<() => void>();

export function setPartner(on: boolean) {
  if (partner === on) return;
  partner = on;
  subs.forEach((f) => f());
}

// Открыто ли всё закрытое: бонусные главы, бонусы и т. п.
export const hasFullAccess = () => isOwner || partner;

export function useFullAccess() {
  return useSyncExternalStore((f) => {
    subs.add(f);
    return () => subs.delete(f);
  }, hasFullAccess);
}
