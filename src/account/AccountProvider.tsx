import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { weekStats } from '../demo/weekStats';
import { setPartner } from '../access';
import { PARTNER_BONUS, useDemo } from '../demo/DemoProvider';
import { equity, type Account } from '../demo/model';
import { useLearn } from '../learn/LearnProvider';
import { inTelegram, requestWriteAccess, storageGet, storageSet } from '../telegram';
import { api, ApiError, canCallServer } from './api';

export type UidStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface Me {
  uid: string | null;
  uidStatus: UidStatus;
  digest: boolean;
  demoAlerts: boolean;
  canWrite: boolean;
  owner: boolean;
  reminders: string[];
  alerts: PriceAlert[];
  rating: boolean;
  xpPending: number;
  invite: { link: string; invited: number; learning: number; xp: number };
  duelWins?: number;
  champCount?: number;
}

export interface PriceAlert {
  id: number;
  category: 'spot' | 'linear';
  symbol: string;
  base: string;
  dp: number;
  price: number;
  dir: 'above' | 'below';
}

export interface RemindEvent {
  id: string;
  title: string;
  at: number;
}

interface AccountContext {
  me: Me | null; // null — ещё грузим или нет связи с сервером
  offline: boolean; // вне Telegram или сервер недоступен
  partner: boolean; // бонусы партнёра уже начислены на этом аккаунте
  submitUid(uid: string): Promise<string | null>; // текст ошибки или null
  setDigest(on: boolean): Promise<string | null>;
  setDemoAlerts(on: boolean): Promise<string | null>;
  setRating(on: boolean): Promise<string | null>;
  toggleReminder(e: RemindEvent): Promise<string | null>;
  allowBot(): Promise<string | null>;
  addAlert(a: Omit<PriceAlert, 'id'>): Promise<string | null>;
  delAlert(id: number): Promise<string | null>;
}

const Ctx = createContext<AccountContext | null>(null);

export function useAccount() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAccount вне AccountProvider');
  return v;
}

const XP_BONUS = 500;
const BONUS_KEY = 'partner_bonus';
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Не получилось. Попробуйте ещё раз');
const HEARTBEAT_MS = 60e3;

// Что серверу нужно для уведомлений о сделках: открытые позиции, ордера и монеты под лимитками на продажу.
function demoSnapshot(a: Account) {
  return {
    positions: a.positions,
    orders: a.orders,
    holdings: a.holdings.filter((h) => a.orders.some((o) => o.side === 'sell' && o.symbol === h.symbol)),
    syncedAt: a.syncedAt,
  };
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(!canCallServer);
  const [partner, setPartnerState] = useState(false);
  const { acc, prices, act } = useDemo();
  const { state, ready, addXp } = useLearn();
  const bonusChecked = useRef(false);

  // Бонус начислен раньше — доступ открываем сразу, не дожидаясь сервера.
  useEffect(() => {
    storageGet(BONUS_KEY).then((v) => {
      if (v === '1') {
        setPartnerState(true);
        setPartner(true);
      }
    });
  }, []);

  const loaded = useRef(false);
  useEffect(() => {
    if (!canCallServer || loaded.current) return;
    loaded.current = true;
    api<Me>('me')
      .then(setMe)
      .catch(() => setOffline(true));
  }, []);

  // UID подтверждён — один раз начисляем бонусы: +40 000 к демо-счёту (прогресс сохраняется) и +500 XP.
  useEffect(() => {
    if (me?.uidStatus !== 'approved' || !acc || !ready || bonusChecked.current) return;
    bonusChecked.current = true;
    setPartner(true);
    setPartnerState(true);
    storageGet(BONUS_KEY).then((v) => {
      if (v === '1') return;
      storageSet(BONUS_KEY, '1');
      act((a) => ({
        acc: { ...a, balance: a.balance + PARTNER_BONUS, start: a.start + PARTNER_BONUS },
        events: [{ tone: 'ok', text: `🎉 Бонус партнёра: +${PARTNER_BONUS.toLocaleString('ru-RU')} USDT и +${XP_BONUS} XP` }],
      }));
      addXp(XP_BONUS);
    });
  }, [me, acc, ready, act, addXp]);

  // Сводка прогресса для админ-панели владельца: XP, уроки, стоимость демо-счёта.
  const lessons = Object.keys(state.lessons).length;
  const eq = acc ? Math.round(equity(acc, prices)) : null;
  const eqRef = useRef(eq);
  eqRef.current = eq;
  useEffect(() => {
    if (!me || !ready) return;
    const t = window.setTimeout(() => {
      const a = accRef.current;
      storageGet('tour_done').then((tour) =>
        api('me', {
          action: 'sync',
          xp: state.xp,
          lessons,
          equity: eqRef.current ?? undefined,
          pnl: a && eqRef.current !== null ? eqRef.current - a.start : undefined,
          academy: state.academy,
          badges: Object.keys(state.badges ?? {}).length,
          week: a ? weekStats(a.history) : undefined,
          steps: { tour: tour === '1', trade: !!a && (a.history.length > 0 || a.positions.length > 0 || a.holdings.length > 0), lesson: lessons > 0, risk: !!state.exams.m3?.passed },
        }).catch(() => {}),
      );
    }, 5000);
    return () => window.clearTimeout(t);
  }, [me, ready, state.xp, lessons, state.academy, state.badges, acc?.history.length]);

  // Уведомления о демо-сделках: копия позиций и ордеров уходит на сервер при каждом их изменении,
  // а раз в минуту, пока приложение открыто, — сигнал «я здесь» (тогда бот не дублирует всплывашки).
  const alerts = !!me?.demoAlerts && !!me.canWrite;
  const watchKey = acc ? JSON.stringify([acc.positions, acc.orders]) : null;
  const accRef = useRef(acc);
  accRef.current = acc;
  const sentKey = useRef<string | null>(null);
  useEffect(() => {
    if (!alerts || watchKey === null || watchKey === sentKey.current) return;
    const t = window.setTimeout(() => {
      if (!accRef.current) return;
      sentKey.current = watchKey;
      api('me', { action: 'demo', snapshot: demoSnapshot(accRef.current), active: document.visibilityState === 'visible' }).catch(() => {
        sentKey.current = null;
      });
    }, 2000);
    return () => window.clearTimeout(t);
  }, [alerts, watchKey]);
  useEffect(() => {
    if (!alerts) return;
    const beat = () => {
      const a = accRef.current;
      if (document.visibilityState === 'visible' && a && (a.positions.length || a.orders.length)) api('me', { action: 'demo', active: true }).catch(() => {});
    };
    const t = window.setInterval(beat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', beat);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', beat);
    };
  }, [alerts]);

  const submitUid = useCallback(async (uid: string) => {
    try {
      setMe(await api<Me>('me', { action: 'uid', uid }));
      return null;
    } catch (e) {
      return errText(e);
    }
  }, []);

  // Боту нужно разрешение писать пользователю. Если он уже нажимал /start — разрешение есть.
  const ensureWrite = useCallback(async (cur: Me): Promise<Me | string> => {
    if (cur.canWrite) return cur;
    const granted = inTelegram ? await requestWriteAccess() : import.meta.env.DEV;
    if (!granted) return 'Разрешите боту писать вам — иначе уведомления не придут';
    const next = await api<Me>('me', { action: 'settings', canWrite: true });
    setMe(next);
    return next;
  }, []);

  // Переключатели уведомлений в боте: включение просит у Telegram разрешение писать.
  const setBotSetting = useCallback(
    async (field: 'digest' | 'demoAlerts', on: boolean) => {
      if (!me) return 'Нет связи с сервером';
      try {
        if (on) {
          const w = await ensureWrite(me);
          if (typeof w === 'string') return w;
        }
        setMe((m) => (m ? { ...m, [field]: on } : m));
        setMe(await api<Me>('me', { action: 'settings', [field]: on }));
        return null;
      } catch (e) {
        return errText(e);
      }
    },
    [me, ensureWrite],
  );
  const setDigest = useCallback((on: boolean) => setBotSetting('digest', on), [setBotSetting]);
  const setRating = useCallback(async (on: boolean) => {
    setMe((m) => (m ? { ...m, rating: on } : m));
    try {
      setMe(await api<Me>('me', { action: 'settings', rating: on }));
      return null;
    } catch (e) {
      return errText(e);
    }
  }, []);

  // XP от сервера (бонус за приглашение друга): сначала списываем на сервере, потом начисляем — без двойного бонуса.
  const claiming = useRef(false);
  useEffect(() => {
    const n = me?.xpPending ?? 0;
    if (!n || !ready || claiming.current) return;
    claiming.current = true;
    api<Me>('me', { action: 'claim', n })
      .then((next) => {
        addXp(n);
        setMe(next);
      })
      .catch(() => {})
      .finally(() => {
        claiming.current = false;
      });
  }, [me?.xpPending, ready, addXp]);
  const setDemoAlerts = useCallback(
    (on: boolean) => {
      sentKey.current = null; // после включения сразу отправим копию счёта
      return setBotSetting('demoAlerts', on);
    },
    [setBotSetting],
  );

  const toggleReminder = useCallback(
    async (e: RemindEvent) => {
      if (!me) return 'Напоминания работают в приложении внутри Telegram';
      const on = !me.reminders.includes(e.id);
      try {
        if (on) {
          const w = await ensureWrite(me);
          if (typeof w === 'string') return w;
        }
        setMe((m) => (m ? { ...m, reminders: on ? [...m.reminders, e.id] : m.reminders.filter((x) => x !== e.id) } : m));
        setMe(await api<Me>('me', { action: 'remind', id: e.id, title: e.title, at: e.at, on }));
        return null;
      } catch (err) {
        api<Me>('me').then(setMe).catch(() => {});
        return errText(err);
      }
    },
    [me, ensureWrite],
  );

  const allowBot = useCallback(async () => {
    if (!me) return 'Нет связи с сервером';
    try {
      const w = await ensureWrite(me);
      return typeof w === 'string' ? w : null;
    } catch (e) {
      return errText(e);
    }
  }, [me, ensureWrite]);

  const addAlert = useCallback(
    async (a: Omit<PriceAlert, 'id'>) => {
      if (!me) return 'Оповещения работают в приложении внутри Telegram';
      try {
        const w = await ensureWrite(me);
        if (typeof w === 'string') return w;
        setMe(await api<Me>('me', { action: 'alert', op: 'add', ...a }));
        return null;
      } catch (e) {
        return errText(e);
      }
    },
    [me, ensureWrite],
  );

  const delAlert = useCallback(async (id: number) => {
    setMe((m) => (m ? { ...m, alerts: m.alerts.filter((x) => x.id !== id) } : m));
    try {
      setMe(await api<Me>('me', { action: 'alert', op: 'del', id }));
      return null;
    } catch (e) {
      api<Me>('me').then(setMe).catch(() => {});
      return errText(e);
    }
  }, []);

  return <Ctx.Provider value={{ me, offline, partner, submitUid, setDigest, setDemoAlerts, setRating, toggleReminder, allowBot, addAlert, delAlert }}>{children}</Ctx.Provider>;
}
