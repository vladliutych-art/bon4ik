// Приватный API Bybit v5 для реальной торговли: шифрование ключей и подписанные запросы. Только на сервере.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

// Основная и тестовая сеть Bybit — разные биржи: свои аккаунты, ключи и цены.
// Демо-торговля — режим основного Bybit с ненастоящими деньгами и ценами основной сети.
export type Net = 'main' | 'test' | 'demo';
const BASES: Record<Net, string> = { main: 'https://api.bybit.com', test: 'https://api-testnet.bybit.com', demo: 'https://api-demo.bybit.com' };
// Ключ без пометки сети (старые записи) или с непонятной — основная сеть.
export const netOf = (net?: string | null): Net => (net === 'test' || net === 'demo' ? net : 'main');
export const baseOf = (net?: Net | null) => BASES[netOf(net)];
const RECV = '10000';

// ---------- Шифрование ключей (AES-256-GCM) ----------

function master() {
  const k = Buffer.from(process.env.REAL_MASTER_KEY || '', 'base64');
  if (k.length !== 32) throw new Error('REAL_MASTER_KEY не задан');
  return k;
}

export function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', master(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decrypt(blob: string) {
  const [iv, tag, data] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', master(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

// ---------- Подписанные запросы ----------

export interface Creds {
  key: string;
  secret: string;
  net?: Net; // нет — основная сеть
}

export class BybitError extends Error {
  constructor(
    message: string,
    public code: number,
  ) {
    super(message);
  }
}

// Bybit отклоняет запрос, если наши часы спешат больше чем на секунду: сверяемся с его временем.
// У каждой сети свои часы — поправка хранится отдельно.
const clocks: Record<Net, { offset: number | null; at: number }> = { main: { offset: null, at: 0 }, test: { offset: null, at: 0 }, demo: { offset: null, at: 0 } };
async function serverNow(net: Net) {
  const c = clocks[net];
  if (c.offset === null || Date.now() - c.at > 10 * 60e3) {
    try {
      const t0 = Date.now();
      const j = (await (await fetch(`${BASES[net]}/v5/market/time`)).json()) as { time: number };
      c.offset = j.time - Math.round((t0 + Date.now()) / 2);
      c.at = Date.now();
    } catch {
      c.offset = c.offset ?? 0;
    }
  }
  return Date.now() + c.offset - 300; // небольшой запас назад: время «из будущего» Bybit не принимает
}

// Подпись v5: HMAC_SHA256(secret, timestamp + apiKey + recvWindow + query|body).
export async function signed<T>(c: Creds, method: 'GET' | 'POST', path: string, params: Record<string, string | number | boolean> = {}): Promise<T> {
  const net = netOf(c.net);
  const ts = String(await serverNow(net));
  let url = BASES[net] + path;
  let body: string | undefined;
  let payload: string;
  if (method === 'GET') {
    payload = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    if (payload) url += `?${payload}`;
  } else {
    body = JSON.stringify(params);
    payload = body;
  }
  const sign = createHmac('sha256', c.secret).update(ts + c.key + RECV + payload).digest('hex');
  const r = await fetch(url, {
    method,
    headers: { 'X-BAPI-API-KEY': c.key, 'X-BAPI-TIMESTAMP': ts, 'X-BAPI-RECV-WINDOW': RECV, 'X-BAPI-SIGN': sign, 'Content-Type': 'application/json' },
    body,
  });
  const j = (await r.json().catch(() => null)) as { retCode: number; retMsg: string; result: T } | null;
  if (!j && r.status === 401) throw new BybitError('Ключ или секрет неверны', 10003); // Bybit отвечает 401 без тела на неизвестный ключ
  if (!j) throw new BybitError(`Bybit не ответил (HTTP ${r.status})`, -1);
  if (j.retCode !== 0) throw new BybitError(j.retMsg || 'Ошибка Bybit', j.retCode);
  return j.result;
}

// ---------- Проверка ключа ----------

export interface KeyInfo {
  readOnly: boolean;
  canSpot: boolean;
  canFutures: boolean;
  canWithdraw: boolean;
  expiresAt: string | null;
  perms: Record<string, string[]>;
}

export async function queryKey(c: Creds): Promise<KeyInfo> {
  const r = await signed<{ readOnly: number; permissions: Record<string, string[]>; expiredAt?: string; ips?: string[] }>(c, 'GET', '/v5/user/query-api');
  const p = r.permissions ?? {};
  const has = (group: string, name: string) => (p[group] ?? []).includes(name);
  return {
    readOnly: r.readOnly === 1,
    canSpot: has('Spot', 'SpotTrade'),
    canFutures: has('ContractTrade', 'Order') || has('Derivatives', 'DerivativesTrade'),
    // Право вывода средств — ключ с ним не принимаем.
    canWithdraw: has('Wallet', 'Withdraw') || Object.values(p).some((list) => list.includes('Withdraw')),
    expiresAt: r.expiredAt && !r.expiredAt.startsWith('0001') ? r.expiredAt : null,
    perms: p,
  };
}

// ---------- Счёт ----------

export interface RealAccount {
  equity: number;
  available: number;
  coins: { coin: string; balance: number; usd: number }[];
  positions: { symbol: string; side: string; size: number; entry: number; mark: number; pnl: number; lev: number; liq: number | null; sl: number | null; tp: number | null }[];
  orders: { id: string; category: string; symbol: string; side: string; type: string; price: number; qty: number; created: number }[];
}

const n = (v: unknown) => (v === '' || v === undefined || v === null ? 0 : Number(v));
const opt = (v: unknown) => (v === '' || v === undefined || v === null || Number(v) === 0 ? null : Number(v));

export async function account(c: Creds): Promise<RealAccount> {
  type Wallet = { list: { totalEquity: string; totalAvailableBalance: string; coin: { coin: string; walletBalance: string; usdValue: string }[] }[] };
  type Pos = { list: { symbol: string; side: string; size: string; avgPrice: string; markPrice: string; unrealisedPnl: string; leverage: string; liqPrice: string; stopLoss: string; takeProfit: string }[] };
  type Ord = { list: { orderId: string; symbol: string; side: string; orderType: string; price: string; qty: string; createdTime: string }[] };
  const [w, pos, fut, spot] = await Promise.all([
    signed<Wallet>(c, 'GET', '/v5/account/wallet-balance', { accountType: 'UNIFIED' }),
    signed<Pos>(c, 'GET', '/v5/position/list', { category: 'linear', settleCoin: 'USDT' }),
    signed<Ord>(c, 'GET', '/v5/order/realtime', { category: 'linear', settleCoin: 'USDT' }),
    signed<Ord>(c, 'GET', '/v5/order/realtime', { category: 'spot' }),
  ]);
  const acc = w.list[0];
  const orders = (category: string, o: Ord) =>
    o.list.map((x) => ({ id: x.orderId, category, symbol: x.symbol, side: x.side, type: x.orderType, price: n(x.price), qty: n(x.qty), created: n(x.createdTime) }));
  return {
    equity: n(acc?.totalEquity),
    available: n(acc?.totalAvailableBalance),
    coins: (acc?.coin ?? []).map((x) => ({ coin: x.coin, balance: n(x.walletBalance), usd: n(x.usdValue) })).filter((x) => x.usd >= 0.01),
    positions: pos.list
      .filter((p) => n(p.size) > 0)
      .map((p) => ({
        symbol: p.symbol,
        side: p.side,
        size: n(p.size),
        entry: n(p.avgPrice),
        mark: n(p.markPrice),
        pnl: n(p.unrealisedPnl),
        lev: n(p.leverage),
        liq: opt(p.liqPrice),
        sl: opt(p.stopLoss),
        tp: opt(p.takeProfit),
      })),
    orders: [...orders('linear', fut), ...orders('spot', spot)],
  };
}
