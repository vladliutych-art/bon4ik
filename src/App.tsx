import { useCallback, useEffect, useRef, useState } from 'react';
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
import { News } from './screens/News';
import { ReadMoney } from './screens/ReadMoney';
import { useLearn } from './learn/LearnProvider';
import { onTrack } from './learn/track';
import { TOUR } from './tour/steps';
import { Tour } from './tour/Tour';
import { LessonScreen } from './screens/LessonScreen';
import { BottomNav, type Tab } from './components/BottomNav';
import { Asset } from './screens/Asset';
import { Markets } from './screens/Markets';
import { Onboarding } from './screens/Onboarding';
import { Order, type OrderIntent } from './screens/Order';
import { Profile } from './screens/Profile';
import { RefGuide } from './screens/RefGuide';
import { Admin } from './screens/Admin';
import { UidScreen } from './screens/UidScreen';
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
  | { name: 'readmoney' }
  | { name: 'crash'; id: string }
  | { name: 'findlevel' }
  | { name: 'journal' }
  | { name: 'uid' }
  | { name: 'admin' };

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
  const { lessonOpen } = useLearn();
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [tourDone, setTourDone] = useState(true);
  const tourRef = useRef<number | null>(null);
  tourRef.current = tourStep;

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

  // ---- Сюжет-знакомство
  useEffect(() => {
    storageGet('tour_done').then((v) => setTourDone(v === '1'));
  }, []);
  const startTour = useCallback(() => {
    setMarketPreset('spot');
    setTab('markets');
    setStack([{ name: 'tabs' }]);
    setTourStep(0);
  }, []);
  const endTour = useCallback(
    (toLearn: boolean) => {
      setTourStep(null);
      setTourDone(true);
      storageSet('tour_done', '1');
      if (toLearn) openLearnTab();
    },
    [openLearnTab],
  );
  // Переход только с того шага, который его вызвал: одно действие не должно пролистать два шага.
  const advanceFrom = useCallback(
    (i: number) => {
      if (tourRef.current !== i) return;
      tourRef.current = i + 1;
      if (i + 1 >= TOUR.length) endTour(true);
      else setTourStep(i + 1);
    },
    [endTour],
  );
  const tourNext = useCallback(() => {
    if (tourRef.current !== null) advanceFrom(tourRef.current);
  }, [advanceFrom]);
  // Шаги, которые ждут действия, проходят сами, когда пользователь его сделал.
  useEffect(
    () =>
      onTrack((e) => {
        const i = tourRef.current;
        if (i !== null && TOUR[i]?.wait?.(e)) window.setTimeout(() => advanceFrom(i), 600);
      }),
    [advanceFrom],
  );

  const route = stack?.[stack.length - 1];
  useEffect(() => {
    const i = tourRef.current;
    if (i !== null && route && TOUR[i]?.waitRoute === route.name) window.setTimeout(() => advanceFrom(i), 400);
  }, [route, advanceFrom]);
  const canGoBack = !!stack && stack.length > 1;
  useEffect(() => setBackButton(canGoBack ? nav.back : null), [canGoBack, nav.back]);

  if (splash || !route) return <Splash onDone={() => setSplash(false)} />;

  return (
    <div className={route.name === 'onboarding' ? 'app app--wide' : 'app'}>
      {route.name === 'onboarding' && <Onboarding onDone={finishOnboarding} />}
      {tourStep !== null && route.name !== 'onboarding' && (
        <Tour step={TOUR[tourStep]} index={tourStep} total={TOUR.length} onNext={tourNext} onSkip={() => endTour(false)} />
      )}
      {route.name === 'refguide' && <RefGuide onBack={nav.back} onUid={() => nav.push({ name: 'uid' })} />}
      {route.name === 'uid' && <UidScreen onBack={nav.back} onGuide={() => nav.push({ name: 'refguide' })} />}
      {route.name === 'admin' && <Admin onBack={nav.back} />}
      {route.name === 'asset' && (
        <Asset
          onCoin={(market, symbol) => nav.push({ name: 'asset', market, symbol })}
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
      {route.name === 'readmoney' && <ReadMoney onBack={nav.back} />}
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
            <News
              onCoin={(market, symbol) => nav.push({ name: 'asset', market, symbol })}
              onLesson={(lessonId) => (lessonOpen(lessonId) ? nav.push({ name: 'lesson', lessonId }) : setTab('learn'))}
            />
          )}
          {tab === 'learn' && (
            <Learn
              tourDone={tourDone}
              onTour={startTour}
              onReadMoney={() => nav.push({ name: 'readmoney' })}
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
              onOpenUid={() => nav.push({ name: 'uid' })}
              onOpenAdmin={() => nav.push({ name: 'admin' })}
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
          <AcademyAsk onLearn={startTour} />
        </>
      )}
    </div>
  );
}
