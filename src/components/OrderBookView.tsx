import { useOrderBook } from '../bybit/hooks';
import type { BookLevel, Category } from '../bybit/rest';
import { fmtNum, fmtSize } from '../format';

interface Props {
  category: Category;
  symbol: string;
  base: string;
  decimals: number;
  lastPrice?: string;
  lastUp: boolean;
}

export function OrderBookView({ category, symbol, base, decimals, lastPrice, lastUp }: Props) {
  const book = useOrderBook(category, symbol, 8);
  if (!book) return <div className="state">Загружаем стакан…</div>;

  const cum = (levels: BookLevel[]) => {
    let sum = 0;
    return levels.map(([p, s]) => {
      sum += Number(s);
      return { p, s, total: sum };
    });
  };
  const asks = cum(book.asks);
  const bids = cum(book.bids);
  const max = Math.max(asks[asks.length - 1]?.total || 0, bids[bids.length - 1]?.total || 0) || 1;
  const spread = book.asks[0] && book.bids[0] ? Number(book.asks[0][0]) - Number(book.bids[0][0]) : null;

  const row = (l: { p: string; s: string; total: number }, side: 'ask' | 'bid') => (
    <div key={side + l.p} className="ob-row">
      <div className="ob-depth" style={{ width: `${(l.total / max) * 100}%`, background: side === 'ask' ? 'var(--down)' : 'var(--up)' }} />
      <span className={side === 'ask' ? 'down' : 'up'}>{fmtNum(Number(l.p), decimals)}</span>
      <span>{fmtSize(l.s)}</span>
      <span className="muted">{fmtSize(String(l.total))}</span>
    </div>
  );

  return (
    <div className="num ob">
      <div className="ob-head">
        <span>Цена (USDT)</span>
        <span>Кол-во ({base})</span>
        <span>Всего</span>
      </div>
      {[...asks].reverse().map((l) => row(l, 'ask'))}
      <div className="ob-mid">
        <span className={lastUp ? 'up' : 'down'}>{lastPrice ? fmtNum(Number(lastPrice), decimals) : '—'}</span>
        {spread !== null && <span className="muted">спред {fmtNum(spread, decimals)}</span>}
      </div>
      {bids.map((l) => row(l, 'bid'))}
    </div>
  );
}
