// «Готов к реальному счёту»: шесть условий по итогам демо-торговли и экзамену «Риск».
import type { Account } from '../demo/model';
import { emptyTally } from '../demo/tally';

export interface ReadyItem {
  id: string;
  text: string;
  done: boolean;
  progress: string; // например «12 из 30»
}

export const NEED_TRADES = 30;
const STOP_SHARE = 0.9;
const MIN_GRADE = 3; // B
const MAX_DRAWDOWN = 0.1;

export function readiness(acc: Account, eq: number, riskPassed: boolean): { items: ReadyItem[]; ready: boolean; done: number } {
  const t = acc.tally ?? emptyTally();
  const share = t.fut ? t.stops / t.fut : 0;
  const avg = t.graded ? t.gradePts / t.graded : 0;
  const letter = avg >= 3.5 ? 'A' : avg >= 2.5 ? 'B' : avg >= 1.5 ? 'C' : avg ? 'D' : '—';
  const liqs = [...t.recent].filter((c) => c === 'L').length;
  const dd = acc.start ? (eq - acc.start) / acc.start : 0;
  const items: ReadyItem[] = [
    { id: 'trades', text: `${NEED_TRADES} закрытых демо-сделок`, done: t.closed >= NEED_TRADES, progress: `${Math.min(t.closed, NEED_TRADES)} из ${NEED_TRADES}` },
    {
      id: 'stops',
      text: 'Стоп-лосс хотя бы в 90% фьючерсных сделок',
      done: t.fut > 0 && share >= STOP_SHARE,
      progress: t.fut ? `${Math.round(share * 100)}%` : 'нет фьючерсных сделок',
    },
    { id: 'grade', text: 'Средняя оценка разборов — B или выше', done: t.graded > 0 && avg >= MIN_GRADE - 0.5, progress: t.graded ? `сейчас ${letter}` : 'нет разборов' },
    { id: 'liq', text: 'Ни одной ликвидации в последних 20 сделках', done: t.closed > 0 && liqs === 0, progress: liqs ? `ликвидаций: ${liqs}` : t.closed ? 'чисто' : 'нет сделок' },
    { id: 'risk', text: 'Сдан экзамен главы «Риск»', done: riskPassed, progress: riskPassed ? 'сдан' : 'не сдан' },
    { id: 'dd', text: 'Демо-счёт не в минусе больше чем на 10%', done: dd >= -MAX_DRAWDOWN, progress: `${dd >= 0 ? '+' : ''}${(dd * 100).toFixed(1)}%` },
  ];
  const done = items.filter((i) => i.done).length;
  return { items, ready: done === items.length, done };
}

// План первых четырёх недель на реальном счёте.
export const REAL_PLAN = [
  { title: 'Неделя 1 — маленькая сумма', text: 'Пополните реальный счёт на сумму, которую не жалко потерять (например, 50–100 $). Риск — 0,5% на сделку, плечо не выше 3x.' },
  { title: 'Неделя 2 — те же правила', text: 'Каждая сделка — со стопом и записанным планом. Не увеличивайте объём, даже если всё идёт хорошо.' },
  { title: 'Неделя 3 — сравнение с демо', text: 'После 20 реальных сделок сравните их с демо: процент удачных, средний R, нарушения плана. Ищите, где эмоции изменили решения.' },
  { title: 'Неделя 4 — решение', text: 'Если реальные результаты близки к демо и правила соблюдаются — можно постепенно поднять риск до 1%. Если нет — ещё неделя на тех же условиях.' },
];

// Неделя плана 1–4. Время подключения ставит сервер — его часы могут спешить относительно телефона, тогда разница отрицательная.
export const planWeek = (since: string | undefined) => {
  const weeks = since ? Math.floor((Date.now() - Date.parse(since)) / (7 * 86400e3)) : 0;
  return Number.isFinite(weeks) ? Math.min(4, Math.max(0, weeks) + 1) : 1;
};
