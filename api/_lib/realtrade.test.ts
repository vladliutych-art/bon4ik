// @vitest-environment node
// Расчёт и проверка реального ордера. Bybit — только заглушки: публичные цены через fetch, счёт через signed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyDay } from '../../src/learn/daily.js';

const h = vi.hoisted(() => ({ signed: vi.fn(), db: vi.fn() }));
vi.mock('./bybit.js', async (orig) => ({ ...(await orig<typeof import('./bybit.js')>()), signed: h.signed }));
vi.mock('./db.js', () => ({ db: h.db }));

import { BybitError } from './bybit.js';
import { effectiveLimits, lastPrice, markDay, placeOrder, planOrder, type OrderReq } from './realtrade.js';

const CREDS = { key: 'k', secret: 's' };
const TODAY = dailyDay();

interface Market {
  status?: string;
  last?: string;
  qtyStep?: string;
  minOrderQty?: string;
  minNotional?: string;
  basePrecision?: string;
  maxLev?: string;
  retCode?: number;
}
// Публичные запросы Bybit (инструмент и цена) идут через fetch.
function market(m: Market = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const reply = (result: unknown) => ({ json: async () => ({ retCode: m.retCode ?? 0, retMsg: m.retCode ? 'symbol invalid' : 'OK', result }) });
      if (url.includes('instruments-info'))
        return reply({
          list: [
            {
              baseCoin: 'BTC',
              status: m.status ?? 'Trading',
              priceFilter: { tickSize: '0.1' },
              lotSizeFilter: { qtyStep: m.qtyStep ?? '0.001', basePrecision: m.basePrecision, minOrderQty: m.minOrderQty ?? '0.001', minNotionalValue: m.minNotional ?? '5' },
              leverageFilter: { maxLeverage: m.maxLev ?? '100' },
            },
          ],
        });
      if (url.includes('tickers')) return reply({ list: [{ lastPrice: m.last ?? '100' }] });
      throw new Error(`неожиданный запрос ${url}`);
    }),
  );
}
// Кошелёк пользователя — подписанный запрос.
function wallet(equity = 1000, available = 1000, btc = '0') {
  h.signed.mockImplementation(async (_c: unknown, _m: string, path: string) => {
    if (path === '/v5/account/wallet-balance') return { list: [{ totalEquity: String(equity), totalAvailableBalance: String(available), coin: [{ coin: 'BTC', walletBalance: btc }] }] };
    throw new Error(`неожиданный запрос ${path}`);
  });
}

const ROW = { limits: {}, day_no: TODAY, day_eq0: 1000 };
const FUT: OrderReq = { category: 'linear', symbol: 'BTCUSDT', side: 'Buy', type: 'Market', usdt: 10, lev: 5, sl: 98 };

beforeEach(() => {
  h.signed.mockReset();
  h.db.mockReset();
  market();
  wallet();
});
afterEach(() => vi.unstubAllGlobals());

describe('лимиты пользователя', () => {
  it('можно только ужесточить; мусор — значения по умолчанию', () => {
    expect(effectiveLimits({ lev: 50, pct: 0.5, dailyLoss: 3 })).toEqual({ lev: 10, pct: 1, dailyLoss: 3 });
    expect(effectiveLimits({ lev: NaN, pct: 'x' as never })).toEqual({ lev: 10, pct: 20, dailyLoss: 5 });
    expect(effectiveLimits(null)).toEqual({ lev: 10, pct: 20, dailyLoss: 5 });
  });
});

describe('ошибки биржи', () => {
  it('инструмент не торгуется — ошибка с кодом -2 (текст показываем как есть)', async () => {
    market({ status: 'PreLaunch' });
    await expect(planOrder(CREDS, ROW, FUT)).rejects.toMatchObject({ code: -2, message: 'Инструмент сейчас не торгуется' });
  });
  it('публичный запрос с retCode ≠ 0 — BybitError с этим кодом', async () => {
    market({ retCode: 10001 });
    await expect(planOrder(CREDS, ROW, FUT)).rejects.toMatchObject({ code: 10001 });
  });
  it('обрыв связи — ошибка уходит наверх (там превращается в «Bybit недоступен»)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(planOrder(CREDS, ROW, FUT)).rejects.toThrow('fetch failed');
  });
  it('неверный или просроченный ключ — ошибка кошелька уходит наверх', async () => {
    h.signed.mockRejectedValue(new BybitError('API key is invalid', 10003));
    await expect(planOrder(CREDS, ROW, FUT)).rejects.toMatchObject({ code: 10003 });
  });
});

describe('фьючерсы', () => {
  it('нормальный ордер: объём по шагу вниз, риск со стопом и комиссиями', async () => {
    const p = await planOrder(CREDS, ROW, FUT);
    expect(p.ok).toBe(true);
    expect(p.problems).toEqual([]);
    expect(p.qty).toBe('0.500'); // 10 × 5 / 100
    expect(p.notional).toBe(50);
    expect(p.lev).toBe(5);
    expect(p.risk).toBeCloseTo(2 * 0.5 + 50 * 0.00055 * 2);
    expect(p.riskPct).toBeCloseTo((p.risk! / 1000) * 100);
    expect(p.dayLeft).toBe(50);
    expect(p.tick).toBe('0.1');
  });

  it('без стопа не откроется; стоп не с той стороны — отдельная причина', async () => {
    expect((await planOrder(CREDS, ROW, { ...FUT, sl: undefined })).problems).toContain('Поставьте стоп-лосс — без него сделка не откроется');
    expect((await planOrder(CREDS, ROW, { ...FUT, sl: 101 })).problems).toContain('Стоп для покупки должен быть ниже цены входа');
    expect((await planOrder(CREDS, ROW, { ...FUT, side: 'Sell', sl: 99 })).problems).toContain('Стоп для шорта должен быть выше цены входа');
  });

  it('тейк не с той стороны', async () => {
    expect((await planOrder(CREDS, ROW, { ...FUT, tp: 99 })).problems).toContain('Тейк для покупки должен быть выше цены входа');
    expect((await planOrder(CREDS, ROW, { ...FUT, side: 'Sell', sl: 102, tp: 101 })).problems).toContain('Тейк для шорта должен быть ниже цены входа');
  });

  it('плечо: лимит пользователя и максимум инструмента, что меньше', async () => {
    expect((await planOrder(CREDS, { ...ROW, limits: { lev: 3 } }, FUT)).problems).toContain('Плечо не больше 3x');
    market({ maxLev: '2' });
    expect((await planOrder(CREDS, ROW, FUT)).problems).toContain('Плечо не больше 2x');
    market();
    expect((await planOrder(CREDS, ROW, { ...FUT, lev: 0 })).problems).toContain('Плечо не больше 10x');
  });

  it('доля счёта: ровно 20% можно, больше — нельзя', async () => {
    expect((await planOrder(CREDS, ROW, { ...FUT, usdt: 200, lev: 1, sl: 99.9 })).problems.join()).not.toMatch(/На одну сделку/);
    expect((await planOrder(CREDS, ROW, { ...FUT, usdt: 200.01, lev: 1 })).problems).toContain('На одну сделку — не больше 20% счёта (200.00 USDT)');
  });

  it('лимитный шорт ниже рынка — объём от рыночной цены, чтобы не превысить долю счёта', async () => {
    const p = await planOrder(CREDS, ROW, { ...FUT, side: 'Sell', type: 'Limit', price: 90, sl: 95 });
    expect(p.qty).toBe('0.500'); // 50 USDT / 100 (рынок), а не / 90
  });

  it('нет свободных денег', async () => {
    wallet(1000, 5);
    expect((await planOrder(CREDS, ROW, FUT)).problems).toContain('Недостаточно свободных средств: доступно 5.00 USDT');
  });

  it('сумма не задана или ноль', async () => {
    expect((await planOrder(CREDS, ROW, { ...FUT, usdt: 0 })).problems).toContain('Укажите сумму');
    expect((await planOrder(CREDS, ROW, { ...FUT, usdt: NaN })).problems).toContain('Укажите сумму');
  });

  it('маленький объём и маленькая сумма сделки', async () => {
    market({ minOrderQty: '1', minNotional: '100' });
    const p = await planOrder(CREDS, ROW, FUT);
    expect(p.problems).toContain('Слишком маленький объём: минимум 1 BTC');
    expect(p.problems).toContain('Минимальная сумма сделки — 100 USDT');
  });
});

describe('дневной лимит убытка', () => {
  it('исчерпан — торговля до завтра; остаток не уходит в минус', async () => {
    wallet(940, 940);
    const p = await planOrder(CREDS, ROW, FUT);
    expect(p.problems[0]).toMatch(/Дневной лимит убытка 5% исчерпан/);
    expect(p.dayLeft).toBe(0);
  });
  it('риск до стопа больше остатка лимита', async () => {
    wallet(960, 960); // остаток: 50 − 40 = 10
    const p = await planOrder(CREDS, ROW, { ...FUT, usdt: 100, lev: 1, sl: 85 });
    expect(p.problems.some((x) => x.startsWith('Убыток до стопа'))).toBe(true);
  });
  it('новый день — точка отсчёта сегодняшняя стоимость счёта', async () => {
    wallet(500, 500);
    const p = await planOrder(CREDS, { ...ROW, day_no: TODAY - 1 }, FUT);
    expect(p.dayLeft).toBe(25);
  });
});

describe('спот', () => {
  const SPOT: OrderReq = { category: 'spot', symbol: 'BTCUSDT', side: 'Buy', type: 'Market', usdt: 50 };
  it('покупка по рынку — объём в USDT, риска нет', async () => {
    const p = await planOrder(CREDS, ROW, SPOT);
    expect(p).toMatchObject({ ok: true, qty: '50.00', qtyIsQuote: true, lev: 1, risk: null, riskPct: null });
  });
  it('стоп и тейк к рыночному споту нельзя', async () => {
    expect((await planOrder(CREDS, ROW, { ...SPOT, sl: 90 })).problems).toContain('На споте стоп и тейк ставятся только к лимитному ордеру — выберите «Лимитный»');
  });
  it('лимитный без цены', async () => {
    expect((await planOrder(CREDS, ROW, { ...SPOT, type: 'Limit' })).problems).toContain('Укажите цену');
  });
  it('продажа: не больше, чем есть монет; лимит доли не нужен', async () => {
    wallet(1000, 1000, '0.1');
    const p = await planOrder(CREDS, ROW, { ...SPOT, side: 'Sell', type: 'Limit', price: 100, usdt: 500 });
    expect(p.problems).toContain('На счёте только 0.1 BTC');
    expect(p.problems.join()).not.toMatch(/На одну сделку/);
  });
  it('лимитная продажа на споте — объём от цены ордера, даже ниже рынка', async () => {
    wallet(1000, 1000, '10');
    market({ last: '200', basePrecision: '0.0001' });
    const p = await planOrder(CREDS, ROW, { ...SPOT, side: 'Sell', type: 'Limit', price: 100, usdt: 100 });
    expect(p.qty).toBe('1.0000');
  });
});

describe('отправка ордера', () => {
  const PLAN = { qty: '0.500', price: 100.04, lev: 5, qtyIsQuote: false, tick: '0.1' } as never;

  it('фьючерс: плечо, затем ордер с нашим orderLinkId и стопом по шагу цены', async () => {
    h.signed.mockResolvedValue({ orderId: 'o1', orderLinkId: 'link12345' });
    await placeOrder(CREDS, { ...FUT, type: 'Limit', price: 100.04, sl: 97.96 }, PLAN, 'link12345');
    expect(h.signed.mock.calls[0][2]).toBe('/v5/position/set-leverage');
    const body = h.signed.mock.calls[1][3];
    expect(body).toMatchObject({ orderLinkId: 'link12345', price: '100.0', stopLoss: '98.0', tpslMode: 'Full', timeInForce: 'GTC', qty: '0.500' });
  });

  it('плечо уже такое (110043) — не ошибка; другая ошибка плеча — ордер не уходит', async () => {
    h.signed.mockRejectedValueOnce(new BybitError('leverage not modified', 110043)).mockResolvedValueOnce({ orderId: 'o1' });
    await expect(placeOrder(CREDS, FUT, PLAN, 'link12345')).resolves.toMatchObject({ orderId: 'o1' });
    h.signed.mockReset();
    h.signed.mockRejectedValueOnce(new BybitError('risk limit', 110013));
    await expect(placeOrder(CREDS, FUT, PLAN, 'link12345')).rejects.toMatchObject({ code: 110013 });
    expect(h.signed).toHaveBeenCalledTimes(1);
  });

  it('повтор с тем же orderLinkId: Bybit отвечает «дубликат», мы пробрасываем его код', async () => {
    h.signed.mockResolvedValueOnce({}).mockRejectedValueOnce(new BybitError('OrderLinkedID is duplicate', 110072));
    await expect(placeOrder(CREDS, FUT, PLAN, 'link12345')).rejects.toMatchObject({ code: 110072 });
  });

  it('спот-покупка по рынку — сумма в USDT (marketUnit), без плеча', async () => {
    h.signed.mockResolvedValue({ orderId: 'o2' });
    await placeOrder(CREDS, { category: 'spot', symbol: 'BTCUSDT', side: 'Buy', type: 'Market', usdt: 50 }, { ...(PLAN as object), qtyIsQuote: true, qty: '50.00' } as never, 'link12345');
    expect(h.signed).toHaveBeenCalledTimes(1);
    expect(h.signed.mock.calls[0][3]).toMatchObject({ marketUnit: 'quoteCoin', qty: '50.00' });
  });
});

describe('начало дня', () => {
  it('запоминается один раз в день', async () => {
    await markDay(1, { day_no: TODAY }, 900);
    expect(h.db).not.toHaveBeenCalled();
    await markDay(1, { day_no: TODAY - 1 }, 900);
    expect(h.db.mock.calls[0][1].body).toEqual({ day_no: TODAY, day_eq0: 900 });
  });
});

describe('сеть ключа в расчёте ордера', () => {
  const urls = () => (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]);
  it('ключ тестовой сети — инструмент и цена с api-testnet.bybit.com', async () => {
    await planOrder({ ...CREDS, net: 'test' }, ROW, FUT);
    expect(urls()).toHaveLength(2);
    expect(urls().every((u) => u.startsWith('https://api-testnet.bybit.com/v5/market/'))).toBe(true);
    expect(h.signed.mock.calls[0][0].net).toBe('test');
  });
  it('ключ основной сети и старый без сети — с api.bybit.com', async () => {
    await planOrder({ ...CREDS, net: 'main' }, ROW, FUT);
    await planOrder(CREDS, ROW, FUT);
    expect(urls()).toHaveLength(4);
    expect(urls().every((u) => u.startsWith('https://api.bybit.com/v5/market/'))).toBe(true);
  });
});

describe('цена для экрана ордера', () => {
  const urls = () => (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]);
  it('тестовая сеть — с api-testnet, основная и без сети — с api.bybit.com', async () => {
    expect(await lastPrice('test', 'linear', 'BTCUSDT')).toBe(100);
    await lastPrice('main', 'spot', 'BTCUSDT');
    await lastPrice(undefined, 'linear', 'BTCUSDT');
    expect(urls()).toEqual([
      'https://api-testnet.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT',
      'https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT',
      'https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT',
    ]);
  });
});

describe('демо-ключ в расчёте ордера', () => {
  const urls = () => (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => c[0]);
  it('цены и инструмент — основной сети (у демо-торговли своих нет), кошелёк — демо', async () => {
    await planOrder({ ...CREDS, net: 'demo' }, ROW, FUT);
    expect(urls().every((u) => u.startsWith('https://api.bybit.com/v5/market/'))).toBe(true);
    expect(h.signed.mock.calls[0][0].net).toBe('demo');
    expect(await lastPrice('demo', 'linear', 'BTCUSDT')).toBe(100);
    expect(urls().at(-1)).toBe('https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT');
  });
});
