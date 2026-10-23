import { useEffect, useState } from 'react';
import { HINTS, type HintId } from '../analysis/hints';
import { track } from '../learn/track';
import '../analysis/analysis.css';

// Подсказка «?»: что это, как читать, частая ошибка. Несколько id — переключатель вверху.
export function HintSheet({ ids, onClose }: { ids: HintId[]; onClose(): void }) {
  const [cur, setCur] = useState(ids[0]);
  const h = HINTS[cur];
  useEffect(() => track({ k: 'hint', id: cur }), [cur]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="hint-backdrop" onClick={onClose}>
      <div className="hint-sheet" role="dialog" aria-modal="true" aria-labelledby="hint-title" onClick={(e) => e.stopPropagation()}>
        {ids.length > 1 && (
          <div className="hint-tabs" role="tablist">
            {ids.map((id) => (
              <button key={id} role="tab" className="chip" aria-pressed={id === cur} onClick={() => setCur(id)}>
                {HINTS[id].title.split(' (')[0].split(' — ')[0]}
              </button>
            ))}
          </div>
        )}
        <h2 id="hint-title">{h.title}</h2>
        <p>{h.what}</p>
        <h3>Как читать</h3>
        <ul>
          {h.read.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <h3>Частая ошибка</h3>
        <p>{h.mistake}</p>
        <button className="btn btn-accent btn-block" style={{ height: 44, marginTop: 4 }} onClick={onClose}>
          Понятно
        </button>
      </div>
    </div>
  );
}
