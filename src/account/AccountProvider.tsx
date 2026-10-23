import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { setPartner } from '../access';
import { PARTNER_BONUS, useDemo } from '../demo/DemoProvider';
import { equity } from '../demo/model';
import { useLearn } from '../learn/LearnProvider';
import { inTelegram, requestWriteAccess, storageGet, storageSet } from '../telegram';
import { api, ApiError, canCallServer } from './api';

export type UidStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface Me {
  uid: string | null;
  uidStatus: UidStatus;
  digest: boolean;
  canWrite: boolean;
  owner: boolean;
  reminders: string[];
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
  toggleReminder(e: RemindEvent): Promise<string | null>;
  allowBot(): Promise<string | null>;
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
      api('me', { action: 'sync', xp: state.xp, lessons, equity: eqRef.current ?? undefined, academy: state.academy }).catch(() => {});
    }, 5000);
    return () => window.clearTimeout(t);
  }, [me, ready, state.xp, lessons, state.academy]);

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
    if (!granted) return 'Разрешите боту писать вам — иначе напоминание не придёт';
    const next = await api<Me>('me', { action: 'settings', canWrite: true });
    setMe(next);
    return next;
  }, []);

  const setDigest = useCallback(
    async (on: boolean) => {
      if (!me) return 'Нет связи с сервером';
      try {
        if (on) {
          const w = await ensureWrite(me);
          if (typeof w === 'string') return w;
        }
        setMe((m) => (m ? { ...m, digest: on } : m));
        setMe(await api<Me>('me', { action: 'settings', digest: on }));
        return null;
      } catch (e) {
        return errText(e);
      }
    },
    [me, ensureWrite],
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

  return <Ctx.Provider value={{ me, offline, partner, submitUid, setDigest, toggleReminder, allowBot }}>{children}</Ctx.Provider>;
}
