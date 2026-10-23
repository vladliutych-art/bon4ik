import { findCard } from '../learn/content';
import type { Question } from '../learn/types';
import './quiz.css';

export interface MistakeItem {
  q: Question; // вопрос в исходном порядке вариантов
  picked: string | null; // что ответил с первой попытки
}

// Итоговый разбор: мой ответ, правильный ответ и объяснение (у верных — просто объяснение).
export function MistakeList({ items }: { items: MistakeItem[] }) {
  return (
    <ol className="qz-review">
      {items.map(({ q, picked }) => {
        const f = findCard(q.cardId);
        return (
          <li key={q.id}>
            <b className="qz-review-q">{q.text}</b>
            {picked && picked !== q.options[q.correct] && (
              <div className="qz-review-a is-bad">
                <span>✕ Мой ответ</span>
                {picked}
              </div>
            )}
            <div className="qz-review-a is-good">
              <span>{picked === q.options[q.correct] ? '✓ Мой ответ — верно' : '✓ Правильно'}</span>
              {q.options[q.correct]}
            </div>
            <p className="qz-review-why">{q.explain}</p>
            {f && <small className="muted">Тема: «{f.card.title}» — урок «{f.lesson.title}»</small>}
          </li>
        );
      })}
    </ol>
  );
}
