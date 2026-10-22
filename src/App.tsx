import { useCallback, useEffect, useState } from 'react';
import type { Market } from './bybit/hooks';
import { BottomNav, type Tab } from './components/BottomNav';
import { Asset } from './screens/Asset';
import { Markets } from './screens/Markets';
import { Onboarding } from './screens/Onboarding';
import { Placeholder } from './screens/Placeholder';
import { Profile } from './screens/Profile';
import { RefGuide } from './screens/RefGuide';
import { Splash } from './screens/Splash';
import { setBackButton, storageGet, storageSet } from './telegram';

export type Route =
  | { name: 'onboarding' }
  | { name: 'tabs' }
  | { name: 'asset'; market: Market; symbol: string }
  | { name: 'refguide' };

export interface Nav {
  push(r: Route): void;
  back(): void;
  reset(r: Route): void;
}

export function App() {
  const [stack, setStack] = useState<Route[] | null>(null);
  const [tab, setTab] = useState<Tab>('markets');
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    storageGet('onboarded').then((v) => setStack([{ name: v === '1' ? 'tabs' : 'onboarding' }]));
    storageGet('favorites').then((v) => {
      try {
        if (v) setFavorites(new Set(JSON.parse(v)));
      } catch {
        // повреждённое значение — начинаем с пустого избранного
      }
    });
  }, []);

  const nav: Nav = {
    push: useCallback((r: Route) => setStack((s) => [...(s || []), r]), []),
    back: useCallback(() => setStack((s) => (s && s.length > 1 ? s.slice(0, -1) : s)), []),
    reset: useCallback((r: Route) => setStack([r]), []),
  };

  const toggleFavorite = useCallback((key: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      storageSet('favorites', JSON.stringify([...next]));
      return next;
    });
  }, []);

  const finishOnboarding = useCallback((then: Route | null, openTab?: Tab) => {
    storageSet('onboarded', '1');
    if (openTab) setTab(openTab);
    setStack(then ? [{ name: 'tabs' }, then] : [{ name: 'tabs' }]);
  }, []);

  const route = stack?.[stack.length - 1];
  const canGoBack = !!stack && stack.length > 1;
  useEffect(() => setBackButton(canGoBack ? nav.back : null), [canGoBack, nav.back]);

  if (splash || !route) return <Splash onDone={() => setSplash(false)} />;

  return (
    <div className={route.name === 'onboarding' ? 'app app--wide' : 'app'}>
      {route.name === 'onboarding' && <Onboarding onDone={finishOnboarding} />}
      {route.name === 'refguide' && <RefGuide onBack={nav.back} />}
      {route.name === 'asset' && (
        <Asset
          market={route.market}
          symbol={route.symbol}
          onBack={nav.back}
          favorite={favorites.has(`${route.market}:${route.symbol}`)}
          onToggleFavorite={() => toggleFavorite(`${route.market}:${route.symbol}`)}
        />
      )}
      {route.name === 'tabs' && (
        <>
          {tab === 'markets' && (
            <Markets favorites={favorites} onOpen={(market, symbol) => nav.push({ name: 'asset', market, symbol })} />
          )}
          {tab === 'news' && (
            <Placeholder title="Новости" text="Лента важных новостей и календарь событий (ФРС, инфляция, отчёты компаний) появятся в одном из следующих обновлений." />
          )}
          {tab === 'learn' && (
            <Placeholder title="Обучение" text="Пошаговые уроки по споту, фьючерсам и анализу с заданиями на демо-счёте — следующий большой этап." />
          )}
          {tab === 'profile' && <Profile onOpenGuide={() => nav.push({ name: 'refguide' })} />}
          <BottomNav tab={tab} onChange={setTab} />
        </>
      )}
    </div>
  );
}
