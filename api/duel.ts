// Дуэль «Что было дальше?»: двое решают одни и те же 10 отрезков истории, сервер сам считает итог в R.
import { randomBytes } from 'node:crypto';
import { simulate, type Dir } from '../src/learn/sim.js';
import { db, upsertUser, type UserRow } from './_lib/db.js';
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
  status: 'open' | 'done' | 'expired';
  winner: number | null;
  created_at: string;
  expires_at: string;
}

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
export const duelLink = (id: string) => `https://t.me/${BOT()}?start=duel_${id}`;

function newRounds(): Round[] {
  const now = Date.now();
  return Array.from({ length: ROUNDS }, () => ({
    symbol: pick(SYMBOLS),
    interval: pick(INTERVALS),
    end: Math.floor(now - 30 * 86400e3 - Math.random() * 640 * 86400e3),
  }));
}

// Итог в R по решениям — на тех же свечах Bybit, что видит приложение.
async function score(rounds: Round[], choices: Dir[]) {
  const rs = await Promise.all(
    rounds.map(async (r, i) => {
      const j = (await (
        await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${r.symbol}&interval=${r.interval}&end=${r.end}&limit=${TOTAL}`)
      ).json()) as { result?: { list: string[][] } };
      const candles = (j.result?.list ?? []).map((k) => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).reverse();
      if (candles.length < TOTAL * 0.9) return 0;
      return simulate(candles, VISIBLE, choices[i], STOP_PCT, R_MULT).r;
    }),
  );
  return Math.round(rs.reduce((s, v) => s + v, 0) * 100) / 100;
}

const nameOf = (u?: Pick<UserRow, 'first_name'> | null) => (u?.first_name || 'Соперник').slice(0, 24);

async function names(ids: (number | null)[]) {
  const list = ids.filter((x): x is number => !!x);
  if (!list.length) return new Map<number, string>();
  const rows = await db<Pick<UserRow, 'tg_id' | 'first_name'>[]>(`users?select=tg_id,first_name&tg_id=in.(${list.join(',')})`);
  return new Map(rows.map((r) => [r.tg_id, nameOf(r)]));
}

// Что видит игрок: свои решения всегда, чужие — только когда оба доиграли.
function view(d: DuelRow, me: number, nm: Map<number, string>) {
  const role = d.creator === me ? 'creator' : d.opponent === me ? 'opponent' : 'guest';
  const done = d.status === 'done';
  const mine = role === 'creator' ? d.creator_choices : role === 'opponent' ? d.opponent_choices : null;
  return {
    id: d.id,
    link: duelLink(d.id),
    role,
    status: d.status,
    expiresAt: d.expires_at,
    rounds: d.rounds,
    rules: { stopPct: STOP_PCT, rMult: R_MULT, visible: VISIBLE, total: TOTAL },
    creator: { name: nm.get(d.creator) ?? 'Создатель', played: !!d.creator_choices, r: done || role === 'creator' ? d.creator_r : null, choices: done ? d.creator_choices : role === 'creator' ? d.creator_choices : null },
    opponent: d.opponent
      ? { name: nm.get(d.opponent) ?? 'Соперник', played: !!d.opponent_choices, r: done || role === 'opponent' ? d.opponent_r : null, choices: done ? d.opponent_choices : role === 'opponent' ? d.opponent_choices : null }
      : null,
    myChoices: mine,
    winner: d.winner,
    youWon: done && d.winner === me,
  };
}

export async function GET(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  try {
    const id = new URL(req.url).searchParams.get('id');
    if (id) {
      if (!/^[a-z0-9]{10}$/.test(id)) return fail(400, 'Неверная дуэль');
      const [d] = await db<DuelRow[]>(`duels?id=eq.${id}`);
      if (!d) return fail(404, 'Дуэль не найдена');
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

type Body = { action: 'create' } | { action: 'play'; id?: string; choices?: unknown };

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
      const [d] = await db<DuelRow[]>('duels', { method: 'POST', body: { id, creator: u.id, rounds: newRounds() }, prefer: 'return=representation' });
      return json(view(d, u.id, await names([u.id])));
    }
    if (body.action !== 'play') return fail(400, 'Неизвестное действие');
    const id = String(body.id ?? '');
    if (!/^[a-z0-9]{10}$/.test(id)) return fail(400, 'Неверная дуэль');
    const choices = body.choices;
    if (!Array.isArray(choices) || choices.length !== ROUNDS || !choices.every((c) => c === 'long' || c === 'short' || c === 'skip')) return fail(400, 'Нужно 10 решений');
    const [d] = await db<DuelRow[]>(`duels?id=eq.${id}`);
    if (!d) return fail(404, 'Дуэль не найдена');
    if (d.status !== 'open' || Date.parse(d.expires_at) < Date.now()) return fail(400, 'Дуэль уже закрыта');
    const r = await score(d.rounds, choices as Dir[]);

    let patch: Partial<DuelRow>;
    let guard: string;
    if (d.creator === u.id) {
      if (d.creator_choices) return fail(400, 'Вы уже сыграли эту дуэль');
      patch = { creator_choices: choices as Dir[], creator_r: r };
      guard = 'creator_choices=is.null';
    } else {
      if (d.opponent && d.opponent !== u.id) return fail(403, 'В этой дуэли уже есть соперник');
      if (d.opponent_choices) return fail(400, 'Вы уже сыграли эту дуэль');
      patch = { opponent: u.id, opponent_choices: choices as Dir[], opponent_r: r };
      guard = `opponent_choices=is.null&or=(opponent.is.null,opponent.eq.${u.id})`;
    }
    // Условие в запросе защищает от двух одновременных ответов.
    const [saved] = await db<DuelRow[]>(`duels?id=eq.${id}&${guard}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
    if (!saved) return fail(409, 'Дуэль уже сыграна');

    let final = saved;
    if (saved.creator_choices && saved.opponent_choices && saved.opponent) {
      const cr = Number(saved.creator_r);
      const or = Number(saved.opponent_r);
      const winner = cr > or ? saved.creator : or > cr ? saved.opponent : null;
      [final] = await db<DuelRow[]>(`duels?id=eq.${id}&status=eq.open`, {
        method: 'PATCH',
        body: { status: 'done', winner, finished_at: new Date().toISOString() },
        prefer: 'return=representation',
      });
      if (final) {
        const nm = await names([final.creator, final.opponent]);
        if (winner) {
          const [w] = await db<Pick<UserRow, 'xp_pending' | 'duel_wins'>[]>(`users?select=xp_pending,duel_wins&tg_id=eq.${winner}`);
          await db(`users?tg_id=eq.${winner}`, { method: 'PATCH', body: { xp_pending: (w?.xp_pending ?? 0) + WIN_XP, duel_wins: (w?.duel_wins ?? 0) + 1 } });
        }
        const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}R`;
        for (const [me, other, mr, orr] of [
          [final.creator, final.opponent!, cr, or],
          [final.opponent!, final.creator, or, cr],
        ] as const) {
          const res = winner === null ? '🤝 Ничья' : winner === me ? `🏆 Победа! +${WIN_XP} XP` : '😤 Поражение';
          await sendTo(me, `⚔️ <b>Дуэль «Что было дальше?»</b>\n\n${res}\nТы: ${fmt(mr)} · ${esc(nm.get(other) ?? 'Соперник')}: ${fmt(orr)}\n\nСравни решения по каждому графику в приложении.`, openAppButton('Открыть дуэль'));
        }
      }
      final = final ?? saved;
    }
    return json(view(final, u.id, await names([final.creator, final.opponent])));
  } catch (e) {
    console.error(e);
    return fail(500, 'Сервер недоступен');
  }
}
