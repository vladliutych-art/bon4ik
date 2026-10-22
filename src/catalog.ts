// Названия и подборки для списка рынков. Bybit отдаёт только тикеры, поэтому имена держим здесь.

export const REF_CODE = '5ANJVX';
export const REF_URL = `https://www.bybit.com/invite?ref=${REF_CODE}`;

const NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  XRP: 'XRP',
  TON: 'Toncoin',
  DOGE: 'Dogecoin',
  BNB: 'BNB',
  ADA: 'Cardano',
  TRX: 'TRON',
  AVAX: 'Avalanche',
  LINK: 'Chainlink',
  DOT: 'Polkadot',
  LTC: 'Litecoin',
  SUI: 'Sui',
  NEAR: 'NEAR Protocol',
  FET: 'Artificial Superintelligence',
  RENDER: 'Render · GPU для нейросетей',
  TAO: 'Bittensor · децентрализованный AI',
  WLD: 'Worldcoin',
  ARKM: 'Arkham',
  GRT: 'The Graph',
  VIRTUAL: 'Virtuals Protocol · AI-агенты',
  NVDAX: 'Nvidia',
  AAPLX: 'Apple',
  TSLAX: 'Tesla',
  GOOGLX: 'Alphabet (Google)',
  METAX: 'Meta',
  AMZNX: 'Amazon',
  MSFTX: 'Microsoft',
  COINX: 'Coinbase',
  HOODX: 'Robinhood',
  CRCLX: 'Circle',
  MSTRX: 'Strategy',
  SPYX: 'Индекс S&P 500',
  QQQX: 'Индекс Nasdaq 100',
};

// Подборка «Нейросети»: AI-токены и акции компаний сектора.
const AI = new Set([
  'FET', 'RENDER', 'TAO', 'WLD', 'ARKM', 'GRT', 'VIRTUAL', 'AI16Z', 'IO', 'AIOZ', 'AKT', 'THETA', 'GRASS', 'KAITO', 'NEAR',
  'NVDAX', 'MSFTX', 'GOOGLX', 'METAX', 'AMZNX',
]);

export const isAi = (base: string) => AI.has(base);

export const coinName = (base: string) => NAMES[base];

// Токенизированные акции Bybit называются NVDAX — показываем как NVDAx.
export const displayBase = (base: string, isStock: boolean) => (isStock ? base.replace(/X$/, 'x') : base);

const PALETTE = ['#F7A33B', '#8EA2FF', '#B98BFF', '#5BD1FF', '#C8F04B', '#FF8A65', '#E8C35A', '#76D04B', '#F57FB0', '#E4E7EC'];

export function coinColor(base: string) {
  let h = 0;
  for (const ch of base) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
