// Серверная функция Vercel: собирает новости из RSS русскоязычных крипто-СМИ.
// Браузер не может читать эти ленты напрямую (CORS), поэтому собираем здесь и кэшируем на CDN.

const FEEDS = [
  { source: 'ForkLog', url: 'https://forklog.com/feed' },
  { source: 'Bits.media', url: 'https://bits.media/rss2/' },
  { source: 'BeInCrypto', url: 'https://ru.beincrypto.com/feed/' },
  { source: 'Incrypted', url: 'https://incrypted.com/feed/' },
];

export interface NewsItem {
  id: string;
  source: string;
  title: string;
  summary: string; // начало описания из RSS, не больше ~220 символов
  link: string;
  at: number; // мс
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…' };

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(item: string, name: string) {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
}

function cut(s: string, n: number) {
  if (s.length <= n) return s;
  const part = s.slice(0, n);
  return part.slice(0, Math.max(part.lastIndexOf(' '), n - 20)).replace(/[,.;:\s]+$/, '') + '…';
}

async function readFeed(feed: (typeof FEEDS)[number]): Promise<NewsItem[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(feed.url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (BON4IK news reader)' } });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
    return items.slice(0, 30).flatMap((it) => {
      const title = tag(it, 'title');
      const link = tag(it, 'link');
      const at = Date.parse(tag(it, 'pubDate'));
      if (!title || !link || !Number.isFinite(at)) return [];
      // Описание из RSS — короткий анонс, который издания сами раздают для лент.
      let summary = cut(tag(it, 'description'), 220);
      if (summary.startsWith(title)) summary = summary.slice(title.length).trim();
      return [{ id: link, source: feed.source, title, summary, link, at }];
    });
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function GET(): Promise<Response> {
  const lists = await Promise.all(FEEDS.map(readFeed));
  const seen = new Set<string>();
  const items = lists
    .flat()
    .sort((a, b) => b.at - a.at)
    .filter((n) => {
      const key = norm(n.title).slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 80);
  const sources = FEEDS.map((f, i) => ({ source: f.source, ok: lists[i].length > 0 }));
  return new Response(JSON.stringify({ items, sources, at: Date.now() }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
    },
  });
}
