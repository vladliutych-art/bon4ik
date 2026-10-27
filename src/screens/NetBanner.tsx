// Плашка над экранами реального счёта: настоящие деньги или проверочная сеть Bybit.
export type Net = 'main' | 'test' | 'demo';

export const TESTNET_TEXT = 'ТЕСТОВАЯ СЕТЬ BYBIT — деньги ненастоящие';
export const DEMO_TEXT = 'ДЕМО-ТОРГОВЛЯ BYBIT — деньги ненастоящие';

// Текст плашки для проверочной сети; для основной — null.
export const fakeMoneyText = (net?: Net) => (net === 'test' ? TESTNET_TEXT : net === 'demo' ? DEMO_TEXT : null);

export function NetBanner({ net }: { net?: Net }) {
  const fake = fakeMoneyText(net);
  return fake ? <div className="real-banner real-banner--test">{fake}</div> : <div className="real-banner">РЕАЛЬНЫЕ ДЕНЬГИ</div>;
}
