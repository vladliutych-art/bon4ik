// Действия пользователя, по которым проверяются практические задания уроков.

import type { Market } from '../bybit/hooks';

export interface TradeInfo {
  m: Market;
  sym: string;
  side: 'buy' | 'sell' | 'long' | 'short';
  type: 'market' | 'limit';
  usd: number; // сумма сделки (спот) или маржа (фьючерсы), USDT
  pct: number; // доля от стоимости счёта, %
  lev?: number;
  sl?: boolean;
  tp?: boolean;
  risk?: number; // риск до стопа, % счёта
  rr?: number; // прибыль до тейка / риск до стопа
  below?: boolean; // лимитка на покупку ниже рынка
}

export type LearnEvent =
  | { k: 'open-asset'; m: Market }
  | { k: 'tf' }
  | { k: 'book' }
  | { k: 'fav' }
  | { k: 'calc' }
  | { k: 'note' }
  | { k: 'lvl' } // точный ответ в «Найди уровень»
  | { k: 'next' } // сделка в «Что было дальше?»
  | { k: 'money' } // решение в «Прочитай деньги»
  | { k: 'ui'; id: string } // действия в интерфейсе для знакомства (например, выбор доли)
  | { k: 'crash'; id: string } // разбор обвала изучен до конца
  | { k: 'ind'; id: string } // включён индикатор или автоуровни на графике
  | { k: 'hint'; id: string } // открыта подсказка «?» к инструменту
  | { k: 'scan' } // открыт сканер рынка
  | { k: 'review'; n: number } // пройдена тренировка ошибок (n вопросов)
  | { k: 'replay'; ret?: number } // завершён реплей рынка (ret — результат, %)
  | { k: 'trade'; d: TradeInfo };

export type StampedEvent = LearnEvent & { at: number };

type Listener = (e: StampedEvent) => void;
const listeners = new Set<Listener>();

export function track(e: LearnEvent) {
  const stamped = { ...e, at: Date.now() } as StampedEvent;
  listeners.forEach((l) => l(stamped));
}

export function onTrack(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
