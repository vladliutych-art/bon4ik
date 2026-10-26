import { useEffect, useRef, useState } from 'react';
import { api } from '../account/api';
import { marketCategory, useTicker, type Market } from '../bybit/hooks';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { confirmDialog, haptic, hapticNotify } from '../telegram';
import './profile.css';
import './real.css';

interface Plan {
  ok: boolean;
  problems: string[];
  qty: string;
  qtyIsQuote: boolean;
  price: number;
  notional: number;
  margin: number;
  lev: number;
  fee: number;
  risk: number | null;
  riskPct: number | null;
  equity: number;
  base: string;
  limits: { lev: number; pct: number; dailyLoss: number };
  dayLeft: number | null;
}

const LEVS = [1, 2, 3, 5, 10];
const PCTS = [5, 10, 20];
const STOPS = [1, 2, 3, 5];
const TAKES = [2, 4, 6, 10];

const num = (s: string) => {
  const v = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : undefined;
};
// Знаков после запятой для цены: крупные монеты — меньше, мелкие — больше.
const pdp = (p: number) => (p >= 1000 ? 1 : p >= 10 ? 2 : p >= 1 ? 4 : 6);
const newLinkId = () => `b4${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

interface Props {
  market: Market;
  symbol: string;
  intent: 'buy' | 'sell';
  onBack(): void;
  onDone(): void;
  onSwitch(): void;
}

// Ордер на реальном счёте Bybit. Все лимиты проверяет сервер; здесь — предпросмотр и подтверждение.
export function RealOrder({ market, symbol, intent, onBack, onDone, onSwitch }: Props) {
  const fut = market === 'fut';
  const category = marketCategory[market] as 'spot' | 'linear';
  const ticker = useTicker(category, symbol);
  const last = ticker ? Number(ticker.lastPrice) : 0;
  const [side, setSide] = useState<'Buy' | 'Sell'>(intent === 'buy' ? 'Buy' : 'Sell');
  const [type, setType] = useState<'Market' | 'Limit'>('Market');
  const [priceStr, setPriceStr] = useState('');
  const [usdtStr, setUsdtStr] = useState('');
  const [lev, setLev] = useState(3);
  const [stopPct, setStopPct] = useState<number | null>(fut ? 2 : null);
  const [takePct, setTakePct] = useState<number | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const linkId = useRef(newLinkId());

  const price = type === 'Limit' ? num(priceStr) : last || undefined;
  const long = side === 'Buy';
  const sl = stopPct && price ? price * (long ? 1 - stopPct / 100 : 1 + stopPct / 100) : undefined;
  const tp = takePct && price ? price * (long ? 1 + takePct / 100 : 1 - takePct / 100) : undefined;
  const req = { category, symbol, side, type, price: type === 'Limit' ? price : undefined, usdt: num(usdtStr), lev: fut ? lev : undefined, sl, tp };
  const key = JSON.stringify({ ...req, price: type === 'Limit' ? price : 'm', sl: stopPct, tp: takePct });
  const keyRef = useRef(key);
  keyRef.current = key;

  // Предпросмотр: сервер считает объём, комиссию, риск и проверяет лимиты.
  // Расчёт привязан к параметрам, для которых он сделан: изменил поле — старый расчёт сразу недействителен,
  // а запоздавший ответ на старые параметры отбрасывается. Иначе можно подтвердить одну сумму и отправить другую.
  const [planKey, setPlanKey] = useState<string | null>(null);
  useEffect(() => {
    setPlan(null);
    setPlanKey(null);
    if (!req.usdt) return;
    let alive = true;
    const t = window.setTimeout(() => {
      api<Plan>('real', { action: 'preview', ...req })
        .then((p) => {
          if (!alive) return;
          setPlan(p);
          setPlanKey(key);
          setError(null);
        })
        .catch((e) => alive && setError(e.message));
    }, 500);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = !!plan && planKey === key;

  // Подсказки сумм: доля от стоимости счёта (её знает предпросмотр).
  const [equity, setEquity] = useState<number | null>(null);
  useEffect(() => {
    api<{ account?: { equity: number } }>('real?view=account').then((r) => setEquity(r.account?.equity ?? null), () => {});
  }, []);

  const send = async () => {
    if (!plan || !plan.ok || !fresh) return;
    const sentKey = key;
    const what = fut ? `${long ? 'Лонг' : 'Шорт'} ${plan.lev}x ${plan.base}` : `${long ? 'Купить' : 'Продать'} ${plan.base}`;
    const lines = [
      `${what} · ${type === 'Market' ? 'по рынку' : `лимит ${fmtNum(plan.price, pdp(plan.price))}`}`,
      `Объём: ${plan.qtyIsQuote ? `${plan.qty} USDT` : `${plan.qty} ${plan.base}`} ≈ ${fmtNum(plan.notional, 2)} USDT`,
      fut ? `Маржа: ${fmtNum(plan.margin, 2)} USDT` : '',
      sl ? `Стоп: ${fmtNum(sl, pdp(sl))} (−${stopPct}%)` : 'Без стопа',
      tp ? `Тейк: ${fmtNum(tp, pdp(tp))} (+${takePct}%)` : '',
      plan.risk !== null ? `Риск до стопа ≈ ${fmtNum(plan.risk, 2)} USDT (${fmtNum(plan.riskPct ?? 0, 2)}% счёта)` : '',
      `Комиссия ≈ ${fmtNum(plan.fee, 2)} USDT`,
      '',
      'Это РЕАЛЬНЫЕ деньги. Отправить ордер на Bybit?',
    ];
    if (!(await confirmDialog(lines.filter(Boolean).join('\n')))) return;
    if (sentKey !== keyRef.current) return; // пока было открыто окно, параметры изменились — нужен новый расчёт
    setBusy(true);
    setError(null);
    try {
      await api('real', { action: 'order', ...req, linkId: linkId.current });
      hapticNotify('success');
      setDone(`Ордер отправлен на Bybit: ${what}`);
      linkId.current = newLinkId();
    } catch (e) {
      hapticNotify('error');
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="screen real-screen">
      <TopBar
        onBack={onBack}
        title={`${symbol.replace(/USDT$/, '')}/USDT · ${fut ? 'фьючерс' : 'спот'}`}
        subtitle={last ? <span className="num">{fmtNum(last, pdp(last))} USDT</span> : 'загружаем цену…'}
        right={
          <button className="pill-demo real-pill" style={{ marginRight: 12 }} onClick={onSwitch} aria-label="Вернуться к демо">
            РЕАЛ ⇄ ДЕМО
          </button>
        }
      />
      <div className="real-banner">РЕАЛЬНЫЕ ДЕНЬГИ</div>
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {done ? (
          <section className="card pf-section">
            <b>✅ {done}</b>
            <p className="pf-p muted">Проверьте ордер в приложении Bybit или на экране «Реальный счёт».</p>
            <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={onDone}>
              Готово
            </button>
            <button className="btn btn-block" style={{ height: 40 }} onClick={() => setDone(null)}>
              Ещё ордер
            </button>
          </section>
        ) : (
          <>
            <div className="seg" role="tablist">
              <button role="tab" aria-selected={long} onClick={() => setSide('Buy')}>
                {fut ? 'Лонг ▲' : 'Купить'}
              </button>
              <button role="tab" aria-selected={!long} onClick={() => setSide('Sell')}>
                {fut ? 'Шорт ▼' : 'Продать'}
              </button>
            </div>
            <div className="chips">
              <button className="chip" aria-pressed={type === 'Market'} onClick={() => setType('Market')}>
                Рыночный
              </button>
              <button className="chip" aria-pressed={type === 'Limit'} onClick={() => setType('Limit')}>
                Лимитный
              </button>
            </div>
            {type === 'Limit' && (
              <label className="pf-field">
                <span>Цена</span>
                <input inputMode="decimal" value={priceStr} placeholder={last ? String(last) : ''} onChange={(e) => setPriceStr(e.target.value)} />
              </label>
            )}
            <label className="pf-field">
              <span>{fut ? 'Маржа, USDT' : long ? 'Сумма покупки, USDT' : 'Сумма продажи, USDT'}</span>
              <input inputMode="decimal" value={usdtStr} onChange={(e) => setUsdtStr(e.target.value)} placeholder="Например, 10" />
            </label>
            {equity !== null && (
              <div className="chips">
                {PCTS.map((p) => (
                  <button
                    key={p}
                    className="chip"
                    onClick={() => {
                      haptic();
                      setUsdtStr(((equity * p) / 100).toFixed(2));
                    }}
                  >
                    {p}% счёта
                  </button>
                ))}
              </div>
            )}
            {fut && (
              <div>
                <small className="muted">Плечо (не больше {plan?.limits.lev ?? 10}x)</small>
                <div className="chips" style={{ marginTop: 4 }}>
                  {LEVS.filter((l) => l <= (plan?.limits.lev ?? 10)).map((l) => (
                    <button key={l} className="chip" aria-pressed={lev === l} onClick={() => setLev(l)}>
                      {l}x
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(fut || type === 'Limit') && (
              <>
                <div>
                  <small className="muted">Стоп от цены входа{fut ? ' (обязателен)' : ''}</small>
                  <div className="chips" style={{ marginTop: 4 }}>
                    {!fut && (
                      <button className="chip" aria-pressed={stopPct === null} onClick={() => setStopPct(null)}>
                        нет
                      </button>
                    )}
                    {STOPS.map((v) => (
                      <button key={v} className="chip" aria-pressed={stopPct === v} onClick={() => setStopPct(v)}>
                        −{v}%
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <small className="muted">Тейк от цены входа</small>
                  <div className="chips" style={{ marginTop: 4 }}>
                    <button className="chip" aria-pressed={takePct === null} onClick={() => setTakePct(null)}>
                      нет
                    </button>
                    {TAKES.map((v) => (
                      <button key={v} className="chip" aria-pressed={takePct === v} onClick={() => setTakePct(v)}>
                        +{v}%
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {!fut && type === 'Market' && <p className="muted" style={{ fontSize: 12, margin: 0 }}>На споте Bybit стоп и тейк ставятся только к лимитному ордеру.</p>}

            {plan && (
              <section className="card pf-section" aria-label="Расчёт">
                <div className="ad-row">
                  <span>Объём</span>
                  <span />
                  <span className="num">{plan.qtyIsQuote ? `${plan.qty} USDT` : `${plan.qty} ${plan.base}`}</span>
                </div>
                <div className="ad-row">
                  <span>Размер позиции</span>
                  <span />
                  <span className="num">≈ {fmtNum(plan.notional, 2)} USDT</span>
                </div>
                {plan.risk !== null && (
                  <div className="ad-row">
                    <span>Риск до стопа</span>
                    <span />
                    <span className="num down">
                      ≈ {fmtNum(plan.risk, 2)} USDT · {fmtNum(plan.riskPct ?? 0, 2)}%
                    </span>
                  </div>
                )}
                <div className="ad-row">
                  <span>Комиссия</span>
                  <span />
                  <span className="num">≈ {fmtNum(plan.fee, 2)} USDT</span>
                </div>
                {plan.dayLeft !== null && (
                  <small className="muted">
                    Сегодня можно потерять ещё ≈ {fmtNum(plan.dayLeft, 2)} USDT (лимит {plan.limits.dailyLoss}% в день).
                  </small>
                )}
                {plan.problems.map((p) => (
                  <div key={p} className="pf-error">
                    {p}
                  </div>
                ))}
              </section>
            )}
            {error && (
              <div className="pf-error" role="alert">
                {error}
              </div>
            )}
            <button className="btn btn-block real-send" style={{ height: 50 }} disabled={!plan?.ok || !fresh || busy} onClick={send}>
              {busy ? 'Отправляем на Bybit…' : 'Проверить и отправить'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
