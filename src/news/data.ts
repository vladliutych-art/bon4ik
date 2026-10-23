// Лента новостей, анонсы Bybit и календарь событий. Общий кэш для вкладки «Новости» и экрана монеты.

import { useEffect, useState } from 'react';
import { coinsIn, isImportant, topicsOf, type CoinRef, type Topic } from './tags';

export interface FeedItem {
  id: string;
  source: string;
  title: string;
  summary: string;
  link: string;
  at: number;
  coins: CoinRef[];
  topics: Topic[];
  bybit: boolean;
  important: boolean;
  label?: string; // тип анонса Bybit: «Листинг», «Делистинг»…
}

export interface CalEvent {
  id: string;
  at: number;
  title: string;
  impact: 'high' | 'medium' | 'bybit';
  forecast?: string;
  previous?: string;
  link?: string;
}

// Типы анонсов Bybit, которые важны трейдеру (промо и розыгрыши не берём).
const BYBIT_TYPES: Record<string, string> = {
  new_crypto: 'Листинг',
  delistings: 'Делистинг',
  maintenance_updates: 'Техработы',
  product_updates: 'Обновление',
  latest_bybit_news: 'Новости Bybit',
};

interface Announcement {
  title: string;
  description: string;
  type: { key: string; title: string };
  url: string;
  dateTimestamp: number;
  startDateTimestamp?: number;
}

const REFRESH_MS = 5 * 60 * 1000;

function cached<T>(load: () => Promise<T>) {
  let value: T | null = null;
  let at = 0;
  let pending: Promise<T> | null = null;
  return (): Promise<T> => {
    if (value && Date.now() - at < REFRESH_MS) return Promise.resolve(value);
    if (!pending)
      pending = load()
        .then((v) => {
          value = v;
          at = Date.now();
          return v;
        })
        .finally(() => {
          pending = null;
        });
    return pending;
  };
}

const getAnnouncements = cached(async () => {
  const r = await fetch('https://api.bybit.com/v5/announcements/index?locale=ru-RU&limit=40');
  const j = await r.json();
  return ((j?.result?.list ?? []) as Announcement[]).filter((a) => BYBIT_TYPES[a.type?.key]);
});

const getFeed = cached(async (): Promise<FeedItem[]> => {
  const [news, ann] = await Promise.all([
    fetch('/api/news').then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })),
    getAnnouncements().catch(() => [] as Announcement[]),
  ]);
  const fromRss: FeedItem[] = (news.items as { id: string; source: string; title: string; summary: string; link: string; at: number }[]).map((n) => {
    const text = `${n.title} ${n.summary}`;
    return { ...n, coins: coinsIn(text), topics: topicsOf(text), bybit: false, important: isImportant(n.title) };
  });
  const fromBybit: FeedItem[] = ann.map((a) => {
    const text = `${a.title} ${a.description}`;
    const label = BYBIT_TYPES[a.type.key];
    return {
      id: a.url,
      source: 'Bybit',
      title: a.title,
      summary: a.description.length > 220 ? a.description.slice(0, 217) + '…' : a.description,
      link: a.url,
      at: a.dateTimestamp,
      coins: coinsIn(text),
      topics: topicsOf(text),
      bybit: true,
      important: a.type.key === 'delistings' || isImportant(a.title),
      label,
    };
  });
  return [...fromRss, ...fromBybit].sort((a, b) => b.at - a.at);
});

const getCalendar = cached(async (): Promise<CalEvent[]> => {
  const [cal, ann] = await Promise.all([
    fetch('/api/calendar').then((r) => (r.ok ? r.json() : { events: [] })).catch(() => ({ events: [] })),
    getAnnouncements().catch(() => [] as Announcement[]),
  ]);
  const macro: CalEvent[] = cal.events;
  // Анонсы Bybit с датой начала в будущем — листинги, делистинги, техработы.
  const now = Date.now();
  const bybit: CalEvent[] = ann
    .filter((a) => a.startDateTimestamp && a.startDateTimestamp > now && ['new_crypto', 'delistings', 'maintenance_updates'].includes(a.type.key))
    .map((a) => ({ id: a.url, at: a.startDateTimestamp!, title: `${BYBIT_TYPES[a.type.key]}: ${a.title}`, impact: 'bybit' as const, link: a.url }));
  return [...macro, ...bybit].sort((a, b) => a.at - b.at);
});

function useLoaded<T>(get: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      get().then(
        (v) => alive && (setData(v), setError(false)),
        () => alive && setError(true),
      );
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [get]);
  return { data, error };
}

export const useFeed = () => useLoaded(getFeed);
export const useCalendar = () => useLoaded(getCalendar);

// Ближайшее значимое макрособытие: высокая важность в ближайшие 24 ч или средняя в ближайшие 2 ч.
export function nextBigEvent(events: CalEvent[] | null, now = Date.now()): CalEvent | null {
  if (!events) return null;
  return (
    events.find((e) => e.at > now - 15 * 60e3 && ((e.impact === 'high' && e.at - now < 24 * 3600e3) || (e.impact === 'medium' && e.at - now < 2 * 3600e3))) ?? null
  );
}

export function timeLeft(at: number, now = Date.now()) {
  const m = Math.round((at - now) / 60000);
  if (m <= 0) return m > -15 ? 'идёт сейчас' : 'прошло';
  if (m < 60) return `через ${m} мин`;
  const h = Math.floor(m / 60);
  if (h < 24) return `через ${h} ч ${m % 60} мин`;
  return `через ${Math.floor(h / 24)} дн.`;
}

export function ago(at: number, now = Date.now()) {
  const m = Math.max(1, Math.round((now - at) / 60000));
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч назад`;
  return new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}
