import { useEffect, useMemo, useState } from 'react';
import { fetchKlines, type Kline } from '../bybit/rest';
import { CardView } from '../components/CardView';
import { Icon } from '../components/Icon';
import { Quiz } from '../components/Quiz';
import { StaticChart, type ChartMarker } from '../components/StaticChart';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { CRASHES } from '../learn/content/crashes';
import { useLearn } from '../learn/LearnProvider';
import { shuffleOptions } from '../learn/shuffle';
import './learn.css';

const DP: Record<string, number> = { BTCUSDT: 1, ETHUSDT: 2, SOLUSDT: 3 };
const BASE: Record<string, string> = { BTCUSDT: 'BTC', ETHUSDT: 'ETH', SOLUSDT: 'SOL' };
const TF: Record<string, string> = { '60': '1ч', '240': '4ч', D: '1д' };

// Список разборов.
export function Crashes({ onBack, onOpen }: { onBack(): void; onOpen(id: string): void }) {
  const { state } = useLearn();
  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Разборы обвалов" subtitle={`Изучено ${state.crashes.length} из ${CRASHES.length} · реальные свечи Bybit`} />
      <div className="scroll ls-body">
        <p className="qz-lead">Крупнейшие падения крипторынка по реальным данным: что было видно заранее, как выглядел сам обвал и что спасал стоп-лосс.</p>
        {CRASHES.map((c) => {
          const done = state.crashes.includes(c.id);
          return (
            <button key={c.id} className="ln-lesson cr-item" onClick={() => onOpen(c.id)}>
              <span className={`ln-dot ${done ? 'is-done' : 'is-on'}`}>
                <Icon name={done ? 'check' : 'next'} size={13} stroke={3} />
              </span>
              <span className="ln-lesson-text">
                <b>{c.title}</b>
                <small>
                  {c.dateLabel} · {BASE[c.symbol]} · {done ? 'изучен' : c.summary}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Один разбор: график эпизода, карточки, вопросы на вывод.
export function CrashScreen({ id, onBack }: { id: string; onBack(): void }) {
  const ep = CRASHES.find((c) => c.id === id);
  const { state, markCrash } = useLearn();
  const [candles, setCandles] = useState<Kline[] | null>(null);
  const [error, setError] = useState(false);
  const [quizDone, setQuizDone] = useState(false);
  const quiz = useMemo(() => ep?.quiz.map(shuffleOptions) ?? [], [ep]);

  useEffect(() => {
    if (!ep) return;
    const from = Date.parse(ep.from);
    const to = Date.parse(ep.to);
    fetchKlines('linear', ep.symbol, ep.interval, 1000, to, from).then(
      (list) => setCandles(list.filter((k) => k.time >= from && k.time <= to)),
      () => setError(true),
    );
  }, [ep]);

  if (!ep) return <div className="state">Разбор не найден</div>;
  const dp = DP[ep.symbol] ?? 2;
  const done = state.crashes.includes(ep.id) || quizDone;

  // Статистика эпизода по данным: максимум до минимума и глубина падения.
  let stats: { peak: number; low: number; drop: number; hours: number } | null = null;
  if (candles && candles.length) {
    const lowIdx = candles.reduce((m, k, i) => (k.low < candles[m].low ? i : m), 0);
    const peakIdx = candles.slice(0, lowIdx + 1).reduce((m, k, i) => (k.high > candles[m].high ? i : m), 0);
    const peak = candles[peakIdx].high;
    const low = candles[lowIdx].low;
    stats = { peak, low, drop: (low / peak - 1) * 100, hours: (candles[lowIdx].time - candles[peakIdx].time) / 3600e3 };
  }

  // Отметки ставим на ближайшую свечу.
  const markers: ChartMarker[] = candles
    ? ep.marks.map((m) => {
        const t = Date.parse(m.at);
        const near = candles.reduce((a, k) => (Math.abs(k.time - t) < Math.abs(a.time - t) ? k : a), candles[0]);
        return { time: near.time, text: m.text, color: '#C8F04B', position: 'aboveBar', shape: 'arrowDown' };
      })
    : [];

  return (
    <div className="screen">
      <TopBar onBack={onBack} title={ep.title} subtitle={`${ep.dateLabel} · ${BASE[ep.symbol]}/USDT · ${TF[ep.interval]}`} />
      <div className="scroll ls-body">
        <p className="qz-lead">{ep.summary}</p>
        {!candles && !error && <div className="state">Загружаем свечи Bybit…</div>}
        {error && <div className="state">Не удалось загрузить историю — проверьте связь.</div>}
        {candles && candles.length > 0 && <StaticChart candles={candles} precision={dp} markers={markers} height={280} />}
        {stats && (
          <div className="jr-stats num">
            <div>
              <small>Максимум</small>
              <b>{fmtNum(stats.peak, dp)}</b>
            </div>
            <div>
              <small>Минимум</small>
              <b>{fmtNum(stats.low, dp)}</b>
            </div>
            <div>
              <small>Падение</small>
              <b className="down">
                {fmtNum(stats.drop, 1)}% за {stats.hours >= 48 ? `${Math.round(stats.hours / 24)} дн.` : `${Math.round(stats.hours)} ч`}
              </b>
            </div>
          </div>
        )}

        {ep.cards.map((c) => (
          <div key={c.id} className="card">
            <CardView card={c} />
          </div>
        ))}

        <h2 style={{ margin: '6px 0 0', fontSize: 16 }}>Проверьте выводы</h2>
        {done && !quizDone ? (
          <div className="ex-verdict is-good">Разбор изучен ✓</div>
        ) : !quizDone ? (
          <Quiz questions={quiz} mode="lesson" onScored={() => {}} onComplete={() => setQuizDone(true)} />
        ) : null}
        {quizDone && (
          <>
            <div className="ex-verdict is-good">Разбор изучен{state.crashes.includes(ep.id) ? '' : ' · +50 XP'}</div>
            <MarkDone id={ep.id} onDone={markCrash} />
          </>
        )}
      </div>
    </div>
  );
}

// Отмечаем разбор изученным один раз — после вопросов на вывод.
function MarkDone({ id, onDone }: { id: string; onDone(id: string): void }) {
  useEffect(() => onDone(id), [id, onDone]);
  return null;
}
