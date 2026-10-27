// Экраны приложения и навигация между ними. App.tsx реэкспортирует эти типы — снаружи их берут оттуда.
import type { Market } from '../bybit/hooks';
import type { OrderIntent } from '../screens/Order';

export type Route =
  | { name: 'onboarding' }
  | { name: 'tabs' }
  | { name: 'asset'; market: Market; symbol: string }
  | { name: 'order'; market: Market; symbol: string; intent: OrderIntent }
  | { name: 'refguide' }
  | { name: 'lesson'; lessonId: string }
  | { name: 'exam'; moduleId: string; extern: boolean }
  | { name: 'calculator' }
  | { name: 'whatnext' }
  | { name: 'crashes' }
  | { name: 'readmoney' }
  | { name: 'crash'; id: string }
  | { name: 'findlevel' }
  | { name: 'journal' }
  | { name: 'uid' }
  | { name: 'mistakes' }
  | { name: 'replay' }
  | { name: 'rating' }
  | { name: 'real' }
  | { name: 'mymistakes'; sourceId: string }
  | { name: 'glossary' }
  | { name: 'duels' }
  | { name: 'games' }
  | { name: 'weekshare' }
  | { name: 'tournament' }
  | { name: 'duel'; id: string }
  | { name: 'admin' };

export interface Nav {
  push(r: Route): void;
  back(): void;
  reset(r: Route): void;
}
