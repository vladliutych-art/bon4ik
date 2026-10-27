import bonchik from '../assets/bonchik.webp';
import type { HistoryItem } from '../demo/model';
import { fmtNum } from '../format';
import { gradeTrade } from '../review/grade';
import { useReview } from '../review/ReviewProvider';
import { ShareButton } from './ShareCard';
import '../analysis/analysis.css';
import '../review/review.css';

const GRADE_TEXT = { A: 'Отличный процесс', B: 'Неплохо, есть что улучшить', C: 'Слабый процесс', D: 'Ликвидация' };

// Разбор сделки: оценка за процесс, список проверок и совет Бончика.
export function ReviewSheet({ item, onClose, onJournal }: { item: HistoryItem; onClose(): void; onJournal?(): void }) {
  const { ctxOf } = useReview();
  const r = gradeTrade(item, ctxOf(item.id));
  const pnl = item.pnl ?? 0;
  return (
    <div className="hint-backdrop" onClick={onClose}>
      <div className="hint-sheet rv-sheet" role="dialog" aria-modal="true" aria-labelledby="rv-title" onClick={(e) => e.stopPropagation()}>
        <div className="rv-head">
          <span className={`rv-grade rv-grade--${r.grade}`} aria-label={`Оценка ${r.grade}`}>
            {r.grade}
          </span>
          <div>
            <small className="muted">Разбор сделки · {r.title}</small>
            <h2 id="rv-title">{GRADE_TEXT[r.grade]}</h2>
            <span className={`num ${pnl >= 0 ? 'up' : 'down'}`} style={{ fontSize: 13, fontWeight: 600 }}>
              Результат: {pnl >= 0 ? '+' : '−'}
              {fmtNum(Math.abs(pnl), 2)} USDT
            </span>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 12 }}>
          Оценка — за процесс, а не за прибыль: минус по плану лучше, чем случайный плюс.
        </p>
        <ul className="rv-checks">
          {r.checks.map((c) => (
            <li key={c.text}>
              <span className={c.ok === true ? 'up' : c.ok === false ? 'down' : 'muted'} aria-hidden="true">
                {c.ok === true ? '✓' : c.ok === false ? '✕' : '•'}
              </span>
              {c.text}
            </li>
          ))}
        </ul>
        <div className="rv-tip">
          <img src={bonchik} alt="" width={44} height={44} />
          <p>{r.tip}</p>
        </div>
        {r.grade === 'A' && <ShareButton card={{ kind: 'grade', sym: item.base, side: item.side ?? 'spot', g: 'A' }} label="📤 Поделиться сделкой на A" />}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-accent" style={{ flex: 1, height: 44 }} onClick={onClose}>
            Понятно
          </button>
          {onJournal && (
            <button className="btn" style={{ flex: 1, height: 44 }} onClick={onJournal}>
              Журнал сделок
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
