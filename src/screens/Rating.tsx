import { useEffect, useState } from 'react';
import { api } from '../account/api';
import { useAccount } from '../account/AccountProvider';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import './learn.css';
import './profile.css';

interface Place {
  name: string;
  value: number;
  me: boolean;
  badges?: number;
}
interface Board {
  top: Place[];
  place: number | null;
  total: number;
}

const MEDALS = ['🥇', '🥈', '🥉'];

// Рейтинг недели среди пользователей BON4IK: по опыту и по доходности демо-счёта.
export function Rating({ onBack }: { onBack(): void }) {
  const { me, offline } = useAccount();
  const [tab, setTab] = useState<'xp' | 'ret'>('xp');
  const [data, setData] = useState<{ xp: Board; ret: Board } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (offline) return;
    api<{ xp: Board; ret: Board }>('me', { action: 'rating' })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [offline]);

  const board = data?.[tab];
  const fmt = (v: number) => (tab === 'xp' ? `+${v} XP` : `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), 2)}%`);

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Рейтинг недели" subtitle="С понедельника 00:00 по Минску" />
      <div className="seg" role="tablist" style={{ margin: '0 16px 8px' }}>
        <button role="tab" aria-selected={tab === 'xp'} onClick={() => setTab('xp')}>
          По опыту
        </button>
        <button role="tab" aria-selected={tab === 'ret'} onClick={() => setTab('ret')}>
          По доходности
        </button>
      </div>
      <div className="scroll" style={{ padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {offline && <div className="state">Рейтинг работает в приложении BON4IK внутри Telegram.</div>}
        {error && <div className="state">{error}</div>}
        {!offline && !data && !error && <div className="state">Загружаем…</div>}
        {me && !me.rating && <div className="note">Ты скрыт из рейтинга. Включить участие можно в Профиле.</div>}
        {board && board.top.length === 0 && <div className="state">На этой неделе пока никого. Пройди урок или открой сделку — и окажешься в таблице.</div>}
        {board?.top.map((p, i) => (
          <div key={i} className={`rt-row ${p.me ? 'is-me' : ''}`}>
            <span className="rt-place num">{MEDALS[i] ?? i + 1}</span>
            <span className="rt-name">
              {p.name}
              {p.me ? ' (ты)' : ''}
              {!!p.badges && <small className="muted"> · 🏅{p.badges}</small>}
            </span>
            <span className={`num ${tab === 'ret' ? (p.value >= 0 ? 'up' : 'down') : ''}`}>{fmt(p.value)}</span>
          </div>
        ))}
        {board && board.place && board.place > board.top.length && (
          <p className="muted" style={{ fontSize: 13 }}>
            Ты на {board.place}-м месте из {board.total}.
          </p>
        )}
        <p className="an-note" style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45, margin: '8px 0 0' }}>
          Доходность — изменение демо-счёта за неделю без учёта бонусов. В понедельник утром бот объявит победителей прошлой недели.
        </p>
      </div>
    </div>
  );
}
