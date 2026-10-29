// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('./_lib/http.js', () => ({ auth: () => ({ id: 1 }), fail: (s: number, e: string) => new Response(JSON.stringify({ error: e }), { status: s }) }));
vi.mock('./_lib/db.js', () => ({
  db: async () => [
    { id: 'm1-l3', path: 'уроки/m1 l3.mp4', title: 'Свеча', seconds: 75 },
    { id: 'm3-l2-q3', path: 'https://cdn.example.com/q.mp4', title: '', seconds: null },
  ],
}));

import { GET, videoUrl } from './videos';

describe('видео курса на сервере', () => {
  it('файл хранилища → публичный адрес Supabase; готовый https-адрес — как есть', () => {
    expect(videoUrl('m1-l3.mp4', 'https://p.supabase.co')).toBe('https://p.supabase.co/storage/v1/object/public/videos/m1-l3.mp4');
    expect(videoUrl('уроки/a b.mp4', 'https://p.supabase.co')).toBe('https://p.supabase.co/storage/v1/object/public/videos/%D1%83%D1%80%D0%BE%D0%BA%D0%B8/a%20b.mp4');
    expect(videoUrl('https://cdn.example.com/q.mp4')).toBe('https://cdn.example.com/q.mp4');
  });

  it('отдаёт словарь id → видео', async () => {
    process.env.SUPABASE_URL = 'https://p.supabase.co';
    const j = await (await GET(new Request('https://x/api/videos'))).json();
    expect(Object.keys(j.videos)).toEqual(['m1-l3', 'm3-l2-q3']);
    expect(j.videos['m3-l2-q3'].url).toBe('https://cdn.example.com/q.mp4');
    expect(j.videos['m1-l3'].seconds).toBe(75);
  });
});
