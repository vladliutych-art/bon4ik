// Дуэль «Что было дальше?»: двое решают одни и те же 10 отрезков истории, сервер сам считает итог в R.
import { randomBytes } from 'node:crypto';
import { simulate, type Dir } from '../src/learn/sim.js';
import { addXpPending, db, upsertUser, type UserRow } from './_lib/db.js';
import { auth, fail, json, readJson } from './_lib/http.js';
import { sendTo } from './_lib/send.js';
import { esc, openAppButton } from './_lib/tg.js';

const ROUNDS = 10;
const VISIBLE = 80;
const TOTAL = 120;
export const STOP_PCT = 2; // одинаковые правила для всех: стоп 2%, цель 2R
export const R_MULT = 2;
const WIN_XP = 100;
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS = ['60', '240'];
const BOT = () => process.env.BOT_USERNAME || 'bon4ik_tradebot';

interface Round {
  symbol: string;
  interval: string;
  end: number;
}

interface DuelRow {
  id: string;
  creator: number;
  opponent: number | null;
  rounds: Round[];
  creator_choices: Dir[] | null;
  opponent_choices: Dir[] | null;
  creator_r: number | null;
  opponent_r: number | null;
  creator_n: number;
  opponent_n: number;
  status: 'open' | 'done' | 'expired';
  winner: number | null;
  created_at: string;
  expires_at: string;
}

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
export const duelLink = (id: string) => `https://t.me/${BOT()}?start=duel_${id}`;
const STEP_MS: Record<string, number> = { '60': 3600e3, '240': 4 * 3600e3 };

type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

async function candlesOf(r: Round): Promise<Candle[]> {
  const j = (await (
    await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${r.symbol}&interval=${r.interval}&end=${r.end}&limit=${TOTAL}`)
  ).json()) as { result?: { list: string[][] } };
  return (j.result?.list ?? []).map((k) => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).reverse();
}

// Отрезок без дыр: при создании проверяем каждый график, чтобы никому не попался обрезанный.
async function newRounds(): Promise<Round[]> {
  const now = Date.now();
  const out: Round[] = [];
  for (let tries = 0; out.length < ROUNDS && tries < ROUNDS * 3; tries++) {
    const r = { symbol: pick(SYMBOLS), interval: pick(INTERVALS), end: Math.floor(now - 30 * 86400e3 - Math.random() * 640 * 86400e3) };
    try {
      if ((await candlesOf(r)).length >= TOTAL) out.push(r);
    } catch {
      // Bybit не ответил — попробуем другой отрезок
    }
  }
  if (out.length < ROUNDS) throw new Error('bybit');
  return out;
}

// Время свечей заменяем на условное: по меткам времени можно было бы найти настоящий график.
const hideTime = (list: Candle[], interval: string) => list.map((k, i) => ({ ...k, time: 1_600_000_000_000 + i * (STEP_MS[interval] ?? 3600e3) }));

const nameOf = (u?: Pick<UserRow, 'first_name'> | null) => (u?.first_name || 'Соперник').slice(0, 24);

async function names(ids: (number | null)[]) {
  const list = ids.filter((x): x is number => !!x);
  if (!list.length) return new Map<number, string>();
  const rows = await db<Pick<UserRow, 'tg_id' | 'first_name'>[]>(`users?select=tg_id,first_name&tg_id=in.(${list.join(',')})`);
  return new Map(rows.map((r) => [r.tg_id, nameOf(r)]));
}

const roleOf = (d: DuelRow, me: number) => (d.creator === me ? 'creator' : d.opponent === me ? 'opponent' : 'guest');

// Что видит игрок: свои решения всегда, чужие — только когда оба доиграли.
// Монеты и даты графиков открываются только после конца дуэли — иначе можно заранее подсмотреть, что было дальше.
function view(d: DuelRow, me: number, nm: Map<number, string>) {
  const role = roleOf(d, me);
  const done = d.status === 'done';
  const side = (who: 'creator' | 'opponent') => ({
    name: nm.get(who === 'creator' ? d.creator : d.opponent!) ?? (who === 'creator' ? 'Создатель' : 'Соперник'),
    played: d[`${who}_n`] >= ROUNDS,
    n: d[`${who}_n`],
    r: done || role === who ? d[`${who}_r`] : null,
    choices: done || role === who ? d[`${who}_choices`] : null,
  });
  return {
    id: d.id,
    link: duelLink(d.id),
    role,
    status: d.status,
    expiresAt: d.expires_at,
    count: ROUNDS,
    rounds: done ? d.rounds : null,
    rules: { stopPct: STOP_PCT, rMult: R_MULT, visible: VISIBLE, total: TOTAL },
    creator: side('creator'),
    opponent: d.opponent ? side('opponent') : null,
    myN: role === 'creator' ? d.creator_n : role === 'opponent' ? d.opponent_n : 0,
    winner: d.winner,
    youWon: done && d.winner === me,
  };
}

const isOpen = (d: DuelRow) => d.status === 'open' && Date.parse(d.expires_at) >= Date.now();

export async function GET(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  try {
    const q = new URL(req.url).searchParams;
    const id = q.get('id');
    if (id) {
      if (!/^[a-z0-9]{10}$/.test(id)) return fail(400, 'Неверная дуэль');
      const [d] = await db<DuelRow[]>(`duels?id=eq.${id}`);
      if (!d) return fail(404, 'Дуэль не найдена');
      const round = q.get('round');
      if (round !== null) {
        // Начало графика — только для текущего хода игрока.
        const i = Number(round);
        const role = roleOf(d, u.id);
        const n = role === 'creator' ? d.creator_n : role === 'opponent' ? d.opponent_n : !d.opponent ? 0 : -1;
        if (!isOpen(d)) return fail(400, 'Дуэль уже закрыта');
        if (i !== n || i >= ROUNDS) return fail(400, 'Этот график сейчас недоступен');
        const r = d.rounds[i];
        const list = await candlesOf(r);
        if (list.length < VISIBLE + 1) return fail(502, 'Bybit не отдал график. Попробуйте ещё раз');
        return json({ i, interval: r.interval, candles: hideTime(list.slice(0, VISIBLE), r.interval) });
      }
      return json(view(d, u.id, await names([d.creator, d.opponent])));
    }
    const list = await db<DuelRow[]>(`duels?or=(creator.eq.${u.id},opponent.eq.${u.id})&order=created_at.desc&limit=20`);
    const nm = await names(list.flatMap((d) => [d.creator, d.opponent]));
    return json({ duels: list.map((d) => view(d, u.id, nm)) });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}

type Body = { action: 'create' } | { action: 'step'; id?: string; i?: unknown; dir?: unknown };

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const body = await readJson<Body>(req);
  if (!body) return fail(400, 'Пустой запрос');
  try {
    await upsertUser({ tg_id: u.id, last_seen: new Date().toISOString(), ...(u.first_name !== undefined ? { first_name: u.first_name } : {}) });
    if (body.action === 'create') {
      const open = await db<{ id: string }[]>(`duels?select=id&creator=eq.${u.id}&status=eq.open`);
      if (open.length >= 5) return fail(429, 'Не больше 5 открытых дуэлей. Дождитесь ответов');
      const id = randomBytes(8).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(10, '0').slice(0, 10);
      let rounds: Round[];
      try {
        rounds = await newRounds();
      } catch {
        return fail(502, 'Bybit не отвечает. Попробуйте через минуту');
      }
      const [d] = await db<DuelRow[]>('duels', { method: 'POST', body: { id, creator: u.id, rounds }, prefer: 'return=representation' });
      return json(view(d, u.id, await names([u.id])));
    }
    if (body.action !== 'step') return fail(400, 'Неизвестное действие');
    const id = String(body.id ?? '');
    if (!/^[a-z0-9]{10}$/.test(id)) return fail(400, 'Неверная дуэль');
    const i = Number(body.i);
    const dir = body.dir;
    if (!Number.isInteger(i) || i < 0 || i >= ROUNDS || (dir !== 'long' && dir !== 'short' && dir !== 'skip')) return fail(400, 'Неверный ход');
    const [d] = await db<DuelRow[]>(`duels?id=eq.${id}`);
    if (!d) return fail(404, 'Дуэль не найдена');
    if (!isOpen(d)) return fail(400, 'Дуэль уже закрыта');

    let who: 'creator' | 'opponent';
    if (d.creator === u.id) who = 'creator';
    else if (!d.opponent || d.opponent === u.id) who = 'opponent';
    else return fail(403, 'В этой дуэли уже есть соперник');
    if (d[`${who}_n`] !== i) return fail(409, 'Этот график уже решён');

    const r = d.rounds[i];
    const list = await candlesOf(r);
    // Если Bybit отдал обрезанный график — ход засчитывается как 0R, чтобы дуэль не застряла.
    const o = list.length > VISIBLE ? simulate(list, VISIBLE, dir, STOP_PCT, R_MULT) : { r: 0, how: 'none', exitIdx: VISIBLE - 1 };
    const patch: Record<string, unknown> = {
      [`${who}_n`]: i + 1,
      [`${who}_choices`]: [...(d[`${who}_choices`] ?? []), dir],
      [`${who}_r`]: Math.round((Number(d[`${who}_r`] ?? 0) + o.r) * 100) / 100,
    };
    // Условие по номеру хода защищает от двойного нажатия и от двух соперников сразу.
    let guard = `${who}_n=eq.${i}`;
    if (who === 'opponent' && !d.opponent) {
      patch.opponent = u.id;
      guard += '&opponent=is.null';
    }
    const [saved] = await db<DuelRow[]>(`duels?id=eq.${id}&status=eq.open&${guard}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
    if (!saved) return fail(409, 'Ход уже засчитан или соперник уже есть');

    let final = saved;
    if (saved.creator_n >= ROUNDS && saved.opponent_n >= ROUNDS && saved.opponent) {
      const cr = Number(saved.creator_r);
      const or = Number(saved.opponent_r);
      const winner = cr > or ? saved.creator : or > cr ? saved.opponent : null;
      const [closed] = await db<DuelRow[]>(`duels?id=eq.${id}&status=eq.open`, {
        method: 'PATCH',
        body: { status: 'done', winner, finished_at: new Date().toISOString() },
        prefer: 'return=representation',
      });
      if (closed) {
        final = closed;
        const nm = await names([closed.creator, closed.opponent]);
        if (winner) await addXpPending(winner, WIN_XP, 1);
        const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}R`;
        for (const [me, other, mr, orr] of [
          [closed.creator, closed.opponent!, cr, or],
          [closed.opponent!, closed.creator, or, cr],
        ] as const) {
          const res = winner === null ? '🤝 Ничья' : winner === me ? `🏆 Победа! +${WIN_XP} XP` : '😤 Поражение';
          await sendTo(me, `⚔️ <b>Дуэль «Что было дальше?»</b>\n\n${res}\nТы: ${fmt(mr)} · ${esc(nm.get(other) ?? 'Соперник')}: ${fmt(orr)}\n\nСравни решения по каждому графику в приложении.`, openAppButton('Открыть дуэль'));
        }
      }
    }
    return json({
      step: { i, r: o.r, how: o.how, exitIdx: o.exitIdx, symbol: r.symbol, interval: r.interval, date: list[VISIBLE - 1]?.time ?? r.end, candles: hideTime(list, r.interval) },
      duel: view(final, u.id, await names([final.creator, final.opponent])),
    });
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
