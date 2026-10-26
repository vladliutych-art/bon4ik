import { useEffect, useMemo, useRef, useState } from 'react';
import { ema, lastOf } from '../analysis/indicators';
import { fetchKlines, type Kline } from '../bybit/rest';
import { CRASHES } from '../learn/content/crashes';
import { StaticChart, type ChartMarker } from '../components/StaticChart';
import type { ChartLine } from '../components/PriceChart';
import { TopBar } from '../components/TopBar';
import { DemoError, closePosition, futOpen, processTicks } from '../demo/engine';
import { equity, newAccount, priceKey, type Account, type HistoryItem, type Instr } from '../demo/model';
import { fmtNum, fmtPct } from '../format';
import { useLearn } from '../learn/LearnProvider';
import { track } from '../learn/track';
import { gradeTrade, type ReviewCtx } from '../review/grade';
import { haptic, hapticNotify, storageGet, storageSet } from '../telegram';
import '../review/review.css';
import '../screens/profile.css';
import './learn.css';

// Реплей рынка: торговля на настоящем прошлом графике, свечи открываются по одной.
// Отдельный счёт 10 000 USDT — основной демо-счёт не трогается.

const COINS = [
  { symbol: 'BTCUSDT', base: 'BTC', dp: 1 },
  { symbol: 'ETHUSDT', base: 'ETH', dp: 2 },
  { symbol: 'SOLUSDT', base: 'SOL', dp: 3 },
  { symbol: 'XRPUSDT', base: 'XRP', dp: 4 },
  { symbol: 'DOGEUSDT', base: 'DOGE', dp: 5 },
  { symbol: 'BNBUSDT', base: 'BNB', dp: 2 },
  { symbol: 'TONUSDT', base: 'TON', dp: 4 },
  { symbol: 'ADAUSDT', base: 'ADA', dp: 4 },
  { symbol: 'LINKUSDT', base: 'LINK', dp: 3 },
  { symbol: 'AVAXUSDT', base: 'AVAX', dp: 3 },
];
const TFS = [
  { id: '15', label: '15м', ms: 900e3 },
  { id: '60', label: '1ч', ms: 3600e3 },
  { id: '240', label: '4ч', ms: 14400e3 },
];
const SPEEDS = [1, 5, 20]; // свечей в секунду
const HISTORY = 100; // свечей видно до старта
const LENGTH = 300; // свечей в реплее
const WINDOW = 120; // свечей на экране
const START = 10000;
const XP = 30;

interface Setup {
  coin: (typeof COINS)[number];
  tf: (typeof TFS)[number];
  episode: string | null; // id разбора обвала или null — случайный период
}

export function Replay({ onBack }: { onBack(): void }) {
  const [setup, setSetup] = useState<Setup>({ coin: COINS[0], tf: TFS[1], episode: null });
  const [candles, setCandles] = useState<Kline[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setLoading(true);
    setError(null);
    try {
      let list: Kline[];
      const ep = CRASHES.find((c) => c.id === setup.episode);
      if (ep) {
        const tf = TFS.find((t) => t.id === ep.interval) ?? TFS[2];
        list = await fetchKlines('linear', ep.symbol, tf.id, HISTORY + LENGTH, undefined, Date.parse(ep.from) - HISTORY * tf.ms);
        setSetup((s) => ({ ...s, coin: COINS.find((c) => c.symbol === ep.symbol) ?? COINS[0], tf }));
      } else {
        // Случайный период за последние ~2 года, закончившийся не позже месяца назад.
        const end = Date.now() - 30 * 86400e3 - Math.random() * 640 * 86400e3;
        list = await fetchKlines('linear', setup.coin.symbol, setup.tf.id, HISTORY + LENGTH, Math.floor(end));
      }
      if (list.length < HISTORY + 50) throw new Error('short');
      setCandles(list);
    } catch {
      setError('Не удалось загрузить историю. Попробуйте другую монету или период.');
    }
    setLoading(false);
  };

  if (candles) return <Session setup={setup} candles={candles} onBack={onBack} onAgain={() => setCandles(null)} />;

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Реплей рынка" subtitle="Торговля на прошлом графике" />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
          Настоящие свечи Bybit из прошлого открываются по одной. Дата скрыта до конца — чтобы не подсказывать исход. Отдельный счёт {fmtNum(START, 0)} USDT,
          основной демо-счёт не меняется.
        </p>
        <section>
          <h2 className="pa-h2">Период</h2>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            <button className="chip" aria-pressed={!setup.episode} onClick={() => setSetup((s) => ({ ...s, episode: null }))}>
              Случайный
            </button>
            {CRASHES.map((c) => (
              <button key={c.id} className="chip" aria-pressed={setup.episode === c.id} onClick={() => setSetup((s) => ({ ...s, episode: c.id }))}>
                {c.title}
              </button>
            ))}
          </div>
          {setup.episode && <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Знаменитый эпизод: монета и таймфрейм — как в разборе. Сможешь ли ты сберечь счёт?</p>}
        </section>
        {!setup.episode && (
          <>
            <section>
              <h2 className="pa-h2">Монета</h2>
              <div className="chips" style={{ flexWrap: 'wrap' }}>
                {COINS.map((c) => (
                  <button key={c.symbol} className="chip" aria-pressed={setup.coin.symbol === c.symbol} onClick={() => setSetup((s) => ({ ...s, coin: c }))}>
                    {c.base}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h2 className="pa-h2">Таймфрейм</h2>
              <div className="chips">
                {TFS.map((t) => (
                  <button key={t.id} className="chip" aria-pressed={setup.tf.id === t.id} onClick={() => setSetup((s) => ({ ...s, tf: t }))}>
                    {t.label}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
        {error && <div className="pf-error">{error}</div>}
        <button className="btn btn-accent btn-block" style={{ height: 48 }} disabled={loading} onClick={start}>
          {loading ? 'Загружаем историю…' : 'Начать реплей'}
        </button>
      </div>
    </div>
  );
}

const MARGINS = [10, 25, 50];
const LEVS = [1, 2, 3, 5, 10];
const STOPS = [1, 2, 3];
const TAKES = [2, 4, 6];

function Session({ setup, candles, onBack, onAgain }: { setup: Setup; candles: Kline[]; onBack(): void; onAgain(): void }) {
  const { addXp } = useLearn();
  const instr: Instr = useMemo(() => ({ market: 'fut', symbol: setup.coin.symbol, base: setup.coin.base, dp: setup.coin.dp }), [setup.coin]);
  const key = priceKey('fut', instr.symbol);
  const [idx, setIdx] = useState(HISTORY - 1); // последняя видимая свеча
  const [acc, setAcc] = useState<Account>(() => ({ ...newAccount(START), syncedAt: candles[HISTORY - 1].time }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [margin, setMargin] = useState(10);
  const [lev, setLev] = useState(3);
  const [stop, setStop] = useState<number | null>(2);
  const [take, setTake] = useState<number | null>(4);
  const [msg, setMsg] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const ctxRef = useRef<Record<number, ReviewCtx>>({}); // тренд на момент входа: время входа → контекст
  const last = candles.length - 1;
  const now = candles[idx];
  const price = now.close;

  // Шаг: следующая свеча, проверка стопов, тейков и ликвидаций.
  const step = () => {
    if (idx >= last) return;
    const k = candles[idx + 1];
    const r = processTicks(acc, key, [{ t: k.time, high: k.high, low: k.low }]);
    if (r.events.length) {
      setMsg(r.events.map((e) => e.text).join(' · '));
      hapticNotify(r.events.some((e) => e.tone === 'bad') ? 'error' : 'warning');
    }
    setAcc({ ...r.acc, syncedAt: k.time });
    setIdx(idx + 1);
  };
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!playing || finished) return;
    const t = window.setInterval(() => stepRef.current(), 1000 / speed);
    return () => window.clearInterval(t);
  }, [playing, speed, finished]);
  useEffect(() => {
    if (idx >= last && !finished) finish();
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = () => {
    haptic();
    try {
      const eq = equity(acc, { [key]: price });
      const sl = stop ? price * (side === 'long' ? 1 - stop / 100 : 1 + stop / 100) : undefined;
      const tp = take ? price * (side === 'long' ? 1 + take / 100 : 1 - take / 100) : undefined;
      const r = futOpen(acc, instr, { side, type: 'market', price, margin: (eq * margin) / 100, lev, tp, sl, note: 'реплей' } /* в реплее нет поля плана — критерий «план» не штрафуем */, now.time);
      // Тренд по EMA 200 на момент входа — для разбора сделки.
      const closes = candles.slice(0, idx + 1).map((c) => c.close);
      const e200 = closes.length >= 200 ? lastOf(ema(closes, 200)) : null;
      if (e200 !== null) {
        const d = (price - e200) / e200;
        ctxRef.current[now.time] = { trend: Math.abs(d) < 0.002 ? 0 : (d > 0) === (side === 'long') ? 1 : -1 };
      }
      setAcc(r.acc);
      setMsg(r.events[0]?.text ?? null);
    } catch (e) {
      setMsg(e instanceof DemoError ? e.message : 'Не получилось открыть сделку');
    }
  };

  const closeAll = (a: Account, px: number, t: number) => a.positions.reduce((cur, p) => closePosition(cur, p.id, px, 'close', t).acc, a);

  const finish = () => {
    setPlaying(false);
    const closed = closeAll(acc, candles[idx].close, candles[idx].time);
    setAcc(closed);
    setFinished(true);
    addXp(XP);
    track({ k: 'replay', ret: (equity(closed, {}) / START - 1) * 100 });
  };

  const eq = equity(acc, { [key]: price });
  const pos = acc.positions;
  const lines: ChartLine[] = pos.flatMap((p) => [
    { price: p.entry, color: '#ECEEF2', title: `Вход ${p.side === 'long' ? 'лонг' : 'шорт'}` },
    ...(p.sl ? [{ price: p.sl, color: '#FFB547', title: 'Стоп' }] : []),
    ...(p.tp ? [{ price: p.tp, color: '#2DBE8C', title: 'Тейк' }] : []),
    { price: p.liq, color: '#F0566B', title: 'Ликв.' },
  ]);
  const visible = candles.slice(Math.max(0, idx + 1 - WINDOW), idx + 1);
  const markers: ChartMarker[] = acc.history
    .filter((h) => h.t >= visible[0].time)
    .map((h) => ({
      time: h.t,
      text: h.kind === 'open' ? (h.side === 'long' ? 'Л' : 'Ш') : h.kind === 'tp' ? 'T' : h.kind === 'sl' ? 'S' : h.kind === 'liq' ? 'L' : '×',
      color: h.kind === 'open' ? '#5BD1FF' : (h.pnl ?? 0) >= 0 ? '#2DBE8C' : '#F0566B',
      position: h.kind === 'open' ? (h.side === 'long' ? 'belowBar' : 'aboveBar') : 'aboveBar',
      shape: h.kind === 'open' ? (h.side === 'long' ? 'arrowUp' : 'arrowDown') : 'circle',
    }));

  if (finished) return <Results acc={acc} candles={candles} setup={setup} ctx={ctxRef.current} onBack={onBack} onAgain={onAgain} />;

  return (
    <div className="screen">
      <TopBar onBack={onBack} title={`Реплей · ${setup.coin.base} ${setup.tf.label}`} subtitle={`Свеча ${idx + 1 - HISTORY} из ${last + 1 - HISTORY} · дата скрыта`} />
      <div className="scroll" style={{ padding: '8px 8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="rp-bar num">
          <span>
            Счёт <b>{fmtNum(eq, 2)}</b>
          </span>
          <span className={eq >= START ? 'up' : 'down'}>{fmtPct((eq / START - 1) * 100)}</span>
          <span>Цена {fmtNum(price, instr.dp)}</span>
        </div>
        <StaticChart candles={visible} precision={instr.dp} lines={lines} markers={markers} height={280} hideTime />
        <div className="rp-controls">
          <button className="btn btn-accent" onClick={() => setPlaying(!playing)} style={{ minWidth: 92 }}>
            {playing ? '⏸ Пауза' : '▶ Пуск'}
          </button>
          <button className="btn" onClick={() => !playing && step()} disabled={playing}>
            +1 свеча
          </button>
          {SPEEDS.map((s) => (
            <button key={s} className="chip" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
              ×{s}
            </button>
          ))}
        </div>
        {msg && <div className="rp-msg">{msg}</div>}

        {pos.length > 0 ? (
          <section className="card pf-section">
            {pos.map((p) => {
              const pnl = (p.side === 'long' ? price - p.entry : p.entry - price) * p.qty;
              return (
                <div key={p.id} className="ad-row">
                  <span>
                    {p.side === 'long' ? 'Лонг' : 'Шорт'} {p.lev}x
                  </span>
                  <span className={`num ${pnl >= 0 ? 'up' : 'down'}`}>
                    {pnl >= 0 ? '+' : '−'}
                    {fmtNum(Math.abs(pnl), 2)}
                  </span>
                  <button className="pt-action" onClick={() => setAcc((a) => closePosition(a, p.id, price, 'close', now.time).acc)}>
                    Закрыть
                  </button>
                </div>
              );
            })}
          </section>
        ) : (
          <section className="card pf-section" aria-label="Новая сделка">
            <div className="seg" role="tablist">
              <button role="tab" aria-selected={side === 'long'} onClick={() => setSide('long')}>
                Лонг ▲
              </button>
              <button role="tab" aria-selected={side === 'short'} onClick={() => setSide('short')}>
                Шорт ▼
              </button>
            </div>
            <Row label="Маржа, % счёта" values={MARGINS} value={margin} onPick={(v) => v && setMargin(v)} fmt={(v) => `${v}%`} />
            <Row label="Плечо" values={LEVS} value={lev} onPick={(v) => v && setLev(v)} fmt={(v) => `${v}x`} />
            <Row label="Стоп от входа" values={STOPS} value={stop} onPick={setStop} fmt={(v) => `${v}%`} allowNone />
            <Row label="Тейк от входа" values={TAKES} value={take} onPick={setTake} fmt={(v) => `${v}%`} allowNone />
            <button className="btn btn-block" style={{ height: 46, background: side === 'long' ? 'var(--up)' : 'var(--down)', borderColor: 'transparent', color: 'var(--bg)' }} onClick={open}>
              Открыть {side === 'long' ? 'лонг' : 'шорт'} {lev}x по {fmtNum(price, instr.dp)}
            </button>
          </section>
        )}
        <button className="btn btn-block" style={{ height: 42 }} onClick={finish}>
          Завершить и посмотреть итоги
        </button>
      </div>
    </div>
  );
}

function Row({ label, values, value, onPick, fmt, allowNone }: { label: string; values: number[]; value: number | null; onPick(v: number | null): void; fmt(v: number): string; allowNone?: boolean }) {
  return (
    <div>
      <small className="muted" style={{ fontSize: 12 }}>{label}</small>
      <div className="chips" style={{ marginTop: 4 }}>
        {allowNone && (
          <button className="chip" aria-pressed={value === null} onClick={() => onPick(null)}>
            нет
          </button>
        )}
        {values.map((v) => (
          <button key={v} className="chip" aria-pressed={value === v} onClick={() => onPick(v)}>
            {fmt(v)}
          </button>
        ))}
      </div>
    </div>
  );
}

const BEST_KEY = 'replay_best';

function Results({ acc, candles, setup, ctx, onBack, onAgain }: { acc: Account; candles: Kline[]; setup: Setup; ctx: Record<number, ReviewCtx>; onBack(): void; onAgain(): void }) {
  const eq = equity(acc, {});
  const ret = (eq / START - 1) * 100;
  const closes = acc.history.filter((h) => ['close', 'tp', 'sl', 'liq'].includes(h.kind)).reverse();
  const reviews = closes.map((h: HistoryItem) => ({ h, r: gradeTrade(h, h.opened ? ctx[h.opened] : undefined) }));
  const hold = (candles[candles.length - 1].close / candles[HISTORY - 1].close - 1) * 100;
  const [best, setBest] = useState<number | null>(null);
  useEffect(() => {
    storageGet(BEST_KEY).then((v) => {
      const prev = v ? Number(v) : null;
      setBest(prev);
      if (closes.length && (prev === null || ret > prev)) storageSet(BEST_KEY, String(ret));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const from = new Date(candles[HISTORY - 1].time).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  const to = new Date(candles[candles.length - 1].time).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Итоги реплея" subtitle={`${setup.coin.base} ${setup.tf.label} · ${from} — ${to}`} />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <section className="card pf-section">
          <div className="rp-bar num" style={{ fontSize: 15 }}>
            <span>
              Итог <b>{fmtNum(eq, 2)}</b>
            </span>
            <span className={ret >= 0 ? 'up' : 'down'}>{fmtPct(ret)}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
            Если бы просто купил и держал — {fmtPct(hold)}. Сделок: {closes.length}. +{XP} XP за реплей.
            {best !== null && closes.length > 0 && ` Лучший прошлый результат: ${fmtPct(best)}.`}
          </p>
        </section>
        {reviews.length === 0 && <div className="state">Сделок не было. Пропуск — тоже решение, но попробуй найти хотя бы одну сделку по плану.</div>}
        {reviews.map(({ h, r }) => (
          <section key={h.id} className="card ad-user">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <b>
                <span className={`rv-badge rv-badge--${r.grade}`} style={{ marginRight: 8 }}>
                  {r.grade}
                </span>
                {r.title}
              </b>
              <span className={`num ${(h.pnl ?? 0) >= 0 ? 'up' : 'down'}`}>
                {(h.pnl ?? 0) >= 0 ? '+' : '−'}
                {fmtNum(Math.abs(h.pnl ?? 0), 2)}
              </span>
            </div>
            <small className="muted" style={{ lineHeight: 1.45 }}>
              {r.tip}
            </small>
          </section>
        ))}
        <button className="btn btn-accent btn-block" style={{ height: 46 }} onClick={onAgain}>
          Новый реплей
        </button>
      </div>
    </div>
  );
}
