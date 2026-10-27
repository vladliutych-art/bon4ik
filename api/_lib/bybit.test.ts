// @vitest-environment node
// Адрес Bybit по сети ключа: подписанные запросы и сверка часов. Сеть не ходит наружу — fetch подменён.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseOf, netOf, signed } from './bybit';

const urls: string[] = [];
beforeEach(() => {
  urls.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url);
      if (url.endsWith('/v5/market/time')) return { json: async () => ({ time: Date.now() }) };
      return { status: 200, json: async () => ({ retCode: 0, retMsg: 'OK', result: { ok: true } }) };
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('сеть Bybit', () => {
  it('адрес по сети: тестовая — testnet, основная и без пометки — основная', () => {
    expect(baseOf('test')).toBe('https://api-testnet.bybit.com');
    expect(baseOf('main')).toBe('https://api.bybit.com');
    expect(baseOf(undefined)).toBe('https://api.bybit.com');
    expect(baseOf(null)).toBe('https://api.bybit.com');
  });

  it('ключ тестовой сети: и время, и сам запрос — на api-testnet.bybit.com', async () => {
    await signed({ key: 'k', secret: 's', net: 'test' }, 'GET', '/v5/account/wallet-balance', { accountType: 'UNIFIED' });
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((u) => u.startsWith('https://api-testnet.bybit.com/'))).toBe(true);
    expect(urls.at(-1)).toBe('https://api-testnet.bybit.com/v5/account/wallet-balance?accountType=UNIFIED');
  });

  it('ключ основной сети и старый ключ без сети — на api.bybit.com', async () => {
    await signed({ key: 'k', secret: 's', net: 'main' }, 'POST', '/v5/order/create', { symbol: 'BTCUSDT' });
    await signed({ key: 'k', secret: 's' }, 'GET', '/v5/position/list');
    expect(urls.every((u) => u.startsWith('https://api.bybit.com/'))).toBe(true);
    expect(urls.filter((u) => !u.endsWith('/v5/market/time'))).toEqual(['https://api.bybit.com/v5/order/create', 'https://api.bybit.com/v5/position/list']);
  });
});

describe('демо-торговля', () => {
  it('демо-ключ: и время, и запрос — на api-demo.bybit.com', async () => {
    await signed({ key: 'k', secret: 's', net: 'demo' }, 'GET', '/v5/position/list', { category: 'linear' });
    expect(urls.every((u) => u.startsWith('https://api-demo.bybit.com/'))).toBe(true);
    expect(urls.at(-1)).toBe('https://api-demo.bybit.com/v5/position/list?category=linear');
  });
  it('разбор сети: непонятное значение — основная', () => {
    expect(netOf('demo')).toBe('demo');
    expect(netOf('test')).toBe('test');
    expect(netOf('moon')).toBe('main');
    expect(netOf(undefined)).toBe('main');
  });
});
