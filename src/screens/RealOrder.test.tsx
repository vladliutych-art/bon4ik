// Ордер на реальном счёте: предпросмотр с сервера, подтверждение и защита от отправки устаревшего расчёта.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  api: vi.fn(),
  confirm: vi.fn(),
  last: '100' as string | null,
}));

vi.mock('../account/api', () => ({ api: (...a: unknown[]) => h.api(...a) }));
vi.mock('../bybit/hooks', () => ({
  marketCategory: { spot: 'spot', fut: 'linear', stocks: 'spot' },
  useTicker: () => (h.last ? { lastPrice: h.last } : null),
}));
vi.mock('../telegram', () => ({ confirmDialog: (m: string) => h.confirm(m), haptic: () => {}, hapticNotify: () => {} }));
vi.mock('../components/TopBar', () => ({ TopBar: (p: { title: string; right?: unknown }) => <header>{p.title}{p.right as never}</header> }));

import { RealOrder } from './RealOrder';

const PLAN = {
  ok: true,
  problems: [] as string[],
  qty: '0.5',
  qtyIsQuote: false,
  price: 100,
  notional: 50,
  margin: 16.67,
  lev: 3,
  fee: 0.03,
  risk: 1,
  riskPct: 0.5,
  equity: 200,
  base: 'BTC',
  limits: { lev: 10, pct: 20, dailyLoss: 5 },
  dayLeft: 10,
};

// Сервер: счёт для подсказок «% счёта», предпросмотр и отправка ордера.
function server(over: { preview?: () => unknown; order?: () => unknown; equity?: number | null } = {}) {
  h.api.mockImplementation((path: string, body?: { action: string }) => {
    if (path === 'real?view=account') return over.equity === null ? Promise.reject(new Error('нет')) : Promise.resolve({ account: { equity: over.equity ?? 200 } });
    if (body?.action === 'preview') return Promise.resolve(over.preview ? over.preview() : PLAN);
    if (body?.action === 'order') return Promise.resolve(over.order ? over.order() : { ok: true });
    if (path.startsWith('real?view=price')) return Promise.resolve({ net: 'test', price: 200 });
    return Promise.reject(new Error('неожиданный запрос'));
  });
}

const previews = () => h.api.mock.calls.filter((c) => c[1]?.action === 'preview');
const orders = () => h.api.mock.calls.filter((c) => c[1]?.action === 'order');
const sendBtn = () => screen.getByRole('button', { name: /Проверить и отправить|Отправляем/ }) as HTMLButtonElement;
const amount = () => screen.getByPlaceholderText('Например, 10') as HTMLInputElement;
const flush = () => act(async () => {});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(props: Partial<{ market: 'spot' | 'fut'; intent: 'buy' | 'sell'; net: 'main' | 'test' | 'demo' }> = {}) {
  const onDone = vi.fn();
  render(<RealOrder market={props.market ?? 'fut'} symbol="BTCUSDT" intent={props.intent ?? 'buy'} onBack={() => {}} onDone={onDone} onSwitch={() => {}} net={props.net} />);
  await flush();
  return { onDone };
}

async function typeAmount(v: string) {
  fireEvent.change(amount(), { target: { value: v } });
  await wait(600);
}

beforeEach(() => {
  vi.useFakeTimers();
  h.api.mockReset();
  h.confirm.mockReset();
  h.last = '100';
  server();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('предпросмотр', () => {
  it('без суммы сервер не спрашиваем и отправить нельзя', async () => {
    await open();
    await wait(600);
    expect(previews()).toHaveLength(0);
    expect(sendBtn().disabled).toBe(true);
  });

  it('ноль, минус и мусор — не сумма', async () => {
    await open();
    for (const v of ['0', '-5', 'abc', '  ']) await typeAmount(v);
    expect(previews()).toHaveLength(0);
  });

  it('запятая и пробелы в сумме понимаются', async () => {
    await open();
    await typeAmount('1 000,5');
    expect(previews()[0][1].usdt).toBe(1000.5);
  });

  it('частые правки — один запрос через полсекунды', async () => {
    await open();
    fireEvent.change(amount(), { target: { value: '1' } });
    await wait(200);
    fireEvent.change(amount(), { target: { value: '12' } });
    await wait(200);
    expect(previews()).toHaveLength(0);
    await wait(400);
    expect(previews()).toHaveLength(1);
    expect(previews()[0][1].usdt).toBe(12);
  });

  it('фьючерс: стоп 2% по умолчанию считается от цены', async () => {
    await open();
    await typeAmount('10');
    const req = previews()[0][1];
    expect(req.category).toBe('linear');
    expect(req.lev).toBe(3);
    expect(req.sl).toBeCloseTo(98);
    expect(req.tp).toBeUndefined();
    expect(req.price).toBeUndefined();
  });

  it('шорт: стоп выше цены, тейк ниже', async () => {
    await open({ intent: 'sell' });
    fireEvent.click(screen.getByRole('button', { name: '+4%' }));
    await typeAmount('10');
    const req = previews().at(-1)![1];
    expect(req.side).toBe('Sell');
    expect(req.sl).toBeCloseTo(102);
    expect(req.tp).toBeCloseTo(96);
  });

  it('спот по рынку: без плеча и без стопа', async () => {
    await open({ market: 'spot' });
    await typeAmount('10');
    const req = previews()[0][1];
    expect(req.lev).toBeUndefined();
    expect(req.sl).toBeUndefined();
    expect(screen.getByText(/стоп и тейк ставятся только к лимитному/)).toBeTruthy();
  });

  it('лимитный без цены: стоп не считаем, цену не отправляем', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Лимитный' }));
    await typeAmount('10');
    const req = previews().at(-1)![1];
    expect(req.type).toBe('Limit');
    expect(req.price).toBeUndefined();
    expect(req.sl).toBeUndefined();
  });

  it('нет цены с биржи: по рынку стоп не считается', async () => {
    h.last = null;
    await open();
    await typeAmount('10');
    expect(previews()[0][1].sl).toBeUndefined();
  });

  it('ошибка сервера показывается, отправить нельзя', async () => {
    server({ preview: () => Promise.reject(new Error('Bybit не отвечает')) });
    await open();
    await typeAmount('10');
    expect(screen.getByRole('alert').textContent).toBe('Bybit не отвечает');
    expect(sendBtn().disabled).toBe(true);
  });

  it('проблемы из расчёта видны, отправка закрыта', async () => {
    server({ preview: () => ({ ...PLAN, ok: false, problems: ['Плечо больше лимита'] }) });
    await open();
    await typeAmount('10');
    expect(screen.getByText('Плечо больше лимита')).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
  });

  it('изменил поле — старый расчёт сразу недействителен', async () => {
    await open();
    await typeAmount('10');
    expect(sendBtn().disabled).toBe(false);
    fireEvent.change(amount(), { target: { value: '20' } });
    expect(sendBtn().disabled).toBe(true);
    expect(screen.queryByLabelText('Расчёт')).toBeNull();
  });

  it('запоздавший ответ на старые параметры отбрасывается', async () => {
    let release: (v: unknown) => void = () => {};
    server({ preview: () => new Promise((r) => (release = r)) });
    await open();
    await typeAmount('10');
    fireEvent.change(amount(), { target: { value: '20' } });
    await act(async () => release(PLAN));
    expect(screen.queryByLabelText('Расчёт')).toBeNull();
    expect(sendBtn().disabled).toBe(true);
  });

  it('кнопки «% счёта» — от стоимости счёта, без счёта их нет', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: '10% счёта' }));
    expect(amount().value).toBe('20.00');
    cleanup();
    server({ equity: null });
    await open();
    expect(screen.queryByRole('button', { name: '10% счёта' })).toBeNull();
  });

  it('плечо не выше лимита из расчёта', async () => {
    server({ preview: () => ({ ...PLAN, limits: { ...PLAN.limits, lev: 3 } }) });
    await open();
    expect(screen.getByRole('button', { name: '10x' })).toBeTruthy();
    await typeAmount('10');
    expect(screen.queryByRole('button', { name: '5x' })).toBeNull();
    expect(screen.getByRole('button', { name: '3x' })).toBeTruthy();
  });
});

describe('отправка', () => {
  it('подтверждение показывает реальные деньги; отказ — ничего не уходит', async () => {
    h.confirm.mockResolvedValue(false);
    await open();
    await typeAmount('10');
    fireEvent.click(sendBtn());
    await flush();
    const text = h.confirm.mock.calls[0][0] as string;
    expect(text).toContain('Лонг 3x BTC');
    expect(text).toContain('РЕАЛЬНЫЕ деньги');
    expect(text).toContain('Стоп: 98');
    expect(orders()).toHaveLength(0);
  });

  it('согласие — ордер с тем же запросом и ключом от повтора', async () => {
    h.confirm.mockResolvedValue(true);
    const { onDone } = await open();
    await typeAmount('10');
    fireEvent.click(sendBtn());
    await flush();
    expect(orders()).toHaveLength(1);
    const body = orders()[0][1];
    expect(body.usdt).toBe(10);
    expect(body.linkId).toMatch(/^b4/);
    expect(screen.getByText(/Ордер отправлен на Bybit: Лонг 3x BTC/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('пока открыто подтверждение, поле изменили — ордер не уходит', async () => {
    let answer: (v: boolean) => void = () => {};
    h.confirm.mockImplementation(() => new Promise((r) => (answer = r)));
    await open();
    await typeAmount('10');
    fireEvent.click(sendBtn());
    fireEvent.change(amount(), { target: { value: '99' } });
    await act(async () => answer(true));
    expect(orders()).toHaveLength(0);
  });

  it('ошибка отправки видна; следующий ордер получает новый ключ от повтора', async () => {
    h.confirm.mockResolvedValue(true);
    let fail = true;
    server({ order: () => (fail ? Promise.reject(new Error('Недостаточно средств')) : { ok: true }) });
    await open();
    await typeAmount('10');
    fireEvent.click(sendBtn());
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('Недостаточно средств');
    // Повтор после ошибки — тот же ключ: Bybit не создаст второй ордер, если первый всё же прошёл.
    fail = false;
    fireEvent.click(sendBtn());
    await flush();
    expect(orders()[1][1].linkId).toBe(orders()[0][1].linkId);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё ордер' }));
    await typeAmount('11');
    fireEvent.click(sendBtn());
    await flush();
    expect(orders()[2][1].linkId).not.toBe(orders()[0][1].linkId);
  });
});

describe('тестовая сеть', () => {
  it('стоп считается от цены testnet с сервера, а не от основной сети', async () => {
    await open({ net: 'test' });
    await typeAmount('10');
    expect(previews().at(-1)![1].sl).toBeCloseTo(196); // 200 − 2%, а не 100 − 2%
    expect(h.api.mock.calls.some((c) => String(c[0]).startsWith('real?view=price&category=linear&symbol=BTCUSDT'))).toBe(true);
  });

  it('плашка и окно подтверждения говорят о тестовой сети', async () => {
    h.confirm.mockResolvedValue(false);
    await open({ net: 'test' });
    expect(screen.getByText('ТЕСТОВАЯ СЕТЬ BYBIT — деньги ненастоящие')).toBeTruthy();
    await typeAmount('10');
    fireEvent.click(sendBtn());
    await flush();
    expect(h.confirm.mock.calls[0][0]).toContain('тестовую сеть Bybit');
    expect(h.confirm.mock.calls[0][0]).not.toContain('РЕАЛЬНЫЕ деньги');
  });

  it('основная сеть — цену с сервера не спрашиваем, плашка «РЕАЛЬНЫЕ ДЕНЬГИ»', async () => {
    await open();
    await wait(6000);
    expect(h.api.mock.calls.some((c) => String(c[0]).startsWith('real?view=price'))).toBe(false);
    expect(screen.getByText('РЕАЛЬНЫЕ ДЕНЬГИ')).toBeTruthy();
  });
});

describe('демо-торговля', () => {
  it('цена — основной сети без запроса к серверу; плашка и подтверждение — про демо', async () => {
    h.confirm.mockResolvedValue(false);
    await open({ net: 'demo' });
    expect(screen.getByText('ДЕМО-ТОРГОВЛЯ BYBIT — деньги ненастоящие')).toBeTruthy();
    await typeAmount('10');
    expect(previews().at(-1)![1].sl).toBeCloseTo(98);
    expect(h.api.mock.calls.some((c) => String(c[0]).startsWith('real?view=price'))).toBe(false);
    fireEvent.click(sendBtn());
    await flush();
    expect(h.confirm.mock.calls[0][0]).toContain('в демо-торговлю Bybit');
    expect(h.confirm.mock.calls[0][0]).not.toContain('РЕАЛЬНЫЕ деньги');
  });
});
