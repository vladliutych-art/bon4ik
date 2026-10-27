// Закрытие реальной позиции из приложения: номер закрытия держится при повторе и меняется только после успеха.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  close: vi.fn(),
  alerts: [] as string[],
}));

const POSITION = { symbol: 'BTCUSDT', side: 'Buy', size: 0.5, entry: 100, mark: 101, pnl: 0.5, lev: 3, liq: 70, sl: 98, tp: null };
const INFO = {
  connected: true,
  last4: 'abcd',
  readOnly: false,
  canSpot: true,
  canFutures: true,
  expiresAt: null,
  since: '2026-10-01T00:00:00Z',
  limits: { lev: 10, pct: 20, dailyLoss: 5 },
  maxLimits: { lev: 10, pct: 20, dailyLoss: 5 },
  account: { equity: 1000, available: 900, coins: [], positions: [POSITION], orders: [] },
};

vi.mock('../account/api', () => ({
  api: (path: string, body?: { action: string }) => {
    if (path === 'real?view=account') return Promise.resolve(INFO);
    if (body?.action === 'close') return h.close(body);
    if (body?.action === 'journal') return Promise.resolve({ orders: [], closed: [] });
    return Promise.resolve({});
  },
}));
vi.mock('../account/AccountProvider', () => ({ useAccount: () => ({ offline: false }) }));
vi.mock('../telegram', () => ({ confirmDialog: () => Promise.resolve(true), hapticNotify: () => {}, openExternal: () => {}, haptic: () => {} }));
vi.mock('../components/TopBar', () => ({ TopBar: (p: { title: string }) => <header>{p.title}</header> }));
vi.mock('../components/ReadyCard', () => ({ ReadyCard: () => null, useReadiness: () => null }));

import { RealAccount } from './RealAccount';

const closeBtn = () => screen.getByRole('button', { name: /Закрыть по рынку|Закрываем/ }) as HTMLButtonElement;
const linkIds = () => h.close.mock.calls.map((c) => c[0].linkId as string);
async function clickClose() {
  await act(async () => {
    fireEvent.click(closeBtn());
  });
}

beforeEach(async () => {
  h.close.mockReset();
  h.alerts = [];
  vi.spyOn(window, 'alert').mockImplementation((m) => void h.alerts.push(String(m)));
  render(<RealAccount onBack={() => {}} />);
  await act(async () => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('номер закрытия позиции', () => {
  it('закрытие уходит с номером в формате, который примет сервер', async () => {
    h.close.mockResolvedValue({ ok: true });
    await clickClose();
    expect(h.close).toHaveBeenCalledWith({ action: 'close', symbol: 'BTCUSDT', linkId: expect.stringMatching(/^[A-Za-z0-9_-]{8,36}$/) });
  });

  it('обрыв связи — повтор уходит с тем же номером', async () => {
    h.close.mockRejectedValueOnce(new Error('Bybit сейчас недоступен. Попробуйте позже')).mockResolvedValueOnce({ ok: true });
    await clickClose();
    expect(h.alerts).toEqual(['Bybit сейчас недоступен. Попробуйте позже']);
    await clickClose();
    expect(linkIds()[1]).toBe(linkIds()[0]);
  });

  it('после успешного закрытия следующее идёт с новым номером', async () => {
    h.close.mockResolvedValue({ ok: true });
    await clickClose();
    await clickClose();
    expect(linkIds()[1]).not.toBe(linkIds()[0]);
  });

  it('биржа узнала повтор — человек видит «Закрытие уже отправлено»', async () => {
    h.close.mockResolvedValue({ ok: true, already: true, message: 'Закрытие уже отправлено' });
    await clickClose();
    expect(h.alerts).toEqual(['Закрытие уже отправлено']);
  });

  it('пока запрос идёт, кнопка неактивна', async () => {
    let finish: (v: unknown) => void = () => {};
    h.close.mockImplementation(() => new Promise((r) => (finish = r)));
    await clickClose();
    expect(closeBtn().disabled).toBe(true);
    expect(closeBtn().textContent).toBe('Закрываем…');
    await act(async () => finish({ ok: true }));
    expect(closeBtn().disabled).toBe(false);
  });
});
