import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import type { Market } from './bybit/hooks';
import { AcademyAsk } from './components/AcademyAsk';
import type { PracticeGo } from './learn/types';
import { Learn } from './screens/Learn';
import { News } from './screens/News';
import { useLearn } from './learn/LearnProvider';
import { onTrack } from './learn/track';
import { TOOLS_TOUR, TOUR } from './tour/steps';
import { ReviewSheet } from './components/ReviewSheet';
import { BadgeWatcher } from './components/BadgeWatcher';
import { useReview } from './review/ReviewProvider';
import { Tour } from './tour/Tour';
import { BottomNav, type Tab } from './components/BottomNav';
import { Markets } from './screens/Markets';
import { Onboarding } from './screens/Onboarding';
import type { OrderIntent } from './screens/Order';
import { Profile } from './screens/Profile';
import { Splash } from './screens/Splash';
import { setBackButton, storageGet, storageSet } from './telegram';
import { setErrorScreen } from './errors';

// Экраны, которые не нужны на старте, грузятся отдельными частями при первом открытии.
const named = <T, K extends keyof T>(load: () => Promise<T>, name: K) => lazy(() => load().then((m) => ({ default: m[name] as Extract<T[K], ComponentType<any>> }))); // eslint-disable-line @typescript-eslint/no-explicit-any
const Calculator = named(() => import('./screens/Calculator'), 'Calculator');
const FindLevel = named(() => import('./screens/FindLevel'), 'FindLevel');
const WhatNext = named(() => import('./screens/WhatNext'), 'WhatNext');
const ExamScreen = named(() => import('./screens/ExamScreen'), 'ExamScreen');
const Journal = named(() => import('./screens/Journal'), 'Journal');
const ReadMoney = named(() => import('./screens/ReadMoney'), 'ReadMoney');
const LessonScreen = named(() => import('./screens/LessonScreen'), 'LessonScreen');
const Asset = named(() => import('./screens/Asset'), 'Asset');
const RefGuide = named(() => import('./screens/RefGuide'), 'RefGuide');
const Admin = named(() => import('./screens/Admin'), 'Admin');
const UidScreen = named(() => import('./screens/UidScreen'), 'UidScreen');
const Mistakes = named(() => import('./screens/Mistakes'), 'Mistakes');
const Crashes = named(() => import('./screens/Crashes'), 'Crashes');
const CrashScreen = named(() => import('./screens/Crashes'), 'CrashScreen');
const Duels = named(() => import('./screens/Duel'), 'Duels');
const Tournament = named(() => import('./screens/Tournament'), 'Tournament');
const WeekShare = named(() => import('./screens/WeekShare'), 'WeekShare');
const Games = named(() => import('./screens/Games'), 'Games');
const DuelScreen = named(() => import('./screens/Duel'), 'Duel');
const Glossary = named(() => import('./screens/Glossary'), 'Glossary');
const MyMistakes = named(() => import('./screens/MyMistakes'), 'MyMistakes');
const RealAccount = named(() => import('./screens/RealAccount'), 'RealAccount');
const Rating = named(() => import('./screens/Rating'), 'Rating');
const Replay = named(() => import('./screens/Replay'), 'Replay');
const Order = named(() => import('./screens/Order'), 'Order');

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

export function App() {
  const [stack, setStack] = useState<Route[] | null>(null);
  const [tab, setTab] = useState<Tab>('markets');
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [splash, setSplash] = useState(true);
  const [marketPreset, setMarketPreset] = useState<Market>('spot');
  const { lessonOpen } = useLearn();
  const review = useReview();
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [tourDone, setTourDone] = useState(true);
  const tourRef = useRef<number | null>(null);
  tourRef.current = tourStep;
  // Какая экскурсия идёт: знакомство с приложением или с инструментами анализа.
  const [tourKind, setTourKind] = useState<'main' | 'tools'>('main');
  const kindRef = useRef(tourKind);
  kindRef.current = tourKind;
  const [toolsTourDone, setToolsTourDone] = useState(true);
  const stepsOf = (k: 'main' | 'tools') => (k === 'tools' ? TOOLS_TOUR : TOUR);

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
    storageGet('tools_tour').then((v) => setToolsTourDone(v === '1'));
  }, []);
  const startTour = useCallback(() => {
    setMarketPreset('spot');
    setTab('markets');
    setStack([{ name: 'tabs' }]);
    setTourKind('main');
    setTourStep(0);
  }, []);
  const endTour = useCallback(
    (toLearn: boolean) => {
      setTourStep(null);
      if (kindRef.current === 'tools') {
        setToolsTourDone(true);
        storageSet('tools_tour', '1');
        return;
      }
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
      if (i + 1 >= stepsOf(kindRef.current).length) endTour(true);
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
        if (i !== null && stepsOf(kindRef.current)[i]?.wait?.(e)) window.setTimeout(() => advanceFrom(i), 600);
      }),
    [advanceFrom],
  );

  const route = stack?.[stack.length - 1];
  useEffect(() => {
    const i = tourRef.current;
    if (i !== null && route && stepsOf(kindRef.current)[i]?.waitRoute === route.name) window.setTimeout(() => advanceFrom(i), 400);
  }, [route, advanceFrom]);
  // Экскурсия по инструментам — при первом открытии монеты после знакомства с приложением.
  const onAsset = route?.name === 'asset';
  useEffect(() => {
    if (!onAsset || toolsTourDone || !tourDone || tourStep !== null) return;
    const t = window.setTimeout(() => {
      setTourKind('tools');
      setTourStep(0);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [onAsset, toolsTourDone, tourDone, tourStep]);
  // Ушли с экрана монеты посреди экскурсии по инструментам — завершаем её.
  useEffect(() => {
    if (!onAsset && tourStep !== null && kindRef.current === 'tools') endTour(false);
  }, [onAsset, tourStep, endTour]);
  useEffect(() => setErrorScreen(route ? (route.name === 'tabs' ? tab : route.name) : 'start'), [route, tab]);
  // Открыли по ссылке «Принять вызов» (?duel=…) — сразу на дуэль, когда приложение готово.
  const duelParam = useRef(new URLSearchParams(location.search).get('duel'));
  useEffect(() => {
    const id = duelParam.current;
    if (!id || splash || route?.name !== 'tabs' || !/^[a-z0-9]{10}$/.test(id)) return;
    duelParam.current = null;
    nav.push({ name: 'duel', id });
  }, [splash, route, nav]);
  // Кнопка «Поделиться неделей» в воскресном сообщении бота (?share=week).
  const shareParam = useRef(new URLSearchParams(location.search).get('share'));
  useEffect(() => {
    if (shareParam.current !== 'week' || splash || route?.name !== 'tabs') return;
    shareParam.current = null;
    nav.push({ name: 'weekshare' });
  }, [splash, route, nav]);
  const canGoBack = !!stack && stack.length > 1;
  useEffect(() => setBackButton(canGoBack ? nav.back : null), [canGoBack, nav.back]);

  if (splash || !route) return <Splash onDone={() => setSplash(false)} />;

  return (
    <div className={route.name === 'onboarding' ? 'app app--wide' : 'app'}>
      <Suspense fallback={<div className="screen"><div className="state">Загружаем…</div></div>}>
      {route.name === 'onboarding' && <Onboarding onDone={finishOnboarding} />}
      {tourStep !== null && route.name !== 'onboarding' && (
        <Tour
          step={stepsOf(tourKind)[tourStep]}
          index={tourStep}
          total={stepsOf(tourKind).length}
          onNext={tourNext}
          onSkip={() => endTour(false)}
          {...(tourKind === 'tools' ? { label: 'Инструменты', skipText: 'Пропустить' } : {})}
        />
      )}
      <BadgeWatcher paused={tourStep !== null || !!review.popup || route.name === 'onboarding'} />
      {review.popup && tourStep === null && route.name !== 'onboarding' && (
        <ReviewSheet
          item={review.popup}
          onClose={review.close}
          onJournal={
            route.name === 'journal'
              ? undefined
              : () => {
                  review.close();
                  nav.push({ name: 'journal' });
                }
          }
        />
      )}
      {route.name === 'refguide' && <RefGuide onBack={nav.back} onUid={() => nav.push({ name: 'uid' })} />}
      {route.name === 'uid' && <UidScreen onBack={nav.back} onGuide={() => nav.push({ name: 'refguide' })} />}
      {route.name === 'admin' && <Admin onBack={nav.back} />}
      {route.name === 'mistakes' && <Mistakes onBack={nav.back} />}
      {route.name === 'replay' && <Replay onBack={nav.back} />}
      {route.name === 'rating' && <Rating onBack={nav.back} />}
      {route.name === 'real' && <RealAccount onBack={nav.back} />}
      {route.name === 'tournament' && <Tournament onBack={nav.back} />}
      {route.name === 'weekshare' && <WeekShare onBack={nav.back} />}
      {route.name === 'games' && <Games onBack={nav.back} />}
      {route.name === 'duels' && <Duels onBack={nav.back} onOpen={(id) => nav.push({ name: 'duel', id })} />}
      {route.name === 'duel' && <DuelScreen key={route.id} id={route.id} onBack={nav.back} />}
      {route.name === 'glossary' && <Glossary onBack={nav.back} onLesson={(lessonId) => nav.push({ name: 'lesson', lessonId })} />}
      {route.name === 'mymistakes' && <MyMistakes sourceId={route.sourceId} onBack={nav.back} />}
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
              onUnlock={() => nav.push({ name: 'uid' })}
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
              onMistakes={() => nav.push({ name: 'mistakes' })}
              onGo={practiceGo}
              onReplay={() => nav.push({ name: 'replay' })}
              onRating={() => nav.push({ name: 'rating' })}
              onMyMistakes={(sourceId) => nav.push({ name: 'mymistakes', sourceId })}
              onGlossary={() => nav.push({ name: 'glossary' })}
              onDuels={() => nav.push({ name: 'duels' })}
              onTournament={() => nav.push({ name: 'tournament' })}
            />
          )}
          {tab === 'profile' && (
            <Profile
              onOpenGuide={() => nav.push({ name: 'refguide' })}
              onOpenUid={() => nav.push({ name: 'uid' })}
              onOpenAdmin={() => nav.push({ name: 'admin' })}
              onOpenRating={() => nav.push({ name: 'rating' })}
              onOpenReal={() => nav.push({ name: 'real' })}
              onOpenGames={() => nav.push({ name: 'games' })}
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
      </Suspense>
    </div>
  );
}
