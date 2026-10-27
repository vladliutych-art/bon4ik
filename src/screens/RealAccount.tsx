import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../account/api';
import { useAccount } from '../account/AccountProvider';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { confirmDialog, hapticNotify, openExternal } from '../telegram';
import { gradeTrade } from '../review/grade';
import '../review/review.css';
import '../analysis/analysis.css';
import './profile.css';
import './real.css';
import { ReadyCard, useReadiness } from '../components/ReadyCard';
import { newLinkId } from './RealOrder';
import { NetBanner, type Net } from './NetBanner';
import { isOwner } from '../access';
import { planWeek, REAL_PLAN } from '../learn/readiness';

interface Info {
  connected: boolean;
  net?: Net;
  last4?: string;
  readOnly?: boolean;
  canSpot?: boolean;
  canFutures?: boolean;
  expiresAt?: string | null;
  since?: string;
  limits?: Limits;
  maxLimits?: Limits;
  error?: string;
  account?: {
    equity: number;
    available: number;
    coins: { coin: string; balance: number; usd: number }[];
    positions: { symbol: string; side: string; size: number; entry: number; mark: number; pnl: number; lev: number; liq: number | null; sl: number | null; tp: number | null }[];
    orders: { id: string; category: string; symbol: string; side: string; type: string; price: number; qty: number }[];
  };
}

interface Limits {
  lev: number;
  pct: number;
  dailyLoss: number;
}

const RISKS = [
  'Это настоящие деньги на вашем счёте Bybit. Их можно потерять полностью — особенно на фьючерсах с плечом.',
  'BON4IK — учебный сервис. Мы не даём инвестиционных советов и не отвечаем за результат ваших сделок.',
  'Ключ хранится на нашем сервере в зашифрованном виде. Подключайте только ключ без права вывода средств.',
  'Сбои связи, биржи или приложения возможны. Всегда проверяйте сделки в самом приложении Bybit.',
];

const STEPS = [
  'В приложении Bybit: Профиль → «API» → «Создать новый ключ» → «Системный».',
  'Название — например, BON4IK. Тип — «Чтение и запись».',
  'IP-адреса — не привязывать (такой ключ Bybit отключит через 90 дней, мы напомним заранее).',
  'Права: «Контракты — ордера и позиции» и «Спот — торговля». НЕ включайте «Вывод средств» и «Перевод».',
  'Скопируйте API-ключ и секрет — секрет Bybit показывает только один раз.',
];

// Реальный счёт Bybit: подключение API-ключа и просмотр баланса, позиций и ордеров.
export function RealAccount({ onBack }: { onBack(): void }) {
  const { offline } = useAccount();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<Info>('real?view=account')
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!offline) load();
  }, [offline, load]);

  return (
    <div className="screen real-screen">
      <TopBar onBack={onBack} title="Реальный счёт Bybit" subtitle="Настоящие деньги — будьте внимательны" />
      <NetBanner net={info?.net} />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {offline && <div className="state">Реальный счёт работает в приложении BON4IK внутри Telegram.</div>}
        {error && <div className="state">{error}</div>}
        {!offline && !info && !error && <div className="state">Загружаем…</div>}
        {info && !info.connected && <Connect onDone={setInfo} />}
        {info?.connected && <Connected info={info} onReload={load} onDisconnected={() => setInfo({ connected: false })} />}
      </div>
    </div>
  );
}

function Connect({ onDone }: { onDone(i: Info): void }) {
  const ready = useReadiness();
  const [anyway, setAnyway] = useState(false);
  const [accept, setAccept] = useState(false);
  // Сеть выбирает только владелец: тестовая сеть — для проверки всего пути торговли на ненастоящих деньгах.
  const [net, setNet] = useState<Net>('main');
  const [key, setKey] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<Info>('real', { action: 'connect', key: key.trim(), secret: secret.trim(), accept, ...(isOwner ? { net } : {}) });
      hapticNotify('success');
      setKey('');
      setSecret('');
      onDone(r);
    } catch (e) {
      hapticNotify('error');
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (ready && !ready.ready && !anyway)
    return (
      <>
        <ReadyCard />
        <section className="card pf-section real-risk">
          <h2 className="pf-h">⚠️ Демо ещё не пройдено</h2>
          <p className="pf-p" style={{ margin: 0 }}>
            Большинство новичков теряют деньги в первые недели на реальном счёте: страх и жадность ломают решения, которые на демо давались легко. Сначала выполните чек-лист — это займёт
            пару недель практики.
          </p>
          <button className="btn btn-block" style={{ height: 44 }} onClick={() => setAnyway(true)}>
            Всё равно подключить
          </button>
        </section>
      </>
    );

  return (
    <>
      {ready?.ready && <ReadyCard />}
      <section className="card pf-section real-risk" aria-label="Риски">
        <h2 className="pf-h">⚠️ Прочитайте перед подключением</h2>
        <ul className="pf-perks">
          {RISKS.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <label className="real-check">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          <span>Я понимаю риски и сам отвечаю за свои сделки</span>
        </label>
      </section>

      <section className="card pf-section" aria-label="Как создать ключ">
        <h2 className="pf-h">Как создать API-ключ</h2>
        <ol className="real-steps">
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <button className="btn btn-block" style={{ height: 42 }} onClick={() => openExternal('https://www.bybit.com/app/user/api-management')}>
          Открыть управление API на Bybit
        </button>
      </section>

      <section className="card pf-section" aria-label="Подключение">
        {isOwner && (
          <div className="seg" role="tablist" aria-label="Сеть Bybit">
            <button role="tab" aria-selected={net === 'main'} onClick={() => setNet('main')}>
              Основная сеть
            </button>
            <button role="tab" aria-selected={net === 'test'} onClick={() => setNet('test')}>
              Тестовая сеть
            </button>
            <button role="tab" aria-selected={net === 'demo'} onClick={() => setNet('demo')}>
              Демо
            </button>
          </div>
        )}
        {isOwner && net === 'test' && <small className="muted">Ключ с testnet.bybit.com — ключ основной сети там не работает, и наоборот.</small>}
        {isOwner && net === 'demo' && <small className="muted">Ключ, созданный в режиме «Демо трейдинг» на bybit.com. Цены — как в основной сети, деньги ненастоящие.</small>}
        <label className="pf-field">
          <span>API-ключ</span>
          <input value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Например, AbCd1234…" />
        </label>
        <label className="pf-field">
          <span>Секрет</span>
          <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        {error && (
          <div className="pf-error" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-accent btn-block" style={{ height: 48 }} disabled={!accept || busy || key.trim().length < 10 || secret.trim().length < 10} onClick={submit}>
          {busy ? 'Проверяем ключ в Bybit…' : 'Подключить'}
        </button>
        <p className="muted" style={{ fontSize: 12, margin: 0, lineHeight: 1.45 }}>
          Ключ проверяется в Bybit: с правом вывода средств мы его не примем. После подключения ключ больше нигде не показывается — только последние 4 символа.
        </p>
      </section>
    </>
  );
}

// Свои лимиты: только строже стандартных. Проверяются на сервере перед каждым ордером.
function LimitsCard({ limits, max, onSaved }: { limits: Limits; max: Limits; onSaved(): void }) {
  const [busy, setBusy] = useState(false);
  const save = async (patch: Partial<Limits>) => {
    setBusy(true);
    await api('real', { action: 'limits', ...limits, ...patch }).catch(() => {});
    setBusy(false);
    onSaved();
  };
  const row = (label: string, field: keyof Limits, options: number[], fmt: (v: number) => string) => (
    <div>
      <small className="muted">{label}</small>
      <div className="chips" style={{ marginTop: 4 }}>
        {options
          .filter((v) => v <= max[field])
          .map((v) => (
            <button key={v} className="chip" disabled={busy} aria-pressed={limits[field] === v} onClick={() => save({ [field]: v })}>
              {fmt(v)}
            </button>
          ))}
      </div>
    </div>
  );
  return (
    <section className="card pf-section" aria-label="Мои лимиты">
      <h2 className="pf-h">🛡 Мои лимиты</h2>
      {row('Максимальное плечо', 'lev', [1, 2, 3, 5, 10], (v) => `${v}x`)}
      {row('На одну сделку — не больше', 'pct', [5, 10, 15, 20], (v) => `${v}% счёта`)}
      {row('Стоп торговли на день при убытке', 'dailyLoss', [1, 2, 3, 5], (v) => `${v}%`)}
      <small className="muted" style={{ lineHeight: 1.45 }}>
        Стоп-лосс на фьючерсах обязателен. Лимиты можно сделать только строже стандартных ({max.lev}x, {max.pct}%, {max.dailyLoss}% в день).
      </small>
    </section>
  );
}

// Действие с реальным счётом: результат — коротким сообщением, затем обновление счёта. true — сервер принял действие.
async function act(body: object, onDone: () => void) {
  let ok = false;
  try {
    const r = await api<{ message?: string }>('real', body);
    hapticNotify('success');
    if (r?.message) window.alert(r.message);
    ok = true;
  } catch (e) {
    hapticNotify('error');
    window.alert((e as Error).message);
  }
  onDone();
  return ok;
}

function PositionActions({ p, onDone }: { p: NonNullable<Info['account']>['positions'][number]; onDone(): void }) {
  const [editing, setEditing] = useState(false);
  const [sl, setSl] = useState(p.sl ? String(p.sl) : '');
  const long = p.side === 'Buy';
  // Номер закрытия создаётся один раз и повторяется при повторном нажатии после ошибки или обрыва связи:
  // так биржа узнает повтор и не создаст второй встречный ордер. Новый номер — только после успешного закрытия.
  const closeId = useRef(newLinkId());
  const [closing, setClosing] = useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
      {editing ? (
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="real-input" inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} aria-label="Новый стоп" />
          <button
            className="btn btn-accent"
            style={{ height: 38, fontSize: 13 }}
            onClick={async () => {
              const v = Number(sl.replace(',', '.'));
              if (!(await confirmDialog(`Передвинуть стоп ${p.symbol} на ${v}?`))) return;
              await act({ action: 'stop', symbol: p.symbol, sl: v }, onDone);
              setEditing(false);
            }}
          >
            Сохранить
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn" style={{ flex: 1, height: 38, fontSize: 13 }} onClick={() => setEditing(true)}>
            Передвинуть стоп
          </button>
          <button
            className="btn real-send"
            style={{ flex: 1, height: 38, fontSize: 13 }}
            disabled={closing}
            onClick={async () => {
              const pnl = `${p.pnl >= 0 ? '+' : '−'}${fmtNum(Math.abs(p.pnl), 2)} USDT`;
              if (!(await confirmDialog(`Закрыть ${long ? 'лонг' : 'шорт'} ${p.symbol} по рынку? Сейчас результат ${pnl}. Это РЕАЛЬНЫЕ деньги.`))) return;
              setClosing(true);
              if (await act({ action: 'close', symbol: p.symbol, linkId: closeId.current }, onDone)) closeId.current = newLinkId();
              setClosing(false);
            }}
          >
            {closing ? 'Закрываем…' : 'Закрыть по рынку'}
          </button>
        </div>
      )}
    </div>
  );
}

interface JournalData {
  orders: { action: string; detail: Record<string, unknown>; created_at: string }[];
  closed: { symbol: string; side: string; qty: number; entry: number; exit: number; pnl: number; lev: number; at: number }[];
}

const ACTION: Record<string, string> = { order: 'Ордер', order_fail: 'Не прошёл', close: 'Закрытие', cancel: 'Отмена', stop: 'Новый стоп' };

// Журнал реальной торговли: закрытые сделки с Bybit и наши действия с оценкой входа A–D.
function RealJournal() {
  const [data, setData] = useState<JournalData | null>(null);
  const [tab, setTab] = useState<'closed' | 'orders'>('closed');
  useEffect(() => {
    api<JournalData>('real', { action: 'journal' }).then(setData, () => {});
  }, []);
  if (!data) return null;
  return (
    <section className="card pf-section" aria-label="Журнал">
      <h2 className="pf-h">Журнал реальных сделок</h2>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'closed'} onClick={() => setTab('closed')}>
          Закрытые
        </button>
        <button role="tab" aria-selected={tab === 'orders'} onClick={() => setTab('orders')}>
          Мои ордера
        </button>
      </div>
      {tab === 'closed' &&
        (data.closed.length ? (
          data.closed.map((c, i) => (
            <div key={i} className="ad-row">
              <span>
                {/* В закрытой сделке Bybit указывает сторону закрытия: продажа закрывала лонг */}
                {c.symbol} {c.side === 'Sell' ? 'лонг' : 'шорт'} {c.lev}x
              </span>
              <span className="num muted">
                {c.entry} → {c.exit}
              </span>
              <span className={`num ${c.pnl >= 0 ? 'up' : 'down'}`}>
                {c.pnl >= 0 ? '+' : '−'}
                {fmtNum(Math.abs(c.pnl), 2)}
              </span>
            </div>
          ))
        ) : (
          <small className="muted">Закрытых фьючерсных сделок пока нет</small>
        ))}
      {tab === 'orders' &&
        (data.orders.length ? (
          data.orders.map((o, i) => {
            const d = o.detail as { category?: string; symbol?: string; side?: string; lev?: number; usdt?: number; sl?: number; tp?: number; price?: number; eq?: number; qty?: string };
            const grade =
              o.action === 'order' && d.category === 'linear' && d.price
                ? gradeTrade(
                    {
                      market: 'fut',
                      symbol: d.symbol ?? '',
                      base: (d.symbol ?? '').replace(/USDT$/, ''),
                      dp: 2,
                      id: String(i),
                      t: Date.parse(o.created_at),
                      kind: 'close',
                      side: d.side === 'Buy' ? 'long' : 'short',
                      price: d.price,
                      qty: Number(d.qty),
                      fee: 0,
                      entry: d.price,
                      lev: d.lev,
                      margin: d.usdt,
                      sl: d.sl,
                      tp: d.tp,
                      eq: d.eq,
                      plan: true,
                    },
                    undefined,
                  ).grade
                : null;
            return (
              <div key={i} className="ad-row">
                <span>
                  {grade && (
                    <span className={`rv-badge rv-badge--${grade}`} style={{ marginRight: 6 }}>
                      {grade}
                    </span>
                  )}
                  {ACTION[o.action] ?? o.action} {d.symbol ?? ''}
                </span>
                <span className="muted">{d.side === 'Buy' ? 'покупка' : d.side === 'Sell' ? 'продажа' : ''}</span>
                <span className="muted">{new Date(o.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            );
          })
        ) : (
          <small className="muted">Ордеров из BON4IK пока не было</small>
        ))}
      {tab === 'orders' && <small className="muted">Оценка A–D — за вход: стоп, риск, прибыль к риску и плечо.</small>}
    </section>
  );
}

function Connected({ info, onReload, onDisconnected }: { info: Info; onReload(): void; onDisconnected(): void }) {
  const a = info.account;
  const days = info.expiresAt ? Math.ceil((Date.parse(info.expiresAt) - Date.now()) / 86400e3) : null;
  const disconnect = async () => {
    if (!(await confirmDialog('Отключить ключ? Он будет удалён с нашего сервера. На Bybit ключ лучше тоже удалить.'))) return;
    await api('real', { action: 'disconnect' });
    onDisconnected();
  };

  const week = planWeek(info.since);
  const step = REAL_PLAN[week - 1];
  return (
    <>
      <section className="card pf-section" aria-label="План первых недель">
        <small className="muted">План первых недель · неделя {week} из 4</small>
        <b>{step.title}</b>
        <span className="pf-p" style={{ margin: 0 }}>
          {step.text}
        </span>
      </section>
      <section className="card pf-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <b>Ключ …{info.last4}</b>
          <button className="pt-action" onClick={onReload}>
            Обновить
          </button>
        </div>
        <div className="muted ad-meta">
          <span>{info.readOnly ? 'только чтение' : 'торговля'}</span>
          {info.canSpot && <span>спот</span>}
          {info.canFutures && <span>фьючерсы</span>}
          {days !== null && <span className={days <= 7 ? 'down' : undefined}>работает ещё {Math.max(0, days)} дн.</span>}
        </div>
        <div className="note">Торговать: экран монеты → «Купить» или «Лонг» → переключатель «ДЕМО ⇄ РЕАЛ» вверху.</div>
      </section>

      {info.limits && info.maxLimits && <LimitsCard limits={info.limits} max={info.maxLimits} onSaved={onReload} />}

      {info.error && <div className="pf-error">{info.error}</div>}

      {a && (
        <>
          <section className="card pf-section" aria-label="Баланс">
            <small className="muted">Стоимость счёта (Unified)</small>
            <div className="num" style={{ fontSize: 26, fontWeight: 600 }}>
              {fmtNum(a.equity, 2)} <span className="muted" style={{ fontSize: 14 }}>USD</span>
            </div>
            <div className="muted num" style={{ fontSize: 12 }}>
              Доступно: {fmtNum(a.available, 2)} USD
            </div>
            {a.coins.map((c) => (
              <div key={c.coin} className="ad-row">
                <span>{c.coin}</span>
                <span className="num">{fmtNum(c.balance, c.balance < 1 ? 6 : 2)}</span>
                <span className="num muted">≈{fmtNum(c.usd, 2)} $</span>
              </div>
            ))}
          </section>

          <section className="card pf-section" aria-label="Позиции">
            <h2 className="pf-h">Позиции · {a.positions.length}</h2>
            {a.positions.length === 0 && <small className="muted">Открытых позиций нет</small>}
            {a.positions.map((p) => (
              <div key={p.symbol + p.side} className="ad-user" style={{ padding: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b>
                    {p.symbol} · {p.side === 'Buy' ? 'лонг' : 'шорт'} {p.lev}x
                  </b>
                  <span className={`num ${p.pnl >= 0 ? 'up' : 'down'}`}>
                    {p.pnl >= 0 ? '+' : '−'}
                    {fmtNum(Math.abs(p.pnl), 2)}
                  </span>
                </div>
                <div className="muted ad-meta num">
                  <span>объём {p.size}</span>
                  <span>вход {p.entry}</span>
                  <span>сейчас {p.mark}</span>
                  {p.sl && <span>стоп {p.sl}</span>}
                  {p.tp && <span>тейк {p.tp}</span>}
                  {p.liq && <span>ликв. {p.liq}</span>}
                </div>
                <PositionActions p={p} onDone={onReload} />
              </div>
            ))}
          </section>

          <section className="card pf-section" aria-label="Ордера">
            <h2 className="pf-h">Ордера · {a.orders.length}</h2>
            {a.orders.length === 0 && <small className="muted">Открытых ордеров нет</small>}
            {a.orders.map((o) => (
              <div key={o.id} className="ad-row">
                <span>
                  {o.symbol} · {o.category === 'spot' ? 'спот' : 'фьючерс'}
                </span>
                <span className={o.side === 'Buy' ? 'up' : 'down'}>{o.side === 'Buy' ? 'покупка' : 'продажа'}</span>
                <span className="num">
                  {o.qty} по {o.price}{' '}
                  <button
                    className="an-q"
                    aria-label="Отменить ордер"
                    onClick={async () => {
                      if (!(await confirmDialog(`Отменить ордер ${o.symbol}: ${o.side === 'Buy' ? 'покупка' : 'продажа'} ${o.qty} по ${o.price}?`))) return;
                      await act({ action: 'cancel', category: o.category, symbol: o.symbol, orderId: o.id }, onReload);
                    }}
                  >
                    ✕
                  </button>
                </span>
              </div>
            ))}
          </section>
        </>
      )}

      <RealJournal />

      <button className="btn btn-block" style={{ height: 44 }} onClick={disconnect}>
        Отключить ключ
      </button>
    </>
  );
}
