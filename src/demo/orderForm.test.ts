// Расчёты формы демо-ордера: ввод, суммы по «%», риск, предупреждения, сводка и проверка перед отправкой.
import { describe, expect, it } from 'vitest';
import { orderHint, orderMetrics, orderProblem, orderSummary, orderWarnings, parseNum, parseOptNum, percentAmount } from './orderForm';

const FUT = { fut: true, side: 'buy' as const, type: 'market' as const };
const SPOT_BUY = { fut: false, side: 'buy' as const, type: 'market' as const };
const SPOT_SELL = { fut: false, side: 'sell' as const, type: 'market' as const };

describe('ввод чисел', () => {
  it('пробелы и запятая', () => {
    expect(parseNum('1 000,5')).toBe(1000.5);
    expect(parseNum('  12 ')).toBe(12);
  });
  it('мусор и пустое — NaN', () => {
    expect(parseNum('abc')).toBeNaN();
    expect(parseNum('')).toBeNaN();
  });
  it('необязательное поле: пустое — нет значения, мусор — NaN (потом «Проверьте…»)', () => {
    expect(parseOptNum('   ')).toBeUndefined();
    expect(parseOptNum('x')).toBeNaN();
    expect(parseOptNum('95')).toBe(95);
  });
});

describe('кнопки «%»', () => {
  it('продажа на споте — доля монет без комиссии, 8 значащих цифр', () => {
    expect(percentAmount({ ...SPOT_SELL, available: 0.123456789, pct: 100, lev: 10 })).toBe('0.12345679');
  });
  it('покупка на споте — за вычетом комиссии 0.1%, вниз до центов', () => {
    expect(percentAmount({ ...SPOT_BUY, available: 1000, pct: 100, lev: 10 })).toBe('999');
  });
  it('фьючерс — комиссия со всего объёма с плечом; лимитка дешевле рыночного', () => {
    const market = Number(percentAmount({ ...FUT, available: 1000, pct: 100, lev: 10 }));
    const limit = Number(percentAmount({ ...FUT, type: 'limit', available: 1000, pct: 100, lev: 10 }));
    expect(market).toBe(994.53);
    expect(limit).toBeGreaterThan(market);
  });
  it('ничего нет — пустое поле, а не «0»', () => {
    expect(percentAmount({ ...SPOT_SELL, available: 0, pct: 50, lev: 1 })).toBe('');
  });
});

describe('метрики сделки', () => {
  it('фьючерс: доля счёта, риск до стопа и прибыль/риск', () => {
    const m = orderMetrics({ ...FUT, amount: 100, price: 100, lev: 10, sl: 98, tp: 104, eq: 10000 });
    expect(m.positionUsd).toBe(1000);
    expect(m.pctOfEq).toBe(10);
    expect(m.riskPct).toBeCloseTo(0.2);
    expect(m.rr).toBeCloseTo(2);
  });
  it('без стопа нет ни риска, ни соотношения', () => {
    const m = orderMetrics({ ...FUT, amount: 100, price: 100, lev: 10, tp: 104, eq: 10000 });
    expect(m.riskPct).toBeUndefined();
    expect(m.rr).toBeUndefined();
  });
  it('стоп равен цене — соотношение не считаем (деление на ноль)', () => {
    expect(orderMetrics({ ...FUT, amount: 100, price: 100, lev: 10, sl: 100, tp: 104, eq: 10000 }).rr).toBeUndefined();
  });
  it('спот: продажа считается по цене, риска нет; пустой счёт — доля 0', () => {
    const m = orderMetrics({ ...SPOT_SELL, amount: 2, price: 50, lev: 1, eq: 0 });
    expect(m.positionUsd).toBe(100);
    expect(m.pctOfEq).toBe(0);
    expect(m.riskPct).toBeUndefined();
  });
});

describe('предупреждения', () => {
  const base = { ...FUT, amount: 100, price: 100, lev: 10, lossStreak: 0, positionUsd: 1000, pctOfEq: 10, riskPct: undefined, rr: undefined };
  it('без суммы или цены — молчим', () => {
    expect(orderWarnings({ ...base, amount: 0 })).toEqual([]);
    expect(orderWarnings({ ...base, price: NaN })).toEqual([]);
  });
  it('фьючерс без стопа', () => {
    expect(orderWarnings(base)[0]).toMatch(/Без стоп-лосса/);
  });
  it('границы: риск 2% и R 1.5 ещё без предупреждения, плечо 20x — уже да', () => {
    const w = orderWarnings({ ...base, sl: 98, riskPct: 2, rr: 1.5, lev: 19 });
    expect(w).toEqual([]);
    const w2 = orderWarnings({ ...base, sl: 98, riskPct: 2.01, rr: 1.49, lev: 20 });
    expect(w2).toHaveLength(3);
  });
  it('спот: больше 25% счёта в одну монету; три убытка подряд', () => {
    const w = orderWarnings({ ...SPOT_BUY, amount: 100, price: 1, lev: 1, lossStreak: 3, positionUsd: 100, pctOfEq: 26, riskPct: undefined, rr: undefined });
    expect(w.some((x) => x.includes('26% счёта'))).toBe(true);
    expect(w.some((x) => x.includes('Три убытка'))).toBe(true);
  });
});

describe('сводка', () => {
  const extra = { shown: 'BTC', dp: 1 };
  it('без цены или суммы — пусто', () => {
    expect(orderSummary({ ...FUT, ...extra, amount: 100, price: 0, lev: 10 })).toEqual([]);
  });
  it('фьючерс: размер, комиссия, ликвидация, риск и прибыль', () => {
    const rows = orderSummary({ ...FUT, ...extra, amount: 100, price: 100, lev: 10, sl: 98, tp: 104 });
    expect(rows.map((r) => r[0])).toEqual(['Размер позиции', 'Комиссия', 'Цена ликвидации', 'Риск до стоп-лосса', 'Прибыль до тейк-профита']);
    expect(rows[2][2]).toBe('warn');
  });
  it('продажа на споте с позицией — результат сделки с комиссиями покупки и продажи', () => {
    const rows = orderSummary({ ...SPOT_SELL, ...extra, amount: 1, price: 110, lev: 1, holding: { avg: 100 } as never });
    const res = rows.find((r) => r[0] === 'Результат сделки')!;
    expect(res[2]).toBe('up');
    expect(res[1]).toMatch(/^\+9[.,]79 USDT$/);
  });
  it('продажа без позиции — без строки результата', () => {
    expect(orderSummary({ ...SPOT_SELL, ...extra, amount: 1, price: 110, lev: 1 }).map((r) => r[0])).toEqual(['Получите', 'Комиссия 0.1%']);
  });
});

describe('подсказка', () => {
  it('по виду сделки', () => {
    expect(orderHint({ ...FUT, lev: 10 })).toMatch(/~10\.0%/);
    expect(orderHint({ ...FUT, lev: 5 })).toMatch(/~20%/);
    expect(orderHint({ ...SPOT_SELL, lev: 1 })).toMatch(/фиксируете убыток/);
    expect(orderHint({ ...SPOT_BUY, type: 'limit', lev: 1 })).toMatch(/Лимитный ордер ждёт/);
    expect(orderHint({ ...SPOT_BUY, lev: 1 })).toMatch(/Ликвидации нет/);
  });
});

describe('проверка перед отправкой', () => {
  const ok = { ...FUT, ready: true, price: 100, amount: 10, planRequired: false, plan: '' };
  it('порядок проверок — первая проблема', () => {
    expect(orderProblem({ ...ok, ready: false, price: 0 })).toBe('Демо-счёт ещё загружается');
    expect(orderProblem({ ...ok, price: 0 })).toBe('Нет текущей цены — проверьте связь');
    expect(orderProblem({ ...ok, type: 'limit', price: NaN })).toBe('Укажите цену');
    expect(orderProblem({ ...ok, amount: NaN })).toBe('Укажите маржу');
    expect(orderProblem({ ...ok, ...SPOT_BUY, amount: 0 })).toBe('Укажите сумму');
    expect(orderProblem({ ...ok, ...SPOT_SELL, amount: -1 })).toBe('Укажите количество');
    expect(orderProblem({ ...ok, tp: NaN })).toBe('Проверьте тейк-профит');
    expect(orderProblem({ ...ok, sl: 0 })).toBe('Проверьте стоп-лосс');
    expect(orderProblem(ok)).toBeNull();
  });
  it('академия: нужен стоп и план от 10 символов (пробелы не считаются)', () => {
    const acad = { ...ok, planRequired: true };
    expect(orderProblem(acad)).toMatch(/поставьте стоп-лосс/);
    expect(orderProblem({ ...acad, sl: 95, plan: '  вход от уровня  ' })).toBeNull();
    expect(orderProblem({ ...acad, sl: 95, plan: '  мало   ' })).toMatch(/Запишите план/);
  });
});
