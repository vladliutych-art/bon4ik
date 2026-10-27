// Ссылки из бота: ?duel=ID («Принять вызов») и ?share=week («Поделиться неделей»).
import { useEffect, useRef } from 'react';
import type { Nav, Route } from './routes';

// Экран из ссылки открывается один раз и только когда приложение готово: заставка ушла и показаны вкладки
// (во время знакомства ссылка ждёт его окончания).
function useOpenOnce(param: string, toRoute: (value: string) => Route | null, ready: boolean, nav: Nav) {
  const value = useRef(new URLSearchParams(location.search).get(param));
  useEffect(() => {
    const v = value.current;
    if (!v || !ready) return;
    const r = toRoute(v);
    if (!r) return;
    value.current = null;
    nav.push(r);
  }, [ready, nav, toRoute]);
}

const duelRoute = (id: string): Route | null => (/^[a-z0-9]{10}$/.test(id) ? { name: 'duel', id } : null);
const shareRoute = (v: string): Route | null => (v === 'week' ? { name: 'weekshare' } : null);

export function useDeepLinks(splash: boolean, route: Route | undefined, nav: Nav) {
  const ready = !splash && route?.name === 'tabs';
  useOpenOnce('duel', duelRoute, ready, nav);
  useOpenOnce('share', shareRoute, ready, nav);
}
