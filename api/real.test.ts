// @vitest-environment node
// Серверные действия реального счёта. Bybit, база и шифрование — заглушки; настоящих запросов и ключей нет.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  user: { id: 7 } as { id: number } | null,
  key: null as null | Record<string, unknown>,
  audit: [] as { action: string; detail: Record<string, unknown> }[],
  tries: 0,
  enabled: true,
  dbFail: false,
  signed: vi.fn(),
  queryKey: vi.fn(),
  planOrder: vi.fn(),
  placeOrder: vi.fn(),
  markDay: vi.fn(),
  lastPrice: vi.fn(),
}));

vi.mock('./_lib/http.js', async (orig) => ({ ...(await orig<typeof import('./_lib/http.js')>()), auth: () => h.user }));
vi.mock('./_lib/bybit.js', async (orig) => ({
  ...(await orig<typeof import('./_lib/bybit.js')>()),
  signed: h.signed,
  queryKey: h.queryKey,
  account: vi.fn(),
  // Шифрование не трогаем: заглушка лишь помечает строку, чтобы проверить, что в базу не ушёл открытый ключ.
  encrypt: (s: string) => `enc(${s.length})`,
  decrypt: () => 'plain',
}));
vi.mock('./_lib/realtrade.js', async (orig) => ({ ...(await orig<typeof import('./_lib/realtrade.js')>()), planOrder: h.planOrder, placeOrder: h.placeOrder, markDay: h.markDay, lastPrice: h.lastPrice }));
vi.mock('./_lib/db.js', () => ({
  upsertUser: async () => {
    if (h.dbFail) throw new Error('db down');
  },
  db: async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    const m = opts.method ?? 'GET';
    if (path.startsWith('app_settings')) return [{ value: { on: h.enabled } }];
    if (path === 'real_audit' && m === 'POST') {
      h.audit.push(opts.body as never);
      return [];
    }
    if (path.startsWith('real_audit?select=id')) return Array.from({ length: h.tries }, (_, i) => ({ id: i }));
    if (path.startsWith('real_audit?select=action')) return h.audit.map((a) => ({ ...a, created_at: '2026-01-01' }));
    if (path.startsWith('api_keys')) {
      if (m === 'DELETE') h.key = null;
      else if (m === 'PATCH') h.key = { ...h.key!, ...opts.body };
      else if (m === 'POST') h.key = { ...opts.body, limits: {}, created_at: 'now' };
      return h.key ? [h.key] : [];
    }
    throw new Error(`неожиданный запрос к базе ${path}`);
  },
}));

import { BybitError } from './_lib/bybit.js';
import { GET, POST } from './real';

const KEY_ROW = { tg_id: 7, key_enc: 'e1', secret_enc: 'e2', last4: 'abcd', perms: { ContractTrade: ['Order'] }, read_only: false, expires_at: null, terms_at: 't', created_at: 'c', limits: {}, day_no: null, day_eq0: null };
const PLAN = { ok: true, problems: [], qty: '0.5', price: 100, equity: 1000, lev: 5, qtyIsQuote: false, tick: '0.1' };
const ORDER = { category: 'linear', symbol: 'BTCUSDT', side: 'Buy', type: 'Market', usdt: 10, lev: 5, sl: 98 };
const KEY_IN = { key: 'AbCdEfGh1234', secret: 'SeCrEt1234567890' };

const post = async (body: unknown) => {
  const r = await POST(new Request('http://x/api/real', { method: 'POST', body: body === undefined ? 'не json' : JSON.stringify(body) }));
  return { status: r.status, j: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const actions = () => h.audit.map((a) => a.action);

beforeEach(() => {
  h.user = { id: 7 };
  h.key = { ...KEY_ROW };
  h.audit = [];
  h.tries = 0;
  h.enabled = true;
  h.dbFail = false;
  for (const f of [h.signed, h.queryKey, h.planOrder, h.placeOrder, h.markDay]) f.mockReset();
  h.planOrder.mockResolvedValue(PLAN);
});

describe('вход и запрос', () => {
  it('без Telegram — 401; не JSON — 400; неизвестное действие — 400', async () => {
    h.user = null;
    expect((await post({ action: 'journal' })).status).toBe(401);
    h.user = { id: 7 };
    expect((await post(undefined)).j.error).toBe('Пустой запрос');
    expect((await post({ action: 'взлом' })).j.error).toBe('Неизвестное действие');
  });

  it('сбой базы — 500 без подробностей, в лог только текст ошибки', async () => {
    h.dbFail = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await post({ action: 'connect', accept: true, ...KEY_IN });
    expect(r).toEqual({ status: 500, j: { error: 'Сервер недоступен' } });
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY_IN.secret);
    log.mockRestore();
  });
});

describe('подключение ключа', () => {
  beforeEach(() => {
    h.key = null;
  });
  const ok = { readOnly: false, canSpot: true, canFutures: true, canWithdraw: false, expiresAt: '2027-01-01', perms: { Spot: ['SpotTrade'] } };

  it('без согласия с рисками и с кривым ключом — отказ до запроса в Bybit', async () => {
    expect((await post({ action: 'connect', ...KEY_IN })).j.error).toMatch(/подтвердить/);
    expect((await post({ action: 'connect', accept: true, key: 'ab', secret: KEY_IN.secret })).j.error).toMatch(/латинских букв/);
    expect((await post({ action: 'connect', accept: true, key: KEY_IN.key, secret: 'секрет-кириллицей' })).j.error).toMatch(/латинских букв/);
    expect(h.queryKey).not.toHaveBeenCalled();
  });

  it('5 попыток в сутки — дальше 429', async () => {
    h.tries = 5;
    const r = await post({ action: 'connect', accept: true, ...KEY_IN });
    expect(r.status).toBe(429);
    expect(h.queryKey).not.toHaveBeenCalled();
  });

  it('неверный ключ, привязка к IP, обрыв связи — понятный текст и запись попытки', async () => {
    h.queryKey.mockRejectedValueOnce(new BybitError('API key is invalid', 10003));
    expect((await post({ action: 'connect', accept: true, ...KEY_IN })).j.error).toBe('Ключ или секрет неверны. Скопируйте их из Bybit ещё раз');
    h.queryKey.mockRejectedValueOnce(new BybitError('unmatched IP', 10010));
    expect((await post({ action: 'connect', accept: true, ...KEY_IN })).j.error).toMatch(/другим IP/);
    h.queryKey.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await post({ action: 'connect', accept: true, ...KEY_IN })).j.error).toBe('Bybit сейчас недоступен. Попробуйте позже');
    expect(h.audit.map((a) => a.detail.reason)).toEqual([10003, 10010, 'network']);
    expect(h.key).toBeNull();
  });

  it('ключ с правом вывода или без права торговли не принимаем', async () => {
    h.queryKey.mockResolvedValueOnce({ ...ok, canWithdraw: true });
    expect((await post({ action: 'connect', accept: true, ...KEY_IN })).j.error).toMatch(/право вывода/);
    h.queryKey.mockResolvedValueOnce({ ...ok, canSpot: false, canFutures: false });
    expect((await post({ action: 'connect', accept: true, ...KEY_IN })).j.error).toMatch(/нет права торговли/);
    expect(h.key).toBeNull();
  });

  it('успех: в базу — только зашифрованное, в ответ — без ключа и секрета', async () => {
    h.queryKey.mockResolvedValueOnce(ok);
    const r = await post({ action: 'connect', accept: true, key: ` ${KEY_IN.key} `, secret: KEY_IN.secret });
    expect(r.j).toMatchObject({ connected: true, last4: '1234', canSpot: true });
    expect(JSON.stringify(r.j)).not.toContain(KEY_IN.secret);
    expect(h.key!.key_enc).toBe(`enc(${KEY_IN.key.length})`);
    expect(JSON.stringify(h.key)).not.toContain(KEY_IN.secret);
    expect(actions()).toEqual(['connect']);
  });
});

describe('ключ, лимиты, журнал', () => {
  it('отключение удаляет ключ', async () => {
    expect((await post({ action: 'disconnect' })).j).toEqual({ connected: false });
    expect(h.key).toBeNull();
  });

  it('лимиты: без ключа — ошибка; ослабить нельзя, только ужесточить', async () => {
    const r = await post({ action: 'limits', lev: 50, pct: 5, dailyLoss: 99 });
    expect(r.j.limits).toEqual({ lev: 10, pct: 5, dailyLoss: 5 });
    h.key = null;
    expect((await post({ action: 'limits', lev: 2 })).j.error).toBe('Ключ не подключён');
  });

  it('журнал: Bybit недоступен — только наши записи', async () => {
    h.audit = [{ action: 'order', detail: {} }];
    h.signed.mockRejectedValueOnce(new BybitError('timeout', -1));
    const r = await post({ action: 'journal' });
    expect(r.j.closed).toEqual([]);
    expect(r.j.orders).toHaveLength(1);
  });
});

describe('ордер', () => {
  it('выключатель владельца — 503 для торговых действий', async () => {
    h.enabled = false;
    for (const action of ['preview', 'order', 'close', 'cancel', 'stop']) expect((await post({ action, ...ORDER })).status).toBe(503);
    expect(h.planOrder).not.toHaveBeenCalled();
  });

  it('без ключа, ключ только на чтение, неверные параметры', async () => {
    h.key = null;
    expect((await post({ action: 'order', ...ORDER })).j.error).toMatch(/Сначала подключите API-ключ/);
    h.key = { ...KEY_ROW, read_only: true };
    expect((await post({ action: 'order', ...ORDER })).j.error).toMatch(/только для чтения/);
    h.key = { ...KEY_ROW };
    for (const bad of [{ symbol: 'BTC/USDT' }, { side: 'Long' }, { category: 'option' }, { usdt: 'много' }, { sl: 'x' }])
      expect((await post({ action: 'order', ...ORDER, ...bad })).j.error).toBe('Проверьте параметры ордера');
    expect(h.planOrder).not.toHaveBeenCalled();
  });

  it('предпросмотр: расчёт и отметка начала дня, ордер не уходит', async () => {
    const r = await post({ action: 'preview', ...ORDER });
    expect(r.j).toMatchObject({ ok: true, qty: '0.5' });
    expect(h.markDay).toHaveBeenCalledWith(7, expect.anything(), 1000);
    expect(h.placeOrder).not.toHaveBeenCalled();
  });

  it('ошибка расчёта (просроченный ключ, обрыв) — текст для человека', async () => {
    h.planOrder.mockRejectedValueOnce(new BybitError('expired', 10004));
    expect((await post({ action: 'preview', ...ORDER })).j.error).toBe('Ключ или секрет неверны. Скопируйте их из Bybit ещё раз');
    h.planOrder.mockRejectedValueOnce(new Error('ETIMEDOUT'));
    expect((await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' })).j.error).toBe('Bybit сейчас недоступен. Попробуйте позже');
    expect(h.placeOrder).not.toHaveBeenCalled();
  });

  it('лимиты нарушены — первая причина, ордер не уходит', async () => {
    h.planOrder.mockResolvedValueOnce({ ...PLAN, ok: false, problems: ['Плечо не больше 3x', 'Укажите сумму'] });
    expect((await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' })).j.error).toBe('Плечо не больше 3x');
    expect(h.placeOrder).not.toHaveBeenCalled();
  });

  it('без номера ордера (orderLinkId) или с кривым — не отправляем', async () => {
    for (const linkId of [undefined, 'short', 'с-кириллицей-123', 'x'.repeat(37)]) expect((await post({ action: 'order', ...ORDER, linkId })).j.error).toBe('Повторите отправку ордера');
    expect(h.placeOrder).not.toHaveBeenCalled();
  });

  it('успех: ордер с номером из приложения и запись в журнал', async () => {
    h.placeOrder.mockResolvedValueOnce({ orderId: 'o1' });
    const r = await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    expect(r.j).toEqual({ ok: true, orderId: 'o1' });
    expect(h.placeOrder.mock.calls[0][3]).toBe('b4abcdef12');
    expect(h.audit[0]).toMatchObject({ action: 'order', detail: { orderId: 'o1', linkId: 'b4abcdef12', qty: '0.5' } });
  });

  it('повтор того же ордера: Bybit отвечает «дубликат» — второго ордера нет, человеку понятно', async () => {
    h.placeOrder.mockResolvedValueOnce({ orderId: 'o1' }).mockRejectedValueOnce(new BybitError('OrderLinkedID is duplicate', 110072));
    await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    const again = await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    expect(again.j.error).toBe('Этот ордер уже отправлен — проверьте список ордеров');
    expect(actions()).toEqual(['order', 'order_fail']);
    expect(h.audit[1].detail.code).toBe(110072);
  });

  it('биржа отказала (retCode ≠ 0) или оборвалась связь — запись неудачи с кодом', async () => {
    h.placeOrder.mockRejectedValueOnce(new BybitError('insufficient balance', 110007)).mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' })).j.error).toBe('Недостаточно средств на счёте Bybit');
    expect((await post({ action: 'order', ...ORDER, linkId: 'b4abcdef13' })).j.error).toBe('Bybit сейчас недоступен. Попробуйте позже');
    expect(h.audit.map((a) => a.detail.code)).toEqual([110007, 'network']);
  });

  it('незнакомый код Bybit — его текст с пометкой «Bybit:»', async () => {
    h.placeOrder.mockRejectedValueOnce(new BybitError('qty invalid', 10001));
    expect((await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' })).j.error).toBe('Bybit: qty invalid');
  });
});

describe('позиция: закрыть, отменить, передвинуть стоп', () => {
  const position = (side = 'Buy', size = '0.5', mark = '100') =>
    h.signed.mockImplementation(async (_c: unknown, _m: string, path: string) => (path === '/v5/position/list' ? { list: [{ side, size, markPrice: mark }] } : { orderId: 'c1' }));

  it('неверный инструмент, только чтение', async () => {
    expect((await post({ action: 'close', symbol: 'BTC' })).j.error).toBe('Неверный инструмент');
    h.key = { ...KEY_ROW, read_only: true };
    expect((await post({ action: 'close', symbol: 'BTCUSDT' })).j.error).toBe('Ключ подключён только для чтения');
  });

  it('закрытие — встречный ордер «только на уменьшение» на весь размер', async () => {
    position('Buy', '0.5');
    expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' })).j).toEqual({ ok: true });
    const body = h.signed.mock.calls[1][3];
    expect(body).toMatchObject({ side: 'Sell', qty: '0.5', reduceOnly: true, orderType: 'Market', orderLinkId: 'b4close001' });
    expect(h.audit[0]).toMatchObject({ action: 'close', detail: { symbol: 'BTCUSDT', qty: '0.5', orderId: 'c1', linkId: 'b4close001' } });
  });

  it('без номера закрытия или с кривым — отказ, на биржу ничего не уходит', async () => {
    position('Buy', '0.5');
    for (const linkId of [undefined, '', 'short', 'с-кириллицей-12', 'x'.repeat(37), 'b4 close 01'])
      expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId })).j.error).toBe('Повторите закрытие позиции');
    expect(h.signed).not.toHaveBeenCalled();
    expect(h.audit).toEqual([]);
  });

  it('повтор с тем же номером: биржа отвечает 110072 — «Закрытие уже отправлено», второго ордера нет, код в журнале', async () => {
    let creates = 0;
    h.signed.mockImplementation(async (_c: unknown, _m: string, path: string, params: { orderLinkId?: string }) => {
      if (path === '/v5/position/list') return { list: [{ side: 'Buy', size: '0.5', markPrice: '100' }] };
      // Биржа помнит номер: второй ордер с тем же orderLinkId не создаётся.
      if (++creates > 1) throw new BybitError('OrderLinkedID is duplicate', 110072);
      return { orderId: 'c1', orderLinkId: params.orderLinkId };
    });
    expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' })).j).toEqual({ ok: true });
    const again = await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' });
    expect(again.status).toBe(200);
    expect(again.j).toEqual({ ok: true, already: true, message: 'Закрытие уже отправлено' });
    expect(h.audit.map((a) => a.detail)).toEqual([
      { symbol: 'BTCUSDT', qty: '0.5', orderId: 'c1', linkId: 'b4close001', net: 'main' },
      { symbol: 'BTCUSDT', qty: '0.5', linkId: 'b4close001', code: 110072, net: 'main' },
    ]);
  });

  it('обрыв связи при закрытии — ошибка для человека, номер не тратится сервером', async () => {
    h.signed.mockImplementation(async (_c: unknown, _m: string, path: string) => {
      if (path === '/v5/position/list') return { list: [{ side: 'Buy', size: '0.5', markPrice: '100' }] };
      throw new TypeError('fetch failed');
    });
    expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' })).j.error).toBe('Bybit сейчас недоступен. Попробуйте позже');
    expect(h.audit).toEqual([]);
  });

  it('другие ошибки Bybit при закрытии — как раньше, текстом', async () => {
    h.signed.mockImplementation(async (_c: unknown, _m: string, path: string) => {
      if (path === '/v5/position/list') return { list: [{ side: 'Buy', size: '0.5', markPrice: '100' }] };
      throw new BybitError('reduce-only rejected', 110017);
    });
    expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' })).j.error).toBe('Bybit: reduce-only rejected');
  });

  it('отмена ордера и перенос стопа номер закрытия не требуют', async () => {
    position('Buy', '0.5', '100');
    expect((await post({ action: 'stop', symbol: 'BTCUSDT', sl: 97 })).j).toEqual({ ok: true });
    expect((await post({ action: 'cancel', symbol: 'BTCUSDT', orderId: 'abc-123456' })).j).toEqual({ ok: true });
  });

  it('позиции уже нет', async () => {
    position('Buy', '0');
    expect((await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' })).j.error).toBe('Позиция уже закрыта');
  });

  it('отмена: проверка номера ордера', async () => {
    expect((await post({ action: 'cancel', symbol: 'BTCUSDT', orderId: '1' })).j.error).toBe('Неверный ордер');
    h.signed.mockResolvedValue({});
    expect((await post({ action: 'cancel', symbol: 'BTCUSDT', orderId: 'abc-123456', category: 'spot' })).j).toEqual({ ok: true });
    expect(h.signed.mock.calls[0][3]).toEqual({ category: 'spot', symbol: 'BTCUSDT', orderId: 'abc-123456' });
  });

  it('стоп: убрать нельзя, не с той стороны нельзя, передвинуть можно', async () => {
    position('Buy', '0.5', '100');
    expect((await post({ action: 'stop', symbol: 'BTCUSDT', sl: 0 })).j.error).toBe('Стоп нельзя убрать — только передвинуть');
    expect((await post({ action: 'stop', symbol: 'BTCUSDT', sl: 100 })).j.error).toBe('Стоп лонга должен быть ниже текущей цены');
    expect((await post({ action: 'stop', symbol: 'BTCUSDT', sl: 97 })).j).toEqual({ ok: true });
    position('Sell', '0.5', '100');
    expect((await post({ action: 'stop', symbol: 'BTCUSDT', sl: 99 })).j.error).toBe('Стоп шорта должен быть выше текущей цены');
  });

  it('ошибка Bybit при закрытии — текст, 400', async () => {
    h.signed.mockRejectedValueOnce(new BybitError('expired', 10004));
    const r = await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' });
    expect(r).toEqual({ status: 400, j: { error: 'Ключ или секрет неверны. Скопируйте их из Bybit ещё раз' } });
  });
});

describe('тестовая сеть Bybit', () => {
  const OWNER = 5807402098;
  const okKey = { readOnly: false, canSpot: true, canFutures: true, canWithdraw: false, expiresAt: null, perms: {} };

  it('не-владелец не может подключить ключ тестовой сети — до Bybit запрос не доходит', async () => {
    h.key = null;
    const r = await post({ action: 'connect', accept: true, net: 'test', ...KEY_IN });
    expect(r).toEqual({ status: 403, j: { error: 'Тестовая сеть и демо-торговля Bybit доступны только владельцу' } });
    expect(h.queryKey).not.toHaveBeenCalled();
    expect(h.key).toBeNull();
  });

  it('владелец подключает ключ тестовой сети: проверка в testnet, сеть сохраняется и пишется в журнал', async () => {
    h.user = { id: OWNER };
    h.key = null;
    h.queryKey.mockResolvedValueOnce(okKey);
    const r = await post({ action: 'connect', accept: true, net: 'test', ...KEY_IN });
    expect(h.queryKey.mock.calls[0][0].net).toBe('test');
    expect(h.key!.net).toBe('test');
    expect(r.j.net).toBe('test');
    expect(h.audit[0]).toMatchObject({ action: 'connect', detail: { net: 'test' } });
  });

  it('ключ основной сети: колонка net не пишется (по умолчанию main), ответ — main', async () => {
    h.key = null;
    h.queryKey.mockResolvedValueOnce(okKey);
    const r = await post({ action: 'connect', accept: true, ...KEY_IN });
    expect(h.queryKey.mock.calls[0][0].net).toBe('main');
    expect('net' in h.key!).toBe(false);
    expect(r.j.net).toBe('main');
    expect(h.audit[0].detail.net).toBe('main');
  });

  it('неизвестная сеть от приложения — считается основной', async () => {
    h.key = null;
    h.queryKey.mockResolvedValueOnce(okKey);
    await post({ action: 'connect', accept: true, net: 'moon', ...KEY_IN });
    expect(h.queryKey.mock.calls[0][0].net).toBe('main');
  });

  it('ордер ключом тестовой сети: расчёт и отправка с сетью ключа, сеть в журнале', async () => {
    h.key = { ...KEY_ROW, net: 'test' };
    h.placeOrder.mockResolvedValueOnce({ orderId: 'o1' });
    await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    expect(h.planOrder.mock.calls[0][0].net).toBe('test');
    expect(h.placeOrder.mock.calls[0][0].net).toBe('test');
    expect(h.audit[0]).toMatchObject({ action: 'order', detail: { net: 'test' } });
  });

  it('старый ключ без сети — основная сеть', async () => {
    h.placeOrder.mockResolvedValueOnce({ orderId: 'o1' });
    await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    expect(h.planOrder.mock.calls[0][0].net).toBe('main');
    expect(h.audit[0].detail.net).toBe('main');
  });

  it('отключение ключа тестовой сети — в журнале сеть удалённого ключа', async () => {
    h.key = { ...KEY_ROW, net: 'test' };
    await post({ action: 'disconnect' });
    expect(h.audit[0]).toMatchObject({ action: 'disconnect', detail: { net: 'test' } });
  });

  it('закрытие и стоп ключом тестовой сети — сеть в журнале', async () => {
    h.key = { ...KEY_ROW, net: 'test' };
    h.signed.mockImplementation(async (c: { net: string }, _m: string, path: string) => {
      expect(c.net).toBe('test');
      return path === '/v5/position/list' ? { list: [{ side: 'Buy', size: '0.5', markPrice: '100' }] } : { orderId: 'c1' };
    });
    await post({ action: 'close', symbol: 'BTCUSDT', linkId: 'b4close001' });
    await post({ action: 'stop', symbol: 'BTCUSDT', sl: 97 });
    expect(h.audit.map((a) => [a.action, a.detail.net])).toEqual([
      ['close', 'test'],
      ['stop', 'test'],
    ]);
  });
});

describe('цена для экрана ордера (GET ?view=price)', () => {
  const get = async (qs: string) => {
    const r = await GET(new Request(`http://x/api/real?view=price&${qs}`));
    return { status: r.status, j: (await r.json()) as Record<string, unknown> };
  };
  beforeEach(() => h.lastPrice.mockReset());

  it('ключ тестовой сети — цена из testnet', async () => {
    h.key = { ...KEY_ROW, net: 'test' };
    h.lastPrice.mockResolvedValueOnce(54321);
    expect((await get('category=linear&symbol=BTCUSDT')).j).toEqual({ net: 'test', price: 54321 });
    expect(h.lastPrice).toHaveBeenCalledWith('test', 'linear', 'BTCUSDT');
  });

  it('старый ключ — основная сеть; неверный инструмент — отказ без запроса', async () => {
    h.lastPrice.mockResolvedValueOnce(100);
    await get('category=spot&symbol=BTCUSDT');
    expect(h.lastPrice).toHaveBeenCalledWith('main', 'spot', 'BTCUSDT');
    expect((await get('category=linear&symbol=../../x')).j.error).toBe('Неверный инструмент');
    expect(h.lastPrice).toHaveBeenCalledTimes(1);
  });

  it('биржа не ответила — понятный текст', async () => {
    h.lastPrice.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await get('category=linear&symbol=BTCUSDT')).j.error).toBe('Bybit сейчас недоступен. Попробуйте позже');
  });
});

describe('демо-торговля Bybit', () => {
  const OWNER = 5807402098;
  const okKey = { readOnly: false, canSpot: true, canFutures: true, canWithdraw: false, expiresAt: null, perms: {} };

  it('не-владелец не может подключить демо-ключ', async () => {
    h.key = null;
    expect((await post({ action: 'connect', accept: true, net: 'demo', ...KEY_IN })).status).toBe(403);
    expect(h.queryKey).not.toHaveBeenCalled();
  });

  it('владелец подключает демо-ключ: проверка в демо, сеть сохраняется и пишется в журнал', async () => {
    h.user = { id: OWNER };
    h.key = null;
    h.queryKey.mockResolvedValueOnce(okKey);
    const r = await post({ action: 'connect', accept: true, net: 'demo', ...KEY_IN });
    expect(h.queryKey.mock.calls[0][0].net).toBe('demo');
    expect(h.key!.net).toBe('demo');
    expect(r.j.net).toBe('demo');
    expect(h.audit[0].detail.net).toBe('demo');
  });

  it('ордер демо-ключом — с сетью demo в расчёте, отправке и журнале', async () => {
    h.key = { ...KEY_ROW, net: 'demo' };
    h.placeOrder.mockResolvedValueOnce({ orderId: 'o1' });
    await post({ action: 'order', ...ORDER, linkId: 'b4abcdef12' });
    expect(h.planOrder.mock.calls[0][0].net).toBe('demo');
    expect(h.placeOrder.mock.calls[0][0].net).toBe('demo');
    expect(h.audit[0].detail.net).toBe('demo');
  });
});
