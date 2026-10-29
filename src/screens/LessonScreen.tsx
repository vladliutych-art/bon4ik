import { useMemo, useState } from 'react';
import { isOwner } from '../access';
import { CardView } from '../components/CardView';
import { Icon } from '../components/Icon';
import { Quiz } from '../components/Quiz';
import { TopBar } from '../components/TopBar';
import { VideoButton } from '../components/VideoSheet';
import { findLesson } from '../learn/content';
import { useLearn } from '../learn/LearnProvider';
import { practiceDone, practiceProgress } from '../learn/practice';
import { shuffleOptions } from '../learn/shuffle';
import type { PracticeGo } from '../learn/types';
import './learn.css';

type Stage = 'cards' | 'quiz' | 'practice' | 'done';

interface Props {
  lessonId: string;
  onBack(): void;
  onGo(go: PracticeGo): void;
  onOpenLesson(id: string): void;
  onExam(moduleId: string): void;
}

export function LessonScreen({ lessonId, onBack, onGo, onOpenLesson, onExam }: Props) {
  const found = findLesson(lessonId);
  const { state, startPractice, completeLesson, recordAnswers, saveMistakes } = useLearn();
  const completed = !!state.lessons[lessonId];
  const practiceRec = state.practice[lessonId];

  const [stage, setStage] = useState<Stage>(practiceRec && !completed ? 'practice' : 'cards');
  const [card, setCard] = useState(0);
  const [score, setScore] = useState(practiceRec?.score ?? 100);
  const quiz = useMemo(() => found?.lesson.quiz.map(shuffleOptions) ?? [], [found?.lesson]);

  if (!found) return <div className="state">Урок не найден</div>;
  const { module, lesson, index } = found;
  const nextLesson = module.lessons[index + 1];
  const p = lesson.practice;

  const finishQuiz = () => {
    if (completed) setStage('done');
    else if (p) {
      startPractice(lessonId, score);
      setStage('practice');
    } else {
      completeLesson(lessonId, score);
      setStage('done');
    }
  };

  const stages: [Stage, string][] = [
    ['cards', 'Теория'],
    ['quiz', 'Вопросы'],
    ['practice', 'Практика'],
  ];
  const stageIdx = stage === 'done' ? 3 : stages.findIndex(([s]) => s === stage);

  return (
    <div className="screen">
      <TopBar onBack={onBack} title={lesson.title} subtitle={`Модуль ${module.n} · урок ${index + 1} из ${module.lessons.length}`} />
      <div className="ls-steps" aria-label="Этапы урока">
        {stages.map(([s, label], k) => (
          <div key={s} className={`ls-step ${k < stageIdx ? 'is-done' : k === stageIdx ? 'is-on' : ''}`}>
            <i />
            <span>{label}</span>
          </div>
        ))}
      </div>

      <div className="scroll ls-body">
        {stage === 'cards' && (
          <>
            {card === 0 && <VideoButton id={lesson.id} label="Видео-урок" />}
            <div className="ls-dots" aria-hidden="true">
              {lesson.cards.map((c, k) => (
                <i key={c.id} className={k <= card ? 'is-on' : ''} />
              ))}
            </div>
            <CardView card={lesson.cards[card]} />
          </>
        )}

        {stage === 'quiz' && (
          <Quiz questions={quiz} mode="lesson" onScored={setScore} onComplete={finishQuiz} onAnswered={(r) => {
              recordAnswers(r, 'learn');
              saveMistakes(lessonId, r);
            }} />
        )}

        {stage === 'practice' && p && (
          <Practice
            text={p.text}
            done={practiceDone(p.check, practiceRec?.at ?? Date.now(), state.events)}
            progress={practiceProgress(p.check, practiceRec?.at ?? Date.now(), state.events)}
            onGo={() => onGo(p.go)}
            onFinish={() => {
              completeLesson(lessonId, practiceRec?.score ?? score);
              setStage('done');
            }}
          />
        )}

        {stage === 'done' && (
          <div className="ls-done">
            <div className="ls-done-badge">
              <Icon name="check" size={32} stroke={3} />
            </div>
            <h2>Урок пройден</h2>
            <p className="muted">
              {completed ? `Контрольные вопросы: ${state.lessons[lessonId].score}% с первой попытки` : 'Отличная работа!'}
            </p>
            {nextLesson ? (
              <button className="btn btn-accent btn-block" onClick={() => onOpenLesson(nextLesson.id)}>
                Следующий урок: {nextLesson.title}
              </button>
            ) : (
              <button className="btn btn-accent btn-block" onClick={() => onExam(module.id)}>
                Экзамен модуля «{module.title}»
              </button>
            )}
            <button className="btn btn-block" onClick={onBack}>
              К программе курса
            </button>
          </div>
        )}
      </div>

      {stage === 'cards' && (
        <div className="bottombar ls-nav">
          <button className="btn" disabled={card === 0} onClick={() => setCard(card - 1)} aria-label="Предыдущая карточка">
            <Icon name="back" size={20} />
          </button>
          {card + 1 < lesson.cards.length ? (
            <button className="btn btn-accent" style={{ flex: 1 }} onClick={() => setCard(card + 1)}>
              Далее · {card + 1}/{lesson.cards.length}
            </button>
          ) : (
            <button className="btn btn-accent" style={{ flex: 1 }} onClick={() => setStage('quiz')}>
              К контрольным вопросам
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Practice({ text, done, progress, onGo, onFinish }: { text: string; done: boolean; progress: string | null; onGo(): void; onFinish(): void }) {
  return (
    <div className="ls-practice">
      <div className="card">
        <div className="ls-practice-label">Практика на демо-счёте</div>
        <p className="ls-practice-text">{text}</p>
        {progress && <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>{progress}</div>}
      </div>
      <div className={`ls-check ${done ? 'is-done' : ''}`} role="status">
        <Icon name={done ? 'check' : 'info'} size={18} stroke={done ? 3 : 2} />
        {done ? 'Задание выполнено — приложение засчитало его автоматически.' : 'Приложение засчитает задание автоматически, когда вы его выполните.'}
      </div>
      {done ? (
        <button className="btn btn-accent btn-block" onClick={onFinish}>
          Завершить урок
        </button>
      ) : (
        <>
          <button className="btn btn-accent btn-block" onClick={onGo}>
            Выполнить задание
          </button>
          {isOwner && (
            <button className="btn btn-block" onClick={onFinish}>
              Засчитать без задания (владелец)
            </button>
          )}
        </>
      )}
    </div>
  );
}
