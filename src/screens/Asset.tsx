import { useState } from 'react';
import { marketCategory, useInstrument, useTicker, type Market } from '../bybit/hooks';
import { coinName, displayBase } from '../catalog';
import { Icon } from '../components/Icon';
import { OrderBookView } from '../components/OrderBookView';
import { PriceChart } from '../components/PriceChart';
import { TradesView } from '../components/TradesView';
import { decimalsFromTick, fmtCompact, fmtNum, fmtPct, groupDigits } from '../format';
import { haptic } from '../telegram';
import './asset.css';

const TIMEFRAMES = [
  { id: '1', label: '1м' },
  { id: '15', label: '15м' },
  { id: '60', label: '1ч' },
  { id: '240', label: '4ч' },
  { id: 'D', label: '1д' },
];

const TAG: Record<Market, string> = { spot: 'СПОТ', fut: 'PERP', stocks: 'АКЦИЯ' };

interface Props {
  market: Market;
  symbol: string;
  favorite: boolean;
  onToggleFavorite(): void;
  onBack(): void;
}

export function Asset({ market, symbol, favorite, onToggleFavorite, onBack }: Props) {
  const category = marketCategory[market];
  const inst = useInstrument(category, symbol);
  const ticker = useTicker(category, symbol);
  const [tf, setTf] = useState('60');
  const [tab, setTab] = useState<'book' | 'trades'>('book');

  const base = inst?.baseCoin || symbol.replace(/USDT$/, '');
  const shown = displayBase(base, market === 'stocks');
  const decimals = decimalsFromTick(inst?.priceFilter.tickSize);
  const pct = ticker ? Number(ticker.price24hPcnt) * 100 : 0;
  const last = ticker ? Number(ticker.lastPrice) : 0;
  const change = ticker ? last - last / (1 + pct / 100) : 0;
  const up = pct >= 0;
  const name = coinName(base);

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Назад к рынкам">
          <Icon name="back" />
        </button>
        <div className="topbar-title">
          <b>
            {shown}/USDT <span className="tag">{TAG[market]}</span>
          </b>
          <small>{name ? `${name} · ` : ''}данные Bybit в реальном времени</small>
        </div>
        <button
          className="icon-btn"
          onClick={() => {
            haptic();
            onToggleFavorite();
          }}
          aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-pressed={favorite}
          style={{ color: favorite ? 'var(--accent)' : 'var(--muted)' }}
        >
          <Icon name="star" fill={favorite} />
        </button>
      </header>

      <div className="scroll">
        <div className="as-price">
          <div>
            <div className={`num as-last ${up ? 'up' : 'down'}`}>{ticker ? groupDigits(ticker.lastPrice) : '—'}</div>
            <div className={`num as-change ${up ? 'up' : 'down'}`}>
              {ticker ? `${up ? '▲ +' : '▼ −'}${fmtNum(Math.abs(change), decimals)} (${fmtPct(pct)})` : ' '}
            </div>
          </div>
          <dl className="num as-stats">
            <dt>Макс 24ч</dt>
            <dd>{ticker ? groupDigits(ticker.highPrice24h) : '—'}</dd>
            <dt>Мин 24ч</dt>
            <dd>{ticker ? groupDigits(ticker.lowPrice24h) : '—'}</dd>
            <dt>Оборот</dt>
            <dd>{ticker ? `${fmtCompact(Number(ticker.turnover24h))} $` : '—'}</dd>
            {market === 'fut' && ticker?.fundingRate && (
              <>
                <dt>Фандинг</dt>
                <dd>{(Number(ticker.fundingRate) * 100).toFixed(4)}%</dd>
              </>
            )}
          </dl>
        </div>

        <div className="as-tf" role="group" aria-label="Таймфрейм">
          {TIMEFRAMES.map((t) => (
            <button key={t.id} aria-pressed={tf === t.id} onClick={() => setTf(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ margin: '0 8px 0 16px' }}>
          <PriceChart
            category={category}
            symbol={symbol}
            interval={tf}
            precision={decimals}
            minMove={Number(inst?.priceFilter.tickSize) || 10 ** -decimals}
          />
        </div>

        <div className="card as-soon">
          <span className="as-soon-icon">
            <Icon name="ai" size={18} />
          </span>
          <span>
            <b>AI-помощник и инструменты анализа</b>
            <small>Индикаторы, уровни и разбор графика — в следующих обновлениях.</small>
          </span>
        </div>

        <div className="underline-tabs" role="tablist" style={{ padding: '4px 16px 0' }}>
          <button role="tab" aria-selected={tab === 'book'} onClick={() => setTab('book')}>
            Стакан
          </button>
          <button role="tab" aria-selected={tab === 'trades'} onClick={() => setTab('trades')}>
            Сделки
          </button>
        </div>
        {tab === 'book' ? (
          <OrderBookView category={category} symbol={symbol} base={shown} decimals={decimals} lastPrice={ticker?.lastPrice} lastUp={up} />
        ) : (
          <TradesView category={category} symbol={symbol} base={shown} decimals={decimals} />
        )}
      </div>

      <div className="bottombar">
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" style={{ flex: 1, background: 'var(--up)', borderColor: 'var(--up)', color: 'var(--bg)' }} disabled>
            Купить
          </button>
          <button className="btn" style={{ flex: 1, background: 'var(--down)', borderColor: 'var(--down)', color: 'var(--bg)' }} disabled>
            Продать
          </button>
        </div>
        <div className="muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 8 }}>
          Демо-торговля появится в следующем обновлении
        </div>
      </div>
    </div>
  );
}
