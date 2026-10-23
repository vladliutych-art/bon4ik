import type { Market } from '../bybit/hooks';
import { ago, type FeedItem } from '../news/data';
import { openExternal } from '../telegram';
import { Icon } from './Icon';
import '../screens/news.css';

// Карточка новости: заголовок и начало анонса; полный текст — на сайте источника.
export function NewsCard({ item, onCoin, compact }: { item: FeedItem; onCoin?(market: Market, symbol: string): void; compact?: boolean }) {
  return (
    <article className={`nw-card ${item.important ? 'is-important' : ''}`}>
      <div className="nw-meta">
        {item.important && <span className="nw-badge nw-badge--hot">ВАЖНО</span>}
        {item.label && <span className="nw-badge nw-badge--bybit">{item.label}</span>}
        <span className="nw-src">{item.source}</span>
        <span>·</span>
        <span>{ago(item.at)}</span>
      </div>
      <button className="nw-title" onClick={() => openExternal(item.link)}>
        {item.title}
      </button>
      {!compact && item.summary && <p className="nw-summary">{item.summary}</p>}
      <div className="nw-foot">
        {item.coins.map((c) => (
          <button key={c.key} className="nw-coin num" onClick={() => onCoin?.(c.market, c.symbol)} disabled={!onCoin}>
            {c.label}
          </button>
        ))}
        <button className="nw-open" onClick={() => openExternal(item.link)}>
          Читать в {item.source}
          <Icon name="next" size={14} />
        </button>
      </div>
    </article>
  );
}
