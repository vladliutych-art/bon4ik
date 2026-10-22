// Режим владельца: полный доступ ко всему без рефки, UID и прохождения уроков по порядку.
// Это удобство интерфейса, не защита: всё, что меняет данные пользователей (подтверждение UID,
// рассылки), будет проверяться на сервере по подписи Telegram (этап 4).
import { getUserId } from './telegram';

const OWNER_IDS = [5807402098];

// В режиме разработки (npm run dev) владелец — всегда, чтобы проверять закрытые экраны в браузере;
// адрес с ?guest показывает приложение глазами обычного пользователя.
const devOwner = import.meta.env.DEV && !location.search.includes('guest');
export const isOwner = devOwner || OWNER_IDS.includes(getUserId() ?? -1);

// Открыто ли всё платное/закрытое: бонусы, продвинутые уроки и т. п.
export const hasFullAccess = () => isOwner;
