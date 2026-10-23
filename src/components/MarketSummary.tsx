import { useState } from 'react';
import type { Analysis, Mood } from '../analysis/analyze';
import type { HintId } from '../analysis/hints';
import { HintSheet } from './HintSheet';
import '../analysis/analysis.css';

const MOOD: Record<Mood, { title: string; sub: string }> = {
  bull: { title: 'Бычий', sub: 'Больше признаков за рост' },
  bear: { title: 'Медвежий', sub: 'Больше признаков за падение' },
  neutral: { title: 'Нейтральный', sub: 'Признаки спорят — часто лучше подождать' },
};

// Сводка «Что сейчас происходит» под графиком монеты.
export function MarketSummary({ analysis, tfLabel, loading }: { analysis: Analysis | null; tfLabel: string; loading: boolean }) {
  const [hint, setHint] = useState<HintId | null>(null);
  const mood = analysis ? MOOD[analysis.mood] : null;

  return (
    <section className="card an-sum" aria-label="Что сейчас происходит" data-tour="summary">
      <div className="an-sum-head">
        <h2>
          Что сейчас происходит <small>· {tfLabel}</small>
        </h2>
      </div>
      {!analysis ? (
        <p className="an-note">{loading ? 'Считаем по свечам…' : 'Истории мало для разбора — выберите таймфрейм покрупнее.'}</p>
      ) : (
        <>
          <div className={`an-mood an-mood--${analysis.mood}`} data-tour="summary-mood">
            <div>
              <b>{mood!.title}</b>
              <small>
                {mood!.sub} · за рост {analysis.plus}, против {analysis.minus}
              </small>
            </div>
            <button className="an-q" aria-label="Как читать настрой" onClick={() => setHint('mood')}>
              ?
            </button>
          </div>
          <ul className="an-signs">
            {analysis.signs.map((s, i) => (
              <li key={i} className="an-sign">
                <span className={s.dir > 0 ? 'up' : s.dir < 0 ? 'down' : s.warn ? 'warn' : 'muted'} aria-hidden="true">
                  {s.dir > 0 ? '▲' : s.dir < 0 ? '▼' : s.warn ? '!' : '•'}
                </span>
                <span>{s.text}</span>
                <button className="an-q" aria-label="Что это значит" onClick={() => setHint(s.id)}>
                  ?
                </button>
              </li>
            ))}
          </ul>
          <p className="an-note">Учебная оценка по простым правилам, а не совет. Она не знает твой план и риск — решение принимаешь ты.</p>
        </>
      )}
      {hint && <HintSheet ids={[hint]} onClose={() => setHint(null)} />}
    </section>
  );
}
