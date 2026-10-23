import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { plural } from '../format';
import { Quiz } from '../components/Quiz';
import { TopBar } from '../components/TopBar';
import { findQuestion } from '../learn/content';
import { reviewDue, useLearn } from '../learn/LearnProvider';
import { shuffleOptions } from '../learn/shuffle';
import { track } from '../learn/track';
import './learn.css';

const SESSION = 10;

// Тренировка ошибок: вопросы, где ошибся с первой попытки, возвращаются через 1, 3 и 7 дней.
export function Mistakes({ onBack }: { onBack(): void }) {
  const { state, recordAnswers } = useLearn();
  // Набор вопросов фиксируем на старте, чтобы он не менялся, пока отвечаешь.
  const [questions] = useState(() =>
    reviewDue(state.review)
      .map(findQuestion)
      .filter((q): q is NonNullable<typeof q> => !!q)
      .sort(() => Math.random() - 0.5)
      .slice(0, SESSION)
      .map(shuffleOptions),
  );
  const [result, setResult] = useState<{ right: number; total: number } | null>(null);
  const [done, setDone] = useState(false);
  const left = useMemo(() => Object.keys(state.review).length, [state.review]);

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Тренировка ошибок" subtitle={questions.length ? `${questions.length} ${plural(questions.length, ['вопрос', 'вопроса', 'вопросов'])} на сегодня` : 'на сегодня всё'} />
      <div className="scroll ls-body">
        {questions.length === 0 ? (
          <div className="state">
            Сегодня повторять нечего. Вопросы, где ты ошибся в уроках и экзаменах, вернутся сюда через 1, 3 и 7 дней — пока не запомнятся.
          </div>
        ) : !done ? (
          <Quiz
            questions={questions}
            mode="lesson"
            onScored={() => {}}
            onAnswered={(r) => {
              recordAnswers(r, 'review');
              setResult({ right: r.filter((x) => x.ok).length, total: r.length });
              track({ k: 'review', n: r.length });
            }}
            onComplete={() => setDone(true)}
          />
        ) : (
          <div className="ls-done">
            <div className="ls-done-badge">
              <Icon name="check" size={32} stroke={3} />
            </div>
            <h2>Тренировка пройдена</h2>
            <p className="muted">
              Верно с первой попытки: {result?.right} из {result?.total} · +{(result?.right ?? 0) * 5} XP.
              <br />
              {left ? `В тренировке осталось вопросов: ${left}. Верные вернутся позже, ошибки — завтра.` : 'Все ошибки выучены!'}
            </p>
            <button className="btn btn-accent btn-block" onClick={onBack}>
              Готово
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
