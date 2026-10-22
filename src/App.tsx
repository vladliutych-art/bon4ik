import { useCallback, useEffect, useState } from 'react';
import type { Market } from './bybit/hooks';
import { AcademyAsk } from './components/AcademyAsk';
import type { PracticeGo } from './learn/types';
import { Calculator } from './screens/Calculator';
import { CrashScreen, Crashes } from './screens/Crashes';
import { FindLevel } from './screens/FindLevel';
import { WhatNext } from './screens/WhatNext';
import { ExamScreen } from './screens/ExamScreen';
import { Journal } from './screens/Journal';
import { Learn } from './screens/Learn';
import { LessonScreen } from './screens/LessonScreen';
import { BottomNav, type Tab } from './components/BottomNav';
import { Asset } from './screens/Asset';
import { Markets } from './screens/Markets';
import { Onboarding } from './screens/Onboarding';
import { Order, type OrderIntent } from './screens/Order';
import { Placeholder } from './screens/Placeholder';
import { Profile } from './screens/Profile';
import { RefGuide } from './screens/RefGuide';
import { Splash } from './screens/Splash';
import { setBackButton, storageGet, storageSet } from './telegram';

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
  | { name: 'crash'; id: string }
  | { name: 'findlevel' }
  | { name: 'journal' };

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
  const [marketPreset, setMarketPreset] = useState<Market>('spot');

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

  // Кнопка «Выполнить задание» в уроке.
  const practiceGo = useCallback((go: PracticeGo) => {
    if (go.to === 'markets') {
      setMarketPreset(go.market ?? 'spot');
      setTab('markets');
      setStack([{ name: 'tabs' }]);
    } else if (go.to === 'asset') setStack((s) => [...(s || []), { name: 'asset', market: go.market, symbol: go.symbol }]);
    else setStack((s) => [...(s || []), { name: go.to }]);
  }, []);
  const openLearnTab = useCallback(() => {
    setTab('learn');
    setStack([{ name: 'tabs' }]);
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
          onTrade={(intent) => nav.push({ name: 'order', market: route.market, symbol: route.symbol, intent })}
        />
      )}
      {route.name === 'lesson' && (
        <LessonScreen
          key={route.lessonId}
          lessonId={route.lessonId}
          onBack={nav.back}
          onGo={practiceGo}
          onOpenLesson={(id) => setStack((s) => [...(s || []).slice(0, -1), { name: 'lesson', lessonId: id }])}
          onExam={(moduleId) => setStack((s) => [...(s || []).slice(0, -1), { name: 'exam', moduleId, extern: false }])}
        />
      )}
      {route.name === 'exam' && <ExamScreen key={route.moduleId} moduleId={route.moduleId} extern={route.extern} onBack={nav.back} />}
      {route.name === 'calculator' && <Calculator onBack={nav.back} />}
      {route.name === 'crashes' && <Crashes onBack={nav.back} onOpen={(id) => nav.push({ name: 'crash', id })} />}
      {route.name === 'crash' && <CrashScreen key={route.id} id={route.id} onBack={nav.back} />}
      {route.name === 'whatnext' && <WhatNext onBack={nav.back} />}
      {route.name === 'findlevel' && <FindLevel onBack={nav.back} />}
      {route.name === 'journal' && <Journal onBack={nav.back} />}
      {route.name === 'order' && (
        <Order
          market={route.market}
          symbol={route.symbol}
          intent={route.intent}
          onBack={nav.back}
          onDone={nav.back}
          onExtern={() => nav.push({ name: 'exam', moduleId: 'm3', extern: true })}
          onOpenLearn={openLearnTab}
        />
      )}
      {route.name === 'tabs' && (
        <>
          {tab === 'markets' && (
            <Markets
              key={marketPreset}
              initialMarket={marketPreset}
              favorites={favorites}
              onOpen={(market, symbol) => nav.push({ name: 'asset', market, symbol })}
              onExtern={() => nav.push({ name: 'exam', moduleId: 'm3', extern: true })}
              onOpenLearn={openLearnTab}
            />
          )}
          {tab === 'news' && (
            <Placeholder title="Новости" text="Лента важных новостей и календарь событий (ФРС, инфляция, отчёты компаний) появятся в одном из следующих обновлений." />
          )}
          {tab === 'learn' && (
            <Learn
              onLesson={(lessonId) => nav.push({ name: 'lesson', lessonId })}
              onExam={(moduleId, extern) => nav.push({ name: 'exam', moduleId, extern })}
              onCalculator={() => nav.push({ name: 'calculator' })}
              onWhatNext={() => nav.push({ name: 'whatnext' })}
              onFindLevel={() => nav.push({ name: 'findlevel' })}
              onCrashes={() => nav.push({ name: 'crashes' })}
              onRefGuide={() => nav.push({ name: 'refguide' })}
              onJournal={() => nav.push({ name: 'journal' })}
            />
          )}
          {tab === 'profile' && (
            <Profile
              onOpenGuide={() => nav.push({ name: 'refguide' })}
              owner={{
                showSplash: () => setSplash(true),
                showOnboarding: () => {
                  storageSet('onboarded', '0');
                  nav.reset({ name: 'onboarding' });
                },
                resetFavorites: () => {
                  setFavorites(new Set());
                  storageSet('favorites', '[]');
                },
              }}
            />
          )}
          <BottomNav tab={tab} onChange={setTab} />
          <AcademyAsk />
        </>
      )}
    </div>
  );
}
