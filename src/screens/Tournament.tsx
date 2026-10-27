import { useCallback, useEffect, useState } from 'react';
import { api } from '../account/api';
import { useAccount } from '../account/AccountProvider';
import type { Kline } from '../bybit/rest';
import { TopBar } from '../components/TopBar';
import type { Dir } from '../learn/sim';
import { ShareButton } from '../components/ShareCard';
import { fmtR, StepPlay, type Step } from './Duel';
import './learn.css';
import './profile.css';

interface TourneyView {
  week: number;
  endsAt: number;
  count: number;
  rules: { stopPct: number; rMult: number; visible: number; total: number };
  prizes: number[];
  minPlayers: number;
  myN: number;
  myR: number | null;
  finished: boolean;
  place: number | null;
  total: number;
  top: { name: string; r: number; me: boolean }[];
}

const MEDAL = ['🥇', '🥈', '🥉'];

function left(endsAt: number) {
  const ms = Math.max(0, endsAt - Date.now());
  const d = Math.floor(ms / 86400e3);
  const h = Math.floor((ms % 86400e3) / 3600e3);
  return d > 0 ? `${d} д ${h} ч` : `${h} ч ${Math.floor((ms % 3600e3) / 60e3)} мин`;
}

// Турнир недели: все решают одни и те же 10 графиков, тройка лучших по итогу в R получает XP и значок.
export function Tournament({ onBack }: { onBack(): void }) {
  const { offline } = useAccount();
  const [t, setT] = useState<TourneyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const load = useCallback(() => api<TourneyView>('tournament').then(setT, (e) => setError(e.message)), []);
  useEffect(() => {
    if (!offline) load();
  }, [offline, load]);

  if (playing && t)
    return (
      <StepPlay<TourneyView>
        title="Турнир недели"
        start={t.myN}
        count={t.count}
        rules={t.rules}
        initialTotal={t.myR ?? 0}
        loadRound={(i) => api<{ candles: Kline[] }>(`tournament?round=${i}`)}
        sendStep={async (i: number, dir: Dir) => {
          const res = await api<{ step: Step; tourney: TourneyView }>('tournament', { action: 'step', i, dir });
          return { step: res.step, total: res.tourney.myR ?? 0, result: res.tourney };
        }}
        onBack={() => {
          setPlaying(false);
          load();
        }}
        onDone={(r) => {
          setPlaying(false);
          if (r) setT(r);
          else load();
        }}
      />
    );

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Турнир недели" subtitle={t ? `До конца: ${left(t.endsAt)}` : '10 графиков для всех'} />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {offline && <div className="state">Турнир работает в приложении BON4IK внутри Telegram.</div>}
        {error && <div className="pf-error">{error}</div>}
        {!t && !error && !offline && <div className="state">Загружаем турнир…</div>}
        {t && (
          <>
            <section className="card pf-section">
              <p className="pf-p" style={{ margin: 0 }}>
                У всех одни и те же 10 графиков из истории Bybit: лонг, шорт или пропуск. Стоп {t.rules.stopPct}%, цель {t.rules.rMult}R. Сыграть можно один раз за неделю. Итоги — в
                понедельник в 00:00 по Минску.
              </p>
              <small className="muted">
                Награды: 🥇 +{t.prizes[0]} XP · 🥈 +{t.prizes[1]} XP · 🥉 +{t.prizes[2]} XP и значок «Чемпион недели». Нужно хотя бы {t.minPlayers} участника.
              </small>
              {t.finished ? (
                <>
                  <b>
                    Твой итог: {fmtR(t.myR)} · место {t.place} из {t.total}
                  </b>
                  <ShareButton card={{ kind: 'tourney' }} label="📤 Поделиться результатом" />
                </>
              ) : (
                <button className="btn btn-accent btn-block" style={{ height: 48 }} onClick={() => setPlaying(true)}>
                  {t.myN > 0 ? `Продолжить: график ${t.myN + 1} из ${t.count}` : '🏆 Играть турнир'}
                </button>
              )}
            </section>
            <section className="card pf-section">
              <h2 className="pf-h" style={{ margin: 0 }}>
                Таблица недели
              </h2>
              {t.top.length === 0 && <small className="muted">Пока никто не доиграл. Стань первым!</small>}
              {t.top.map((e, k) => (
                <div key={k} className="ad-row" style={e.me ? { fontWeight: 700 } : undefined}>
                  <span>
                    {MEDAL[k] ?? `${k + 1}.`} {e.me ? 'Ты' : e.name}
                  </span>
                  <span />
                  <b className="num">{fmtR(e.r)}</b>
                </div>
              ))}
              {t.place && t.place > 20 && (
                <small className="muted">
                  Твоё место: {t.place} из {t.total} · {fmtR(t.myR)}
                </small>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
