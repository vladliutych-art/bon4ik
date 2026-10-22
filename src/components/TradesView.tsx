import { useTrades } from '../bybit/hooks';
import type { Category } from '../bybit/rest';
import { fmtNum, fmtSize, fmtTime } from '../format';

interface Props {
  category: Category;
  symbol: string;
  base: string;
  decimals: number;
}

export function TradesView({ category, symbol, base, decimals }: Props) {
  const trades = useTrades(category, symbol, 30);
  if (!trades) return <div className="state">Загружаем сделки…</div>;
  if (trades.length === 0) return <div className="state">Сделок пока нет.</div>;
  return (
    <div className="num ob">
      <div className="ob-head">
        <span>Время</span>
        <span>Цена (USDT)</span>
        <span>Кол-во ({base})</span>
      </div>
      {trades.map((t) => (
        <div key={t.id} className="ob-row">
          <span className="muted">{fmtTime(t.time)}</span>
          <span className={t.side === 'Buy' ? 'up' : 'down'}>{fmtNum(Number(t.price), decimals)}</span>
          <span>{fmtSize(t.size)}</span>
        </div>
      ))}
    </div>
  );
}
