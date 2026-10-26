// Рейтинг недели: XP и доходность демо-счёта с понедельника 00:00 по Минску.
import { dailyDay } from '../../src/learn/daily.js';
import { db, type UserRow } from './db.js';

// Неделя: день 0 (1 января 1970) — четверг, поэтому сдвиг +3 делает понедельник началом недели.
export const weekNo = (t = Date.now()) => Math.floor((dailyDay(t) + 3) / 7);

const ret = (pnl: number | null, pnl0: number | null, eq0: number | null) => (eq0 && pnl !== null && pnl0 !== null ? ((pnl - pnl0) / eq0) * 100 : 0);

// При первой синхронизации новой недели: сохраняем итоги прошлой и ставим новую точку отсчёта.
export function rollWeek(u: UserRow, xp: number, pnl: number | null, eq: number | null): Partial<UserRow> {
  const cur = weekNo();
  if (u.week_no === cur) return {};
  const had = u.week_no !== null && u.week_no !== undefined;
  return {
    last_week_no: had ? u.week_no : null,
    last_week_xp: had ? u.xp - (u.week_xp0 ?? u.xp) : null,
    last_week_ret: had ? ret(u.pnl, u.week_pnl0, u.week_eq0) : null,
    week_no: cur,
    week_xp0: xp,
    week_pnl0: pnl,
    week_eq0: eq,
  };
}

export interface Place {
  name: string;
  value: number;
  me: boolean;
}

const nameOf = (u: Pick<UserRow, 'first_name'>) => (u.first_name || 'Трейдер').slice(0, 24);
const SELECT = 'tg_id,first_name,badges,xp,pnl,week_no,week_xp0,week_pnl0,week_eq0,last_week_no,last_week_xp,last_week_ret,rating';

export async function leaderboard(meId: number) {
  const cur = weekNo();
  const rows = await db<UserRow[]>(`users?select=${SELECT}&rating=is.true&week_no=eq.${cur}`);
  const list = (pick: (u: UserRow) => number) => {
    const all = rows.map((u) => ({ name: nameOf(u), value: pick(u), me: u.tg_id === meId, badges: u.badges ?? 0 })).sort((a, b) => b.value - a.value);
    const place = all.findIndex((x) => x.me);
    return { top: all.slice(0, 20), place: place >= 0 ? place + 1 : null, total: all.length };
  };
  return {
    week: cur,
    // Прирост не меньше нуля: опыт только растёт, отрицательное бывает лишь при переустановке.
    xp: list((u) => Math.max(0, u.xp - (u.week_xp0 ?? u.xp))),
    ret: list((u) => Math.round(ret(u.pnl, u.week_pnl0, u.week_eq0) * 100) / 100),
  };
}

// Итоги прошлой недели для понедельничного сообщения: топ-3 по XP и по доходности.
export async function lastWeekWinners() {
  const prev = weekNo() - 1;
  const rows = await db<UserRow[]>(`users?select=${SELECT}&rating=is.true&or=(week_no.eq.${prev},last_week_no.eq.${prev})`);
  const res = rows.map((u) =>
    u.week_no === prev
      ? { name: nameOf(u), xp: u.xp - (u.week_xp0 ?? u.xp), ret: ret(u.pnl, u.week_pnl0, u.week_eq0) }
      : { name: nameOf(u), xp: u.last_week_xp ?? 0, ret: Number(u.last_week_ret ?? 0) },
  );
  const xp = res.filter((r) => r.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 3);
  const r = res.filter((x) => x.ret !== 0).sort((a, b) => b.ret - a.ret).slice(0, 3);
  return { participants: res.length, xp, ret: r };
}
