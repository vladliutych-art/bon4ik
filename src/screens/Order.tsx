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
import { MAKER_FEE, SPOT_FEE, TAKER_FEE, equity, liquidationPrice, priceKey, type FutSide, type Instr } from '../demo/model';
import { tradeStats } from '../demo/stats';
import { useLearn } from '../learn/LearnProvider';
import { track } from '../learn/track';
import { decimalsFromTick, fmtNum, fmtPct, fmtQty } from '../format';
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

const num = (s: string) => {
  const v = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
const optNum = (s: string) => (s.trim() ? num(s) : undefined);

// Экран ордера: демо по умолчанию; если подключён ключ Bybit — переключатель на реальный счёт.
export function Order(props: Props) {
  const [real, setReal] = useState<{ connected: boolean; readOnly?: boolean } | null>(null);
  const [mode, setMode] = useState<'demo' | 'real'>('demo');
  useEffect(() => {
    if (canCallServer) api<{ connected: boolean; readOnly?: boolean }>('real').then(setReal, () => {});
  }, []);
  const can = !!real?.connected && !real.readOnly && props.market !== 'stocks';
  if (mode === 'real' && can) return <RealOrder market={props.market} symbol={props.symbol} intent={props.intent} onBack={props.onBack} onDone={props.onDone} onSwitch={() => setMode('demo')} />;
  return <DemoOrder {...props} onSwitch={can ? () => setMode('real') : undefined} />;
}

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

  const [side, setSide] = useState<'buy' | 'sell'>(intent);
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

  const levs = LEVERAGES.filter((l) => l <= maxLev);
  useEffect(() => {
    if (lev > maxLev) setLev(levs[levs.length - 1] || 1);
  }, [maxLev]);

  // Цена лимитки по умолчанию — текущая.
  useEffect(() => {
    if (type === 'limit' && !priceStr && last) setPriceStr(last.toFixed(dp));
  }, [type, last]);

  const futSide: FutSide = side === 'buy' ? 'long' : 'short';
  const holding = acc?.holdings.find((h) => h.symbol === symbol);
  const balance = acc?.balance ?? 0;
  const price = type === 'market' ? last : num(priceStr);
  const amount = num(amountStr);

  // Что вводим: сумму в USDT (покупка спот), количество монет (продажа спот) или маржу (фьючерсы).
  const amountUnit = fut || side === 'buy' ? 'USDT' : shown;
  const amountLabel = fut ? 'Маржа (ваши деньги)' : side === 'buy' ? 'Сумма покупки' : 'Количество к продаже';
  const available = fut || side === 'buy' ? balance : holding?.qty ?? 0;

  const setPercent = (p: number) => {
    setPct(p);
    track({ k: 'ui', id: `pct${p}` });
    haptic();
    let v: number;
    if (!fut && side === 'sell') v = available * (p / 100);
    else if (fut) v = (available * (p / 100)) / (1 + lev * (type === 'market' ? TAKER_FEE : MAKER_FEE));
    else v = (available * (p / 100)) / (1 + SPOT_FEE);
    setAmountStr(v > 0 ? (amountUnit === 'USDT' ? Math.floor(v * 100) / 100 : Number(v.toPrecision(8))).toString() : '');
  };

  const tp = optNum(tpStr);
  const sl = optNum(slStr);

  // Метрики сделки: доля от счёта, риск до стопа, соотношение прибыль/риск.
  const eq = acc ? equity(acc, { ...prices, ...(last ? { [priceKey(market, symbol)]: last } : {}) }) : 0;
  const positionUsd = fut ? amount * lev : side === 'buy' ? amount : amount * price;
  const pctOfEq = eq > 0 && positionUsd > 0 ? (positionUsd / eq) * 100 : 0;
  const qtyFut = fut && price > 0 ? (amount * lev) / price : 0;
  const riskUsd = fut && sl && sl > 0 ? Math.abs(price - sl) * qtyFut : undefined;
  const riskPct = riskUsd !== undefined && eq > 0 ? (riskUsd / eq) * 100 : undefined;
  const rr = fut && sl && tp && Math.abs(price - sl) > 0 ? Math.abs(tp - price) / Math.abs(price - sl) : undefined;

  const warnings: string[] = [];
  if (acc && amount > 0 && price > 0) {
    if (fut && !sl) warnings.push('Без стоп-лосса убыток ограничен только ликвидацией — это вся маржа.');
    if (riskPct !== undefined && riskPct > 2) warnings.push(`Риск до стопа — ${riskPct.toFixed(1)}% счёта. Рекомендуемый максимум — 1–2%.`);
    if (rr !== undefined && rr < 1.5) warnings.push(`Прибыль/риск 1:${rr.toFixed(1)} — меньше рекомендуемых 1:2.`);
    if (fut && lev >= 20) warnings.push(`Плечо ${lev}x: ликвидация уже при движении ~${(100 / lev).toFixed(1)}% против вас.`);
    if (!fut && side === 'buy' && pctOfEq > 25) warnings.push(`В одну монету уходит ${pctOfEq.toFixed(0)}% счёта — подумайте о диверсификации.`);
    if (tradeStats(acc).lossStreak >= 3) warnings.push('Три убытка подряд. Может, сделать паузу и перечитать торговый план?');
  }

  const summary = useMemo(() => {
    const rows: [string, string, string?][] = [];
    if (!(price > 0) || !(amount > 0)) return rows;
    if (fut) {
      const notional = amount * lev;
      const qty = notional / price;
      const fee = notional * (type === 'market' ? TAKER_FEE : MAKER_FEE);
      rows.push(['Размер позиции', `${fmtNum(notional, 2)} USDT ≈ ${fmtQty(qty)} ${shown}`]);
      rows.push(['Комиссия', `${fmtNum(fee, 2)} USDT`]);
      rows.push(['Цена ликвидации', fmtNum(liquidationPrice(futSide, price, lev), dp), 'warn']);
      if (sl && sl > 0) {
        const loss = Math.abs(sl - price) * qty;
        rows.push(['Риск до стоп-лосса', `−${fmtNum(loss, 2)} USDT (${fmtPct((loss / amount) * 100).replace('+', '')} маржи)`, 'down']);
      }
      if (tp && tp > 0) rows.push(['Прибыль до тейк-профита', `+${fmtNum(Math.abs(tp - price) * qty, 2)} USDT`, 'up']);
    } else if (side === 'buy') {
      rows.push(['Получите', `≈ ${fmtQty(amount / price)} ${shown}`]);
      rows.push(['Комиссия 0.1%', `${fmtNum(amount * SPOT_FEE, 2)} USDT`]);
      rows.push(['Спишется', `${fmtNum(amount * (1 + SPOT_FEE), 2)} USDT`]);
    } else {
      const proceeds = amount * price;
      rows.push(['Получите', `≈ ${fmtNum(proceeds * (1 - SPOT_FEE), 2)} USDT`]);
      rows.push(['Комиссия 0.1%', `${fmtNum(proceeds * SPOT_FEE, 2)} USDT`]);
      if (holding) {
        const pnl = (price - holding.avg) * amount - proceeds * SPOT_FEE;
        rows.push(['Результат сделки', `${pnl >= 0 ? '+' : '−'}${fmtNum(Math.abs(pnl), 2)} USDT`, pnl >= 0 ? 'up' : 'down']);
      }
    }
    return rows;
  }, [fut, side, price, amount, lev, type, tp, sl, holding, shown, dp, futSide]);

  const hint = fut
    ? `С плечом ${lev}x движение цены на ~${(100 / lev).toFixed(lev >= 10 ? 1 : 0)}% против вас съест всю маржу. Ставьте стоп-лосс.`
    : side === 'buy'
      ? type === 'limit'
        ? 'Лимитный ордер ждёт вашу цену. Не дошла цена — деньги вернутся при отмене.'
        : 'Спот — вы покупаете саму монету. Ликвидации нет, но цена может упасть.'
      : 'Продавая дешевле цены покупки, вы фиксируете убыток.';

  const submit = () => {
    setError(null);
    try {
      if (!acc) throw new DemoError('Демо-счёт ещё загружается');
      if (!(price > 0)) throw new DemoError(type === 'limit' ? 'Укажите цену' : 'Нет текущей цены — проверьте связь');
      if (!(amount > 0)) throw new DemoError(fut ? 'Укажите маржу' : side === 'buy' ? 'Укажите сумму' : 'Укажите количество');
      if (tp !== undefined && !(tp > 0)) throw new DemoError('Проверьте тейк-профит');
      if (sl !== undefined && !(sl > 0)) throw new DemoError('Проверьте стоп-лосс');
      if (planRequired && sl === undefined) throw new DemoError('В режиме академии поставьте стоп-лосс — где ваша идея отменяется');
      if (planRequired && plan.trim().length < 10) throw new DemoError('Запишите план сделки: почему входите и что делаете, если цена пойдёт против');
      const note = plan.trim() || undefined;
      if (fut) act((a) => futOpen(a, instr, { side: futSide, type, price, margin: amount, lev, tp, sl, note }));
      else if (side === 'buy') act((a) => spotBuy(a, instr, type, price, amount, undefined, note));
      else act((a) => spotSell(a, instr, type, price, amount, undefined, note));
      if (note) track({ k: 'note' });
      track({
        k: 'trade',
        d: {
          m: market,
          sym: symbol,
          side: fut ? futSide : side,
          type,
          usd: fut ? amount : side === 'buy' ? amount : amount * price,
          pct: pctOfEq,
          lev: fut ? lev : undefined,
          sl: sl !== undefined,
          tp: tp !== undefined,
          risk: riskPct,
          rr,
          below: type === 'limit' && side === 'buy' && last > 0 && price < last,
        },
      });
      onDone();
    } catch (e) {
      if (e instanceof DemoError) setError(e.message);
      else throw e;
    }
  };

  const sideLabels = fut ? ['Лонг ▲', 'Шорт ▼'] : ['Купить', 'Продать'];
  const ctaLabel = fut ? `${side === 'buy' ? 'Открыть лонг' : 'Открыть шорт'} ${lev}x` : `${side === 'buy' ? 'Купить' : 'Продать'} ${shown}`;
  const accent = side === 'buy' ? 'var(--up)' : 'var(--down)';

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

  return (
    <div className="screen">
      <TopBar
        onBack={onBack}
        title={`${shown}/USDT · ${fut ? 'фьючерс' : market === 'stocks' ? 'акция' : 'спот'}`}
        subtitle={last ? <span className="num">{fmtNum(last, dp)} USDT</span> : 'загружаем цену…'}
        right={
          onSwitch ? (
            <button className="pill-demo" style={{ marginRight: 12, border: 0, cursor: 'pointer' }} onClick={onSwitch} aria-label="Переключить на реальный счёт">
              ДЕМО ⇄ РЕАЛ
            </button>
          ) : (
            <span className="pill-demo" style={{ marginRight: 12 }}>
              ДЕМО
            </span>
          )
        }
      />

      <div className="scroll or-body">
        <div className="or-sides">
          {(['buy', 'sell'] as const).map((s, i) => (
            <button
              key={s}
              className={`or-side or-side--${s}`}
              aria-pressed={side === s}
              onClick={() => {
                setSide(s);
                setAmountStr('');
                setPct(null);
                setError(null);
              }}
            >
              {sideLabels[i]}
            </button>
          ))}
        </div>

        <div className="underline-tabs" role="tablist">
          {(['market', 'limit'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={type === t} onClick={() => setType(t)}>
              {t === 'market' ? 'Рыночный' : 'Лимитный'}
            </button>
          ))}
        </div>

        {type === 'limit' ? (
          <label className="or-field">
            <span>Цена, USDT</span>
            <input className="num" inputMode="decimal" value={priceStr} onChange={(e) => setPriceStr(e.target.value)} />
          </label>
        ) : (
          <div className="or-field or-field--static">
            <span>Цена</span>
            <b>по рынку · сразу</b>
          </div>
        )}

        <div>
          <label className="or-field">
            <span>
              {amountLabel}, {amountUnit}
            </span>
            <input
              className="num"
              inputMode="decimal"
              placeholder="0"
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setPct(null);
              }}
            />
          </label>
          <div className="or-avail num">
            Доступно: {amountUnit === 'USDT' ? `${fmtNum(available, 2)} USDT` : `${fmtQty(available)} ${shown}`}
          </div>
          <div className="or-pcts">
            {PERCENTS.map((p) => (
              <button key={p} className="chip" aria-pressed={pct === p} onClick={() => setPercent(p)} data-tour={`order-pct${p}`}>
                {p}%
              </button>
            ))}
          </div>
        </div>

        {fut && (
          <>
            <div>
              <div className="or-label">
                Кредитное плечо <b className="num">{lev}x</b>
              </div>
              <div className="or-levs">
                {levs.map((l) => (
                  <button key={l} className="chip num" aria-pressed={lev === l} onClick={() => setLev(l)}>
                    {l}x
                  </button>
                ))}
              </div>
            </div>
            <div className="or-tpsl">
              <label className="or-field">
                <span>Тейк-профит</span>
                <input className="num" inputMode="decimal" placeholder="необязательно" value={tpStr} onChange={(e) => setTpStr(e.target.value)} />
              </label>
              <label className="or-field">
                <span>Стоп-лосс</span>
                <input className="num" inputMode="decimal" placeholder="рекомендуем" value={slStr} onChange={(e) => setSlStr(e.target.value)} />
              </label>
            </div>
          </>
        )}

        {summary.length > 0 && (
          <dl className="or-summary num">
            {summary.map(([k, v, tone]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={tone}>{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <label className="or-plan">
          <span>
            План сделки{planRequired ? ' (обязательно в режиме академии)' : ' — по желанию'}
          </span>
          <textarea
            maxLength={140}
            rows={2}
            placeholder="Почему вхожу? Где идея отменяется? Что делаю, если цена пойдёт против?"
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          />
          <small>План попадёт в журнал сделок — потом сравните его с тем, что вышло.</small>
        </label>

        {warnings.length > 0 && (
          <div className="or-warn" role="status">
            {warnings.map((w) => (
              <div key={w}>⚠ {w}</div>
            ))}
          </div>
        )}

        <div className="note">
          <Icon name="info" size={18} />
          <span>{hint}</span>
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
