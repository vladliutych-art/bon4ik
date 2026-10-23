import { useMemo, useState } from 'react';
import { useAccount } from '../account/AccountProvider';
import type { Market } from '../bybit/hooks';
import { Icon } from '../components/Icon';
import { NewsCard } from '../components/NewsCard';
import { findModule } from '../learn/content';
import { timeLeft, useCalendar, useFeed, type CalEvent, type FeedItem } from '../news/data';
import { haptic, hapticNotify, openExternal } from '../telegram';
import './news.css';

type Filter = 'all' | 'hot' | 'bybit' | 'BTC' | 'ETH' | 'ai' | 'macro';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'hot', label: 'Важные' },
  { id: 'bybit', label: 'Bybit' },
  { id: 'BTC', label: 'BTC' },
  { id: 'ETH', label: 'ETH' },
  { id: 'ai', label: 'Нейросети' },
  { id: 'macro', label: 'Макро' },
];

const match = (f: Filter) => (n: FeedItem) =>
  f === 'all' ? true : f === 'hot' ? n.important : f === 'bybit' ? n.bybit : f === 'ai' || f === 'macro' ? n.topics.includes(f) : n.coins.some((c) => c.key === f);

interface Props {
  onCoin(market: Market, symbol: string): void;
  onLesson(id: string): void;
}

export function News({ onCoin, onLesson }: Props) {
  const [tab, setTab] = useState<'feed' | 'cal'>('feed');
  const [filter, setFilter] = useState<Filter>('all');
  const feed = useFeed();
  const items = useMemo(() => feed.data?.filter(match(filter)).slice(0, 60) ?? null, [feed.data, filter]);

  return (
    <div className="screen">
      <header style={{ padding: '16px 16px 10px' }}>
        <h1 className="h1">Новости</h1>
      </header>
      <div className="seg" role="tablist" style={{ margin: '0 16px' }}>
        <button role="tab" aria-selected={tab === 'feed'} onClick={() => setTab('feed')}>
          Лента
        </button>
        <button role="tab" aria-selected={tab === 'cal'} onClick={() => setTab('cal')}>
          Календарь событий
        </button>
      </div>

      {tab === 'feed' ? (
        <>
          <div className="chips" style={{ padding: '12px 16px 6px' }}>
            {FILTERS.map((f) => (
              <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="scroll nw-list">
            {!items && !feed.error && <div className="state">Загружаем новости…</div>}
            {!items && feed.error && <div className="state">Не удалось загрузить новости. Попробуем снова через пару минут.</div>}
            {items && items.length === 0 && <div className="state">По этому фильтру новостей пока нет.</div>}
            {items?.map((n) => <NewsCard key={n.id} item={n} onCoin={onCoin} />)}
            {items && items.length > 0 && (
              <p className="nw-credit">Источники: ForkLog, Bits.media, BeInCrypto, Incrypted и анонсы Bybit. Полные тексты — на сайтах изданий.</p>
            )}
          </div>
        </>
      ) : (
        <Calendar onLesson={onLesson} />
      )}
    </div>
  );
}

function Calendar({ onLesson }: { onLesson(id: string): void }) {
  const cal = useCalendar();
  const [onlyHigh, setOnlyHigh] = useState(false);
  const { me, offline, toggleReminder } = useAccount();
  const [remindMsg, setRemindMsg] = useState<string | null>(null);
  const bell = async (e: CalEvent) => {
    haptic();
    const on = !me?.reminders.includes(e.id);
    const err = await toggleReminder({ id: e.id, title: e.title, at: e.at });
    hapticNotify(err ? 'error' : 'success');
    setRemindMsg(err ?? (on ? `Напомню в боте за 15 минут: «${e.title}»` : 'Напоминание снято'));
    window.setTimeout(() => setRemindMsg(null), 3500);
  };
  const now = Date.now();
  const events = cal.data?.filter((e) => e.at > now - 3 * 3600e3 && (!onlyHigh || e.impact !== 'medium')) ?? null;

  const days = new Map<string, CalEvent[]>();
  for (const e of events ?? []) {
    const d = new Date(e.at).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(d, [...(days.get(d) ?? []), e]);
  }

  return (
    <div className="scroll nw-list">
      <div className="nw-cal-head">
        <label className="nw-toggle">
          <input type="checkbox" checked={onlyHigh} onChange={(e) => setOnlyHigh(e.target.checked)} />
          Только самые важные
        </label>
        <span className="muted">Время — ваше местное</span>
      </div>

      <button className="nw-lesson" onClick={() => onLesson('m6-l4')}>
        <Icon name="learn" size={18} />
        <span>Как торговать вокруг событий — урок {findModule('m6')?.n}.4</span>
        <Icon name="next" size={16} />
      </button>

      {!events && !cal.error && <div className="state">Загружаем календарь…</div>}
      {!events && cal.error && <div className="state">Не удалось загрузить календарь.</div>}
      {events && events.length === 0 && <div className="state">На ближайшие дни значимых событий нет. Календарь следующей недели появляется к выходным.</div>}

      {[...days.entries()].map(([day, list]) => (
        <section key={day}>
          <h2 className="nw-day">{day}</h2>
          <div className="nw-events">
            {list.map((e) => (
              <div key={e.id} className={`nw-event ${e.at < now ? 'is-past' : ''}`}>
                <div className="nw-time num">{new Date(e.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</div>
                <div className="nw-event-body">
                  <b>{e.title}</b>
                  <small>
                    <span className={`nw-impact nw-impact--${e.impact}`}>{e.impact === 'high' ? '●●●' : e.impact === 'medium' ? '●●○' : 'Bybit'}</span>
                    {e.impact !== 'bybit' && <span> США</span>}
                    {e.forecast && <span> · прогноз {e.forecast}</span>}
                    {e.previous && <span> · ранее {e.previous}</span>}
                  </small>
                  <small className="nw-left">{timeLeft(e.at, now)}</small>
                </div>
                {e.link && (
                  <button className="pt-action" onClick={() => openExternal(e.link!)}>
                    Анонс
                  </button>
                )}
                {!offline && e.at > now && (
                  <button
                    className={`nw-bell ${me?.reminders.includes(e.id) ? 'is-on' : ''}`}
                    aria-pressed={!!me?.reminders.includes(e.id)}
                    aria-label={`Напомнить за 15 минут: ${e.title}`}
                    disabled={!me}
                    onClick={() => bell(e)}
                  >
                    <Icon name="bell" size={18} fill={!!me?.reminders.includes(e.id)} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      <p className="nw-credit">
        Макро-календарь — по данным Forex Factory (события США средней и высокой важности).
        {!offline && ' Колокольчик — напоминание в боте за 15 минут до события.'}
      </p>
      {remindMsg && (
        <div className="nw-remind" role="status">
          {remindMsg}
        </div>
      )}
    </div>
  );
}
