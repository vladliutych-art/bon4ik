import { useCallback, useEffect, useState } from 'react';
import { StaticChart, type ChartMarker } from '../components/StaticChart';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { randomSample, sampleTitle, type Sample } from '../learn/history';
import { track } from '../learn/track';
import { haptic, hapticNotify } from '../telegram';
import './learn.css';

const VISIBLE = 80;
const TOTAL = 120;
const STOPS = [1, 2, 3, 5];
const RS = [1, 2, 3];

type Dir = 'long' | 'short' | 'skip';

interface Outcome {
  r: number; // результат в R (риск = 1)
  exitIdx: number; // индекс свечи выхода в полном окне
  exitPrice: number;
  how: 'tp' | 'sl' | 'time' | 'skip';
  maxUp: number; // % от входа
  maxDown: number;
}

function simulate(s: Sample, dir: Dir, stopPct: number, rMult: number): Outcome {
  const entry = s.candles[VISIBLE - 1].close;
  const future = s.candles.slice(VISIBLE);
  const maxUp = (Math.max(...future.map((c) => c.high)) / entry - 1) * 100;
  const maxDown = (Math.min(...future.map((c) => c.low)) / entry - 1) * 100;
  const lastIdx = s.candles.length - 1;
  if (dir === 'skip') return { r: 0, exitIdx: lastIdx, exitPrice: s.candles[lastIdx].close, how: 'skip', maxUp, maxDown };
  const long = dir === 'long';
  const sl = entry * (1 + ((long ? -1 : 1) * stopPct) / 100);
  const tp = entry * (1 + ((long ? 1 : -1) * stopPct * rMult) / 100);
  for (let i = 0; i < future.length; i++) {
    const c = future[i];
    // Стоп проверяем первым — осторожная оценка, если в одной свече задеты оба уровня.
    if (long ? c.low <= sl : c.high >= sl) return { r: -1, exitIdx: VISIBLE + i, exitPrice: sl, how: 'sl', maxUp, maxDown };
    if (long ? c.high >= tp : c.low <= tp) return { r: rMult, exitIdx: VISIBLE + i, exitPrice: tp, how: 'tp', maxUp, maxDown };
  }
  const close = s.candles[lastIdx].close;
  const movePct = ((close / entry - 1) * 100) * (long ? 1 : -1);
  return { r: movePct / stopPct, exitIdx: lastIdx, exitPrice: close, how: 'time', maxUp, maxDown };
}

// Тренажёр: реальный отрезок истории, решение «лонг / шорт / пропустить», затем — что было дальше.
export function WhatNext({ onBack }: { onBack(): void }) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [error, setError] = useState(false);
  const [dir, setDir] = useState<Dir | null>(null);
  const [stopPct, setStopPct] = useState(2);
  const [rMult, setRMult] = useState(2);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [session, setSession] = useState({ n: 0, r: 0, wins: 0 });

  const load = useCallback(() => {
    setSample(null);
    setError(false);
    setOutcome(null);
    setDir(null);
    randomSample(TOTAL).then(setSample, () => setError(true));
  }, []);
  useEffect(load, [load]);

  const reveal = () => {
    if (!sample || !dir) return;
    const o = simulate(sample, dir, stopPct, rMult);
    setOutcome(o);
    hapticNotify(o.r > 0 ? 'success' : o.r < 0 ? 'error' : 'warning');
    if (dir !== 'skip') {
      setSession((s) => ({ n: s.n + 1, r: s.r + o.r, wins: s.wins + (o.r > 0 ? 1 : 0) }));
      track({ k: 'next' });
    }
  };

  const entry = sample ? sample.candles[VISIBLE - 1].close : 0;
  const shown = sample ? (outcome ? sample.candles : sample.candles.slice(0, VISIBLE)) : [];
  const long = dir === 'long';
  const lines =
    sample && dir && dir !== 'skip'
      ? [
          { price: entry, color: '#ECEEF2', title: 'Вход' },
          { price: entry * (1 + ((long ? -1 : 1) * stopPct) / 100), color: '#F0566B', title: 'Стоп' },
          { price: entry * (1 + ((long ? 1 : -1) * stopPct * rMult) / 100), color: '#2DBE8C', title: 'Тейк' },
        ]
      : [];
  const markers: ChartMarker[] = [];
  if (sample && outcome) {
    markers.push({ time: sample.candles[VISIBLE - 1].time, text: 'Решение', color: '#C8F04B', position: 'aboveBar', shape: 'arrowDown' });
    if (outcome.how === 'tp' || outcome.how === 'sl')
      markers.push({ time: sample.candles[outcome.exitIdx].time, text: outcome.how === 'tp' ? 'Тейк' : 'Стоп', color: outcome.how === 'tp' ? '#2DBE8C' : '#F0566B', position: (outcome.how === 'tp') === long ? 'aboveBar' : 'belowBar', shape: 'circle' });
  }

  const verdict = outcome
    ? outcome.how === 'skip'
      ? `Вы остались вне рынка. Дальше цена ходила от ${fmtNum(outcome.maxDown, 1)}% до +${fmtNum(outcome.maxUp, 1)}%.`
      : outcome.how === 'tp'
        ? `Тейк-профит через ${outcome.exitIdx - VISIBLE + 1} свеч. — +${rMult}R.`
        : outcome.how === 'sl'
          ? `Сработал стоп через ${outcome.exitIdx - VISIBLE + 1} свеч. — −1R. Стоп сделал свою работу: убыток ограничен.`
          : `За ${TOTAL - VISIBLE} свечей ни стоп, ни тейк не задеты. Закрыто по рынку: ${outcome.r >= 0 ? '+' : ''}${outcome.r.toFixed(2)}R.`
    : '';

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Что было дальше?" subtitle={session.n ? `Сделок: ${session.n} · итог ${session.r >= 0 ? '+' : ''}${session.r.toFixed(1)}R · прибыльных ${Math.round((session.wins / session.n) * 100)}%` : 'Тренажёр на реальной истории Bybit'} />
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
        {sample && (
          <>
            <div className="muted" style={{ fontSize: 12 }}>
              {sampleTitle(sample, !!outcome)} {outcome ? '' : '· дата скрыта до ответа'}
            </div>
            <StaticChart candles={shown} precision={sample.dp} lines={lines} markers={markers} height={280} />
            {!outcome ? (
              <>
                <p className="qz-lead">
                  Перед вами {VISIBLE} свечей. Цена сейчас {fmtNum(entry, sample.dp)}. Ваше решение?
                </p>
                <div className="or-sides" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
                  {(['long', 'short', 'skip'] as const).map((d) => (
                    <button
                      key={d}
                      className={`or-side ${d === 'long' ? 'or-side--buy' : d === 'short' ? 'or-side--sell' : ''}`}
                      aria-pressed={dir === d}
                      onClick={() => {
                        haptic();
                        setDir(d);
                      }}
                      style={d === 'skip' && dir === 'skip' ? { background: 'var(--line)' } : undefined}
                    >
                      {d === 'long' ? 'Лонг ▲' : d === 'short' ? 'Шорт ▼' : 'Пропустить'}
                    </button>
                  ))}
                </div>
                {dir && dir !== 'skip' && (
                  <>
                    <div>
                      <div className="or-label">Стоп-лосс, % от входа</div>
                      <div className="or-pcts">
                        {STOPS.map((s) => (
                          <button key={s} className="chip" aria-pressed={stopPct === s} onClick={() => setStopPct(s)}>
                            {s}%
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="or-label">Тейк-профит: прибыль к риску</div>
                      <div className="or-pcts" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
                        {RS.map((r) => (
                          <button key={r} className="chip" aria-pressed={rMult === r} onClick={() => setRMult(r)}>
                            1 : {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className={`ex-verdict ${outcome.r > 0 ? 'is-good' : outcome.r < 0 ? 'is-bad' : ''}`} style={outcome.r === 0 ? { background: 'var(--surface)' } : undefined}>
                {verdict}
              </div>
            )}
            {outcome && (
              <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                Одна сделка ничего не доказывает — смотрите на итог серии в R. Положительный итог при стопах — признак рабочей системы.
              </p>
            )}
          </>
        )}
      </div>
      <div className="bottombar">
        {outcome ? (
          <button className="btn btn-accent btn-block" onClick={load}>
            Следующий график
          </button>
        ) : (
          <button className="btn btn-accent btn-block" disabled={!sample || !dir} onClick={reveal}>
            Показать, что было дальше
          </button>
        )}
      </div>
    </div>
  );
}
