import { useCallback, useEffect, useState } from 'react';
import type { Kline } from '../bybit/rest';
import { StaticChart } from '../components/StaticChart';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { randomSample, sampleTitle, type Sample } from '../learn/history';
import { fetchMoney, readMoney, type MoneyData, type Point } from '../learn/money';
import { simulate, skipVerdict, type Dir, type Outcome } from '../learn/sim';
import { track } from '../learn/track';
import { haptic, hapticNotify } from '../telegram';
import './learn.css';

const VISIBLE = 80;
const TOTAL = 120;
const STOP = 2;
const R = 2;

// Мини-график ряда под свечами, выровненный по времени свечей.
function Panel({ title, value, candles, points, kind, color }: { title: string; value: string; candles: Kline[]; points: Point[]; kind: 'line' | 'bars' | 'signed'; color: string }) {
  const W = 320;
  const H = 46;
  const t0 = candles[0]?.time ?? 0;
  const t1 = candles[candles.length - 1]?.time ?? 1;
  const pts = points.filter((p) => p.t >= t0 && p.t <= t1);
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  let body: JSX.Element | null = null;
  if (pts.length > 1 && kind === 'line') {
    const vs = pts.map((p) => p.v);
    const lo = Math.min(...vs);
    const hi = Math.max(...vs);
    const y = (v: number) => H - 4 - ((v - lo) / Math.max(1e-12, hi - lo)) * (H - 8);
    body = <polyline points={pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} fill="none" stroke={color} strokeWidth="1.8" />;
  } else if (pts.length && kind === 'signed') {
    const m = Math.max(...pts.map((p) => Math.abs(p.v)), 1e-9);
    body = (
      <>
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#262B36" />
        {pts.map((p) => {
          const h = (Math.abs(p.v) / m) * (H / 2 - 3);
          return <rect key={p.t} x={x(p.t) - 2} width="4" y={p.v >= 0 ? H / 2 - h : H / 2} height={Math.max(1, h)} fill={p.v >= 0 ? '#2DBE8C' : '#F0566B'} />;
        })}
      </>
    );
  } else if (pts.length && kind === 'bars') {
    const m = Math.max(...pts.map((p) => p.v), 1e-9);
    body = (
      <>
        {pts.map((p) => (
          <rect key={p.t} x={x(p.t) - 1.5} width="3" y={H - (p.v / m) * (H - 4)} height={(p.v / m) * (H - 4)} fill={color} opacity=".6" />
        ))}
      </>
    );
  }
  return (
    <div className="rm-panel">
      <div className="rm-panel-head">
        <span>{title}</span>
        <b className="num">{value}</b>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={title}>
        {body ?? (
          <text x={W / 2} y={H / 2 + 4} fill="#6b7381" fontSize="11" textAnchor="middle">
            нет данных за этот период
          </text>
        )}
      </svg>
    </div>
  );
}

// Тренажёр: решение по цене, объёму, открытому интересу, фандингу и доле лонгов на реальной истории.
export function ReadMoney({ onBack }: { onBack(): void }) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [money, setMoney] = useState<MoneyData | null>(null);
  const [error, setError] = useState(false);
  const [dir, setDir] = useState<Dir | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [session, setSession] = useState({ n: 0, r: 0, goodSkips: 0 });

  const load = useCallback(() => {
    setSample(null);
    setMoney(null);
    setError(false);
    setOutcome(null);
    setDir(null);
    randomSample(TOTAL)
      .then(async (s) => {
        const m = await fetchMoney(s.symbol, s.interval, s.candles);
        setSample(s);
        setMoney(m);
      })
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  if (error)
    return (
      <div className="screen">
        <TopBar onBack={onBack} title="Прочитай деньги" />
        <div className="state">
          Не удалось загрузить историю.{' '}
          <button className="qz-link" onClick={load}>
            Попробовать ещё
          </button>
        </div>
      </div>
    );

  const visible = sample ? sample.candles.slice(0, VISIBLE) : [];
  const shown = sample ? (outcome ? sample.candles : visible) : [];
  const read = sample && money ? readMoney(sample.candles, VISIBLE, money) : null;
  const entry = sample ? sample.candles[VISIBLE - 1].close : 0;
  const skip = sample && outcome?.how === 'skip' ? skipVerdict(sample.candles, VISIBLE, STOP, R) : null;

  const decide = () => {
    if (!sample || !dir) return;
    const o = simulate(sample.candles, VISIBLE, dir, STOP, R);
    setOutcome(o);
    haptic();
    const goodSkip = dir === 'skip' && skipVerdict(sample.candles, VISIBLE, STOP, R).good;
    hapticNotify(o.r > 0 || goodSkip ? 'success' : o.r < 0 ? 'error' : 'warning');
    setSession((s) => ({ n: s.n + 1, r: s.r + o.r, goodSkips: s.goodSkips + (goodSkip ? 1 : 0) }));
    track({ k: 'money' });
  };

  const long = dir === 'long';
  const lines =
    outcome && dir !== 'skip'
      ? [
          { price: entry, color: '#ECEEF2', title: 'Вход' },
          { price: entry * (1 + ((long ? -1 : 1) * STOP) / 100), color: '#F0566B', title: 'Стоп' },
          { price: entry * (1 + ((long ? 1 : -1) * STOP * R) / 100), color: '#2DBE8C', title: 'Тейк' },
        ]
      : [];
  const panelCandles = outcome ? sample!.candles : visible;
  const pct = (v?: number) => (v === undefined ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);

  return (
    <div className="screen">
      <TopBar
        onBack={onBack}
        title="Прочитай деньги"
        subtitle={session.n ? `Решений: ${session.n} · итог ${session.r >= 0 ? '+' : ''}${session.r.toFixed(1)}R · верных пропусков ${session.goodSkips}` : 'Цена + деньги за ней · реальная история Bybit'}
      />
      <div className="scroll ls-body">
        {(!sample || !money) && <div className="state">Подбираем отрезок истории и данные фьючерсов…</div>}
        {sample && money && read && (
          <>
            <div className="muted" style={{ fontSize: 12 }}>
              {sampleTitle(sample, !!outcome)} · бессрочный фьючерс
            </div>
            <StaticChart candles={shown} precision={sample.dp} lines={lines} height={230} />
            <Panel title="Объём" value={`×${read.volX.toFixed(1)} к среднему`} candles={panelCandles} points={panelCandles.map((c) => ({ t: c.time, v: c.volume }))} kind="bars" color="#9AA3B2" />
            <Panel title="Открытый интерес (за 12 свечей)" value={pct(read.oiPct)} candles={panelCandles} points={money.oi} kind="line" color="#5BD1FF" />
            <Panel title="Фандинг" value={read.funding === undefined ? '—' : `${(read.funding * 100).toFixed(4)}%`} candles={panelCandles} points={money.funding} kind="signed" color="#2DBE8C" />
            <Panel title="Доля лонгов" value={read.longs === undefined ? '—' : `${Math.round(read.longs * 100)}%`} candles={panelCandles} points={money.longs} kind="line" color="#C8F04B" />

            {!outcome ? (
              <>
                <p className="qz-lead">
                  Цена сейчас {fmtNum(entry, sample.dp)}, за 12 свечей {pct(read.pricePct)}. Посмотрите на деньги за ценой и решите. Стоп 2%, цель 4%. Если картина неясна — пропуск тоже правильное решение.
                </p>
                <div className="or-sides" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
                  {(['long', 'short', 'skip'] as const).map((d) => (
                    <button
                      key={d}
                      className={`or-side ${d === 'long' ? 'or-side--buy' : d === 'short' ? 'or-side--sell' : ''}`}
                      aria-pressed={dir === d}
                      onClick={() => setDir(d)}
                      style={d === 'skip' && dir === 'skip' ? { background: 'var(--line)' } : undefined}
                    >
                      {d === 'long' ? 'Лонг ▲' : d === 'short' ? 'Шорт ▼' : 'Пропустить'}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className={`ex-verdict ${skip ? (skip.good ? 'is-good' : '') : outcome.r > 0 ? 'is-good' : outcome.r < 0 ? 'is-bad' : ''}`} style={!skip?.good && (skip || outcome.r === 0) ? { background: 'var(--surface)' } : undefined}>
                  {skip
                    ? skip.text
                    : outcome.how === 'tp'
                      ? `Тейк через ${outcome.exitIdx - VISIBLE + 1} свеч.: +${R}R.`
                      : outcome.how === 'sl'
                        ? `Стоп через ${outcome.exitIdx - VISIBLE + 1} свеч.: −1R. Убыток ограничен — так и задумано.`
                        : `Ни стоп, ни цель не задеты, закрыто по рынку: ${outcome.r >= 0 ? '+' : ''}${outcome.r.toFixed(2)}R.`}
                </div>
                <div className="card">
                  <div className="ls-practice-label">Что говорили деньги в момент решения</div>
                  <ul className="ex-rules" style={{ marginTop: 8 }}>
                    {read.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  <p className="muted" style={{ margin: '8px 0 0', fontSize: 12, lineHeight: 1.45 }}>
                    Данные дают контекст, а не гарантию. Ликвидации Bybit по истории не отдаёт — их видно косвенно: по резким падениям открытого интереса.
                  </p>
                </div>
              </>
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
          <button className="btn btn-accent btn-block" disabled={!sample || !money || !dir} onClick={decide}>
            Решить и показать, что было дальше
          </button>
        )}
      </div>
    </div>
  );
}
