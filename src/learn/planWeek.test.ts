import { describe, expect, it } from 'vitest';
import { planWeek, REAL_PLAN } from './readiness';

describe('неделя плана реального счёта', () => {
  it('часы сервера спешат — всё равно первая неделя, а не падение экрана', () => {
    expect(planWeek(new Date(Date.now() + 60_000).toISOString())).toBe(1);
  });
  it('непонятная дата и без даты — первая неделя', () => {
    expect(planWeek('abc')).toBe(1);
    expect(planWeek(undefined)).toBe(1);
  });
  it('через 8 дней — вторая, через полгода — четвёртая, и шаг плана всегда есть', () => {
    expect(planWeek(new Date(Date.now() - 8 * 86400e3).toISOString())).toBe(2);
    expect(planWeek(new Date(Date.now() - 180 * 86400e3).toISOString())).toBe(4);
    for (const w of [1, 2, 3, 4]) expect(REAL_PLAN[w - 1]).toBeTruthy();
  });
});
