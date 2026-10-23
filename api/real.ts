// Реальная торговля, часть 1: подключение API-ключа Bybit и просмотр реального счёта.
// Ключ и секрет приходят один раз, проверяются в Bybit и хранятся только в зашифрованном виде.
import { account, BybitError, decrypt, encrypt, queryKey, signed, type Creds } from './_lib/bybit.js';
import { db, upsertUser } from './_lib/db.js';
import { auth, fail, json, readJson } from './_lib/http.js';
import { DEFAULT_LIMITS, effectiveLimits, markDay, placeOrder, planOrder, type Limits, type OrderReq } from './_lib/realtrade.js';

interface KeyRow {
  tg_id: number;
  key_enc: string;
  secret_enc: string;
  last4: string;
  perms: Record<string, string[]>;
  read_only: boolean;
  expires_at: string | null;
  terms_at: string;
  created_at: string;
  limits: Partial<Limits>;
  day_no: number | null;
  day_eq0: number | null;
}

const MAX_ATTEMPTS = 5; // попыток подключения в сутки

// Общий выключатель реальной торговли (админ-панель владельца). По умолчанию включено.
export async function realEnabled() {
  const [s] = await db<{ value: { on: boolean } }[]>('app_settings?key=eq.real_trading');
  return s?.value?.on !== false;
}

const audit = (tgId: number, action: string, detail: object = {}) => db('real_audit', { method: 'POST', body: { tg_id: tgId, action, detail } }).catch(() => {});

async function keyOf(tgId: number) {
  const [row] = await db<KeyRow[]>(`api_keys?tg_id=eq.${tgId}`);
  return row ?? null;
}

export const credsOf = (row: KeyRow): Creds => ({ key: decrypt(row.key_enc), secret: decrypt(row.secret_enc) });

const publicInfo = (row: KeyRow | null) =>
  row
    ? {
        connected: true,
        last4: row.last4,
        readOnly: row.read_only,
        canSpot: (row.perms.Spot ?? []).includes('SpotTrade'),
        canFutures: (row.perms.ContractTrade ?? []).includes('Order') || (row.perms.Derivatives ?? []).includes('DerivativesTrade'),
        expiresAt: row.expires_at,
        since: row.created_at,
        limits: effectiveLimits(row.limits),
        maxLimits: DEFAULT_LIMITS,
      }
    : { connected: false };

// Понятные пользователю тексты частых ошибок Bybit.
function bybitText(e: unknown) {
  if (!(e instanceof BybitError)) return 'Bybit сейчас недоступен. Попробуйте позже';
  if (e.code === 10003 || e.code === 10004) return 'Ключ или секрет неверны. Скопируйте их из Bybit ещё раз';
  if (e.code === 10010) return 'Ключ привязан к другим IP-адресам. Создайте ключ без привязки к IP';
  if (e.code === 10005) return 'У ключа нет нужных прав';
  if (e.code === 110007 || e.code === 170131) return 'Недостаточно средств на счёте Bybit';
  if (e.code === 110072 || e.code === 170141) return 'Этот ордер уже отправлен — проверьте список ордеров';
  if (e.code === -2) return e.message;
  return `Bybit: ${e.message}`;
}

export async function GET(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  try {
    const row = await keyOf(u.id);
    const view = new URL(req.url).searchParams.get('view');
    if (view !== 'account' || !row) return json(publicInfo(row));
    try {
      return json({ ...publicInfo(row), account: await account(credsOf(row)) });
    } catch (e) {
      return json({ ...publicInfo(row), error: bybitText(e) });
    }
  } catch (e) {
    console.error('real GET', e instanceof Error ? e.message : 'ошибка');
    return fail(500, 'Сервер недоступен');
  }
}

type Body =
  | { action: 'connect'; key?: string; secret?: string; accept?: boolean }
  | { action: 'disconnect' }
  | { action: 'limits'; lev?: number; pct?: number; dailyLoss?: number }
  | ({ action: 'preview' | 'order'; linkId?: string } & Partial<OrderReq>)
  | { action: 'close'; symbol?: string }
  | { action: 'cancel'; category?: string; symbol?: string; orderId?: string }
  | { action: 'stop'; symbol?: string; sl?: number }
  | { action: 'journal' };

const SYM = /^[A-Z0-9]{2,24}USDT$/;

// Проверка того, что прислало приложение для ордера.
function cleanOrder(b: Partial<OrderReq>): OrderReq | null {
  const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));
  const o = {
    category: b.category,
    symbol: String(b.symbol ?? ''),
    side: b.side,
    type: b.type,
    price: num(b.price),
    usdt: Number(b.usdt),
    lev: num(b.lev),
    sl: num(b.sl),
    tp: num(b.tp),
  };
  if (o.category !== 'spot' && o.category !== 'linear') return null;
  if (!/^[A-Z0-9]{2,24}USDT$/.test(o.symbol)) return null;
  if (o.side !== 'Buy' && o.side !== 'Sell') return null;
  if (o.type !== 'Market' && o.type !== 'Limit') return null;
  for (const v of [o.price, o.usdt, o.lev, o.sl, o.tp]) if (v !== undefined && !Number.isFinite(v)) return null;
  return o as OrderReq;
}

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const body = await readJson<Body>(req);
  if (!body) return fail(400, 'Пустой запрос');
  try {
    await upsertUser({ tg_id: u.id, last_seen: new Date().toISOString() });
    if (body.action === 'disconnect') {
      await db(`api_keys?tg_id=eq.${u.id}`, { method: 'DELETE' });
      await audit(u.id, 'disconnect');
      return json(publicInfo(null));
    }
    if (body.action === 'limits') {
      const row = await keyOf(u.id);
      if (!row) return fail(400, 'Ключ не подключён');
      const limits = effectiveLimits({ lev: body.lev, pct: body.pct, dailyLoss: body.dailyLoss });
      const [saved] = await db<KeyRow[]>(`api_keys?tg_id=eq.${u.id}`, { method: 'PATCH', body: { limits }, prefer: 'return=representation' });
      await audit(u.id, 'limits', limits);
      return json(publicInfo(saved));
    }
    if (body.action === 'journal') {
      const row = await keyOf(u.id);
      if (!row) return fail(400, 'Ключ не подключён');
      const orders = await db<{ action: string; detail: Record<string, unknown>; created_at: string }[]>(
        `real_audit?select=action,detail,created_at&tg_id=eq.${u.id}&action=in.(order,order_fail,close,cancel,stop)&order=created_at.desc&limit=50`,
      );
      let closed: unknown[] = [];
      try {
        const r = await signed<{ list: { symbol: string; side: string; qty: string; avgEntryPrice: string; avgExitPrice: string; closedPnl: string; leverage: string; updatedTime: string }[] }>(
          credsOf(row),
          'GET',
          '/v5/position/closed-pnl',
          { category: 'linear', limit: 50 },
        );
        closed = r.list.map((x) => ({ symbol: x.symbol, side: x.side, qty: Number(x.qty), entry: Number(x.avgEntryPrice), exit: Number(x.avgExitPrice), pnl: Number(x.closedPnl), lev: Number(x.leverage), at: Number(x.updatedTime) }));
      } catch {
        // нет связи с Bybit — покажем только наш журнал
      }
      return json({ orders, closed });
    }
    if (['preview', 'order', 'close', 'cancel', 'stop'].includes(body.action) && !(await realEnabled())) {
      return fail(503, 'Реальная торговля временно выключена. Позиции на Bybit можно закрыть в приложении Bybit');
    }
    if (body.action === 'close' || body.action === 'cancel' || body.action === 'stop') {
      const row = await keyOf(u.id);
      if (!row) return fail(400, 'Ключ не подключён');
      if (row.read_only) return fail(400, 'Ключ подключён только для чтения');
      const creds = credsOf(row);
      const symbol = String(body.symbol ?? '');
      if (!SYM.test(symbol)) return fail(400, 'Неверный инструмент');
      try {
        if (body.action === 'cancel') {
          const category = body.category === 'spot' ? 'spot' : 'linear';
          const orderId = String(body.orderId ?? '');
          if (!/^[A-Za-z0-9-]{6,64}$/.test(orderId)) return fail(400, 'Неверный ордер');
          await signed(creds, 'POST', '/v5/order/cancel', { category, symbol, orderId });
          await audit(u.id, 'cancel', { category, symbol, orderId });
          return json({ ok: true });
        }
        const pos = await signed<{ list: { side: string; size: string; markPrice: string }[] }>(creds, 'GET', '/v5/position/list', { category: 'linear', symbol });
        const p = pos.list.find((x) => Number(x.size) > 0);
        if (!p) return fail(400, 'Позиция уже закрыта');
        if (body.action === 'close') {
          // Закрытие по рынку встречным ордером «только на уменьшение»: случайно открыть новую позицию нельзя.
          const res = await signed<{ orderId: string }>(creds, 'POST', '/v5/order/create', {
            category: 'linear',
            symbol,
            side: p.side === 'Buy' ? 'Sell' : 'Buy',
            orderType: 'Market',
            qty: p.size,
            reduceOnly: true,
            orderLinkId: `b4c${Date.now().toString(36)}`,
          });
          await audit(u.id, 'close', { symbol, qty: p.size, orderId: res.orderId });
          return json({ ok: true });
        }
        // Перенос стопа: стоп обязателен — убрать его нельзя, только передвинуть.
        const sl = Number(body.sl);
        const mark = Number(p.markPrice);
        const long = p.side === 'Buy';
        if (!(sl > 0)) return fail(400, 'Стоп нельзя убрать — только передвинуть');
        if (long ? sl >= mark : sl <= mark) return fail(400, long ? 'Стоп лонга должен быть ниже текущей цены' : 'Стоп шорта должен быть выше текущей цены');
        await signed(creds, 'POST', '/v5/position/trading-stop', { category: 'linear', symbol, stopLoss: String(sl), tpslMode: 'Full', positionIdx: 0 });
        await audit(u.id, 'stop', { symbol, sl });
        return json({ ok: true });
      } catch (e) {
        return fail(400, bybitText(e));
      }
    }
    if (body.action === 'preview' || body.action === 'order') {
      const row = await keyOf(u.id);
      if (!row) return fail(400, 'Сначала подключите API-ключ в Профиле → «Реальный счёт»');
      if (row.read_only) return fail(400, 'Ключ подключён только для чтения — торговать с ним нельзя');
      const req = cleanOrder(body);
      if (!req) return fail(400, 'Проверьте параметры ордера');
      const creds = credsOf(row);
      let plan;
      try {
        plan = await planOrder(creds, row, req);
        await markDay(u.id, row, plan.equity);
      } catch (e) {
        return fail(400, bybitText(e));
      }
      if (body.action === 'preview') return json(plan);
      if (!plan.ok) return fail(400, plan.problems[0]);
      const linkId = String(body.linkId ?? '');
      if (!/^[A-Za-z0-9_-]{8,36}$/.test(linkId)) return fail(400, 'Повторите отправку ордера');
      try {
        const res = await placeOrder(creds, req, plan, linkId);
        await audit(u.id, 'order', { ...req, qty: plan.qty, price: plan.price, eq: plan.equity, orderId: res.orderId, linkId });
        return json({ ok: true, orderId: res.orderId });
      } catch (e) {
        await audit(u.id, 'order_fail', { ...req, qty: plan.qty, linkId, code: e instanceof BybitError ? e.code : 'network' });
        return fail(400, bybitText(e));
      }
    }
    if (body.action !== 'connect') return fail(400, 'Неизвестное действие');
    if (body.accept !== true) return fail(400, 'Нужно подтвердить, что вы понимаете риски');
    const key = String(body.key ?? '').trim();
    const secret = String(body.secret ?? '').trim();
    if (!/^[A-Za-z0-9]{10,64}$/.test(key) || !/^[A-Za-z0-9]{10,128}$/.test(secret)) return fail(400, 'Ключ и секрет — это строки из латинских букв и цифр. Проверьте, что скопировали полностью');

    const since = new Date(Date.now() - 86400e3).toISOString();
    const tries = await db<{ id: number }[]>(`real_audit?select=id&tg_id=eq.${u.id}&action=in.(connect,connect_fail)&created_at=gte.${since}`);
    if (tries.length >= MAX_ATTEMPTS) return fail(429, 'Слишком много попыток. Попробуйте завтра');

    let info;
    try {
      info = await queryKey({ key, secret });
    } catch (e) {
      await audit(u.id, 'connect_fail', { reason: e instanceof BybitError ? e.code : 'network' });
      return fail(400, bybitText(e));
    }
    if (info.canWithdraw) {
      await audit(u.id, 'connect_fail', { reason: 'withdraw' });
      return fail(400, 'У ключа включено право вывода средств. Это опасно: создайте ключ только с правом торговли, без «Вывода»');
    }
    if (!info.readOnly && !info.canSpot && !info.canFutures) {
      await audit(u.id, 'connect_fail', { reason: 'no-trade' });
      return fail(400, 'У ключа нет права торговли. Включите «Спот — торговля» и/или «Контракты — ордера и позиции»');
    }
    const row = {
      tg_id: u.id,
      key_enc: encrypt(key),
      secret_enc: encrypt(secret),
      last4: key.slice(-4),
      perms: info.perms,
      read_only: info.readOnly,
      expires_at: info.expiresAt,
      expiry_warned_at: null,
      terms_at: new Date().toISOString(),
    };
    const [saved] = await db<KeyRow[]>('api_keys?on_conflict=tg_id', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=representation' });
    await audit(u.id, 'connect', { last4: row.last4, readOnly: info.readOnly, spot: info.canSpot, futures: info.canFutures });
    return json(publicInfo(saved));
  } catch (e) {
    // В лог — только текст ошибки, без тела запроса: там ключ и секрет.
    console.error('real POST', e instanceof Error ? e.message : 'ошибка');
    return fail(500, 'Сервер недоступен');
  }
}
