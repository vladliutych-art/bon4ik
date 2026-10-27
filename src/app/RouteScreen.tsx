// Экран поверх вкладок: какой компонент показать для маршрута и куда ведут его кнопки.
import { lazy, type ComponentType } from 'react';
import type { PracticeGo } from '../learn/types';
import type { Nav, Route } from './routes';

// Экраны, которые не нужны на старте, грузятся отдельными частями при первом открытии.
const named = <T, K extends keyof T>(load: () => Promise<T>, name: K) => lazy(() => load().then((m) => ({ default: m[name] as Extract<T[K], ComponentType<any>> }))); // eslint-disable-line @typescript-eslint/no-explicit-any
const Calculator = named(() => import('../screens/Calculator'), 'Calculator');
const FindLevel = named(() => import('../screens/FindLevel'), 'FindLevel');
const WhatNext = named(() => import('../screens/WhatNext'), 'WhatNext');
const ExamScreen = named(() => import('../screens/ExamScreen'), 'ExamScreen');
const Journal = named(() => import('../screens/Journal'), 'Journal');
const ReadMoney = named(() => import('../screens/ReadMoney'), 'ReadMoney');
const LessonScreen = named(() => import('../screens/LessonScreen'), 'LessonScreen');
const Asset = named(() => import('../screens/Asset'), 'Asset');
const RefGuide = named(() => import('../screens/RefGuide'), 'RefGuide');
const Admin = named(() => import('../screens/Admin'), 'Admin');
const UidScreen = named(() => import('../screens/UidScreen'), 'UidScreen');
const Mistakes = named(() => import('../screens/Mistakes'), 'Mistakes');
const Crashes = named(() => import('../screens/Crashes'), 'Crashes');
const CrashScreen = named(() => import('../screens/Crashes'), 'CrashScreen');
const Duels = named(() => import('../screens/Duel'), 'Duels');
const Tournament = named(() => import('../screens/Tournament'), 'Tournament');
const WeekShare = named(() => import('../screens/WeekShare'), 'WeekShare');
const Games = named(() => import('../screens/Games'), 'Games');
const DuelScreen = named(() => import('../screens/Duel'), 'Duel');
const Glossary = named(() => import('../screens/Glossary'), 'Glossary');
const MyMistakes = named(() => import('../screens/MyMistakes'), 'MyMistakes');
const RealAccount = named(() => import('../screens/RealAccount'), 'RealAccount');
const Rating = named(() => import('../screens/Rating'), 'Rating');
const Replay = named(() => import('../screens/Replay'), 'Replay');
const Order = named(() => import('../screens/Order'), 'Order');

interface Props {
  route: Route;
  nav: Nav;
  replaceTop(r: Route): void;
  favorites: Set<string>;
  toggleFavorite(key: string): void;
  practiceGo(go: PracticeGo): void;
  openLearnTab(): void;
}

// Знакомство и вкладки рисует App; здесь — все остальные маршруты.
export function RouteScreen({ route, nav, replaceTop, favorites, toggleFavorite, practiceGo, openLearnTab }: Props) {
  const back = nav.back;
  const openCoin = (market: Extract<Route, { name: 'asset' }>['market'], symbol: string) => nav.push({ name: 'asset', market, symbol });
  const openExtern = () => nav.push({ name: 'exam', moduleId: 'm3', extern: true });
  switch (route.name) {
    case 'refguide':
      return <RefGuide onBack={back} onUid={() => nav.push({ name: 'uid' })} />;
    case 'uid':
      return <UidScreen onBack={back} onGuide={() => nav.push({ name: 'refguide' })} />;
    case 'admin':
      return <Admin onBack={back} />;
    case 'mistakes':
      return <Mistakes onBack={back} />;
    case 'replay':
      return <Replay onBack={back} />;
    case 'rating':
      return <Rating onBack={back} />;
    case 'real':
      return <RealAccount onBack={back} />;
    case 'tournament':
      return <Tournament onBack={back} />;
    case 'weekshare':
      return <WeekShare onBack={back} />;
    case 'games':
      return <Games onBack={back} />;
    case 'duels':
      return <Duels onBack={back} onOpen={(id) => nav.push({ name: 'duel', id })} />;
    case 'duel':
      return <DuelScreen key={route.id} id={route.id} onBack={back} />;
    case 'glossary':
      return <Glossary onBack={back} onLesson={(lessonId) => nav.push({ name: 'lesson', lessonId })} />;
    case 'mymistakes':
      return <MyMistakes sourceId={route.sourceId} onBack={back} />;
    case 'asset': {
      const key = `${route.market}:${route.symbol}`;
      return (
        <Asset
          onCoin={openCoin}
          market={route.market}
          symbol={route.symbol}
          onBack={back}
          favorite={favorites.has(key)}
          onToggleFavorite={() => toggleFavorite(key)}
          onTrade={(intent) => nav.push({ name: 'order', market: route.market, symbol: route.symbol, intent })}
        />
      );
    }
    case 'lesson':
      return (
        <LessonScreen
          key={route.lessonId}
          lessonId={route.lessonId}
          onBack={back}
          onGo={practiceGo}
          onOpenLesson={(id) => replaceTop({ name: 'lesson', lessonId: id })}
          onExam={(moduleId) => replaceTop({ name: 'exam', moduleId, extern: false })}
        />
      );
    case 'exam':
      return <ExamScreen key={route.moduleId} moduleId={route.moduleId} extern={route.extern} onBack={back} />;
    case 'calculator':
      return <Calculator onBack={back} />;
    case 'crashes':
      return <Crashes onBack={back} onOpen={(id) => nav.push({ name: 'crash', id })} />;
    case 'crash':
      return <CrashScreen key={route.id} id={route.id} onBack={back} />;
    case 'whatnext':
      return <WhatNext onBack={back} />;
    case 'readmoney':
      return <ReadMoney onBack={back} />;
    case 'findlevel':
      return <FindLevel onBack={back} />;
    case 'journal':
      return <Journal onBack={back} />;
    case 'order':
      return (
        <Order market={route.market} symbol={route.symbol} intent={route.intent} onBack={back} onDone={back} onExtern={openExtern} onOpenLearn={openLearnTab} />
      );
    case 'onboarding':
    case 'tabs':
      return null;
  }
}
