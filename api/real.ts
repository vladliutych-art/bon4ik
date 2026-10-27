// Реальная торговля, часть 1: подключение API-ключа Bybit и просмотр реального счёта.
// Ключ и секрет приходят один раз, проверяются в Bybit и хранятся только в зашифрованном виде.
import { account, BybitError, decrypt, encrypt, netOf as parseNet, queryKey, signed, type Creds, type KeyInfo, type Net } from './_lib/bybit.js';
import { db, upsertUser } from './_lib/db.js';
import { auth, fail, isOwnerId, json, readJson } from './_lib/http.js';
import { DEFAULT_LIMITS, effectiveLimits, lastPrice, markDay, placeOrder, planOrder, type Limits, type OrderReq } from './_lib/realtrade.js';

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
  net?: Net; // нет колонки (миграция ещё не применена) — основная сеть
}

const MAX_ATTEMPTS = 5; // попыток подключения в сутки

// Общий выключатель реальной торговли (админ-панель владельца). По умолчанию включено.
export async function realEnabled() {
  const [s] = await db<{ value: { on: boolean } }[]>('app_settings?key=eq.real_trading');
  return s?.value?.on !== false;
}

// В каждой записи журнала — сеть: тестовые сделки владельца не спутать с настоящими.
const audit = (tgId: number, net: Net, action: string, detail: object = {}) =>
  db('real_audit', { method: 'POST', body: { tg_id: tgId, action, detail: { ...detail, net } } }).catch(() => {});
const netOf = (row: { net?: Net } | null): Net => parseNet(row?.net);

async function keyOf(tgId: number) {
  const [row] = await db<KeyRow[]>(`api_keys?tg_id=eq.${tgId}`);
  return row ?? null;
}

export const credsOf = (row: KeyRow): Creds => ({ key: decrypt(row.key_enc), secret: decrypt(row.secret_enc), net: netOf(row) });

const publicInfo = (row: KeyRow | null) =>
  row
    ? {
        connected: true,
        net: netOf(row),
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
    const q = new URL(req.url).searchParams;
    const view = q.get('view');
    if (view === 'price') return await priceView(row, q);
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

// Цена для экрана ордера из сети подключённого ключа: на тестовой сети она своя,
// и стоп/тейк в процентах должны считаться от неё — иначе сервер отклонит их как «не с той стороны».
async function priceView(row: KeyRow | null, q: URLSearchParams) {
  const category = q.get('category') === 'spot' ? 'spot' : 'linear';
  const symbol = String(q.get('symbol') ?? '');
  if (!SYM.test(symbol)) return fail(400, 'Неверный инструмент');
  try {
    return json({ net: netOf(row), price: await lastPrice(netOf(row), category, symbol) });
  } catch (e) {
    return fail(400, bybitText(e));
  }
}

type Body =
  | { action: 'connect'; key?: string; secret?: string; accept?: boolean; net?: string }
  | { action: 'disconnect' }
  | { action: 'limits'; lev?: number; pct?: number; dailyLoss?: number }
  | ({ action: 'preview' | 'order'; linkId?: string } & Partial<OrderReq>)
  | { action: 'close'; symbol?: string; linkId?: string }
  | { action: 'cancel'; category?: string; symbol?: string; orderId?: string }
  | { action: 'stop'; symbol?: string; sl?: number }
  | { action: 'journal' };

const SYM = /^[A-Z0-9]{2,24}USDT$/;
// Номер ордера от приложения (orderLinkId): одно правило для ордера и закрытия позиции.
const LINK_ID = /^[A-Za-z0-9_-]{8,36}$/;
// Bybit: ордер с таким orderLinkId уже есть (фьючерсы).
const DUPLICATE_LINK = 110072;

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

type BodyOf<A extends Body['action']> = Extract<Body, { action: A }>;

// Действия, которые трогают деньги на бирже: их перекрывает общий выключатель владельца.
const TRADING = ['preview', 'order', 'close', 'cancel', 'stop'];

export async function POST(req: Request): Promise<Response> {
  const u = auth(req);
  if (!u) return fail(401, 'Откройте приложение в Telegram');
  const body = await readJson<Body>(req);
  if (!body) return fail(400, 'Пустой запрос');
  try {
    await upsertUser({ tg_id: u.id, last_seen: new Date().toISOString() });
    if (TRADING.includes(body.action) && !(await realEnabled())) {
      return fail(503, 'Реальная торговля временно выключена. Позиции на Bybit можно закрыть в приложении Bybit');
    }
    switch (body.action) {
      case 'disconnect':
        return await disconnect(u.id);
      case 'limits':
        return await saveLimits(u.id, body);
      case 'journal':
        return await journal(u.id);
      case 'close':
      case 'cancel':
      case 'stop':
        return await positionAction(u.id, body);
      case 'preview':
      case 'order':
        return await previewOrOrder(u.id, body);
      case 'connect':
        return await connect(u.id, body);
      default:
        return fail(400, 'Неизвестное действие');
    }
  } catch (e) {
    // В лог — только текст ошибки, без тела запроса: там ключ и секрет.
    console.error('real POST', e instanceof Error ? e.message : 'ошибка');
    return fail(500, 'Сервер недоступен');
  }
}

async function disconnect(tgId: number) {
  const row = await keyOf(tgId);
  await db(`api_keys?tg_id=eq.${tgId}`, { method: 'DELETE' });
  await audit(tgId, netOf(row), 'disconnect');
  return json(publicInfo(null));
}

// Пользователь может только ужесточить лимиты — effectiveLimits обрежет попытку ослабить.
async function saveLimits(tgId: number, body: BodyOf<'limits'>) {
  const row = await keyOf(tgId);
  if (!row) return fail(400, 'Ключ не подключён');
  const limits = effectiveLimits({ lev: body.lev, pct: body.pct, dailyLoss: body.dailyLoss });
  const [saved] = await db<KeyRow[]>(`api_keys?tg_id=eq.${tgId}`, { method: 'PATCH', body: { limits }, prefer: 'return=representation' });
  await audit(tgId, netOf(row), 'limits', limits);
  return json(publicInfo(saved));
}

// Журнал: наши записи об ордерах и закрытые позиции с Bybit (если биржа ответила).
async function journal(tgId: number) {
  const row = await keyOf(tgId);
  if (!row) return fail(400, 'Ключ не подключён');
  const orders = await db<{ action: string; detail: Record<string, unknown>; created_at: string }[]>(
    `real_audit?select=action,detail,created_at&tg_id=eq.${tgId}&action=in.(order,order_fail,close,cancel,stop)&order=created_at.desc&limit=50`,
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

type Position = { side: string; size: string; markPrice: string };

// Закрыть позицию, отменить ордер или передвинуть стоп. Ошибки Bybit — текстом для человека.
async function positionAction(tgId: number, body: BodyOf<'close' | 'cancel' | 'stop'>) {
  const row = await keyOf(tgId);
  if (!row) return fail(400, 'Ключ не подключён');
  if (row.read_only) return fail(400, 'Ключ подключён только для чтения');
  const creds = credsOf(row);
  const symbol = String(body.symbol ?? '');
  if (!SYM.test(symbol)) return fail(400, 'Неверный инструмент');
  // Номер закрытия проверяем до любых запросов к бирже: без него повтор нельзя отличить от нового закрытия.
  const linkId = body.action === 'close' ? String(body.linkId ?? '') : '';
  if (body.action === 'close' && !LINK_ID.test(linkId)) return fail(400, 'Повторите закрытие позиции');
  try {
    if (body.action === 'cancel') return await cancelOrder(tgId, creds, symbol, body);
    const pos = await signed<{ list: Position[] }>(creds, 'GET', '/v5/position/list', { category: 'linear', symbol });
    const p = pos.list.find((x) => Number(x.size) > 0);
    if (!p) return fail(400, 'Позиция уже закрыта');
    if (body.action === 'close') return await closePosition(tgId, creds, symbol, p, linkId);
    return await moveStop(tgId, creds, symbol, p, Number(body.sl));
  } catch (e) {
    return fail(400, bybitText(e));
  }
}

async function cancelOrder(tgId: number, creds: Creds, symbol: string, body: BodyOf<'cancel'>) {
  const category = body.category === 'spot' ? 'spot' : 'linear';
  const orderId = String(body.orderId ?? '');
  if (!/^[A-Za-z0-9-]{6,64}$/.test(orderId)) return fail(400, 'Неверный ордер');
  await signed(creds, 'POST', '/v5/order/cancel', { category, symbol, orderId });
  await audit(tgId, netOf(creds), 'cancel', { category, symbol, orderId });
  return json({ ok: true });
}

// Закрытие по рынку встречным ордером «только на уменьшение»: случайно открыть новую позицию нельзя.
// Номер закрытия (orderLinkId) приходит из приложения и не меняется при повторе — как у обычного ордера.
// Если первое закрытие дошло, а ответ потерялся, Bybit отклонит повтор кодом 110072, и второй ордер не появится.
async function closePosition(tgId: number, creds: Creds, symbol: string, p: Position, linkId: string) {
  try {
    const res = await signed<{ orderId: string }>(creds, 'POST', '/v5/order/create', {
      category: 'linear',
      symbol,
      side: p.side === 'Buy' ? 'Sell' : 'Buy',
      orderType: 'Market',
      qty: p.size,
      reduceOnly: true,
      orderLinkId: linkId,
    });
    await audit(tgId, netOf(creds), 'close', { symbol, qty: p.size, orderId: res.orderId, linkId });
    return json({ ok: true });
  } catch (e) {
    if (!(e instanceof BybitError && e.code === DUPLICATE_LINK)) throw e;
    // Повтор уже отправленного закрытия — для человека это не ошибка.
    await audit(tgId, netOf(creds), 'close', { symbol, qty: p.size, linkId, code: e.code });
    return json({ ok: true, already: true, message: 'Закрытие уже отправлено' });
  }
}

// Перенос стопа: стоп обязателен — убрать его нельзя, только передвинуть, и только с правильной стороны от цены.
async function moveStop(tgId: number, creds: Creds, symbol: string, p: Position, sl: number) {
  const mark = Number(p.markPrice);
  const long = p.side === 'Buy';
  if (!(sl > 0)) return fail(400, 'Стоп нельзя убрать — только передвинуть');
  if (long ? sl >= mark : sl <= mark) return fail(400, long ? 'Стоп лонга должен быть ниже текущей цены' : 'Стоп шорта должен быть выше текущей цены');
  await signed(creds, 'POST', '/v5/position/trading-stop', { category: 'linear', symbol, stopLoss: String(sl), tpslMode: 'Full', positionIdx: 0 });
  await audit(tgId, netOf(creds), 'stop', { symbol, sl });
  return json({ ok: true });
}

// Предпросмотр и ордер считаются одинаково: сервер сам пересчитывает лимиты перед каждой отправкой.
async function previewOrOrder(tgId: number, body: BodyOf<'preview' | 'order'>) {
  const row = await keyOf(tgId);
  if (!row) return fail(400, 'Сначала подключите API-ключ в Профиле → «Реальный счёт»');
  if (row.read_only) return fail(400, 'Ключ подключён только для чтения — торговать с ним нельзя');
  const req = cleanOrder(body);
  if (!req) return fail(400, 'Проверьте параметры ордера');
  const creds = credsOf(row);
  let plan;
  try {
    plan = await planOrder(creds, row, req);
    // Стоимость счёта на начало дня запоминается уже на предпросмотре — от неё считается дневной лимит убытка.
    await markDay(tgId, row, plan.equity);
  } catch (e) {
    return fail(400, bybitText(e));
  }
  if (body.action === 'preview') return json(plan);
  if (!plan.ok) return fail(400, plan.problems[0]);
  return sendOrder(tgId, creds, req, plan, String(body.linkId ?? ''));
}

// Номер ордера (orderLinkId) приходит из приложения и не меняется при повторе:
// если первая отправка дошла, а ответ потерялся, Bybit отклонит второй ордер как дубликат.
async function sendOrder(tgId: number, creds: Creds, req: OrderReq, plan: Awaited<ReturnType<typeof planOrder>>, linkId: string) {
  if (!LINK_ID.test(linkId)) return fail(400, 'Повторите отправку ордера');
  try {
    const res = await placeOrder(creds, req, plan, linkId);
    await audit(tgId, netOf(creds), 'order', { ...req, qty: plan.qty, price: plan.price, eq: plan.equity, orderId: res.orderId, linkId });
    return json({ ok: true, orderId: res.orderId });
  } catch (e) {
    await audit(tgId, netOf(creds), 'order_fail', { ...req, qty: plan.qty, linkId, code: e instanceof BybitError ? e.code : 'network' });
    return fail(400, bybitText(e));
  }
}

// Подключение ключа: формат → лимит попыток → проверка в Bybit → права → сохранение в зашифрованном виде.
async function connect(tgId: number, body: BodyOf<'connect'>) {
  if (body.accept !== true) return fail(400, 'Нужно подтвердить, что вы понимаете риски');
  const key = String(body.key ?? '').trim();
  const secret = String(body.secret ?? '').trim();
  if (!/^[A-Za-z0-9]{10,64}$/.test(key) || !/^[A-Za-z0-9]{10,128}$/.test(secret)) return fail(400, 'Ключ и секрет — это строки из латинских букв и цифр. Проверьте, что скопировали полностью');
  // Тестовая сеть и демо-торговля — инструменты проверки для владельца; остальным они не нужны и только запутают.
  const net = parseNet(body.net);
  if (net !== 'main' && !isOwnerId(tgId)) return fail(403, 'Тестовая сеть и демо-торговля Bybit доступны только владельцу');
  // Лимит попыток — против перебора чужих ключей через наш сервер.
  if (await tooManyAttempts(tgId)) return fail(429, 'Слишком много попыток. Попробуйте завтра');

  let info;
  try {
    info = await queryKey({ key, secret, net });
  } catch (e) {
    await audit(tgId, net, 'connect_fail', { reason: e instanceof BybitError ? e.code : 'network' });
    return fail(400, bybitText(e));
  }
  const refused = refuseKey(info);
  if (refused) {
    await audit(tgId, net, 'connect_fail', { reason: refused.reason });
    return fail(400, refused.text);
  }
  return saveKey(tgId, key, secret, info, net);
}

async function tooManyAttempts(tgId: number) {
  const since = new Date(Date.now() - 86400e3).toISOString();
  const tries = await db<{ id: number }[]>(`real_audit?select=id&tg_id=eq.${tgId}&action=in.(connect,connect_fail)&created_at=gte.${since}`);
  return tries.length >= MAX_ATTEMPTS;
}

// Ключ с правом вывода опасен при утечке — не принимаем; без права торговли он бесполезен.
function refuseKey(info: KeyInfo) {
  if (info.canWithdraw) return { reason: 'withdraw', text: 'У ключа включено право вывода средств. Это опасно: создайте ключ только с правом торговли, без «Вывода»' };
  if (!info.readOnly && !info.canSpot && !info.canFutures) return { reason: 'no-trade', text: 'У ключа нет права торговли. Включите «Спот — торговля» и/или «Контракты — ордера и позиции»' };
  return null;
}

async function saveKey(tgId: number, key: string, secret: string, info: KeyInfo, net: Net) {
  const row = {
    tg_id: tgId,
    key_enc: encrypt(key),
    secret_enc: encrypt(secret),
    last4: key.slice(-4),
    perms: info.perms,
    read_only: info.readOnly,
    expires_at: info.expiresAt,
    expiry_warned_at: null, // новый ключ — напоминание о сроке снова понадобится
    terms_at: new Date().toISOString(),
    // Колонку net пишем только для проверочных сетей: основная — значение по умолчанию,
    // и подключение обычных ключей работает даже до применения миграции.
    ...(net !== 'main' ? { net } : {}),
  };
  const [saved] = await db<KeyRow[]>('api_keys?on_conflict=tg_id', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=representation' });
  await audit(tgId, net, 'connect', { last4: row.last4, readOnly: info.readOnly, spot: info.canSpot, futures: info.canFutures });
  return json(publicInfo(saved));
}
