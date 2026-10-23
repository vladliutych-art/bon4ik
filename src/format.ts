// Форматирование чисел для экрана: пробелы между разрядами, компактные объёмы.

export function groupDigits(s: string) {
  const [int, frac] = s.split('.');
  const sign = int.startsWith('-') ? '-' : '';
  const grouped = int.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return sign + grouped + (frac !== undefined ? '.' + frac : '');
}

export function fmtNum(v: number, decimals: number) {
  return groupDigits(v.toFixed(decimals));
}

export function fmtPct(pct: number) {
  return (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
}

export function fmtCompact(v: number) {
  if (v >= 1e9) return (v / 1e9).toFixed(2) + ' млрд';
  if (v >= 1e6) return (v / 1e6).toFixed(1) + ' млн';
  if (v >= 1e3) return (v / 1e3).toFixed(1) + ' тыс';
  return v.toFixed(0);
}

export function fmtSize(s: string) {
  const v = Number(s);
  if (v >= 1e5) return fmtCompact(v);
  if (v >= 100) return fmtNum(v, 1);
  if (v >= 1) return v.toFixed(3);
  return v.toFixed(4);
}

// Количество монет: до 6 знаков, без хвостовых нулей.
export function fmtQty(v: number) {
  const d = v >= 1000 ? 2 : v >= 1 ? 4 : 6;
  return groupDigits(String(Number(v.toFixed(d))));
}

// Количество знаков после запятой по шагу цены: 0.1 → 1, 0.0005 → 4.
export function decimalsFromTick(tick: string | undefined) {
  const t = Number(tick);
  if (!t || t >= 1) return 0;
  return Math.max(0, -Math.floor(Math.log10(t) + 1e-9));
}

export function fmtTime(ms: number) {
  return new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Склонение по числу: plural(3, ['вопрос', 'вопроса', 'вопросов']) → 'вопроса'.
export function plural(n: number, forms: [string, string, string]) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}
