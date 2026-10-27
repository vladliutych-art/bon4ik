// Четыре вкладки внизу: Рынки, Новости, Обучение, Профиль — и куда ведут их кнопки.
import type { Market } from '../bybit/hooks';
import { AcademyAsk } from '../components/AcademyAsk';
import { BottomNav, type Tab } from '../components/BottomNav';
import { useLearn } from '../learn/LearnProvider';
import type { PracticeGo } from '../learn/types';
import { Learn } from '../screens/Learn';
import { Markets } from '../screens/Markets';
import { News } from '../screens/News';
import { Profile } from '../screens/Profile';
import { storageSet } from '../telegram';
import type { Nav } from './routes';

interface Props {
  tab: Tab;
  setTab(t: Tab): void;
  nav: Nav;
  marketPreset: Market;
  favorites: Set<string>;
  resetFavorites(): void;
  tourDone: boolean;
  startTour(): void;
  practiceGo(go: PracticeGo): void;
  openLearnTab(): void;
  showSplash(): void;
}

export function TabsScreen(p: Props) {
  const { tab, nav } = p;
  const { lessonOpen } = useLearn();
  const go = (r: Parameters<Nav['push']>[0]) => () => nav.push(r);
  const openCoin = (market: Market, symbol: string) => nav.push({ name: 'asset', market, symbol });
  return (
    <>
      {tab === 'markets' && (
        <Markets
          // Смена рынка из «Выполнить задание» пересоздаёт список, чтобы он открылся на нужном рынке.
          key={p.marketPreset}
          initialMarket={p.marketPreset}
          favorites={p.favorites}
          onOpen={openCoin}
          onExtern={go({ name: 'exam', moduleId: 'm3', extern: true })}
          onOpenLearn={p.openLearnTab}
          onUnlock={go({ name: 'uid' })}
        />
      )}
      {tab === 'news' && (
        // Урок по новости ещё закрыт — ведём на «Путь трейдера», где видно, что до него пройти.
        <News onCoin={openCoin} onLesson={(lessonId) => (lessonOpen(lessonId) ? nav.push({ name: 'lesson', lessonId }) : p.setTab('learn'))} />
      )}
      {tab === 'learn' && (
        <Learn
          tourDone={p.tourDone}
          onTour={p.startTour}
          onReadMoney={go({ name: 'readmoney' })}
          onLesson={(lessonId) => nav.push({ name: 'lesson', lessonId })}
          onExam={(moduleId, extern) => nav.push({ name: 'exam', moduleId, extern })}
          onCalculator={go({ name: 'calculator' })}
          onWhatNext={go({ name: 'whatnext' })}
          onFindLevel={go({ name: 'findlevel' })}
          onCrashes={go({ name: 'crashes' })}
          onRefGuide={go({ name: 'refguide' })}
          onJournal={go({ name: 'journal' })}
          onMistakes={go({ name: 'mistakes' })}
          onGo={p.practiceGo}
          onReplay={go({ name: 'replay' })}
          onRating={go({ name: 'rating' })}
          onMyMistakes={(sourceId) => nav.push({ name: 'mymistakes', sourceId })}
          onGlossary={go({ name: 'glossary' })}
          onDuels={go({ name: 'duels' })}
          onTournament={go({ name: 'tournament' })}
        />
      )}
      {tab === 'profile' && (
        <Profile
          onOpenGuide={go({ name: 'refguide' })}
          onOpenUid={go({ name: 'uid' })}
          onOpenAdmin={go({ name: 'admin' })}
          onOpenRating={go({ name: 'rating' })}
          onOpenReal={go({ name: 'real' })}
          onOpenGames={go({ name: 'games' })}
          owner={{
            showSplash: p.showSplash,
            showOnboarding: () => {
              storageSet('onboarded', '0');
              nav.reset({ name: 'onboarding' });
            },
            resetFavorites: p.resetFavorites,
          }}
        />
      )}
      <BottomNav tab={tab} onChange={p.setTab} />
      <AcademyAsk onLearn={p.startTour} />
    </>
  );
}
