// Серверная функция Vercel: экономический календарь (события США) из открытой ленты Forex Factory.

const URLS = ['https://nfs.faireconomy.media/ff_calendar_thisweek.json', 'https://nfs.faireconomy.media/ff_calendar_nextweek.json'];

export interface CalendarEvent {
  id: string;
  at: number; // мс
  title: string; // по-русски, если знаем перевод
  original: string;
  impact: 'high' | 'medium';
  forecast: string;
  previous: string;
}

// Русские названия главных событий. Остальные показываем как есть.
const RU: [RegExp, string][] = [
  [/^FOMC Statement|^Federal Funds Rate/i, 'Решение ФРС по ставке'],
  [/^FOMC Press Conference/i, 'Пресс-конференция ФРС'],
  [/^FOMC Meeting Minutes/i, 'Протокол заседания ФРС'],
  [/^Fed Chair .* Speaks/i, 'Выступление главы ФРС'],
  [/^Core CPI m\/m/i, 'Базовая инфляция (Core CPI), м/м'],
  [/^CPI m\/m/i, 'Инфляция (CPI), м/м'],
  [/^CPI y\/y/i, 'Инфляция (CPI), г/г'],
  [/^Core PPI m\/m/i, 'Базовые цены производителей (Core PPI), м/м'],
  [/^PPI m\/m/i, 'Цены производителей (PPI), м/м'],
  [/^Core PCE Price Index/i, 'Базовый индекс PCE (инфляция для ФРС)'],
  [/^Non-Farm Employment Change/i, 'Занятость вне с/х (NFP)'],
  [/^Unemployment Rate/i, 'Уровень безработицы'],
  [/^Unemployment Claims/i, 'Заявки на пособие по безработице'],
  [/^Average Hourly Earnings/i, 'Средняя почасовая зарплата'],
  [/^ADP Non-Farm Employment Change/i, 'Занятость ADP'],
  [/^JOLTS Job Openings/i, 'Вакансии JOLTS'],
  [/^Advance GDP q\/q|^Prelim GDP q\/q|^Final GDP q\/q/i, 'ВВП США, кв/кв'],
  [/^Core Retail Sales m\/m/i, 'Базовые розничные продажи, м/м'],
  [/^Retail Sales m\/m/i, 'Розничные продажи, м/м'],
  [/^ISM Manufacturing PMI/i, 'Деловая активность в промышленности (ISM)'],
  [/^ISM Services PMI/i, 'Деловая активность в услугах (ISM)'],
  [/^Flash Manufacturing PMI/i, 'Индекс PMI промышленности (предв.)'],
  [/^Flash Services PMI/i, 'Индекс PMI услуг (предв.)'],
  [/UoM Consumer Sentiment/i, 'Настроения потребителей (Мичиган)'],
  [/UoM Inflation Expectations/i, 'Инфляционные ожидания (Мичиган)'],
  [/^CB Consumer Confidence/i, 'Доверие потребителей (CB)'],
  [/^Durable Goods Orders/i, 'Заказы товаров длительного пользования'],
  [/^Treasury Currency Report/i, 'Валютный отчёт Минфина США'],
];

const ru = (t: string) => RU.find(([re]) => re.test(t))?.[1] ?? t;

export async function loadCalendar(): Promise<CalendarEvent[]> {
  const lists = await Promise.all(
    URLS.map(async (u) => {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (BON4IK calendar)' } });
        if (!r.ok) return [];
        return (await r.json()) as { title: string; country: string; date: string; impact: string; forecast: string; previous: string }[];
      } catch {
        return [];
      }
    }),
  );
  const events: CalendarEvent[] = lists
    .flat()
    .filter((e) => e.country === 'USD' && (e.impact === 'High' || e.impact === 'Medium'))
    .map((e) => ({
      id: `${e.date}|${e.title}`,
      at: Date.parse(e.date),
      title: ru(e.title),
      original: e.title,
      impact: e.impact === 'High' ? ('high' as const) : ('medium' as const),
      forecast: e.forecast || '',
      previous: e.previous || '',
    }))
    .filter((e) => Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at);
  return events;
}

export async function GET(): Promise<Response> {
  const events = await loadCalendar();
  return new Response(JSON.stringify({ events, at: Date.now() }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
  });
}
