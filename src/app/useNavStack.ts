// Стек экранов: верхний показан, «назад» снимает его. Вкладки — один экран 'tabs' в основании стека.
import { useCallback, useEffect, useState } from 'react';
import { setBackButton, storageGet } from '../telegram';
import type { Nav, Route } from './routes';

export function useNavStack() {
  // null — ещё не прочитали из хранилища, проходил ли человек знакомство.
  const [stack, setStack] = useState<Route[] | null>(null);
  useEffect(() => {
    storageGet('onboarded').then((v) => setStack([{ name: v === '1' ? 'tabs' : 'onboarding' }]));
  }, []);

  const nav: Nav = {
    push: useCallback((r: Route) => setStack((s) => [...(s || []), r]), []),
    back: useCallback(() => setStack((s) => (s && s.length > 1 ? s.slice(0, -1) : s)), []),
    reset: useCallback((r: Route) => setStack([r]), []),
  };
  // Урок → следующий урок или экзамен: заменяем верхний экран, чтобы «назад» вёл из урока, а не по цепочке уроков.
  const replaceTop = useCallback((r: Route) => setStack((s) => [...(s || []).slice(0, -1), r]), []);
  // Вкладки поверх всего: «Выполнить задание», конец знакомства, переход на обучение.
  const toTabs = useCallback((then?: Route) => setStack(then ? [{ name: 'tabs' }, then] : [{ name: 'tabs' }]), []);

  const route = stack?.[stack.length - 1];
  // Системная кнопка «назад» Telegram видна, только когда есть куда вернуться.
  const canGoBack = !!stack && stack.length > 1;
  useEffect(() => setBackButton(canGoBack ? nav.back : null), [canGoBack, nav.back]);

  return { route, nav, replaceTop, toTabs };
}
