import { useEffect, useRef, useState } from 'react';
import bonchik from '../assets/bonchik.webp';
import { useAccount } from '../account/AccountProvider';
import { useDemo } from '../demo/DemoProvider';
import { badgeById, earnedNow } from '../learn/achievements';
import { readiness } from '../learn/readiness';
import { equity } from '../demo/model';
import { useLearn } from '../learn/LearnProvider';
import { hapticNotify } from '../telegram';
import { ShareButton } from './ShareCard';

const SILENT_MS = 8000;

// Следит за достижениями: новые засчитывает и поздравляет. При первом запуске старые засчитываются молча.
export function BadgeWatcher({ paused }: { paused: boolean }) {
  const { state, ready, unlockBadges } = useLearn();
  const { acc, prices } = useDemo();
  const pricesRef = useRef(prices);
  pricesRef.current = prices;
  const { me, partner } = useAccount();
  const [queue, setQueue] = useState<string[]>([]);
  // Данные (уроки, счёт, сервер) догружаются по очереди: всё, что засчиталось в первые секунды, — старое, без поздравлений.
  const readyAt = useRef<number | null>(null);

  useEffect(() => {
    if (!ready || !acc) return;
    readyAt.current ??= Date.now();
    const fresh = earnedNow(
      {
        lessons: state.lessons,
        exams: state.exams,
        streak: state.streak.n,
        crashes: state.crashes.length,
        dailyCount: state.dailyCount ?? 0,
        events: state.events,
        history: acc.history,
        partner: partner || me?.uidStatus === 'approved',
        invitedLearning: me?.invite?.learning ?? 0,
        duelWins: me?.duelWins ?? 0,
        champCount: me?.champCount ?? 0,
        // Цены — на момент проверки: просадка демо-счёта меняется с каждым тиком, а пересчитывать значки на каждый тик незачем.
        ready: readiness(acc, equity(acc, pricesRef.current), !!state.exams.m3?.passed).ready,
      },
      state.badges ?? {},
    );
    if (!fresh.length) return;
    unlockBadges(fresh);
    if (Date.now() - readyAt.current > SILENT_MS) {
      hapticNotify('success');
      setQueue((q) => [...q, ...fresh]);
    }
  }, [ready, acc, state, me, partner, unlockBadges]);

  const id = queue[0];
  const b = id ? badgeById(id) : null;
  if (!b || paused) return null;
  return (
    <div className="ask-backdrop" role="dialog" aria-modal="true" aria-labelledby="badge-title" onClick={() => setQueue((q) => q.slice(1))}>
      <div className="ask-sheet badge-sheet" onClick={(e) => e.stopPropagation()}>
        <img src={bonchik} alt="" width={90} height={90} />
        <div className="badge-icon" aria-hidden="true">
          {b.icon}
        </div>
        <h2 id="badge-title">Новое достижение: {b.title}</h2>
        <p>{b.how}. Так держать!</p>
        <button className="btn btn-accent btn-block" onClick={() => setQueue((q) => q.slice(1))}>
          Ура!
        </button>
        <ShareButton card={b.id === 'ready' ? { kind: 'ready' } : { kind: 'badge', icon: b.icon, title: b.title }} label="📤 Поделиться" />
      </div>
    </div>
  );
}
