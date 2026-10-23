import { useEffect, useMemo, useState } from 'react';
import { analyze, fetchMoneyNow, type MoneyNow } from '../analysis/analyze';
import type { Kline } from '../bybit/rest';
import { AlertSheet } from '../components/AlertSheet';
import { ChartTools, type ToolId } from '../components/ChartTools';
import { useAccount } from '../account/AccountProvider';
import { MarketSummary } from '../components/MarketSummary';
import { marketCategory, useInstrument, useTicker, type Market } from '../bybit/hooks';
import { coinName, displayBase } from '../catalog';
import { Icon } from '../components/Icon';
import { OrderBookView } from '../components/OrderBookView';
import { PriceChart } from '../components/PriceChart';
import { Portfolio } from '../components/Portfolio';
import { type ChartLine } from '../components/PriceChart';
import { TopBar } from '../components/TopBar';
import { TradesView } from '../components/TradesView';
import { useDemo } from '../demo/DemoProvider';
import { NewsCard } from '../components/NewsCard';
import { nextBigEvent, timeLeft, useCalendar, useFeed } from '../news/data';
import { track } from '../learn/track';
import { priceKey } from '../demo/model';
import { decimalsFromTick, fmtCompact, fmtNum, fmtPct, groupDigits } from '../format';
import { haptic, storageGet, storageSet } from '../telegram';
import './asset.css';

const TIMEFRAMES = [
  { id: '1', label: '1м' },
  { id: '15', label: '15м' },
  { id: '60', label: '1ч' },
  { id: '240', label: '4ч' },
  { id: 'D', label: '1д' },
];

const TAG: Record<Market, string> = { spot: 'СПОТ', fut: 'PERP', stocks: 'АКЦИЯ' };

const TOOLS_KEY = 'chart_tools';

// Выбранные инструменты общие для всех монет и запоминаются между запусками.
function useChartTools() {
  const [on, setOn] = useState<ToolId[]>(['levels']);
  useEffect(() => {
    storageGet(TOOLS_KEY).then((v) => {
      let list: ToolId[] = ['levels'];
      try {
        if (v) list = JSON.parse(v);
      } catch {
        // повреждённое значение — оставляем по умолчанию
      }
      setOn(list);
      // Уже включённые инструменты тоже засчитываются в практике уроков.
      for (const id of list) track({ k: 'ind', id });
    });
  }, []);
  const change = (next: ToolId[]) => {
    setOn(next);
    storageSet(TOOLS_KEY, JSON.stringify(next));
  };
  return [on, change] as const;
}

interface Props {
  market: Market;
  symbol: string;
  favorite: boolean;
  onToggleFavorite(): void;
  onBack(): void;
  onTrade(intent: 'buy' | 'sell'): void;
  onCoin(market: Market, symbol: string): void;
}

export function Asset({ market, symbol, favorite, onToggleFavorite, onBack, onTrade, onCoin }: Props) {
  const category = marketCategory[market];
  const inst = useInstrument(category, symbol);
  const ticker = useTicker(category, symbol);
  const [tf, setTf] = useState('60');
  const [tab, setTab] = useState<'book' | 'trades'>('book');
  useEffect(() => track({ k: 'open-asset', m: market }), [market, symbol]);

  const base = inst?.baseCoin || symbol.replace(/USDT$/, '');
  const shown = displayBase(base, market === 'stocks');
  const decimals = decimalsFromTick(inst?.priceFilter.tickSize);
  const pct = ticker ? Number(ticker.price24hPcnt) * 100 : 0;
  const last = ticker ? Number(ticker.lastPrice) : 0;
  const change = ticker ? last - last / (1 + pct / 100) : 0;
  const up = pct >= 0;
  const name = coinName(base);
  const { acc } = useDemo();
  const feed = useFeed();
  const cal = useCalendar();
  const event = nextBigEvent(cal.data);
  const newsKey = base.replace(/X$/, '');
  const coinNews = feed.data?.filter((n) => n.coins.some((c) => c.key === newsKey)).slice(0, 4) ?? [];
  const fut = market === 'fut';
  const [tools, setTools] = useChartTools();
  const [alertOpen, setAlertOpen] = useState(false);
  const { me } = useAccount();
  const myAlerts = me?.alerts.filter((a) => a.symbol === symbol && a.category === category).length ?? 0;
  const [candles, setCandles] = useState<Kline[] | null>(null);
  const [money, setMoney] = useState<MoneyNow | null>(null);
  useEffect(() => setCandles(null), [symbol, tf]);

  // Деньги на фьючерсах — для сводки, раз в минуту.
  useEffect(() => {
    if (!fut) return;
    let alive = true;
    const load = () => fetchMoneyNow(symbol).then((m) => alive && setMoney(m), () => {});
    load();
    const t = window.setInterval(load, 60e3);
    return () => {
      alive = false;
      window.clearInterval(t);
      setMoney(null);
    };
  }, [fut, symbol]);

  const analysis = useMemo(
    () => (candles ? analyze(candles, fut ? money : null, event ? { title: event.title, at: event.at } : null, (p) => fmtNum(p, decimals)) : null),
    [candles, money, fut, event, decimals],
  );

  const mine = acc
    ? {
        positions: acc.positions.filter((p) => p.symbol === symbol && p.market === market),
        orders: acc.orders.filter((o) => o.symbol === symbol && o.market === market),
        holding: acc.holdings.find((h) => h.symbol === symbol && h.market === market),
      }
    : null;
  const hasOpen = !!mine && (mine.positions.length > 0 || !!mine.holding);
  const hasOrders = !!mine && mine.orders.length > 0;

  // Линии на графике: вход, тейк, стоп, ликвидация, лимитки.
  const lines: ChartLine[] = [];
  for (const p of mine?.positions ?? []) {
    lines.push({ price: p.entry, color: '#ECEEF2', title: `Вход ${p.side === 'long' ? 'лонг' : 'шорт'}` });
    if (p.tp) lines.push({ price: p.tp, color: '#2DBE8C', title: 'Тейк' });
    if (p.sl) lines.push({ price: p.sl, color: '#FFB547', title: 'Стоп' });
    lines.push({ price: p.liq, color: '#F0566B', title: 'Ликвидация' });
  }
  for (const o of mine?.orders ?? []) lines.push({ price: o.price, color: '#5BD1FF', title: 'Лимит' });
  if (mine?.holding) lines.push({ price: mine.holding.avg, color: '#ECEEF2', title: 'Ср. цена' });
  if (tools.includes('levels') && analysis) {
    for (const l of analysis.supports) lines.push({ price: l.price, color: '#2DBE8C', title: `Подд. ×${l.touches}` });
    for (const l of analysis.resistances) lines.push({ price: l.price, color: '#F0566B', title: `Сопр. ×${l.touches}` });
  }

  return (
    <div className="screen">
      <TopBar
        onBack={onBack}
        backLabel="Назад к рынкам"
        title={
          <>
            {shown}/USDT <span className="tag">{TAG[market]}</span>
          </>
        }
        subtitle={`${name ? `${name} · ` : ''}данные Bybit в реальном времени`}
        right={
          <div style={{ display: 'flex' }}>
            <button
              className="icon-btn"
              onClick={() => {
                haptic();
                setAlertOpen(true);
              }}
              aria-label={myAlerts ? `Ценовые оповещения: ${myAlerts}` : 'Поставить ценовое оповещение'}
              style={{ color: myAlerts ? 'var(--accent)' : 'var(--muted)' }}
            >
              <Icon name="bell" fill={myAlerts > 0} />
            </button>
            <button
              className="icon-btn"
              onClick={() => {
                haptic();
                if (!favorite) track({ k: 'fav' });
                onToggleFavorite();
              }}
              aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              aria-pressed={favorite}
              style={{ color: favorite ? 'var(--accent)' : 'var(--muted)' }}
            >
              <Icon name="star" fill={favorite} />
            </button>
          </div>
        }
      />

      <div className="scroll">
        {event && (
          <div className="nw-banner" role="status">
            <Icon name="info" size={18} />
            <span>
              {timeLeft(event.at)} — {event.title}. Возможна резкая волатильность: уменьшите размер и плечо.
            </span>
          </div>
        )}
        <div className="as-price" data-tour="asset-price">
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
            <button
              key={t.id}
              data-tour={`tf-${t.id}`}
              aria-pressed={tf === t.id}
              onClick={() => {
                if (t.id !== tf) track({ k: 'tf' });
                setTf(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <ChartTools on={tools} onChange={setTools} />

        <div style={{ margin: '0 8px 0 16px' }} data-tour="asset-chart">
          <PriceChart
            category={category}
            symbol={symbol}
            interval={tf}
            precision={decimals}
            minMove={Number(inst?.priceFilter.tickSize) || 10 ** -decimals}
            lines={lines}
            indicators={tools.filter((t): t is Exclude<ToolId, 'levels'> => t !== 'levels')}
            onCandles={setCandles}
          />
        </div>

        <MarketSummary analysis={analysis} loading={!candles} tfLabel={TIMEFRAMES.find((t) => t.id === tf)?.label ?? ''} />

        {(hasOpen || hasOrders) && (
          <section className="as-mine" aria-label="Ваши сделки" data-tour="asset-mine">
            <h2>Ваши сделки · демо</h2>
            {hasOpen && <Portfolio view="open" symbol={symbol} market={market} livePrices={last ? { [priceKey(market, symbol)]: last } : undefined} />}
            {hasOrders && <Portfolio view="orders" symbol={symbol} market={market} livePrices={last ? { [priceKey(market, symbol)]: last } : undefined} />}
          </section>
        )}

        {coinNews.length > 0 && (
          <section className="nw-asset" aria-label={`Новости по ${shown}`}>
            <h2>Новости по {shown}</h2>
            {coinNews.map((n) => (
              <NewsCard key={n.id} item={n} compact onCoin={onCoin} />
            ))}
          </section>
        )}

        <div className="card as-soon">
          <span className="as-soon-icon">
            <Icon name="ai" size={18} />
          </span>
          <span>
            <b>AI-разбор графика</b>
            <small>Разбор нейросетью по кнопке — в следующих обновлениях.</small>
          </span>
        </div>

        <div className="underline-tabs" role="tablist" style={{ padding: '4px 16px 0' }}>
          <button
            role="tab"
            data-tour="asset-book"
            aria-selected={tab === 'book'}
            onClick={() => {
              setTab('book');
              track({ k: 'book' });
            }}
          >
            Стакан
          </button>
          <button
            role="tab"
            aria-selected={tab === 'trades'}
            onClick={() => {
              setTab('trades');
              track({ k: 'book' });
            }}
          >
            Сделки
          </button>
        </div>
        {tab === 'book' ? (
          <OrderBookView category={category} symbol={symbol} base={shown} decimals={decimals} lastPrice={ticker?.lastPrice} lastUp={up} />
        ) : (
          <TradesView category={category} symbol={symbol} base={shown} decimals={decimals} />
        )}
      </div>

      {alertOpen && <AlertSheet category={category} symbol={symbol} base={shown} dp={decimals} price={last} onClose={() => setAlertOpen(false)} />}

      <div className="bottombar">
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" style={{ flex: 1, background: 'var(--up)', borderColor: 'var(--up)', color: 'var(--bg)' }} onClick={() => onTrade('buy')} data-tour="asset-buy">
            {fut ? 'Лонг ▲' : 'Купить'}
          </button>
          <button className="btn" style={{ flex: 1, background: 'var(--down)', borderColor: 'var(--down)', color: 'var(--bg)' }} onClick={() => onTrade('sell')}>
            {fut ? 'Шорт ▼' : 'Продать'}
          </button>
        </div>
        <div className="muted num" style={{ fontSize: 12, textAlign: 'center', marginTop: 8 }}>
          Демо-счёт: {acc ? `${fmtNum(acc.balance, 2)} USDT свободно` : '…'}
        </div>
      </div>
    </div>
  );
}
