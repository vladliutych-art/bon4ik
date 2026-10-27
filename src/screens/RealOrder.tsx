import { useEffect, useRef, useState } from 'react';
import { api } from '../account/api';
import { marketCategory, useTicker, type Market } from '../bybit/hooks';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { confirmDialog, haptic, hapticNotify } from '../telegram';
import './profile.css';
import './real.css';
import { fakeMoneyText, NetBanner, type Net } from './NetBanner';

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
// Свой номер ордера для Bybit: повтор отправки с тем же номером биржа не исполнит второй раз.
export const newLinkId = () => `b4${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

interface Props {
  market: Market;
  symbol: string;
  intent: 'buy' | 'sell';
  onBack(): void;
  onDone(): void;
  onSwitch(): void;
  net?: Net; // сеть подключённого ключа; нет — основная
}

type Side = 'Buy' | 'Sell';
type Type = 'Market' | 'Limit';

interface Form {
  side: Side;
  type: Type;
  priceStr: string;
  usdtStr: string;
  lev: number;
  stopPct: number | null;
  takePct: number | null;
}

// Стоп и тейк задаются в процентах от цены входа; для шорта направление обратное.
function stopTake(price: number | undefined, long: boolean, stopPct: number | null, takePct: number | null) {
  const sl = stopPct && price ? price * (long ? 1 - stopPct / 100 : 1 + stopPct / 100) : undefined;
  const tp = takePct && price ? price * (long ? 1 + takePct / 100 : 1 - takePct / 100) : undefined;
  return { sl, tp };
}

// Запрос на сервер и ключ, по которому видно, что параметры изменились.
// В ключ идут проценты стопа и тейка, а не цены: по рынку цена меняется каждую секунду, и расчёт устаревал бы сам.
function buildRequest(f: Form, fut: boolean, category: 'spot' | 'linear', symbol: string, last: number) {
  const price = f.type === 'Limit' ? num(f.priceStr) : last || undefined;
  const { sl, tp } = stopTake(price, f.side === 'Buy', f.stopPct, f.takePct);
  const req = { category, symbol, side: f.side, type: f.type, price: f.type === 'Limit' ? price : undefined, usdt: num(f.usdtStr), lev: fut ? f.lev : undefined, sl, tp };
  const key = JSON.stringify({ ...req, price: f.type === 'Limit' ? price : 'm', sl: f.stopPct, tp: f.takePct });
  return { req, key, sl, tp };
}

type Req = ReturnType<typeof buildRequest>['req'];

// Предпросмотр: сервер считает объём, комиссию, риск и проверяет лимиты.
// Расчёт привязан к параметрам, для которых он сделан: изменил поле — старый расчёт сразу недействителен,
// а запоздавший ответ на старые параметры отбрасывается. Иначе можно подтвердить одну сумму и отправить другую.
function usePreview(req: Req, key: string, setError: (e: string | null) => void) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planKey, setPlanKey] = useState<string | null>(null);
  useEffect(() => {
    setPlan(null);
    setPlanKey(null);
    if (!req.usdt) return;
    let alive = true;
    // Полсекунды тишины — не дёргаем сервер на каждую введённую цифру.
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
  return { plan, fresh: !!plan && planKey === key };
}

// Цена тестовой сети раз в 5 секунд; не загрузилась — 0 (на экране «загружаем цену…»).
function useTestnetPrice(on: boolean, category: 'spot' | 'linear', symbol: string) {
  const [price, setPrice] = useState(0);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const load = () =>
      api<{ price: number }>(`real?view=price&category=${category}&symbol=${symbol}`).then(
        (r) => alive && setPrice(r.price),
        () => {},
      );
    load();
    const t = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [on, category, symbol]);
  return price;
}

// Стоимость счёта для кнопок «% счёта»; не загрузилась — кнопок просто нет.
function useEquity() {
  const [equity, setEquity] = useState<number | null>(null);
  useEffect(() => {
    api<{ account?: { equity: number } }>('real?view=account').then((r) => setEquity(r.account?.equity ?? null), () => {});
  }, []);
  return equity;
}

// Текст окна подтверждения: всё, что уйдёт на биржу, одним списком.
function confirmText(plan: Plan, what: string, type: Type, fut: boolean, sl: number | undefined, tp: number | undefined, stopPct: number | null, takePct: number | null) {
  return [
    `${what} · ${type === 'Market' ? 'по рынку' : `лимит ${fmtNum(plan.price, pdp(plan.price))}`}`,
    `Объём: ${plan.qtyIsQuote ? `${plan.qty} USDT` : `${plan.qty} ${plan.base}`} ≈ ${fmtNum(plan.notional, 2)} USDT`,
    fut ? `Маржа: ${fmtNum(plan.margin, 2)} USDT` : '',
    sl ? `Стоп: ${fmtNum(sl, pdp(sl))} (−${stopPct}%)` : 'Без стопа',
    tp ? `Тейк: ${fmtNum(tp, pdp(tp))} (+${takePct}%)` : '',
    plan.risk !== null ? `Риск до стопа ≈ ${fmtNum(plan.risk, 2)} USDT (${fmtNum(plan.riskPct ?? 0, 2)}% счёта)` : '',
    `Комиссия ≈ ${fmtNum(plan.fee, 2)} USDT`,
    '',
    'Это РЕАЛЬНЫЕ деньги. Отправить ордер на Bybit?',
  ]
    .filter(Boolean)
    .join('\n');
}

// Ордер на реальном счёте Bybit. Все лимиты проверяет сервер; здесь — предпросмотр и подтверждение.
export function RealOrder({ market, symbol, intent, onBack, onDone, onSwitch, net }: Props) {
  const fut = market === 'fut';
  const category = marketCategory[market] as 'spot' | 'linear';
  const ticker = useTicker(category, symbol);
  // Тестовая сеть: цена из неё же (через сервер), а не из основной — у testnet цены свои.
  const testPrice = useTestnetPrice(net === 'test', category, symbol);
  const last = net === 'test' ? testPrice : ticker ? Number(ticker.lastPrice) : 0;
  const [form, setForm] = useState<Form>({ side: intent === 'buy' ? 'Buy' : 'Sell', type: 'Market', priceStr: '', usdtStr: '', lev: 3, stopPct: fut ? 2 : null, takePct: null });
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const linkId = useRef(newLinkId());

  const long = form.side === 'Buy';
  const { req, key, sl, tp } = buildRequest(form, fut, category, symbol, last);
  // Ключ на момент нажатия сравнивается с текущим после окна подтверждения (оно асинхронное).
  const keyRef = useRef(key);
  keyRef.current = key;
  const { plan, fresh } = usePreview(req, key, setError);
  const equity = useEquity();

  const send = async () => {
    if (!plan || !plan.ok || !fresh) return;
    const sentKey = key;
    const what = fut ? `${long ? 'Лонг' : 'Шорт'} ${plan.lev}x ${plan.base}` : `${long ? 'Купить' : 'Продать'} ${plan.base}`;
    const text = confirmText(plan, what, form.type, fut, sl, tp, form.stopPct, form.takePct);
    // На проверочной сети окно говорит об этом прямо, вместо «Это РЕАЛЬНЫЕ деньги».
    const fake = fakeMoneyText(net);
    const where = net === 'demo' ? 'в демо-торговлю Bybit' : 'на тестовую сеть Bybit';
    if (!(await confirmDialog(fake ? text.replace('Это РЕАЛЬНЫЕ деньги. Отправить ордер на Bybit?', `${fake}. Отправить ордер ${where}?`) : text))) return;
    if (sentKey !== keyRef.current) return; // пока было открыто окно, параметры изменились — нужен новый расчёт
    setBusy(true);
    setError(null);
    try {
      await api('real', { action: 'order', ...req, linkId: linkId.current });
      hapticNotify('success');
      setDone(`Ордер отправлен на Bybit: ${what}`);
      // Новый номер — только после успеха: повтор после ошибки идёт с прежним, чтобы не открыть позицию дважды.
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
      <NetBanner net={net} />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {done ? (
          <SentCard text={done} onDone={onDone} onMore={() => setDone(null)} />
        ) : (
          <>
            <OrderFields form={form} set={set} fut={fut} last={last} equity={equity} maxLev={plan?.limits.lev ?? 10} />
            {plan && <PreviewCard plan={plan} />}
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

function SentCard({ text, onDone, onMore }: { text: string; onDone(): void; onMore(): void }) {
  return (
    <section className="card pf-section">
      <b>✅ {text}</b>
      <p className="pf-p muted">Проверьте ордер в приложении Bybit или на экране «Реальный счёт».</p>
      <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={onDone}>
        Готово
      </button>
      <button className="btn btn-block" style={{ height: 40 }} onClick={onMore}>
        Ещё ордер
      </button>
    </section>
  );
}

interface FieldsProps {
  form: Form;
  set<K extends keyof Form>(k: K, v: Form[K]): void;
  fut: boolean;
  last: number;
  equity: number | null;
  maxLev: number; // лимит пользователя приходит с расчётом; до первого расчёта — общий максимум
}

function OrderFields({ form, set, fut, last, equity, maxLev }: FieldsProps) {
  const long = form.side === 'Buy';
  return (
    <>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={long} onClick={() => set('side', 'Buy')}>
          {fut ? 'Лонг ▲' : 'Купить'}
        </button>
        <button role="tab" aria-selected={!long} onClick={() => set('side', 'Sell')}>
          {fut ? 'Шорт ▼' : 'Продать'}
        </button>
      </div>
      <div className="chips">
        <button className="chip" aria-pressed={form.type === 'Market'} onClick={() => set('type', 'Market')}>
          Рыночный
        </button>
        <button className="chip" aria-pressed={form.type === 'Limit'} onClick={() => set('type', 'Limit')}>
          Лимитный
        </button>
      </div>
      {form.type === 'Limit' && (
        <label className="pf-field">
          <span>Цена</span>
          <input inputMode="decimal" value={form.priceStr} placeholder={last ? String(last) : ''} onChange={(e) => set('priceStr', e.target.value)} />
        </label>
      )}
      <label className="pf-field">
        <span>{fut ? 'Маржа, USDT' : long ? 'Сумма покупки, USDT' : 'Сумма продажи, USDT'}</span>
        <input inputMode="decimal" value={form.usdtStr} onChange={(e) => set('usdtStr', e.target.value)} placeholder="Например, 10" />
      </label>
      {equity !== null && (
        <div className="chips">
          {PCTS.map((p) => (
            <button
              key={p}
              className="chip"
              onClick={() => {
                haptic();
                set('usdtStr', ((equity * p) / 100).toFixed(2));
              }}
            >
              {p}% счёта
            </button>
          ))}
        </div>
      )}
      {fut && (
        <div>
          <small className="muted">Плечо (не больше {maxLev}x)</small>
          <Chips values={LEVS.filter((l) => l <= maxLev)} current={form.lev} label={(l) => `${l}x`} onPick={(l) => set('lev', l)} />
        </div>
      )}
      {(fut || form.type === 'Limit') && (
        <>
          <div>
            <small className="muted">Стоп от цены входа{fut ? ' (обязателен)' : ''}</small>
            {/* На фьючерсах стоп обязателен — варианта «нет» нет. */}
            <Chips values={STOPS} current={form.stopPct} label={(v) => `−${v}%`} onPick={(v) => set('stopPct', v)} none={fut ? undefined : () => set('stopPct', null)} />
          </div>
          <div>
            <small className="muted">Тейк от цены входа</small>
            <Chips values={TAKES} current={form.takePct} label={(v) => `+${v}%`} onPick={(v) => set('takePct', v)} none={() => set('takePct', null)} />
          </div>
        </>
      )}
      {!fut && form.type === 'Market' && <p className="muted" style={{ fontSize: 12, margin: 0 }}>На споте Bybit стоп и тейк ставятся только к лимитному ордеру.</p>}
    </>
  );
}

function Chips({ values, current, label, onPick, none }: { values: number[]; current: number | null; label(v: number): string; onPick(v: number): void; none?: () => void }) {
  return (
    <div className="chips" style={{ marginTop: 4 }}>
      {none && (
        <button className="chip" aria-pressed={current === null} onClick={none}>
          нет
        </button>
      )}
      {values.map((v) => (
        <button key={v} className="chip" aria-pressed={current === v} onClick={() => onPick(v)}>
          {label(v)}
        </button>
      ))}
    </div>
  );
}

function PreviewCard({ plan }: { plan: Plan }) {
  return (
    <section className="card pf-section" aria-label="Расчёт">
      <Row k="Объём" v={plan.qtyIsQuote ? `${plan.qty} USDT` : `${plan.qty} ${plan.base}`} />
      <Row k="Размер позиции" v={`≈ ${fmtNum(plan.notional, 2)} USDT`} />
      {plan.risk !== null && <Row k="Риск до стопа" v={`≈ ${fmtNum(plan.risk, 2)} USDT · ${fmtNum(plan.riskPct ?? 0, 2)}%`} tone="down" />}
      <Row k="Комиссия" v={`≈ ${fmtNum(plan.fee, 2)} USDT`} />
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
  );
}

function Row({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="ad-row">
      <span>{k}</span>
      <span />
      <span className={tone ? `num ${tone}` : 'num'}>{v}</span>
    </div>
  );
}
