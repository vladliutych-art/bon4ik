import type { DiagramName } from '../learn/types';

// Схемы к урокам: простая векторная графика в цветах приложения.
const UP = '#2DBE8C';
const DOWN = '#F0566B';
const MUTED = '#9AA3B2';
const TEXT = '#ECEEF2';
const ACCENT = '#C8F04B';
const WARN = '#FFB547';
const SKY = '#5BD1FF';

const T = ({ x, y, children, c = MUTED, a = 'start', s = 11, w = 500 }: { x: number; y: number; children: string; c?: string; a?: 'start' | 'middle' | 'end'; s?: number; w?: number }) => (
  <text x={x} y={y} fill={c} fontSize={s} fontWeight={w} textAnchor={a} fontFamily="Inter, sans-serif">
    {children}
  </text>
);

function Candle() {
  return (
    <>
      <line x1="90" y1="20" x2="90" y2="170" stroke={UP} strokeWidth="2" />
      <rect x="70" y="55" width="40" height="80" rx="3" fill={UP} />
      <T x={120} y={24}>High — максимум</T>
      <T x={120} y={60}>Close — закрытие</T>
      <T x={120} y={134}>Open — открытие</T>
      <T x={120} y={170}>Low — минимум</T>
      <T x={90} y={192} a="middle" c={UP} w={600}>Бычья (рост)</T>
      <line x1="250" y1="20" x2="250" y2="170" stroke={DOWN} strokeWidth="2" />
      <rect x="230" y="55" width="40" height="80" rx="3" fill={DOWN} />
      <T x={280} y={60}>Open</T>
      <T x={280} y={134}>Close</T>
      <T x={250} y={192} a="middle" c={DOWN} w={600}>Медвежья (падение)</T>
    </>
  );
}

function OrderBook() {
  const asks = [[80012, 0.8], [80008, 1.6], [80004, 0.5], [80001, 1.1]];
  const bids = [[79999, 1.3], [79996, 0.6], [79992, 1.9], [79988, 0.9]];
  return (
    <>
      <T x={20} y={16} w={600}>Цена</T>
      <T x={330} y={16} a="end" w={600}>Объём, BTC</T>
      {asks.map(([p, q], i) => (
        <g key={p}>
          <rect x={330 - q * 80} y={24 + i * 20} width={q * 80} height="16" fill={DOWN} opacity=".18" />
          <T x={20} y={36 + i * 20} c={DOWN}>{p.toLocaleString('ru-RU')}</T>
          <T x={326} y={36 + i * 20} a="end" c={TEXT}>{String(q)}</T>
        </g>
      ))}
      <T x={20} y={122} c={TEXT} w={700} s={12}>Спред = 80 001 − 79 999 = 2 USDT</T>
      {bids.map(([p, q], i) => (
        <g key={p}>
          <rect x={330 - q * 80} y={130 + i * 20} width={q * 80} height="16" fill={UP} opacity=".18" />
          <T x={20} y={142 + i * 20} c={UP}>{p.toLocaleString('ru-RU')}</T>
          <T x={326} y={142 + i * 20} a="end" c={TEXT}>{String(q)}</T>
        </g>
      ))}
      <T x={200} y={36} c={MUTED}>ask — продавцы</T>
      <T x={200} y={142} c={MUTED}>bid — покупатели</T>
    </>
  );
}

function OrderTypes() {
  return (
    <>
      <polyline points="20,120 70,110 110,125 160,90 210,100 260,70 330,80" fill="none" stroke={TEXT} strokeWidth="2" />
      <circle cx="330" cy="80" r="5" fill={SKY} />
      <T x={250} y={60} c={SKY} w={600}>Рыночный: сразу</T>
      <line x1="20" y1="150" x2="340" y2="150" stroke={ACCENT} strokeWidth="2" strokeDasharray="6 5" />
      <T x={20} y={170} c={ACCENT} w={600}>Лимитный на покупку: ждёт цену ниже</T>
      <T x={20} y={188}>Не дошла цена — ордер просто ждёт</T>
    </>
  );
}

function AvgPrice() {
  return (
    <>
      <line x1="20" y1="40" x2="340" y2="40" stroke={UP} strokeDasharray="4 4" />
      <T x={20} y={34} c={UP}>Покупка 1: 0.1 BTC по 80 000</T>
      <line x1="20" y1="160" x2="340" y2="160" stroke={UP} strokeDasharray="4 4" />
      <T x={20} y={178} c={UP}>Покупка 2: 0.1 BTC по 70 000</T>
      <line x1="20" y1="100" x2="340" y2="100" stroke={ACCENT} strokeWidth="2" />
      <T x={20} y={94} c={ACCENT} w={700}>Средняя цена: 75 000</T>
      <T x={340} y={120} a="end">(80 000 × 0.1 + 70 000 × 0.1) ÷ 0.2</T>
    </>
  );
}

function Dca() {
  const pts = [[30, 60], [90, 100], [150, 140], [210, 120], [270, 90], [330, 50]];
  return (
    <>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={TEXT} strokeWidth="2" />
      {pts.map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="6" fill={ACCENT} />
      ))}
      <T x={20} y={180}>Одинаковая сумма через равные промежутки</T>
      <T x={20} y={196} c={ACCENT}>На падении — больше монет за те же деньги</T>
    </>
  );
}

function RiskReward() {
  return (
    <>
      <rect x="40" y="30" width="280" height="80" fill={UP} opacity=".14" />
      <rect x="40" y="110" width="280" height="40" fill={DOWN} opacity=".16" />
      <line x1="40" y1="30" x2="320" y2="30" stroke={UP} strokeWidth="2" />
      <line x1="40" y1="110" x2="320" y2="110" stroke={TEXT} strokeWidth="2" />
      <line x1="40" y1="150" x2="320" y2="150" stroke={DOWN} strokeWidth="2" />
      <T x={50} y={24} c={UP} w={600}>Тейк: +2R</T>
      <T x={50} y={104} c={TEXT} w={600}>Вход</T>
      <T x={50} y={168} c={DOWN} w={600}>Стоп: −1R</T>
      <T x={310} y={76} a="end" c={UP}>прибыль 2</T>
      <T x={310} y={136} a="end" c={DOWN}>риск 1</T>
      <T x={180} y={196} a="middle" c={ACCENT} w={700}>Риск / прибыль = 1 : 2</T>
    </>
  );
}

function Drawdown() {
  return (
    <>
      <polyline points="20,50 80,40 130,70 180,110 230,140 280,120 340,90" fill="none" stroke={TEXT} strokeWidth="2" />
      <line x1="80" y1="40" x2="80" y2="140" stroke={WARN} strokeDasharray="4 4" />
      <line x1="80" y1="140" x2="230" y2="140" stroke={WARN} strokeDasharray="4 4" />
      <T x={90} y={160} c={WARN} w={600}>Просадка −50%</T>
      <T x={20} y={186}>−10% → нужно +11%  ·  −25% → +33%</T>
      <T x={20} y={202} c={DOWN} w={600}>−50% → нужно +100% чтобы вернуться</T>
    </>
  );
}

function PositionSize() {
  const box = (x: number, title: string, value: string, c = TEXT) => (
    <g>
      <rect x={x} y="50" width="76" height="70" rx="10" fill="#1C2029" stroke="#262B36" />
      <T x={x + 38} y={76} a="middle" s={10}>{title}</T>
      <T x={x + 38} y={100} a="middle" c={c} s={13} w={700}>{value}</T>
    </g>
  );
  return (
    <>
      {box(4, 'Счёт', '10 000')}
      {box(94, 'Риск 1%', '100 $', WARN)}
      {box(184, 'До стопа', '2%', DOWN)}
      {box(274, 'Позиция', '5 000 $', ACCENT)}
      <T x={180} y={150} a="middle" c={ACCENT} w={600}>Позиция = риск ÷ расстояние до стопа</T>
      <T x={180} y={172} a="middle">100 ÷ 0.02 = 5 000 USDT</T>
    </>
  );
}

const MAP: Record<DiagramName, () => JSX.Element> = {
  candle: Candle,
  orderbook: OrderBook,
  'order-types': OrderTypes,
  'avg-price': AvgPrice,
  dca: Dca,
  'risk-reward': RiskReward,
  drawdown: Drawdown,
  'position-size': PositionSize,
};

export function LearnDiagram({ name, caption }: { name: DiagramName; caption?: string }) {
  const Draw = MAP[name];
  if (!Draw) return null;
  return (
    <figure className="ld">
      <svg viewBox="0 0 360 210" role="img" aria-label={caption || 'Схема'}>
        <Draw />
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
