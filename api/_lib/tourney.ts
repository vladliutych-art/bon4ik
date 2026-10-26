// Турнир недели: все решают одни и те же 10 графиков, в тройке — XP и значок «Чемпион недели».
import { dayStart } from '../../src/learn/daily.js';
import { addXpPending, db, type UserRow } from './db.js';
import { newRounds, type Round } from './history.js';
import { weekNo } from './rating.js';
import { sendTo } from './send.js';
import { openAppButton } from './tg.js';

export const PRIZES = [500, 300, 200];
export const MIN_PLAYERS = 3; // меньше трёх доигравших — наград нет, иначе одиночка забирал бы 500 XP каждую неделю

export interface TourneyRow {
  week: number;
  rounds: Round[];
  settled_at: string | null;
}

export interface EntryRow {
  week: number;
  tg_id: number;
  n: number;
  choices: string[];
  r: number;
  finished_at: string | null;
}

// Конец недели: понедельник 00:00 по Минску (UTC+3) следующей недели. День 0 — четверг, поэтому сдвиг −3.
export const weekEnds = (week: number) => dayStart((week + 1) * 7 - 3);

// Графики недели создаются при первом заходе; одновременные заходы не создадут два набора.
export async function currentTourney(): Promise<TourneyRow> {
  const week = weekNo();
  const [have] = await db<TourneyRow[]>(`tournaments?week=eq.${week}`);
  if (have) return have;
  await db('tournaments?on_conflict=week', { method: 'POST', body: { week, rounds: await newRounds() }, prefer: 'resolution=ignore-duplicates' });
  const [row] = await db<TourneyRow[]>(`tournaments?week=eq.${week}`);
  return row;
}

// Таблица: доигравшие, по итогу в R, при равенстве — кто раньше закончил.
export async function board(week: number) {
  return db<(EntryRow & { users: Pick<UserRow, 'first_name'> | null })[]>(
    `tournament_entries?select=tg_id,r,finished_at,users(first_name)&week=eq.${week}&finished_at=not.is.null&order=r.desc,finished_at.asc&limit=500`,
  );
}

// Награды за прошедшую неделю: один раз, даже если расписание сработает дважды.
export async function settleTourney(now = Date.now()) {
  const week = weekNo(now) - 1;
  const [t] = await db<TourneyRow[]>(`tournaments?week=eq.${week}&settled_at=is.null`, {
    method: 'PATCH',
    body: { settled_at: new Date(now).toISOString() },
    prefer: 'return=representation',
  });
  if (!t) return { week, skipped: 'нет турнира или уже подведён' };
  const list = await board(week);
  if (list.length < MIN_PLAYERS) return { week, players: list.length, skipped: 'мало участников' };
  const top = list.slice(0, 3);
  const medal = ['🥇', '🥈', '🥉'];
  for (const [i, e] of top.entries()) {
    await addXpPending(e.tg_id, PRIZES[i]);
    const [u] = await db<Pick<UserRow, 'champ_count'>[]>(`users?select=champ_count&tg_id=eq.${e.tg_id}`);
    await db(`users?tg_id=eq.${e.tg_id}`, { method: 'PATCH', body: { champ_count: (u?.champ_count ?? 0) + 1 } });
    await sendTo(
      e.tg_id,
      `${medal[i]} <b>Турнир недели: ${i + 1} место!</b>\n\nТвой итог: ${Number(e.r) >= 0 ? '+' : ''}${Number(e.r).toFixed(1)}R среди ${list.length} участников.\nНаграда: +${PRIZES[i]} XP и значок «Чемпион недели».\n\nНовый турнир уже начался — 10 новых графиков.`,
      openAppButton('Забрать награду'),
    );
  }
  return { week, players: list.length, winners: top.map((e) => e.tg_id) };
}
