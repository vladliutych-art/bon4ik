import { describe, expect, it } from 'vitest';
import { futOpen, spotBuy, spotSell } from './engine';
import { LIMITS, newAccount, type Instr } from './model';

const BTC: Instr = { market: 'spot', symbol: 'BTCUSDT', base: 'BTC', dp: 1 };

describe('спот: результат продажи', () => {
  it('учитывает комиссии покупки и продажи — совпадает с изменением счёта', () => {
    const bought = spotBuy(newAccount(10_000), BTC, 'market', 80_000, 1_000).acc;
    const { acc } = spotSell(bought, BTC, 'market', 80_000, bought.holdings[0].qty);
    const sell = acc.history.find((h) => h.kind === 'sell')!;
    expect(sell.pnl).toBeCloseTo(-2, 6);
    expect(acc.balance - 10_000).toBeCloseTo(sell.pnl!, 6);
  });

  it('частичная продажа берёт комиссию покупки только за проданные монеты', () => {
    const bought = spotBuy(newAccount(10_000), BTC, 'market', 80_000, 1_000).acc;
    const { acc } = spotSell(bought, BTC, 'market', 88_000, bought.holdings[0].qty / 2);
    // 500 → 550: +50, комиссия продажи 0,55, покупки 0,5
    expect(acc.history.find((h) => h.kind === 'sell')!.pnl).toBeCloseTo(48.95, 6);
  });
});

describe('фьючерсы: лимит позиций', () => {
  const BTC_FUT: Instr = { market: 'fut', symbol: 'BTCUSDT', base: 'BTC', dp: 1 };

  it('лимитки на фьючерсы считаются вместе с открытыми позициями', () => {
    let acc = newAccount(100_000);
    for (let i = 0; i < LIMITS.positions - 1; i++) acc = futOpen(acc, BTC_FUT, { side: 'long', type: 'market', price: 80_000, margin: 10, lev: 2 }).acc;
    acc = futOpen(acc, BTC_FUT, { side: 'long', type: 'limit', price: 70_000, margin: 10, lev: 2 }).acc;
    expect(() => futOpen(acc, BTC_FUT, { side: 'short', type: 'limit', price: 90_000, margin: 10, lev: 2 })).toThrow(/Не больше/);
  });
});
