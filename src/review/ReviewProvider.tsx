import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useDemo } from '../demo/DemoProvider';
import type { HistoryItem } from '../demo/model';
import { useCalendar } from '../news/data';
import { storageGet, storageSet } from '../telegram';
import { marketContext, reviewable, type ReviewCtx } from './grade';

interface ReviewContext {
  ctxOf(id: string): ReviewCtx | undefined;
  popup: HistoryItem | null; // свежая закрытая сделка — показать разбор
  show(h: HistoryItem): void;
  close(): void;
}

const Ctx = createContext<ReviewContext | null>(null);

export function useReview() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useReview вне ReviewProvider');
  return v;
}

const KEY = 'reviews';
const FRESH_MS = 2 * 60e3; // закрылась только что — показываем разбор сразу

// Хранит данные рынка на момент входа для каждой закрытой сделки и показывает разбор после закрытия.
export function ReviewProvider({ children }: { children: ReactNode }) {
  const { acc } = useDemo();
  const cal = useCalendar();
  const [ctx, setCtx] = useState<Record<string, ReviewCtx>>({});
  const [loaded, setLoaded] = useState(false);
  const [popup, setPopup] = useState<HistoryItem | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const busy = useRef(new Set<string>());

  useEffect(() => {
    storageGet(KEY).then((v) => {
      try {
        if (v) setCtx(JSON.parse(v));
      } catch {
        // повреждённое значение — посчитаем заново
      }
      setLoaded(true);
    });
  }, []);

  // Новые закрытия: считаем контекст, свежие — показываем.
  useEffect(() => {
    if (!acc || !loaded) return;
    const items = acc.history.filter(reviewable);
    if (!seen.current) {
      seen.current = new Set(items.map((h) => h.id));
    } else {
      const fresh = items.filter((h) => !seen.current!.has(h.id));
      fresh.forEach((h) => seen.current!.add(h.id));
      const live = fresh.find((h) => Date.now() - h.t < FRESH_MS);
      if (live) setPopup(live);
    }
    // Ждём календарь (или ошибку загрузки), чтобы проверить события рядом со входом.
    if (!cal.data && !cal.error) return;
    for (const h of items) {
      if (ctx[h.id] || busy.current.has(h.id) || h.kind === 'sell') continue;
      busy.current.add(h.id);
      marketContext(h, cal.data).then((c) => {
        setCtx((cur) => {
          const ids = new Set(acc.history.map((x) => x.id));
          const next = Object.fromEntries(Object.entries({ ...cur, [h.id]: c }).filter(([id]) => ids.has(id)));
          storageSet(KEY, JSON.stringify(next));
          return next;
        });
      });
    }
  }, [acc, loaded, ctx, cal.data]);

  const ctxOf = useCallback((id: string) => ctx[id], [ctx]);
  const close = useCallback(() => setPopup(null), []);

  return <Ctx.Provider value={{ ctxOf, popup, show: setPopup, close }}>{children}</Ctx.Provider>;
}
