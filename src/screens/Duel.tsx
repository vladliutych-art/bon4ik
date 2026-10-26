import { useCallback, useEffect, useState } from 'react';
import { api } from '../account/api';
import { useAccount } from '../account/AccountProvider';
import { fetchKlines, type Kline } from '../bybit/rest';
import { StaticChart, type ChartMarker } from '../components/StaticChart';
import { TopBar } from '../components/TopBar';
import { simulate, type Dir } from '../learn/sim';
import { haptic, hapticNotify, openExternal } from '../telegram';
import './learn.css';
import './profile.css';

interface Side {
  name: string;
  played: boolean;
  r: number | null;
  choices: Dir[] | null;
}
interface DuelView {
  id: string;
  link: string;
  role: 'creator' | 'opponent' | 'guest';
  status: 'open' | 'done' | 'expired';
  expiresAt: string;
  rounds: { symbol: string; interval: string; end: number }[];
  rules: { stopPct: number; rMult: number; visible: number; total: number };
  creator: Side;
  opponent: Side | null;
  myChoices: Dir[] | null;
  youWon: boolean;
  winner: number | null;
}

const fmtR = (r: number | null) => (r === null ? '—' : `${r >= 0 ? '+' : ''}${r.toFixed(1)}R`);
const DIR: Record<Dir, string> = { long: 'Лонг', short: 'Шорт', skip: 'Пропуск' };

const share = (d: DuelView) =>
  openExternal(`https://t.me/share/url?url=${encodeURIComponent(d.link)}&text=${encodeURIComponent('Вызываю тебя на дуэль в BON4IK: 10 графиков, кто лучше угадает рынок? ⚔️')}`);

// Список дуэлей и вызов.
export function Duels({ onBack, onOpen }: { onBack(): void; onOpen(id: string): void }) {
  const { offline } = useAccount();
  const [list, setList] = useState<DuelView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!offline) api<{ duels: DuelView[] }>('duel').then((r) => setList(r.duels), (e) => setError(e.message));
  }, [offline]);

  const create = async () => {
    setBusy(true);
    try {
      const d = await api<DuelView>('duel', { action: 'create' });
      haptic();
      share(d);
      onOpen(d.id);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const status = (d: DuelView) => {
    if (d.status === 'done') return d.winner === null ? '🤝 Ничья' : d.youWon ? '🏆 Победа' : '😤 Поражение';
    if (d.status === 'expired') return 'Время вышло';
    if (!d.myChoices) return '▶ Твой ход';
    return d.opponent ? 'Ждём соперника' : 'Ждём, кто примет вызов';
  };

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Дуэль" subtitle="10 графиков · у кого больше R" />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <section className="card pf-section">
          <p className="pf-p">
            Ты и соперник решаете одни и те же 10 настоящих графиков из истории Bybit: лонг, шорт или пропуск. Правила одинаковые — стоп 2%, цель 2R. У кого больше итог в R, тот победил и получает +100 XP.
          </p>
          <button className="btn btn-accent btn-block" style={{ height: 48 }} disabled={busy || offline} onClick={create}>
            {busy ? 'Создаём…' : '⚔️ Вызвать друга'}
          </button>
          {offline && <small className="muted">Дуэли работают в приложении BON4IK внутри Telegram.</small>}
        </section>
        {error && <div className="pf-error">{error}</div>}
        {list?.length === 0 && <div className="state">Дуэлей пока нет. Вызови кого-нибудь!</div>}
        {list?.map((d) => (
          <button key={d.id} className="gl-row" onClick={() => onOpen(d.id)}>
            <b>
              {d.creator.name} — {d.opponent?.name ?? '…'}
            </b>
            <span>
              {status(d)}
              {d.status === 'done' && ` · ${fmtR(d.creator.r)} : ${fmtR(d.opponent?.r ?? null)}`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Одна дуэль: игра по 10 графикам, затем сравнение.
export function Duel({ id, onBack }: { id: string; onBack(): void }) {
  const [d, setD] = useState<DuelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<DuelView>(`duel?id=${id}`).then(setD, (e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <Shell onBack={onBack}><div className="state">{error}</div></Shell>;
  if (!d) return <Shell onBack={onBack}><div className="state">Загружаем дуэль…</div></Shell>;
  const canPlay = d.status === 'open' && !d.myChoices && (d.role !== 'guest' || !d.opponent);
  if (canPlay) return <Play d={d} onBack={onBack} onDone={setD} />;
  return <Result d={d} onBack={onBack} />;
}

function Shell({ onBack, children, subtitle }: { onBack(): void; children: React.ReactNode; subtitle?: string }) {
  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Дуэль" subtitle={subtitle ?? '«Что было дальше?»'} />
      <div className="scroll ls-body">{children}</div>
    </div>
  );
}

function Play({ d, onBack, onDone }: { d: DuelView; onBack(): void; onDone(v: DuelView): void }) {
  const { visible, stopPct, rMult } = d.rules;
  const [i, setI] = useState(0);
  const [candles, setCandles] = useState<Kline[] | null>(null);
  const [choices, setChoices] = useState<Dir[]>([]);
  const [outcome, setOutcome] = useState<{ r: number; how: string; exitIdx: number } | null>(null);
  const [total, setTotal] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const round = d.rounds[i];

  useEffect(() => {
    setCandles(null);
    setOutcome(null);
    fetchKlines('linear', round.symbol, round.interval, d.rules.total, round.end).then(setCandles, () => setError('Не удалось загрузить график. Проверьте связь.'));
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = (dir: Dir) => {
    if (!candles || outcome) return;
    haptic();
    const o = simulate(candles, visible, dir, stopPct, rMult);
    setOutcome({ r: o.r, how: o.how, exitIdx: o.exitIdx });
    setChoices((c) => [...c, dir]);
    setTotal((t) => t + o.r);
    hapticNotify(o.r > 0 ? 'success' : o.r < 0 ? 'error' : 'warning');
  };

  const next = async () => {
    if (i + 1 < d.rounds.length) {
      setI(i + 1);
      return;
    }
    setSending(true);
    try {
      onDone(await api<DuelView>('duel', { action: 'play', id: d.id, choices }));
    } catch (e) {
      setError((e as Error).message);
    }
    setSending(false);
  };

  const shown = candles ? (outcome ? candles : candles.slice(0, visible)) : [];
  const markers: ChartMarker[] =
    candles && outcome ? [{ time: candles[visible - 1].time, text: 'Решение', color: '#C8F04B', position: 'aboveBar', shape: 'arrowDown' }] : [];
  const dp = candles ? (candles[0].close >= 1000 ? 1 : candles[0].close >= 10 ? 2 : 4) : 2;

  return (
    <Shell onBack={onBack} subtitle={`График ${i + 1} из ${d.rounds.length} · итог ${fmtR(total)}`}>
      {error && <div className="pf-error">{error}</div>}
      {!candles && !error && <div className="state">Загружаем график…</div>}
      {candles && (
        <>
          <StaticChart candles={shown} precision={dp} markers={markers} height={260} hideTime />
          {!outcome ? (
            <>
              <p className="muted" style={{ fontSize: 13, margin: '10px 0' }}>
                Что дальше? Стоп {stopPct}%, цель {rMult}R. Дата и монета скрыты.
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" style={{ flex: 1, height: 46, background: 'var(--up)', borderColor: 'var(--up)', color: 'var(--bg)' }} onClick={() => decide('long')}>
                  Лонг ▲
                </button>
                <button className="btn" style={{ flex: 1, height: 46, background: 'var(--down)', borderColor: 'var(--down)', color: 'var(--bg)' }} onClick={() => decide('short')}>
                  Шорт ▼
                </button>
                <button className="btn" style={{ flex: 1, height: 46 }} onClick={() => decide('skip')}>
                  Пропуск
                </button>
              </div>
            </>
          ) : (
            <section className="card pf-section" style={{ marginTop: 10 }}>
              <b className={outcome.r > 0 ? 'up' : outcome.r < 0 ? 'down' : ''}>
                {DIR[choices[choices.length - 1]]}: {fmtR(outcome.r)}
                {outcome.how === 'tp' ? ' — тейк' : outcome.how === 'sl' ? ' — стоп' : outcome.how === 'time' ? ' — закрыто по времени' : ''}
              </b>
              <small className="muted">
                {round.symbol.replace('USDT', '')} · {round.interval === '60' ? '1ч' : '4ч'} · {new Date(candles[visible - 1].time).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
              </small>
              <button className="btn btn-accent btn-block" style={{ height: 44 }} disabled={sending} onClick={next}>
                {i + 1 < d.rounds.length ? 'Следующий график' : sending ? 'Отправляем…' : 'Завершить дуэль'}
              </button>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}

function Result({ d, onBack }: { d: DuelView; onBack(): void }) {
  const me = d.role === 'opponent' ? d.opponent : d.creator;
  const other = d.role === 'opponent' ? d.creator : d.opponent;
  const head =
    d.status === 'done' ? (d.winner === null ? '🤝 Ничья' : d.youWon ? '🏆 Победа! +100 XP' : '😤 Поражение') : d.status === 'expired' ? 'Время дуэли вышло' : 'Ты сыграл — ждём соперника';
  return (
    <Shell onBack={onBack} subtitle={head}>
      <section className="card pf-section">
        <h2 className="pf-h" style={{ fontSize: 18 }}>
          {head}
        </h2>
        <div className="ad-row">
          <span>Ты</span>
          <span />
          <b className="num">{fmtR(me?.r ?? null)}</b>
        </div>
        <div className="ad-row">
          <span>{other?.name ?? 'Соперник'}</span>
          <span />
          <b className="num">{other?.played ? fmtR(other.r) : 'ещё не сыграл'}</b>
        </div>
        {d.status === 'open' && (
          <>
            <small className="muted">Дуэль открыта до {new Date(d.expiresAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Бот сообщит итог.</small>
            {!d.opponent && (
              <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={() => share(d)}>
                Отправить вызов ещё раз
              </button>
            )}
          </>
        )}
      </section>
      {d.status === 'done' && me?.choices && other?.choices && (
        <section className="card pf-section" style={{ marginTop: 12 }}>
          <h2 className="pf-h">По графикам</h2>
          {d.rounds.map((r, k) => (
            <div key={k} className="ad-row">
              <span>
                {k + 1}. {r.symbol.replace('USDT', '')} {r.interval === '60' ? '1ч' : '4ч'}
              </span>
              <span>{DIR[me.choices![k]]}</span>
              <span className="muted">{DIR[other.choices![k]]}</span>
            </div>
          ))}
          <small className="muted">Слева — твои решения, справа — соперника.</small>
        </section>
      )}
    </Shell>
  );
}
