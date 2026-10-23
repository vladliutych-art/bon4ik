import { useMemo, useState } from 'react';
import { useMarketList, type Market, type MarketRow } from '../bybit/hooks';
import { coinColor, coinName, displayBase, isAi } from '../catalog';
import { FuturesLock } from '../components/FuturesLock';
import { Scanner } from '../components/Scanner';
import { Icon } from '../components/Icon';
import { useLearn } from '../learn/LearnProvider';
import { LogoCoin, Wordmark } from '../components/LogoCoin';
import { fmtCompact, fmtPct, groupDigits } from '../format';
import { haptic } from '../telegram';
import './markets.css';

type Chip = 'top' | 'ai' | 'gain' | 'fav' | 'scan';

const MARKETS: { id: Market; label: string }[] = [
  { id: 'spot', label: 'Спот' },
  { id: 'fut', label: 'Фьючерсы' },
  { id: 'stocks', label: 'Акции' },
];

const CHIPS: { id: Chip; label: string }[] = [
  { id: 'top', label: 'Топ' },
  { id: 'ai', label: 'Нейросети' },
  { id: 'gain', label: 'Растут' },
  { id: 'fav', label: 'Избранное' },
  { id: 'scan', label: 'Сканер ⭐' },
];

const CAPTION: Record<Market, string> = {
  spot: 'Крипта · спот USDT',
  fut: 'Бессрочные фьючерсы USDT',
  stocks: 'Токенизированные акции (xStocks)',
};

const TAG: Record<Market, string> = { spot: 'СПОТ', fut: 'PERP', stocks: 'АКЦИЯ' };

const MAX_ROWS = 100;

interface Props {
  initialMarket?: Market;
  favorites: Set<string>;
  onOpen(market: Market, symbol: string): void;
  onExtern(): void;
  onOpenLearn(): void;
  onUnlock(): void;
}

export function Markets({ initialMarket = 'spot', favorites, onOpen, onExtern, onOpenLearn, onUnlock }: Props) {
  const [market, setMarket] = useState<Market>(initialMarket);
  const { futuresOpen } = useLearn();
  const locked = market === 'fut' && !futuresOpen;
  const [chip, setChip] = useState<Chip>('top');
  const [query, setQuery] = useState('');
  const { rows, error } = useMarketList(market);

  const visible = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toUpperCase();
    let list = rows;
    if (q) list = list.filter((r) => r.base.includes(q) || (coinName(r.base) || '').toUpperCase().includes(q));
    if (chip === 'ai') list = list.filter((r) => isAi(r.base));
    if (chip === 'fav') list = list.filter((r) => favorites.has(`${r.market}:${r.symbol}`));
    if (chip === 'gain') list = list.filter((r) => r.pct > 0).sort((a, b) => b.pct - a.pct);
    else list = [...list].sort((a, b) => b.turnover - a.turnover);
    return list.slice(0, MAX_ROWS);
  }, [rows, query, chip, favorites]);

  return (
    <div className="screen">
      <header className="mk-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <LogoCoin size={30} />
          <Wordmark size={20} />
        </div>
        <div className={`mk-live ${error ? 'is-off' : ''}`} role="status">
          <i aria-hidden="true" />
          {error ? 'нет связи с Bybit' : 'Bybit · онлайн'}
        </div>
      </header>

      <div style={{ padding: '0 16px 12px' }}>
        <label className="mk-search">
          <Icon name="search" size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск: BTC, Nvidia, TON…"
            aria-label="Поиск по рынкам"
          />
        </label>
      </div>

      <div className="seg" role="tablist" style={{ margin: '0 16px' }}>
        {MARKETS.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={market === m.id}
            onClick={() => {
              haptic();
              setMarket(m.id);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="chips" style={{ padding: '12px 16px 4px' }}>
        {CHIPS.map((c) => (
          <button key={c.id} className="chip" aria-pressed={chip === c.id} onClick={() => setChip(c.id)} data-tour={c.id === 'scan' ? 'chip-scan' : undefined}>
            {c.label}
          </button>
        ))}
      </div>

      {chip !== 'scan' && (
        <div className="mk-caption">
          <span>{CAPTION[market]}</span>
          <span>Цена / 24ч</span>
        </div>
      )}

      <div className="scroll">
        {locked && <FuturesLock onExtern={onExtern} onOpenLearn={onOpenLearn} />}
        {!locked && chip === 'scan' && <Scanner market={market} rows={rows} onOpen={onOpen} onUnlock={onUnlock} />}
        {!locked && chip !== 'scan' && !visible && !error && <SkeletonRows />}
        {!visible && error && <div className="state">Не удалось загрузить данные Bybit. Пробуем снова…</div>}
        {!locked && chip !== 'scan' && visible && visible.length === 0 && (
          <div className="state">
            {chip === 'fav' ? 'Здесь пока пусто. Откройте актив и нажмите звёздочку, чтобы добавить его в избранное.' : 'Ничего не найдено.'}
          </div>
        )}
        {!locked && chip !== 'scan' && visible?.map((r) => <Row key={r.symbol} row={r} onOpen={() => onOpen(r.market, r.symbol)} />)}
      </div>
    </div>
  );
}

function Row({ row, onOpen }: { row: MarketRow; onOpen(): void }) {
  const isStock = row.market === 'stocks';
  const name = coinName(row.base);
  let sub: string;
  if (row.market === 'fut') {
    const parts = ['Бессрочный'];
    if (row.maxLeverage) parts.push(`до ${row.maxLeverage}x`);
    if (row.fundingRate !== undefined) parts.push(`фандинг ${row.fundingRate.toFixed(4)}%`);
    sub = parts.join(' · ');
  } else {
    sub = `${name ? name + ' · ' : ''}об. ${fmtCompact(row.turnover)} $`;
  }
  const up = row.pct >= 0;
  return (
    <button className="mk-row" onClick={onOpen} data-tour={row.base === 'BTC' && row.market === 'spot' ? 'market-btc' : undefined}>
      <span className="mk-icon" style={{ background: coinColor(row.base) }} aria-hidden="true">
        {row.base.replace(/X$/, '').slice(0, 4)}
      </span>
      <span className="mk-main">
        <span className="mk-sym">
          {displayBase(row.base, isStock)}
          <span className="muted mk-quote">/USDT</span>
          <span className="tag">{TAG[row.market]}</span>
        </span>
        <span className="mk-sub">{sub}</span>
      </span>
      <span className="mk-right">
        <span className="num mk-price">{groupDigits(row.price)}</span>
        <span className={`num mk-pct ${up ? 'up' : 'down'}`}>
          {up ? '▲' : '▼'} {fmtPct(row.pct)}
        </span>
      </span>
    </button>
  );
}

function SkeletonRows() {
  return (
    <div aria-label="Загрузка" style={{ padding: '4px 16px' }}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0' }}>
          <div className="skeleton" style={{ width: 36, height: 36, borderRadius: '50%' }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: '45%', height: 14 }} />
            <div className="skeleton" style={{ width: '65%', height: 10, marginTop: 8 }} />
          </div>
          <div className="skeleton" style={{ width: 70, height: 14 }} />
        </div>
      ))}
    </div>
  );
}
