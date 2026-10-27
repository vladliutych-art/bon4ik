import { api, canCallServer } from '../account/api';
import { RealOrder } from './RealOrder';
import { useEffect, useMemo, useState } from 'react';
import { marketCategory, useInstrument, useTicker, type Market } from '../bybit/hooks';
import { displayBase } from '../catalog';
import { FuturesLock } from '../components/FuturesLock';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/TopBar';
import { useDemo } from '../demo/DemoProvider';
import { DemoError, futOpen, spotBuy, spotSell, type OrderType } from '../demo/engine';
import { equity, priceKey, type FutSide, type Instr } from '../demo/model';
import { amountInUsdt, orderHint, orderMetrics, orderProblem, orderSummary, orderWarnings, parseNum, parseOptNum, percentAmount, type Side, type SummaryRow } from '../demo/orderForm';
import { tradeStats } from '../demo/stats';
import { useLearn } from '../learn/LearnProvider';
import { track } from '../learn/track';
import { decimalsFromTick, fmtNum, fmtQty } from '../format';
import { haptic } from '../telegram';
import './order.css';

export type OrderIntent = 'buy' | 'sell';

interface Props {
  market: Market;
  symbol: string;
  intent: OrderIntent;
  onBack(): void;
  onDone(): void;
  onExtern(): void;
  onOpenLearn(): void;
}

const LEVERAGES = [1, 2, 3, 5, 10, 20, 50, 100];
const PERCENTS = [10, 25, 50, 100];

// Экран ордера: демо по умолчанию; если подключён ключ Bybit — переключатель на реальный счёт.
export function Order(props: Props) {
  const [real, setReal] = useState<{ connected: boolean; readOnly?: boolean; net?: 'main' | 'test' | 'demo' } | null>(null);
  const [mode, setMode] = useState<'demo' | 'real'>('demo');
  useEffect(() => {
    if (canCallServer) api<{ connected: boolean; readOnly?: boolean; net?: 'main' | 'test' | 'demo' }>('real').then(setReal, () => {});
  }, []);
  const can = !!real?.connected && !real.readOnly && props.market !== 'stocks';
  if (mode === 'real' && can) return <RealOrder market={props.market} symbol={props.symbol} intent={props.intent} onBack={props.onBack} onDone={props.onDone} onSwitch={() => setMode('demo')} net={real?.net} />;
  return <DemoOrder {...props} onSwitch={can ? () => setMode('real') : undefined} />;
}

// Форма демо-ордера. Расчёты — в demo/orderForm.ts, здесь состояние полей, отправка и разметка.
function DemoOrder({ market, symbol, intent, onBack, onDone, onExtern, onOpenLearn, onSwitch }: Props & { onSwitch?(): void }) {
  const fut = market === 'fut';
  const category = marketCategory[market];
  const inst = useInstrument(category, symbol);
  const ticker = useTicker(category, symbol);
  const { acc, act, prices } = useDemo();
  const { futuresOpen, academyOn } = useLearn();

  const base = inst?.baseCoin || symbol.replace(/USDT$/, '');
  const shown = displayBase(base, market === 'stocks');
  const dp = decimalsFromTick(inst?.priceFilter.tickSize);
  const maxLev = Number(inst?.leverageFilter?.maxLeverage) || 100;
  const last = ticker ? Number(ticker.lastPrice) : 0;
  const instr: Instr = { market, symbol, base: shown, dp };

  const [side, setSide] = useState<Side>(intent);
  const [type, setType] = useState<OrderType>('market');
  const [priceStr, setPriceStr] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [pct, setPct] = useState<number | null>(null);
  const [lev, setLev] = useState(10);
  const [tpStr, setTpStr] = useState('');
  const [slStr, setSlStr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState('');
  // В режиме академии фьючерсная сделка — только с планом и стоп-лоссом.
  const planRequired = academyOn && fut;

  // Список плеч зависит от монеты: у некоторых максимум ниже 100x.
  const levs = LEVERAGES.filter((l) => l <= maxLev);
  useEffect(() => {
    if (lev > maxLev) setLev(levs[levs.length - 1] || 1);
  }, [maxLev]); // eslint-disable-line react-hooks/exhaustive-deps

  // Цена лимитки по умолчанию — текущая.
  useEffect(() => {
    if (type === 'limit' && !priceStr && last) setPriceStr(last.toFixed(dp));
  }, [type, last]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = { fut, side, type };
  const futSide: FutSide = side === 'buy' ? 'long' : 'short';
  const holding = acc?.holdings.find((h) => h.symbol === symbol);
  const price = type === 'market' ? last : parseNum(priceStr);
  const amount = parseNum(amountStr);
  const tp = parseOptNum(tpStr);
  const sl = parseOptNum(slStr);
  const amountUnit = amountInUsdt(shape) ? 'USDT' : shown;
  const amountLabel = fut ? 'Маржа (ваши деньги)' : side === 'buy' ? 'Сумма покупки' : 'Количество к продаже';
  const available = amountInUsdt(shape) ? acc?.balance ?? 0 : holding?.qty ?? 0;

  // Стоимость счёта — с самой свежей ценой этой монеты, даже если общий список цен ещё не обновился.
  const eq = acc ? equity(acc, { ...prices, ...(last ? { [priceKey(market, symbol)]: last } : {}) }) : 0;
  const metrics = orderMetrics({ ...shape, amount, price, lev, sl, tp, eq });
  // Серия убытков считается по всей истории — только когда предупреждения вообще показываются.
  const lossStreak = acc && amount > 0 && price > 0 ? tradeStats(acc).lossStreak : 0;
  const warnings = acc ? orderWarnings({ ...shape, ...metrics, amount, price, lev, sl, lossStreak }) : [];
  const summary = useMemo(
    () => orderSummary({ fut, side, type, amount, price, lev, sl, tp, shown, dp, holding }),
    [fut, side, price, amount, lev, type, tp, sl, holding, shown, dp],
  );

  const setPercent = (p: number) => {
    setPct(p);
    track({ k: 'ui', id: `pct${p}` });
    haptic();
    setAmountStr(percentAmount({ ...shape, available, pct: p, lev }));
  };

  const submit = () => {
    setError(null);
    const problem = orderProblem({ ...shape, ready: !!acc, price, amount, sl, tp, planRequired, plan });
    if (problem) return setError(problem);
    const note = plan.trim() || undefined;
    try {
      if (fut) act((a) => futOpen(a, instr, { side: futSide, type, price, margin: amount, lev, tp, sl, note }));
      else if (side === 'buy') act((a) => spotBuy(a, instr, type, price, amount, undefined, note));
      else act((a) => spotSell(a, instr, type, price, amount, undefined, note));
    } catch (e) {
      // Движок отказывает понятным текстом (не хватает денег, мал объём) — показываем его; остальное — настоящая ошибка.
      if (e instanceof DemoError) return setError(e.message);
      throw e;
    }
    if (note) track({ k: 'note' });
    // Для заданий дня и разборов: что за сделка и насколько она соответствовала правилам.
    track({
      k: 'trade',
      d: {
        m: market,
        sym: symbol,
        side: fut ? futSide : side,
        type,
        usd: fut ? amount : side === 'buy' ? amount : amount * price,
        pct: metrics.pctOfEq,
        lev: fut ? lev : undefined,
        sl: sl !== undefined,
        tp: tp !== undefined,
        risk: metrics.riskPct,
        rr: metrics.rr,
        below: type === 'limit' && side === 'buy' && last > 0 && price < last,
      },
    });
    onDone();
  };

  if (fut && !futuresOpen) {
    return (
      <div className="screen">
        <TopBar onBack={onBack} title={`${shown}/USDT · фьючерс`} />
        <div className="scroll">
          <FuturesLock onExtern={onExtern} onOpenLearn={onOpenLearn} />
        </div>
      </div>
    );
  }

  const ctaLabel = fut ? `${side === 'buy' ? 'Открыть лонг' : 'Открыть шорт'} ${lev}x` : `${side === 'buy' ? 'Купить' : 'Продать'} ${shown}`;
  const accent = side === 'buy' ? 'var(--up)' : 'var(--down)';

  return (
    <div className="screen">
      <TopBar
        onBack={onBack}
        title={`${shown}/USDT · ${fut ? 'фьючерс' : market === 'stocks' ? 'акция' : 'спот'}`}
        subtitle={last ? <span className="num">{fmtNum(last, dp)} USDT</span> : 'загружаем цену…'}
        right={<ModePill onSwitch={onSwitch} />}
      />

      <div className="scroll or-body">
        <SideTabs
          fut={fut}
          side={side}
          onSide={(s) => {
            // Сумма для покупки и продажи вводится в разных единицах — старую не переносим.
            setSide(s);
            setAmountStr('');
            setPct(null);
            setError(null);
          }}
        />
        <TypeTabs type={type} onType={setType} />
        <PriceField type={type} value={priceStr} onChange={setPriceStr} />
        <AmountField
          label={`${amountLabel}, ${amountUnit}`}
          value={amountStr}
          onChange={(v) => {
            setAmountStr(v);
            setPct(null);
          }}
          availableText={amountUnit === 'USDT' ? `${fmtNum(available, 2)} USDT` : `${fmtQty(available)} ${shown}`}
          pct={pct}
          onPercent={setPercent}
        />
        {fut && <FuturesFields levs={levs} lev={lev} onLev={setLev} tp={tpStr} onTp={setTpStr} sl={slStr} onSl={setSlStr} />}
        <Summary rows={summary} />
        <PlanField required={planRequired} value={plan} onChange={setPlan} />
        {warnings.length > 0 && (
          <div className="or-warn" role="status">
            {warnings.map((w) => (
              <div key={w}>⚠ {w}</div>
            ))}
          </div>
        )}
        <div className="note">
          <Icon name="info" size={18} />
          <span>{orderHint({ ...shape, lev })}</span>
        </div>
      </div>

      <div className="bottombar">
        {error && (
          <div className="or-error" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-block" style={{ background: accent, borderColor: accent, color: 'var(--bg)' }} onClick={submit} data-tour="order-submit">
          {ctaLabel} · демо
        </button>
      </div>
    </div>
  );
}

// Метка «ДЕМО»; если подключён реальный счёт — она же переключатель.
function ModePill({ onSwitch }: { onSwitch?(): void }) {
  if (!onSwitch)
    return (
      <span className="pill-demo" style={{ marginRight: 12 }}>
        ДЕМО
      </span>
    );
  return (
    <button className="pill-demo" style={{ marginRight: 12, border: 0, cursor: 'pointer' }} onClick={onSwitch} aria-label="Переключить на реальный счёт">
      ДЕМО ⇄ РЕАЛ
    </button>
  );
}

function SideTabs({ fut, side, onSide }: { fut: boolean; side: Side; onSide(s: Side): void }) {
  const labels = fut ? ['Лонг ▲', 'Шорт ▼'] : ['Купить', 'Продать'];
  return (
    <div className="or-sides">
      {(['buy', 'sell'] as const).map((s, i) => (
        <button key={s} className={`or-side or-side--${s}`} aria-pressed={side === s} onClick={() => onSide(s)}>
          {labels[i]}
        </button>
      ))}
    </div>
  );
}

function TypeTabs({ type, onType }: { type: OrderType; onType(t: OrderType): void }) {
  return (
    <div className="underline-tabs" role="tablist">
      {(['market', 'limit'] as const).map((t) => (
        <button key={t} role="tab" aria-selected={type === t} onClick={() => onType(t)}>
          {t === 'market' ? 'Рыночный' : 'Лимитный'}
        </button>
      ))}
    </div>
  );
}

function PriceField({ type, value, onChange }: { type: OrderType; value: string; onChange(v: string): void }) {
  if (type === 'limit')
    return (
      <label className="or-field">
        <span>Цена, USDT</span>
        <input className="num" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    );
  return (
    <div className="or-field or-field--static">
      <span>Цена</span>
      <b>по рынку · сразу</b>
    </div>
  );
}

function AmountField(p: { label: string; value: string; onChange(v: string): void; availableText: string; pct: number | null; onPercent(v: number): void }) {
  return (
    <div>
      <label className="or-field">
        <span>{p.label}</span>
        <input className="num" inputMode="decimal" placeholder="0" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
      </label>
      <div className="or-avail num">Доступно: {p.availableText}</div>
      <div className="or-pcts">
        {PERCENTS.map((v) => (
          <button key={v} className="chip" aria-pressed={p.pct === v} onClick={() => p.onPercent(v)} data-tour={`order-pct${v}`}>
            {v}%
          </button>
        ))}
      </div>
    </div>
  );
}

function FuturesFields(p: { levs: number[]; lev: number; onLev(l: number): void; tp: string; onTp(v: string): void; sl: string; onSl(v: string): void }) {
  return (
    <>
      <div>
        <div className="or-label">
          Кредитное плечо <b className="num">{p.lev}x</b>
        </div>
        <div className="or-levs">
          {p.levs.map((l) => (
            <button key={l} className="chip num" aria-pressed={p.lev === l} onClick={() => p.onLev(l)}>
              {l}x
            </button>
          ))}
        </div>
      </div>
      <div className="or-tpsl">
        <label className="or-field">
          <span>Тейк-профит</span>
          <input className="num" inputMode="decimal" placeholder="необязательно" value={p.tp} onChange={(e) => p.onTp(e.target.value)} />
        </label>
        <label className="or-field">
          <span>Стоп-лосс</span>
          <input className="num" inputMode="decimal" placeholder="рекомендуем" value={p.sl} onChange={(e) => p.onSl(e.target.value)} />
        </label>
      </div>
    </>
  );
}

function Summary({ rows }: { rows: SummaryRow[] }) {
  if (!rows.length) return null;
  return (
    <dl className="or-summary num">
      {rows.map(([k, v, tone]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className={tone}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function PlanField({ required, value, onChange }: { required: boolean; value: string; onChange(v: string): void }) {
  return (
    <label className="or-plan">
      <span>План сделки{required ? ' (обязательно в режиме академии)' : ' — по желанию'}</span>
      <textarea maxLength={140} rows={2} placeholder="Почему вхожу? Где идея отменяется? Что делаю, если цена пойдёт против?" value={value} onChange={(e) => onChange(e.target.value)} />
      <small>План попадёт в журнал сделок — потом сравните его с тем, что вышло.</small>
    </label>
  );
}
