// Разметка новостей без AI: какие монеты упомянуты, тема (нейросети, макро) и важность.

import type { Market } from '../bybit/hooks';

export interface CoinRef {
  key: string; // 'BTC'
  label: string; // как показать на чипе
  market: Market;
  symbol: string;
}

// Тикеры ищем с учётом регистра (чтобы «link» или «ton» в тексте не стали монетами), названия — без.
const COINS: { key: string; ticker?: string; names?: string; market?: Market; symbol?: string; label?: string }[] = [
  { key: 'BTC', ticker: 'BTC', names: 'биткоин\\p{L}*|bitcoin' },
  { key: 'ETH', ticker: 'ETH', names: 'эфир\\p{L}*|ethereum' },
  { key: 'SOL', ticker: 'SOL', names: 'солан\\p{L}*|solana' },
  { key: 'XRP', ticker: 'XRP', names: 'ripple|рипл\\p{L}*' },
  { key: 'TON', ticker: 'TON', names: 'toncoin|тонкоин\\p{L}*' },
  { key: 'DOGE', ticker: 'DOGE', names: 'dogecoin|доджкоин\\p{L}*' },
  { key: 'BNB', ticker: 'BNB' },
  { key: 'ADA', ticker: 'ADA', names: 'cardano|кардано' },
  { key: 'TRX', ticker: 'TRX', names: 'tron' },
  { key: 'AVAX', ticker: 'AVAX', names: 'avalanche' },
  { key: 'LINK', ticker: 'LINK', names: 'chainlink' },
  { key: 'DOT', ticker: 'DOT', names: 'polkadot' },
  { key: 'LTC', ticker: 'LTC', names: 'litecoin|лайткоин\\p{L}*' },
  { key: 'SUI', ticker: 'SUI' },
  { key: 'NEAR', ticker: 'NEAR' },
  { key: 'FET', ticker: 'FET' },
  { key: 'RENDER', ticker: 'RENDER' },
  { key: 'TAO', ticker: 'TAO', names: 'bittensor' },
  { key: 'WLD', ticker: 'WLD', names: 'worldcoin' },
  { key: 'NVDA', ticker: 'NVDA', names: 'nvidia', market: 'stocks', symbol: 'NVDAXUSDT', label: 'NVDAx' },
  { key: 'TSLA', ticker: 'TSLA', names: 'tesla|тесл\\p{L}*', market: 'stocks', symbol: 'TSLAXUSDT', label: 'TSLAx' },
  { key: 'AAPL', ticker: 'AAPL', names: 'apple', market: 'stocks', symbol: 'AAPLXUSDT', label: 'AAPLx' },
  { key: 'GOOGL', ticker: 'GOOGL', names: 'alphabet|google', market: 'stocks', symbol: 'GOOGLXUSDT', label: 'GOOGLx' },
  { key: 'META', names: 'meta platforms', market: 'stocks', symbol: 'METAXUSDT', label: 'METAx' },
  { key: 'AMZN', ticker: 'AMZN', names: 'amazon', market: 'stocks', symbol: 'AMZNXUSDT', label: 'AMZNx' },
  { key: 'COIN', names: 'coinbase', market: 'stocks', symbol: 'COINXUSDT', label: 'COINx' },
];

const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const MATCHERS = COINS.map((c) => ({
  ref: { key: c.key, label: c.label ?? c.key, market: c.market ?? 'spot', symbol: c.symbol ?? `${c.key}USDT` } as CoinRef,
  ticker: c.ticker ? new RegExp(`${B}\\$?${c.ticker}${E}`, 'u') : null,
  names: c.names ? new RegExp(`${B}(${c.names})${E}`, 'iu') : null,
}));

export function coinsIn(text: string): CoinRef[] {
  return MATCHERS.filter((m) => m.ticker?.test(text) || m.names?.test(text)).map((m) => m.ref).slice(0, 4);
}

const AI = /нейросет|искусственн\p{L}* интеллект|(?<![\p{L}])(ИИ|AI)(?![\p{L}])|OpenAI|ChatGPT|Nvidia/iu;
const MACRO = /ФРС|Пауэлл|ставк\p{L}*|инфляц|(?<![\p{L}])CPI(?![\p{L}])|ВВП|безработ|занятост|рецесс|Минфин|центробанк|пошлин|тариф/iu;
const IMPORTANT = /(?<![\p{L}])(SEC|ETF)(?![\p{L}])|взлом|хакер|украл|эксплойт|делистинг|банкрот|ликвидац|обвал|рекорд|запрет|арест|санкц|ФРС/iu;

export type Topic = 'ai' | 'macro';

export function topicsOf(text: string): Topic[] {
  const t: Topic[] = [];
  if (AI.test(text)) t.push('ai');
  if (MACRO.test(text)) t.push('macro');
  return t;
}

export const isImportant = (text: string) => IMPORTANT.test(text);
