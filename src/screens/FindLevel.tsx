import { useCallback, useEffect, useMemo, useState } from 'react';
import { StaticChart } from '../components/StaticChart';
import type { ChartLine } from '../components/PriceChart';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { findLevels, randomSample, sampleTitle, type Level, type Sample } from '../learn/history';
import { track } from '../learn/track';
import { hapticNotify } from '../telegram';
import './learn.css';

const VISIBLE = 130;
const TOTAL = 160;
const TOLERANCE = 0.012; // ±1.2% от цены уровня

interface Task {
  kind: Level['kind'];
  levels: Level[]; // сильные уровни нужного типа (2+ касания), сильнейшие первыми
}

function makeTask(s: Sample): Task {
  const all = findLevels(s.candles.slice(0, VISIBLE));
  const strong = (kind: Level['kind']) => all.filter((l) => l.kind === kind && l.touches >= 2);
  let kind: Level['kind'] = Math.random() < 0.5 ? 'support' : 'resistance';
  if (!strong(kind).length) kind = kind === 'support' ? 'resistance' : 'support';
  let levels = strong(kind);
  if (!levels.length) levels = all.filter((l) => l.kind === kind).slice(0, 1); // нет повторных касаний — берём самый явный экстремум
  return { kind, levels };
}

// Тренажёр: отметить уровень поддержки или сопротивления на реальном графике.
export function FindLevel({ onBack }: { onBack(): void }) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [error, setError] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [showFuture, setShowFuture] = useState(false);
  const [session, setSession] = useState({ n: 0, ok: 0 });

  const load = useCallback(() => {
    setSample(null);
    setError(false);
    setPick(null);
    setChecked(false);
    setShowFuture(false);
    randomSample(TOTAL).then(setSample, () => setError(true));
  }, []);
  useEffect(load, [load]);

  const task = useMemo(() => (sample ? makeTask(sample) : null), [sample]);
  const nearest = task && pick !== null ? [...task.levels].sort((a, b) => Math.abs(a.price - pick) - Math.abs(b.price - pick))[0] : null;
  const correct = !!nearest && pick !== null && Math.abs(nearest.price - pick) / nearest.price <= TOLERANCE;

  const check = () => {
    if (pick === null) return;
    setChecked(true);
    hapticNotify(correct ? 'success' : 'error');
    setSession((s) => ({ n: s.n + 1, ok: s.ok + (correct ? 1 : 0) }));
    if (correct) track({ k: 'lvl' });
  };

  const last = sample ? sample.candles[VISIBLE - 1].close : 0;
  const isSupport = task?.kind === 'support';
  const lines: ChartLine[] = [];
  if (pick !== null) lines.push({ price: pick, color: '#C8F04B', title: 'Ваш уровень' });
  if (checked && task)
    for (const l of task.levels.slice(0, 3)) lines.push({ price: l.price, color: isSupport ? '#2DBE8C' : '#F0566B', title: `${l.touches} кас.` });

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Найди уровень" subtitle={session.n ? `Точных ответов: ${session.ok} из ${session.n}` : 'Тренажёр на реальной истории Bybit'} />
      <div className="scroll ls-body">
        {!sample && !error && <div className="state">Подбираем отрезок истории…</div>}
        {error && (
          <div className="state">
            Не удалось загрузить историю.{' '}
            <button className="qz-link" onClick={load}>
              Попробовать ещё
            </button>
          </div>
        )}
        {sample && task && (
          <>
            <div className="muted" style={{ fontSize: 12 }}>
              {sampleTitle(sample, checked)}
            </div>
            <p className="qz-lead" style={{ fontWeight: 600 }}>
              {isSupport
                ? `Нажмите на график там, где ниже текущей цены (${fmtNum(last, sample.dp)}) проходит сильный уровень поддержки — цена уже несколько раз разворачивалась от него вверх.`
                : `Нажмите на график там, где выше текущей цены (${fmtNum(last, sample.dp)}) проходит сильный уровень сопротивления — цена уже несколько раз разворачивалась от него вниз.`}
            </p>
            <StaticChart
              candles={showFuture ? sample.candles : sample.candles.slice(0, VISIBLE)}
              precision={sample.dp}
              lines={lines}
              height={300}
              onPick={checked ? undefined : setPick}
            />
            {pick !== null && !checked && (
              <div className="muted num" style={{ fontSize: 13 }}>
                Ваш уровень: {fmtNum(pick, sample.dp)} — можно нажать ещё раз, чтобы уточнить.
              </div>
            )}
            {checked && nearest && (
              <div className={`ex-verdict ${correct ? 'is-good' : 'is-bad'}`}>
                {correct
                  ? `Точно! Уровень ${fmtNum(nearest.price, sample.dp)} — ${nearest.touches} касания.`
                  : `Мимо: ближайший сильный уровень — ${fmtNum(nearest.price, sample.dp)} (${nearest.touches} кас.), вы отметили ${fmtNum(pick!, sample.dp)}.`}
              </div>
            )}
            {checked && (
              <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                Уровень — это зона, а не точная цена: засчитываем попадание в пределах ±{TOLERANCE * 100}%. Чем больше касаний и чем крупнее таймфрейм, тем уровень сильнее.
              </p>
            )}
          </>
        )}
      </div>
      <div className="bottombar">
        {!checked ? (
          <button className="btn btn-accent btn-block" disabled={pick === null} onClick={check}>
            Проверить
          </button>
        ) : !showFuture ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn" style={{ flex: 1 }} onClick={() => setShowFuture(true)}>
              Что было дальше
            </button>
            <button className="btn btn-accent" style={{ flex: 1 }} onClick={load}>
              Следующий
            </button>
          </div>
        ) : (
          <button className="btn btn-accent btn-block" onClick={load}>
            Следующий график
          </button>
        )}
      </div>
    </div>
  );
}
