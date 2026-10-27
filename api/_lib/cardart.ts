// Картинка-карточка результата 1080×1920 (формат историй Telegram) в стиле BON4IK.
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { createElement as h, type ReactNode } from 'react';

export type CardData =
  | { k: 'tourney'; n: string; r: number; place: number; total: number }
  | { k: 'grade'; n: string; sym: string; side: string; g: string }
  | { k: 'badge'; n: string; icon: string; title: string }
  | { k: 'ready'; n: string }
  | { k: 'week'; n: string; trades: number; win: number; a: number; b: number; c: number; d: number };

const APP = () => process.env.APP_URL || 'https://bon4ik.vercel.app';
const BG = '#0D0F12';
const ACCENT = '#C8F04B';
const MUTED = '#8A93A3';

// Шрифт с кириллицей: берём Inter с Google Fonts один раз на запуск функции.
const fonts = new Map<number, Promise<ArrayBuffer>>();
function font(weight: number) {
  if (!fonts.has(weight)) {
    fonts.set(
      weight,
      (async () => {
        // Старый User-Agent — Google отдаёт TTF вместо WOFF2 (WOFF2 генератор не читает).
        const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Inter:wght@${weight}&subset=cyrillic`, { headers: { 'User-Agent': 'Mozilla/4.0' } })).text();
        const url = /src: url\(([^)]+)\)/.exec(css)?.[1];
        if (!url) throw new Error('font');
        return (await fetch(url)).arrayBuffer();
      })(),
    );
  }
  return fonts.get(weight)!;
}

let mascot: Promise<string> | null = null;
// Не загрузился — рисуем без Бончика, а в следующий раз попробуем снова.
const bonchik = () =>
  (mascot ??= fetch(`${APP()}/bonchik-card.png`)
    .then((r) => {
      if (!r.ok) throw new Error('mascot');
      return r.arrayBuffer();
    })
    .then((b) => `data:image/png;base64,${Buffer.from(b).toString('base64')}`));

const div = (style: Record<string, unknown>, ...children: ReactNode[]) => h('div', { style: { display: 'flex', ...style } }, ...children);
const fmtR = (r: number) => `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(1).replace('.', ',')}R`;

function content(d: CardData): { kicker: string; big: string; bigColor?: string; lines: string[] } {
  switch (d.k) {
    case 'tourney':
      return { kicker: 'Турнир недели', big: fmtR(d.r), bigColor: d.r >= 0 ? ACCENT : '#FF6B6B', lines: [`${d.place} место из ${d.total}`, '10 графиков истории Bybit: что было дальше?'] };
    case 'grade':
      return { kicker: 'Разбор сделки', big: d.g, lines: [`${d.sym} · ${d.side === 'short' ? 'шорт' : d.side === 'long' ? 'лонг' : 'спот'}`, 'Сделка по плану: стоп, риск, цель'] };
    case 'badge':
      return { kicker: 'Новое достижение', big: d.icon, lines: [d.title] };
    case 'ready':
      return { kicker: 'Демо пройдено', big: '🚀', lines: ['Готов к реальному счёту', '30 сделок, стопы, оценка B+, экзамен «Риск»'] };
    case 'week':
      return {
        kicker: 'Моя неделя',
        big: `${d.win}%`,
        lines: [`удачных из ${d.trades} сделок`, `Оценки: A ${d.a} · B ${d.b} · C ${d.c} · D ${d.d}`],
      };
  }
}

// Эмодзи рисуем картинками Twemoji: в шрифте Inter их нет.
const emojiCache = new Map<string, Promise<string>>();
function emoji(segment: string) {
  const code = [...segment].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== 'fe0f').join('-');
  if (!emojiCache.has(code)) {
    emojiCache.set(
      code,
      fetch(`https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${code}.svg`)
        .then((r) => (r.ok ? r.text() : ''))
        .then((svg) => (svg ? `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` : '')),
    );
  }
  return emojiCache.get(code)!;
}

export async function renderCard(d: CardData): Promise<Buffer> {
  const [regular, bold, img] = await Promise.all([
    font(400),
    font(700),
    bonchik().catch(() => {
      mascot = null;
      return '';
    }),
  ]);
  const c = content(d);
  const tree = div(
    { width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: BG, color: '#fff', padding: '120px 80px', fontFamily: 'Inter' },
    div({ alignItems: 'center', gap: 20 }, div({ width: 64, height: 64, borderRadius: 32, background: ACCENT, color: BG, fontSize: 30, fontWeight: 700, alignItems: 'center', justifyContent: 'center' }, 'B4'), div({ fontSize: 48, fontWeight: 700, letterSpacing: 2 }, 'BON4IK')),
    div(
      { flexDirection: 'column', alignItems: 'center', gap: 28 },
      img ? h('img', { src: img, width: 380, height: 380 }) : null,
      div({ fontSize: 44, color: MUTED }, c.kicker),
      div({ fontSize: c.big.length > 3 ? 190 : 240, fontWeight: 700, color: c.bigColor ?? ACCENT, lineHeight: 1 }, c.big),
      ...c.lines.map((l, i) => div({ fontSize: i === 0 ? 58 : 40, fontWeight: i === 0 ? 700 : 400, color: i === 0 ? '#fff' : MUTED, textAlign: 'center' }, l)),
      div({ fontSize: 40, color: MUTED, marginTop: 20 }, d.n),
    ),
    div(
      { flexDirection: 'column', alignItems: 'center', gap: 14 },
      div({ fontSize: 50, fontWeight: 700 }, 'Попробуй сам — бесплатно'),
      div({ fontSize: 36, color: MUTED }, 'Учись трейдингу на реальном рынке без риска'),
    ),
  );
  const svg = await satori(tree, {
    width: 1080,
    height: 1920,
    fonts: [
      { name: 'Inter', data: regular, weight: 400, style: 'normal' },
      { name: 'Inter', data: bold, weight: 700, style: 'normal' },
    ],
    loadAdditionalAsset: async (code, segment) => (code === 'emoji' ? emoji(segment) : []),
  });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } }).render().asPng();
}
