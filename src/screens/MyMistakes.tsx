import { MistakeList } from '../components/MistakeList';
import { TopBar } from '../components/TopBar';
import { findLesson, findModule, findQuestion } from '../learn/content';
import { useLearn } from '../learn/LearnProvider';
import type { Question } from '../learn/types';
import './learn.css';

// Сохранённый разбор ошибок урока или экзамена: мой ответ, правильный и объяснение.
export function MyMistakes({ sourceId, onBack }: { sourceId: string; onBack(): void }) {
  const { state } = useLearn();
  const rec = state.mistakes[sourceId];
  const exam = sourceId.startsWith('exam:');
  const title = exam ? `Экзамен: ${findModule(sourceId.slice(5))?.title ?? ''}` : (findLesson(sourceId)?.lesson.title ?? 'Урок');
  const items = (rec?.[1] ?? [])
    .map(([qid, picked]) => ({ q: findQuestion(qid), picked }))
    .filter((x): x is { q: Question; picked: number } => !!x.q)
    .map(({ q, picked }) => ({ q, picked: q.options[picked] ?? null }));

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Мои ошибки" subtitle={title} />
      <div className="scroll ls-body">
        {items.length === 0 ? (
          <div className="state">В последней попытке ошибок не было.</div>
        ) : (
          <>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>
              Последняя попытка · {new Date(rec![0]).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Эти вопросы также повторятся в «Тренировке ошибок».
            </p>
            <MistakeList items={items} />
          </>
        )}
      </div>
    </div>
  );
}
