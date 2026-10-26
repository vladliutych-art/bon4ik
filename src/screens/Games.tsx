import { useEffect, useState } from 'react';
import { api } from '../account/api';
import { useAccount } from '../account/AccountProvider';
import { TopBar } from '../components/TopBar';
import { haptic, openTelegram } from '../telegram';
import './learn.css';
import './profile.css';

interface Game {
  id: string;
  name: string;
  about: string;
  earn: string;
  risk: string;
  url: string;
}

// Лента игр в профиле: открыть игру в одно касание, полный список с предупреждением — по «Все игры».
export function GamesStrip({ onAll }: { onAll(): void }) {
  const { offline } = useAccount();
  const [games, setGames] = useState<Game[] | null>(null);
  useEffect(() => {
    if (!offline) api<{ games: Game[] }>('games').then((r) => setGames(r.games), () => setGames([]));
  }, [offline]);
  if (offline || !games?.length) return null;
  return (
    <section className="card pf-section" aria-label="Игры">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <h2 className="pf-h" style={{ margin: 0 }}>
          🎮 Отдохнуть: игры
        </h2>
        <button className="btn-link" onClick={onAll}>
          Все игры
        </button>
      </div>
      <div className="gm-strip">
        {games.map((g) => (
          <button
            key={g.id}
            className="gm-tile"
            onClick={() => {
              haptic();
              openTelegram(g.url);
            }}
          >
            <b>{g.name}</b>
            <span>{g.earn}</span>
          </button>
        ))}
      </div>
      <small className="muted">Награды небольшие и могут дешеветь. Играйте бесплатно, не вводите сид-фразу.</small>
    </section>
  );
}

// Каталог игр-ботов с наградами в крипте. Сами игры открываются в Telegram, мы только показываем список и риски.
export function Games({ onBack }: { onBack(): void }) {
  const { offline } = useAccount();
  const [games, setGames] = useState<Game[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!offline) api<{ games: Game[] }>('games').then((r) => setGames(r.games), (e) => setError(e.message));
  }, [offline]);

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Игры" subtitle="Боты Telegram с наградами в крипте" />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <section className="card pf-section">
          <b>⚠️ Это не доход, а игры с наградами</b>
          <p className="pf-p" style={{ margin: 0 }}>
            Награды обычно небольшие и часто дешевеют после выхода токена на биржу. Играйте бесплатно: платить для заработка не нужно. Никогда не вводите сид-фразу и не переводите деньги
            за «ускорение» — это мошенничество.
          </p>
        </section>
        {offline && <div className="state">Каталог игр работает в приложении BON4IK внутри Telegram.</div>}
        {error && <div className="pf-error">{error}</div>}
        {!games && !error && !offline && <div className="state">Загружаем игры…</div>}
        {games?.length === 0 && <div className="state">Игр пока нет. Загляните позже.</div>}
        {games?.map((g) => (
          <section key={g.id} className="card pf-section">
            <h2 className="pf-h" style={{ fontSize: 17, margin: 0 }}>
              {g.name}
            </h2>
            <p className="pf-p" style={{ margin: 0 }}>
              {g.about}
            </p>
            <small>
              <b>Награды:</b> {g.earn}
            </small>
            {g.risk && <small className="muted">⚠️ {g.risk}</small>}
            <button
              className="btn btn-accent btn-block"
              style={{ height: 44 }}
              onClick={() => {
                haptic();
                openTelegram(g.url);
              }}
            >
              Открыть игру
            </button>
          </section>
        ))}
      </div>
    </div>
  );
}
