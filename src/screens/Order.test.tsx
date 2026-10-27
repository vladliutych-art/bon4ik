// Экран демо-ордера: поля, кнопки «%», отправка в движок, ошибки и переключение на реальный счёт.
import { act as rtlAct, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoError } from '../demo/engine';
import { newAccount, type Account } from '../demo/model';

const h = vi.hoisted(() => ({
  acc: null as Account | null,
  act: vi.fn(),
  tracked: [] as { k: string }[],
  learn: { futuresOpen: true, academyOn: false },
  real: null as null | { connected: boolean; readOnly?: boolean },
  canCall: false,
}));

vi.mock('../account/api', () => ({
  get canCallServer() {
    return h.canCall;
  },
  api: () => (h.real ? Promise.resolve(h.real) : Promise.reject(new Error('нет'))),
}));
vi.mock('../bybit/hooks', () => ({
  marketCategory: { spot: 'spot', fut: 'linear', stocks: 'spot' },
  useInstrument: () => ({ baseCoin: 'BTC', priceFilter: { tickSize: '0.1' }, leverageFilter: { maxLeverage: '50' } }),
  useTicker: () => ({ lastPrice: '100' }),
}));
vi.mock('../demo/DemoProvider', () => ({ useDemo: () => ({ acc: h.acc, act: h.act, prices: {} }) }));
vi.mock('../learn/LearnProvider', () => ({ useLearn: () => h.learn }));
vi.mock('../learn/track', () => ({ track: (e: { k: string }) => h.tracked.push(e) }));
vi.mock('../telegram', () => ({ haptic: () => {} }));
vi.mock('../components/TopBar', () => ({ TopBar: (p: { title: string; right?: unknown }) => <header>{p.title}{p.right as never}</header> }));
vi.mock('../components/FuturesLock', () => ({ FuturesLock: () => <div>Фьючерсы закрыты</div> }));
vi.mock('./RealOrder', () => ({ RealOrder: () => <div>Реальный ордер</div> }));

import { Order } from './Order';

function open(market: 'spot' | 'fut' = 'spot', intent: 'buy' | 'sell' = 'buy') {
  const onDone = vi.fn();
  render(<Order market={market} symbol="BTCUSDT" intent={intent} onBack={() => {}} onDone={onDone} onExtern={() => {}} onOpenLearn={() => {}} />);
  return { onDone };
}
const input = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: RegExp, v: string) => fireEvent.change(input(label), { target: { value: v } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: /· демо$/ }));
const alertText = () => screen.queryByRole('alert')?.textContent ?? null;

beforeEach(() => {
  h.acc = newAccount(1000);
  h.act.mockReset();
  h.tracked = [];
  h.learn = { futuresOpen: true, academyOn: false };
  h.real = null;
  h.canCall = false;
});
afterEach(cleanup);

describe('спот', () => {
  it('пустая сумма — понятная ошибка, в движок ничего не уходит', () => {
    open();
    submit();
    expect(alertText()).toBe('Укажите сумму');
    expect(h.act).not.toHaveBeenCalled();
  });

  it('покупка: в движок, в журнал событий и закрыть экран', () => {
    const { onDone } = open();
    type(/Сумма покупки/, '50');
    expect(screen.getByText('Получите')).toBeTruthy();
    submit();
    expect(h.act).toHaveBeenCalledTimes(1);
    const trade = h.tracked.find((e) => e.k === 'trade') as unknown as { d: { usd: number; side: string; sl: boolean } };
    expect(trade.d).toMatchObject({ usd: 50, side: 'buy', sl: false });
    expect(onDone).toHaveBeenCalled();
  });

  it('отказ движка показывается текстом, экран не закрывается', () => {
    h.act.mockImplementation(() => {
      throw new DemoError('Недостаточно USDT на демо-счёте');
    });
    const { onDone } = open();
    type(/Сумма покупки/, '5000');
    submit();
    expect(alertText()).toBe('Недостаточно USDT на демо-счёте');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('чужая ошибка движка не глотается', () => {
    h.act.mockImplementation(() => {
      throw new Error('баг');
    });
    // Ошибка из обработчика нажатия уходит в глобальный обработчик (у нас — сбор ошибок), а не в текст под кнопкой.
    const seen: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      seen.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { onDone } = open();
    type(/Сумма покупки/, '50');
    submit();
    window.removeEventListener('error', onError);
    expect((seen[0] as Error).message).toBe('баг');
    expect(alertText()).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('кнопка «100%» заполняет сумму за вычетом комиссии', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    expect(input(/Сумма покупки/).value).toBe('999');
  });

  it('смена стороны очищает сумму и ошибку; продажа — в монетах', () => {
    open();
    type(/Сумма покупки/, '50');
    submit();
    h.act.mockReset();
    fireEvent.click(screen.getByRole('button', { name: 'Продать' }));
    expect(input(/Количество к продаже, BTC/).value).toBe('');
    expect(alertText()).toBeNull();
  });

  it('лимитка: цена подставляется текущая', () => {
    open();
    fireEvent.click(screen.getByRole('tab', { name: 'Лимитный' }));
    expect(input(/Цена, USDT/).value).toBe('100.0');
  });
});

describe('фьючерсы', () => {
  it('закрыты до экзамена — экран блокировки', () => {
    h.learn = { futuresOpen: false, academyOn: false };
    open('fut');
    expect(screen.getByText('Фьючерсы закрыты')).toBeTruthy();
  });

  it('плечи не выше максимума монеты', () => {
    open('fut');
    expect(screen.queryByRole('button', { name: '100x' })).toBeNull();
    expect(screen.getByRole('button', { name: '50x' })).toBeTruthy();
  });

  it('без стопа — предупреждение; неверный стоп — ошибка', () => {
    open('fut');
    type(/Маржа/, '10');
    expect(screen.getByText(/Без стоп-лосса убыток ограничен/)).toBeTruthy();
    type(/Стоп-лосс/, 'abc');
    submit();
    expect(alertText()).toBe('Проверьте стоп-лосс');
  });

  it('академия: без стопа и плана не открыть', () => {
    h.learn = { futuresOpen: true, academyOn: true };
    open('fut');
    type(/Маржа/, '10');
    submit();
    expect(alertText()).toMatch(/поставьте стоп-лосс/);
    type(/Стоп-лосс/, '98');
    submit();
    expect(alertText()).toMatch(/Запишите план/);
    fireEvent.change(screen.getByRole('textbox', { name: /План сделки/ }), { target: { value: 'Пробой уровня, стоп под ним' } });
    submit();
    expect(h.act).toHaveBeenCalledTimes(1);
    expect(h.tracked.some((e) => e.k === 'note')).toBe(true);
  });
});

describe('реальный счёт', () => {
  it('ключ подключён — есть переключатель «ДЕМО ⇄ РЕАЛ»', async () => {
    h.canCall = true;
    h.real = { connected: true };
    open('fut');
    await rtlAct(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Переключить на реальный счёт' }));
    expect(screen.getByText('Реальный ордер')).toBeTruthy();
  });

  it('ключ только на чтение или акции — переключателя нет', async () => {
    h.canCall = true;
    h.real = { connected: true, readOnly: true };
    open('fut');
    await rtlAct(async () => {});
    expect(screen.queryByRole('button', { name: 'Переключить на реальный счёт' })).toBeNull();
  });
});
