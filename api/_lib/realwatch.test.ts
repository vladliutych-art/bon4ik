// @vitest-environment node
// Фоновые задачи с ключом пользователя ходят в сеть своего ключа: уведомления о сделках и итоги недели.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ signed: vi.fn(), rows: [] as Record<string, unknown>[] }));
vi.mock('./bybit.js', async (orig) => ({ ...(await orig<typeof import('./bybit.js')>()), signed: h.signed, decrypt: () => 'plain' }));
vi.mock('./db.js', () => ({
  db: async (path: string) => {
    if (path.startsWith('api_keys?select=')) return h.rows;
    if (path.startsWith('users?select=')) return [1, 2, 3].map((tg_id) => ({ tg_id, week_stats: null, weekly_sent_week: null }));
    return [{ tg_id: 1 }];
  },
}));
vi.mock('./send.js', () => ({ sendTo: async () => true }));

import { runRealWatch } from './realwatch';
import { sendWeekly } from './weekly';

const nets = () => h.signed.mock.calls.map((c) => [c[0].net, c[2]]);

beforeEach(() => {
  h.signed.mockReset();
  h.signed.mockResolvedValue({ list: [] });
  h.rows = [
    { tg_id: 1, key_enc: 'a', secret_enc: 'b', exec_seen_at: 1, exec_seen_spot: 1, net: 'test' },
    { tg_id: 2, key_enc: 'a', secret_enc: 'b', exec_seen_at: 1, exec_seen_spot: 1 }, // старая запись без сети
    { tg_id: 3, key_enc: 'a', secret_enc: 'b', exec_seen_at: 1, exec_seen_spot: 1, net: 'demo' },
  ];
});

describe('сеть ключа в фоновых задачах', () => {
  it('уведомления о сделках: каждый ключ — в свою сеть', async () => {
    await runRealWatch();
    const calls = nets();
    expect(calls.filter(([, p]) => p === '/v5/execution/list').map(([n]) => n)).toEqual(['test', 'test', 'main', 'main', 'demo', 'demo']);
  });

  it('итоги недели: закрытые позиции — из сети своего ключа', async () => {
    await sendWeekly();
    expect(nets()).toEqual([
      ['test', '/v5/position/closed-pnl'],
      ['main', '/v5/position/closed-pnl'],
      ['demo', '/v5/position/closed-pnl'],
    ]);
  });
});
