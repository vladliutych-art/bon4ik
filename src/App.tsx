// Корень приложения: заставка, стек экранов, вкладки и всплывающие окна. Логика разнесена по src/app/.
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Overlays } from './app/Overlays';
import { RouteScreen } from './app/RouteScreen';
import type { Route } from './app/routes';
import { TabsScreen } from './app/TabsScreen';
import { useDeepLinks } from './app/useDeepLinks';
import { useFavorites } from './app/useFavorites';
import { useNavStack } from './app/useNavStack';
import { useTour } from './app/useTour';
import type { Market } from './bybit/hooks';
import type { Tab } from './components/BottomNav';
import { setErrorScreen } from './errors';
import type { PracticeGo } from './learn/types';
import { Onboarding } from './screens/Onboarding';
import { Splash } from './screens/Splash';
import { storageSet } from './telegram';

export type { Nav, Route } from './app/routes';

export function App() {
  const [splash, setSplash] = useState(true);
  const [tab, setTab] = useState<Tab>('markets');
  // С каким рынком откроется вкладка «Рынки» (её задаёт «Выполнить задание» в уроке).
  const [marketPreset, setMarketPreset] = useState<Market>('spot');
  const { route, nav, replaceTop, toTabs } = useNavStack();
  const { favorites, toggleFavorite, resetFavorites } = useFavorites();

  const openLearnTab = useCallback(() => {
    setTab('learn');
    toTabs();
  }, [toTabs]);
  const goToMarkets = useCallback(
    (market: Market = 'spot') => {
      setMarketPreset(market);
      setTab('markets');
      toTabs();
    },
    [toTabs],
  );
  const tour = useTour({ route, goToMarkets, openLearnTab });

  const finishOnboarding = useCallback(
    (then: Route | null, openTab?: Tab) => {
      storageSet('onboarded', '1');
      if (openTab) setTab(openTab);
      toTabs(then ?? undefined);
    },
    [toTabs],
  );

  // Кнопка «Выполнить задание» в уроке.
  const practiceGo = useCallback(
    (go: PracticeGo) => {
      if (go.to === 'markets') goToMarkets(go.market ?? 'spot');
      else if (go.to === 'asset') nav.push({ name: 'asset', market: go.market, symbol: go.symbol });
      else nav.push({ name: go.to });
    },
    [goToMarkets, nav.push], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // В отчёт об ошибке попадает, на каком экране она случилась.
  useEffect(() => setErrorScreen(route ? (route.name === 'tabs' ? tab : route.name) : 'start'), [route, tab]);
  useDeepLinks(splash, route, nav);

  if (splash || !route) return <Splash onDone={() => setSplash(false)} />;

  return (
    <div className={route.name === 'onboarding' ? 'app app--wide' : 'app'}>
      <Suspense fallback={<div className="screen"><div className="state">Загружаем…</div></div>}>
        {route.name === 'onboarding' && <Onboarding onDone={finishOnboarding} />}
        <Overlays route={route} nav={nav} tour={tour} />
        <RouteScreen
          route={route}
          nav={nav}
          replaceTop={replaceTop}
          favorites={favorites}
          toggleFavorite={toggleFavorite}
          practiceGo={practiceGo}
          openLearnTab={openLearnTab}
        />
        {route.name === 'tabs' && (
          <TabsScreen
            tab={tab}
            setTab={setTab}
            nav={nav}
            marketPreset={marketPreset}
            favorites={favorites}
            resetFavorites={resetFavorites}
            tourDone={tour.tourDone}
            startTour={tour.startTour}
            practiceGo={practiceGo}
            openLearnTab={openLearnTab}
            showSplash={() => setSplash(true)}
          />
        )}
      </Suspense>
    </div>
  );
}
