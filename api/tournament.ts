// Турнир недели «Что было дальше?»: одни и те же 10 графиков для всех, ходы по одному, итог считает сервер.
import { db, upsertUser } from './_lib/db.js';
import { isDir, playRound, R_MULT, roundStart, ROUNDS, round2, STOP_PCT, TOTAL, VISIBLE } from './_lib/history.js';
import { auth, fail, json, readJson } from './_lib/http.js';
import { board, currentTourney, MIN_PLAYERS, PRIZES, weekEnds, type EntryRow } from './_lib/tourney.js';

const nameOf = (u?: { first_name: string | null } | null) => (u?.first_name || 'Трейдер').slice(0, 24);

async function view(me: number) {
  const t = await currentTourney();
  const [mine] = await db<EntryRow[]>(`tournament_entries?week=eq.${t.week}&tg_id=eq.${me}`);
  const list = await board(t.week);
  const place = list.findIndex((e) => e.tg_id === me);
  return {
    week: t.week,
    endsAt: weekEnds(t.week),
    count: ROUNDS,
    rules: { stopPct: STOP_PCT, rMult: R_MULT, visible: VISIBLE, total: TOTAL },
    prizes: PRIZES,
    minPlayers: MIN_PLAYERS,
    myN: mine?.n ?? 0,
    myR: mine ? Number(mine.r) : null,
    myChoices: mine?.choices ?? [],
    finished: !!mine?.finished_at,
    place: place >= 0 ? place + 1 : null,
    total: list.length,
    top: list.slice(0, 20).map((e) => ({ name: nameOf(e.users), r: Number(e.r), me: e.tg_id === me })),
  };
}

export async function GET(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  try {
    const round = new URL(req.url).searchParams.get('round');
    if (round !== null) {
      // Начало графика — только для текущего хода игрока, иначе можно было бы заранее посмотреть все десять.
      const t = await currentTourney();
      const [mine] = await db<EntryRow[]>(`tournament_entries?week=eq.${t.week}&tg_id=eq.${u.id}`);
      const i = Number(round);
      if (i !== (mine?.n ?? 0) || i >= ROUNDS) return fail(400, 'Этот график сейчас недоступен');
      const candles = await roundStart(t.rounds[i]);
      if (!candles) return fail(502, 'Bybit не отдал график. Попробуйте ещё раз');
      return json({ i, candles });
    }
    return json(await view(u.id));
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const body = await readJson<{ action?: string; i?: unknown; dir?: unknown }>(req);
  if (!body || body.action !== 'step') return fail(400, 'Неизвестное действие');
  const i = Number(body.i);
  if (!Number.isInteger(i) || i < 0 || i >= ROUNDS || !isDir(body.dir)) return fail(400, 'Неверный ход');
  try {
    await upsertUser({ tg_id: u.id, last_seen: new Date().toISOString(), ...(u.first_name !== undefined ? { first_name: u.first_name } : {}) });
    const t = await currentTourney();
    // Первый ход создаёт запись участника; повторная вставка ничего не меняет.
    if (i === 0) await db('tournament_entries?on_conflict=week,tg_id', { method: 'POST', body: { week: t.week, tg_id: u.id }, prefer: 'resolution=ignore-duplicates' });
    const [mine] = await db<EntryRow[]>(`tournament_entries?week=eq.${t.week}&tg_id=eq.${u.id}`);
    if (!mine || mine.n !== i) return fail(409, 'Этот график уже решён');

    const step = await playRound(t.rounds[i], i, body.dir);
    const done = i + 1 >= ROUNDS;
    // Условие по номеру хода защищает от двойного нажатия: второй запрос не найдёт строку.
    const [saved] = await db<EntryRow[]>(`tournament_entries?week=eq.${t.week}&tg_id=eq.${u.id}&n=eq.${i}`, {
      method: 'PATCH',
      body: { n: i + 1, choices: [...mine.choices, body.dir], r: round2(Number(mine.r) + step.r), ...(done ? { finished_at: new Date().toISOString() } : {}) },
      prefer: 'return=representation',
    });
    if (!saved) return fail(409, 'Ход уже засчитан');
    return json({ step, tourney: await view(u.id) });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
