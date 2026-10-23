import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Quiz } from '../components/Quiz';
import { TopBar } from '../components/TopBar';
import { findModule } from '../learn/content';
import { PASS_PCT, useLearn } from '../learn/LearnProvider';
import { pickExam } from '../learn/shuffle';
import './learn.css';

interface Props {
  moduleId: string;
  extern?: boolean;
  onBack(): void;
}

export function ExamScreen({ moduleId, extern = false, onBack }: Props) {
  const module = findModule(moduleId);
  const { state, recordExam, retakeIn, recordAnswers, saveMistakes } = useLearn();
  const [attempt, setAttempt] = useState(0);
  const [started, setStarted] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [fixed, setFixed] = useState(false);
  const questions = useMemo(() => (module ? pickExam(module.exam.bank, module.exam.take) : []), [module, attempt]);

  if (!module) return <div className="state">Модуль не найден</div>;
  const rec = state.exams[moduleId];
  const wait = retakeIn(moduleId);
  const passed = score !== null && score >= PASS_PCT;

  const title = `${extern ? 'Экстерн' : 'Экзамен'}: ${module.title}`;

  if (!started) {
    return (
      <div className="screen">
        <TopBar onBack={onBack} title={title} subtitle={`Модуль ${module.n}`} />
        <div className="scroll ls-body">
          <div className="ex-intro card">
            <div className="ex-icon">
              <Icon name="learn" size={28} />
            </div>
            <h2>{title}</h2>
            <ul className="ex-rules">
              <li>{module.exam.take} случайных вопросов из банка в {module.exam.bank.length}</li>
              <li>Проходной балл — {PASS_PCT}% с первой попытки</li>
              <li>Подсказок нет: ответы и разбор — после теста</li>
              <li>Не сдали — путь к ошибкам, исправление и пересдача через 1 час с новыми вопросами</li>
              {module.unlocks === 'futures' && <li>Сдача открывает торговлю фьючерсами в режиме академии</li>}
            </ul>
            {extern && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Экстерн — для тех, кто уже знает тему: уроки модуля можно не проходить.</p>}
            {rec && (
              <p className="num" style={{ fontSize: 13, margin: 0 }}>
                Лучший результат: <b className={rec.passed ? 'up' : 'down'}>{rec.best}%</b> {rec.passed ? '· сдан' : ''}
              </p>
            )}
          </div>
        </div>
        <div className="bottombar">
          {wait > 0 ? (
            <button className="btn btn-block" disabled>
              Пересдача через {Math.ceil(wait / 60000)} мин
            </button>
          ) : (
            <button className="btn btn-accent btn-block" onClick={() => setStarted(true)}>
              Начать экзамен
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <TopBar onBack={onBack} title={title} subtitle={score === null ? 'без подсказок' : passed ? 'сдан' : 'не сдан'} />
      <div className="scroll ls-body">
        {score !== null && (
          <div className={`ex-verdict ${passed ? 'is-good' : 'is-bad'}`} role="status">
            {passed
              ? `Экзамен сдан!${module.unlocks === 'futures' ? ' Фьючерсы открыты.' : ''}`
              : `Не сдан: нужно ${PASS_PCT}%. Изучите ошибки — пересдача через 1 час.`}
          </div>
        )}
        {!fixed ? (
          <Quiz
            key={attempt}
            questions={questions}
            mode="exam"
            passPct={PASS_PCT}
            onScored={(pct) => {
              setScore(pct);
              recordExam(moduleId, pct, extern);
            }}
            onComplete={() => setFixed(true)}
            onAnswered={(r) => {
              recordAnswers(r, 'learn');
              saveMistakes(`exam:${moduleId}`, r);
            }}
          />
        ) : (
          <div className="ls-done">
            <div className={`ls-done-badge ${passed ? '' : 'is-bad'}`}>
              <Icon name={passed ? 'check' : 'info'} size={32} stroke={3} />
            </div>
            <h2>{passed ? 'Модуль закрыт' : 'Ошибки исправлены'}</h2>
            <p className="muted">
              {passed ? `Результат ${score}% · +200 XP` : `Результат ${score}%. Повторите темы и возвращайтесь через час — вопросы будут другими.`}
            </p>
            {!passed && retakeIn(moduleId) === 0 && (
              <button
                className="btn btn-accent btn-block"
                onClick={() => {
                  setAttempt(attempt + 1);
                  setScore(null);
                  setFixed(false);
                }}
              >
                Пересдать сейчас (владелец)
              </button>
            )}
            <button className="btn btn-block" onClick={onBack}>
              К программе курса
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
