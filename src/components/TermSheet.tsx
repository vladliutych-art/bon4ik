import { useEffect } from 'react';
import { COURSE } from '../learn/content';
import { termById } from '../learn/glossary';
import { track } from '../learn/track';
import '../analysis/analysis.css';

// Где термин объясняют: заголовок карточки и блок определений весят больше, чем просто упоминание.
export function lessonOfTerm(id: string) {
  const t = termById(id);
  if (!t || !t.stems.length) return null;
  const has = (text: string) => t.stems.some((s) => text.toLowerCase().includes(s));
  let best: { module: (typeof COURSE)[number]; lesson: (typeof COURSE)[number]['lessons'][number]; score: number } | null = null;
  for (const m of COURSE)
    for (const l of m.lessons) {
      let score = 0;
      for (const c of l.cards) {
        if (has(c.title)) score += 10;
        for (const b of c.blocks) {
          if (b.kind === 'terms' && b.items.some((i) => has(i.term))) score += 8;
          else if ('text' in b && has(b.text)) score += 1;
        }
      }
      if (score > (best?.score ?? 0)) best = { module: m, lesson: l, score };
    }
  return best;
}

// Короткое объяснение термина поверх урока.
export function TermSheet({ id, onClose, onLesson }: { id: string; onClose(): void; onLesson?(lessonId: string): void }) {
  const t = termById(id);
  useEffect(() => track({ k: 'hint', id: `term:${id}` }), [id]);
  if (!t) return null;
  const where = onLesson ? lessonOfTerm(id) : null;
  return (
    <div className="hint-backdrop" onClick={onClose}>
      <div className="hint-sheet" role="dialog" aria-modal="true" aria-labelledby="term-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="term-title">{t.term}</h2>
        <p>{t.def}</p>
        {t.example && (
          <>
            <h3>Пример</h3>
            <p>{t.example}</p>
          </>
        )}
        {where && (
          <button className="btn btn-block" style={{ height: 42 }} onClick={() => onLesson!(where.lesson.id)}>
            Подробно — урок {where.module.n}.{where.module.lessons.indexOf(where.lesson) + 1} «{where.lesson.title}»
          </button>
        )}
        <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={onClose}>
          Понятно
        </button>
      </div>
    </div>
  );
}
