import type { Market } from '../bybit/hooks';
import { useDemo } from '../demo/DemoProvider';
import { cancelOrder, closePosition, spotSell } from '../demo/engine';
import { priceKey, unrealizedPnl, type HistoryItem, type Prices } from '../demo/model';
import { fmtNum, fmtPct, fmtQty } from '../format';
import { track } from '../learn/track';
import './portfolio.css';

export type PortfolioView = 'open' | 'orders' | 'history';

interface Props {
  view: PortfolioView;
  symbol?: string; // только этот инструмент (экран актива)
  market?: Market;
  livePrices?: Prices; // свежая цена с экрана актива поверх общей
  empty?: string;
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), 2)}`;

const KIND: Record<HistoryItem['kind'], string> = {
  buy: 'Покупка',
  sell: 'Продажа',
  open: 'Открыта',
  close: 'Закрыта',
  tp: 'Тейк-профит',
  sl: 'Стоп-лосс',
  liq: 'Ликвидация',
};

export function Portfolio({ view, symbol, market, livePrices, empty }: Props) {
  const { acc, prices, act } = useDemo();
  if (!acc) return <div className="state">Загружаем демо-счёт…</div>;
  const px = { ...prices, ...livePrices };
  const mine = <T extends { symbol: string; market: Market }>(list: T[]) =>
    symbol ? list.filter((x) => x.symbol === symbol && (!market || x.market === market)) : list;

  const holdings = mine(acc.holdings);
  const positions = mine(acc.positions);
  const orders = mine(acc.orders);
  const history = mine(acc.history);

  if (view === 'history') {
    if (!history.length) return <div className="state">{empty || 'Сделок пока нет.'}</div>;
    return (
      <div className="pt-list">
        {history.map((h) => (
          <div key={h.id} className="pt-card pt-card--flat">
            <div className="pt-row">
              <b>
                {h.base}
                {h.side && <span className={`pt-badge ${h.side === 'long' ? 'is-up' : 'is-down'}`}>{h.side === 'long' ? 'ЛОНГ' : 'ШОРТ'}</span>}
              </b>
              <span className={`pt-kind pt-kind--${h.kind}`}>{KIND[h.kind]}</span>
            </div>
            <div className="pt-row pt-sub num">
              <span>
                {fmtQty(h.qty)} по {fmtNum(h.price, h.dp)}
              </span>
              {h.pnl !== undefined ? <span className={h.pnl >= 0 ? 'up' : 'down'}>{signed(h.pnl)} USDT</span> : <span>комиссия {fmtNum(h.fee, 2)}</span>}
            </div>
            <div className="pt-time">{new Date(h.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        ))}
      </div>
    );
  }

  if (view === 'orders') {
    if (!orders.length) return <div className="state">{empty || 'Активных лимитных ордеров нет.'}</div>;
    return (
      <div className="pt-list">
        {orders.map((o) => {
          const cur = px[priceKey(o.market, o.symbol)];
          const sideRu = { buy: 'ПОКУПКА', sell: 'ПРОДАЖА', long: 'ЛОНГ', short: 'ШОРТ' }[o.side];
          return (
            <div key={o.id} className="pt-card">
              <div className="pt-row">
                <b>
                  {o.base}
                  <span className={`pt-badge ${o.side === 'buy' || o.side === 'long' ? 'is-up' : 'is-down'}`}>
                    ЛИМИТ · {sideRu}
                    {o.lev ? ` ${o.lev}x` : ''}
                  </span>
                </b>
                <button className="pt-action" onClick={() => act((a) => cancelOrder(a, o.id))}>
                  Отменить
                </button>
              </div>
              <dl className="pt-grid num">
                <dt>Цена</dt>
                <dd>{fmtNum(o.price, o.dp)}</dd>
                <dt>Кол-во</dt>
                <dd>{fmtQty(o.qty)}</dd>
                <dt>До цены</dt>
                <dd>{cur ? fmtPct(((o.price - cur) / cur) * 100) : '—'}</dd>
              </dl>
            </div>
          );
        })}
      </div>
    );
  }

  if (!holdings.length && !positions.length) {
    return <div className="state">{empty || 'Открытых позиций нет. Выберите монету на вкладке «Рынки» и нажмите «Купить».'}</div>;
  }

  return (
    <div className="pt-list">
      {positions.map((p) => {
        const cur = px[priceKey(p.market, p.symbol)];
        const pnl = cur ? unrealizedPnl(p, cur) : 0;
        return (
          <div key={p.id} className="pt-card">
            <div className="pt-row">
              <b>
                {p.base}
                <span className={`pt-badge ${p.side === 'long' ? 'is-up' : 'is-down'}`}>
                  {p.side === 'long' ? 'ЛОНГ' : 'ШОРТ'} {p.lev}x
                </span>
              </b>
              <button className="pt-action" disabled={!cur} onClick={() => cur && act((a) => closePosition(a, p.id, cur))}>
                Закрыть
              </button>
            </div>
            <div className={`pt-pnl num ${pnl >= 0 ? 'up' : 'down'}`}>
              {signed(pnl)} USDT <small>({fmtPct((pnl / p.margin) * 100)})</small>
            </div>
            <dl className="pt-grid num">
              <dt>Вход</dt>
              <dd>{fmtNum(p.entry, p.dp)}</dd>
              <dt>Сейчас</dt>
              <dd>{cur ? fmtNum(cur, p.dp) : '—'}</dd>
              <dt>Маржа</dt>
              <dd>{fmtNum(p.margin, 2)}</dd>
              <dt>Ликвидация</dt>
              <dd className="warn">{fmtNum(p.liq, p.dp)}</dd>
              <dt>Тейк / стоп</dt>
              <dd>
                {p.tp ? fmtNum(p.tp, p.dp) : '—'} / {p.sl ? fmtNum(p.sl, p.dp) : '—'}
              </dd>
            </dl>
          </div>
        );
      })}
      {holdings.map((h) => {
        const cur = px[priceKey(h.market, h.symbol)];
        const total = h.qty + h.locked;
        const pnl = cur ? (cur - h.avg) * total : 0;
        return (
          <div key={h.symbol} className="pt-card">
            <div className="pt-row">
              <b>
                {h.base}
                <span className="pt-badge">{h.market === 'stocks' ? 'АКЦИЯ' : 'СПОТ'}</span>
              </b>
              <button className="pt-action" data-tour="sell-all" disabled={!cur || h.qty <= 0} onClick={() => {
                  if (!cur) return;
                  act((a) => spotSell(a, h, 'market', cur, h.qty));
                  track({ k: 'trade', d: { m: h.market, sym: h.symbol, side: 'sell', type: 'market', usd: h.qty * cur, pct: 0 } });
                }}>
                Продать всё
              </button>
            </div>
            <div className={`pt-pnl num ${pnl >= 0 ? 'up' : 'down'}`}>
              {signed(pnl)} USDT <small>({fmtPct(((cur || h.avg) / h.avg - 1) * 100)})</small>
            </div>
            <dl className="pt-grid num">
              <dt>Количество</dt>
              <dd>
                {fmtQty(total)}
                {h.locked > 0 ? ` (${fmtQty(h.locked)} в ордере)` : ''}
              </dd>
              <dt>Средняя цена</dt>
              <dd>{fmtNum(h.avg, h.dp)}</dd>
              <dt>Стоимость</dt>
              <dd>{cur ? `${fmtNum(total * cur, 2)} USDT` : '—'}</dd>
            </dl>
          </div>
        );
      })}
    </div>
  );
}
