import { useState } from 'react';
import { isOwner } from '../access';
import { findCard } from '../learn/content';
import type { Question } from '../learn/types';
import { haptic, hapticNotify } from '../telegram';
import { CardView } from './CardView';
import { Icon } from './Icon';
import { MistakeList } from './MistakeList';
import './quiz.css';

const MAX_TRIES = 3;

interface Props {
  questions: Question[];
  mode: 'lesson' | 'exam';
  passPct?: number;
  // Итог первой попытки (до исправления ошибок).
  onScored(scorePct: number): void;
  // Все ошибки исправлены (или их не было).
  onComplete(): void;
  // Какие вопросы отвечены верно с первой попытки — для тренировки ошибок.
  onAnswered?(results: { id: string; ok: boolean; picked: string }[]): void;
}

type Phase = 'answer' | 'result' | 'fix' | 'review' | 'done';

// Тест без подсказок: сначала все ответы, потом путь к ошибкам, потом исправление.
export function Quiz({ questions, mode, passPct = 80, onScored, onComplete, onAnswered }: Props) {
  const [phase, setPhase] = useState<Phase>('answer');
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [studyCard, setStudyCard] = useState<string | null>(null);
  const [studied, setStudied] = useState<Set<string>>(new Set());
  const [showKey, setShowKey] = useState(false);

  // Исправление
  const [fixI, setFixI] = useState(0);
  const [tries, setTries] = useState(0);
  const [fixState, setFixState] = useState<'ask' | 'right' | 'wrong' | 'reveal'>('ask');

  const wrong = questions.filter((q, k) => answers[k] !== undefined && answers[k] !== q.correct);
  const score = answers.length ? Math.round(((questions.length - wrong.length) / questions.length) * 100) : 0;

  const next = () => {
    if (picked === null) return;
    haptic();
    const nextAnswers = [...answers, picked];
    setAnswers(nextAnswers);
    setPicked(null);
    if (i + 1 < questions.length) setI(i + 1);
    else {
      const w = questions.filter((q, k) => nextAnswers[k] !== q.correct).length;
      const pct = Math.round(((questions.length - w) / questions.length) * 100);
      hapticNotify(mode === 'exam' ? (pct >= passPct ? 'success' : 'error') : w ? 'warning' : 'success');
      onScored(pct);
      onAnswered?.(questions.map((q, k) => ({ id: q.id, ok: nextAnswers[k] === q.correct, picked: q.options[nextAnswers[k]] ?? '' })));
      setPhase('result');
    }
  };

  const study = (cardId: string) => {
    setStudyCard(cardId);
    setStudied((s) => new Set(s).add(cardId));
  };

  const checkFix = () => {
    if (picked === null) return;
    const q = wrong[fixI];
    if (picked === q.correct) {
      hapticNotify('success');
      setFixState('right');
    } else {
      hapticNotify('error');
      const t = tries + 1;
      setTries(t);
      setFixState(t >= MAX_TRIES ? 'reveal' : 'wrong');
    }
  };

  const nextFix = () => {
    setPicked(null);
    setTries(0);
    setFixState('ask');
    if (fixI + 1 < wrong.length) setFixI(fixI + 1);
    else setPhase('review');
  };

  const keyToggle = isOwner && (
    <label className="qz-key">
      <input type="checkbox" checked={showKey} onChange={(e) => setShowKey(e.target.checked)} />
      Ключ ответов (владелец)
    </label>
  );

  const options = (q: Question, opts: { reveal?: boolean; disabled?: boolean } = {}) => (
    <div className="qz-options" role="radiogroup">
      {q.options.map((o, k) => {
        const isKey = (showKey || opts.reveal) && k === q.correct;
        return (
          <button
            key={k}
            role="radio"
            aria-checked={picked === k}
            className={`qz-opt ${picked === k ? 'is-picked' : ''} ${isKey ? 'is-key' : ''}`}
            disabled={opts.disabled}
            onClick={() => setPicked(k)}
          >
            <span className="qz-letter">{String.fromCharCode(1040 + k)}</span>
            <span>{o}</span>
            {isKey && <Icon name="check" size={16} stroke={3} />}
          </button>
        );
      })}
    </div>
  );

  // ---- Изучение карточки поверх теста ----
  if (studyCard) {
    const found = findCard(studyCard);
    return (
      <div className="qz">
        <div className="qz-study-head">
          <span className="muted">
            {found ? `Урок «${found.lesson.title}»` : 'Материал'}
          </span>
        </div>
        {found ? <CardView card={found.card} /> : <div className="state">Карточка не найдена</div>}
        <button className="btn btn-accent btn-block" onClick={() => setStudyCard(null)}>
          Изучил, вернуться к тесту
        </button>
      </div>
    );
  }

  if (phase === 'answer') {
    const q = questions[i];
    return (
      <div className="qz">
        {keyToggle}
        <div className="qz-progress">
          <span>
            Вопрос {i + 1} из {questions.length}
          </span>
          <div className="qz-bar">
            <i style={{ width: `${(i / questions.length) * 100}%` }} />
          </div>
        </div>
        <h3 className="qz-q">{q.text}</h3>
        {options(q)}
        {showKey && <div className="qz-explain">{q.explain}</div>}
        <button className="btn btn-accent btn-block" disabled={picked === null} onClick={next}>
          {i + 1 < questions.length ? 'Ответить' : 'Завершить тест'}
        </button>
        <p className="qz-hint">Правильные ответы появятся после теста — сначала ответьте на все вопросы.</p>
      </div>
    );
  }

  if (phase === 'result') {
    const passed = mode === 'exam' ? score >= passPct : true;
    return (
      <div className="qz">
        <div className={`qz-score ${wrong.length ? (passed ? 'is-mid' : 'is-bad') : 'is-good'}`}>
          <b className="num">{score}%</b>
          <span>
            Верно {questions.length - wrong.length} из {questions.length}
            {mode === 'exam' && ` · проходной ${passPct}%`}
          </span>
        </div>
        {wrong.length === 0 ? (
          <>
            <p className="qz-lead">Без единой ошибки. Отличная работа!</p>
            <button className="btn btn-block" onClick={() => setPhase('review')}>
              Посмотреть ответы с объяснениями
            </button>
            <button
              className="btn btn-accent btn-block"
              onClick={() => {
                setPhase('done');
                onComplete();
              }}
            >
              Продолжить
            </button>
          </>
        ) : (
          <>
            <h3 className="qz-sub">Путь к ошибкам</h3>
            <p className="qz-lead">
              Правильные ответы пока скрыты. Изучите материал по каждой ошибке, затем исправьте ответы.
            </p>
            <ol className="qz-path">
              {wrong.map((q) => {
                const f = findCard(q.cardId);
                return (
                  <li key={q.id}>
                    <div>
                      <span className="qz-path-q">{q.text}</span>
                      <span className="qz-path-topic">Тема: {f ? f.card.title : 'материал урока'}</span>
                    </div>
                    <button className={`pt-action ${studied.has(q.cardId) ? 'is-done' : ''}`} onClick={() => study(q.cardId)}>
                      {studied.has(q.cardId) ? 'Изучено ✓' : 'Изучить'}
                    </button>
                  </li>
                );
              })}
            </ol>
            <button className="btn btn-accent btn-block" onClick={() => setPhase('fix')}>
              Исправить ошибки
            </button>
          </>
        )}
      </div>
    );
  }

  if (phase === 'review') {
    // Итог: все ошибки разом — мой первый ответ, правильный и почему.
    return (
      <div className="qz">
        <h3 className="qz-sub">Разбор ответов</h3>
        <p className="qz-lead">
          {wrong.length ? 'Сначала ошибки: мой первый ответ, правильный и почему. Ниже — верные ответы с объяснениями.' : 'Все ответы верные — вот почему.'}{' '}
          {wrong.length > 0 && 'Разбор ошибок сохранится — его можно открыть позже на вкладке «Обучение».'}
        </p>
        <MistakeList
          items={[...wrong, ...questions.filter((q) => !wrong.includes(q))].map((q) => ({ q, picked: q.options[answers[questions.indexOf(q)]] ?? null }))}
        />
        <button
          className="btn btn-accent btn-block"
          onClick={() => {
            setPhase('done');
            onComplete();
          }}
        >
          Продолжить
        </button>
      </div>
    );
  }
  if (phase === 'fix') {
    const q = wrong[fixI];
    return (
      <div className="qz">
        {keyToggle}
        <div className="qz-progress">
          <span>
            Исправление {fixI + 1} из {wrong.length}
          </span>
          <div className="qz-bar">
            <i style={{ width: `${(fixI / wrong.length) * 100}%` }} />
          </div>
        </div>
        <h3 className="qz-q">{q.text}</h3>
        {options(q, { reveal: fixState === 'reveal', disabled: fixState === 'right' || fixState === 'reveal' })}
        {fixState === 'right' && <div className="qz-explain is-good">Верно! {q.explain}</div>}
        {fixState === 'wrong' && (
          <div className="qz-explain is-bad">
            Пока неверно. Осталось попыток: {MAX_TRIES - tries}.{' '}
            <button className="qz-link" onClick={() => study(q.cardId)}>
              Изучить тему ещё раз
            </button>
          </div>
        )}
        {fixState === 'reveal' && <div className="qz-explain">Правильный ответ отмечен. {q.explain}</div>}
        {showKey && fixState === 'ask' && <div className="qz-explain">{q.explain}</div>}
        {fixState === 'right' || fixState === 'reveal' ? (
          <button className="btn btn-accent btn-block" onClick={nextFix}>
            {fixI + 1 < wrong.length ? 'Следующая ошибка' : 'Готово'}
          </button>
        ) : (
          <button className="btn btn-accent btn-block" disabled={picked === null} onClick={checkFix}>
            Проверить
          </button>
        )}
      </div>
    );
  }

  return null;
}
