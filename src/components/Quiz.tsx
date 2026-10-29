import { useState, type ReactNode } from 'react';
import { isOwner } from '../access';
import { findCard } from '../learn/content';
import type { Question } from '../learn/types';
import { haptic, hapticNotify } from '../telegram';
import { CardView } from './CardView';
import { Icon } from './Icon';
import { VideoButton } from './VideoSheet';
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
type FixState = 'ask' | 'right' | 'wrong' | 'reveal';

// Процент верных по первой попытке.
const pctOf = (total: number, wrong: number) => Math.round(((total - wrong) / total) * 100);

// Тест без подсказок: сначала все ответы, потом путь к ошибкам, потом исправление.
export function Quiz({ questions, mode, passPct = 80, onScored, onComplete, onAnswered }: Props) {
  const [phase, setPhase] = useState<Phase>('answer');
  const [i, setI] = useState(0);
  // Выбранный, но ещё не подтверждённый вариант — общий для ответов и исправления.
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  // Карточка урока, открытая поверх теста; фаза при этом не меняется — после «Изучил» человек там же, где был.
  const [studyCard, setStudyCard] = useState<string | null>(null);
  const [studied, setStudied] = useState<Set<string>>(new Set());
  const [showKey, setShowKey] = useState(false);

  // Исправление
  const [fixI, setFixI] = useState(0);
  const [tries, setTries] = useState(0);
  const [fixState, setFixState] = useState<FixState>('ask');

  const wrong = questions.filter((q, k) => answers[k] !== undefined && answers[k] !== q.correct);
  const score = answers.length ? pctOf(questions.length, wrong.length) : 0;
  const finish = () => {
    setPhase('done');
    onComplete();
  };

  const next = () => {
    if (picked === null) return;
    haptic();
    const nextAnswers = [...answers, picked];
    setAnswers(nextAnswers);
    setPicked(null);
    if (i + 1 < questions.length) setI(i + 1);
    else finishAnswers(nextAnswers);
  };

  // Итог считаем по свежему массиву ответов: состояние answers обновится только после рендера.
  const finishAnswers = (all: number[]) => {
    const w = questions.filter((q, k) => all[k] !== q.correct).length;
    const pct = pctOf(questions.length, w);
    hapticNotify(mode === 'exam' ? (pct >= passPct ? 'success' : 'error') : w ? 'warning' : 'success');
    onScored(pct);
    onAnswered?.(questions.map((q, k) => ({ id: q.id, ok: all[k] === q.correct, picked: q.options[all[k]] ?? '' })));
    setPhase('result');
  };

  const study = (cardId: string) => {
    setStudyCard(cardId);
    setStudied((s) => new Set(s).add(cardId));
  };

  const checkFix = () => {
    if (picked === null) return;
    if (picked === wrong[fixI].correct) {
      hapticNotify('success');
      setFixState('right');
      return;
    }
    hapticNotify('error');
    const t = tries + 1;
    setTries(t);
    // После трёх промахов показываем ответ, чтобы человек не застрял на одном вопросе.
    setFixState(t >= MAX_TRIES ? 'reveal' : 'wrong');
  };

  const nextFix = () => {
    setPicked(null);
    setTries(0);
    setFixState('ask');
    if (fixI + 1 < wrong.length) setFixI(fixI + 1);
    else setPhase('review');
  };

  const keyToggle = isOwner && <KeyToggle on={showKey} set={setShowKey} />;
  const options = (q: Question, opts: { reveal?: boolean; disabled?: boolean } = {}) => (
    <QuizOptions q={q} picked={picked} onPick={setPicked} showKey={showKey || !!opts.reveal} disabled={opts.disabled} />
  );

  if (studyCard) return <StudyCard cardId={studyCard} onBack={() => setStudyCard(null)} />;

  switch (phase) {
    case 'answer':
      return (
        <AnswerStep q={questions[i]} i={i} total={questions.length} keyToggle={keyToggle} showKey={showKey} options={options} canNext={picked !== null} onNext={next} />
      );
    case 'result':
      return (
        <ResultStep
          questions={questions}
          wrong={wrong}
          score={score}
          mode={mode}
          passPct={passPct}
          studied={studied}
          onStudy={study}
          onReview={() => setPhase('review')}
          onFix={() => setPhase('fix')}
          onFinish={finish}
        />
      );
    case 'review':
      return <ReviewStep questions={questions} answers={answers} wrong={wrong} onFinish={finish} />;
    case 'fix':
      return (
        <FixStep
          q={wrong[fixI]}
          fixI={fixI}
          total={wrong.length}
          state={fixState}
          tries={tries}
          keyToggle={keyToggle}
          showKey={showKey}
          options={options}
          canCheck={picked !== null}
          onCheck={checkFix}
          onNext={nextFix}
          onStudy={study}
        />
      );
    case 'done':
      return null;
  }
}

function KeyToggle({ on, set }: { on: boolean; set(v: boolean): void }) {
  return (
    <label className="qz-key">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      Ключ ответов (владелец)
    </label>
  );
}

function QuizOptions({ q, picked, onPick, showKey, disabled }: { q: Question; picked: number | null; onPick(k: number): void; showKey: boolean; disabled?: boolean }) {
  return (
    <div className="qz-options" role="radiogroup">
      {q.options.map((o, k) => {
        const isKey = showKey && k === q.correct;
        return (
          <button
            key={k}
            role="radio"
            aria-checked={picked === k}
            className={`qz-opt ${picked === k ? 'is-picked' : ''} ${isKey ? 'is-key' : ''}`}
            disabled={disabled}
            onClick={() => onPick(k)}
          >
            {/* Буквы А, Б, В… — кириллица с кода 1040. */}
            <span className="qz-letter">{String.fromCharCode(1040 + k)}</span>
            <span>{o}</span>
            {isKey && <Icon name="check" size={16} stroke={3} />}
          </button>
        );
      })}
    </div>
  );
}

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="qz-progress">
      <span>{label}</span>
      <div className="qz-bar">
        <i style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  );
}

// ---- Изучение карточки поверх теста ----
function StudyCard({ cardId, onBack }: { cardId: string; onBack(): void }) {
  const found = findCard(cardId);
  return (
    <div className="qz">
      <div className="qz-study-head">
        <span className="muted">{found ? `Урок «${found.lesson.title}»` : 'Материал'}</span>
      </div>
      {found ? <CardView card={found.card} /> : <div className="state">Карточка не найдена</div>}
      <button className="btn btn-accent btn-block" onClick={onBack}>
        Изучил, вернуться к тесту
      </button>
    </div>
  );
}

type OptionsFn = (q: Question, opts?: { reveal?: boolean; disabled?: boolean }) => ReactNode;

function AnswerStep(p: { q: Question; i: number; total: number; keyToggle: ReactNode; showKey: boolean; options: OptionsFn; canNext: boolean; onNext(): void }) {
  const last = p.i + 1 >= p.total;
  return (
    <div className="qz">
      {p.keyToggle}
      <Progress label={`Вопрос ${p.i + 1} из ${p.total}`} done={p.i} total={p.total} />
      <h3 className="qz-q">{p.q.text}</h3>
      {p.options(p.q)}
      {p.showKey && <div className="qz-explain">{p.q.explain}</div>}
      <button className="btn btn-accent btn-block" disabled={!p.canNext} onClick={p.onNext}>
        {last ? 'Завершить тест' : 'Ответить'}
      </button>
      <p className="qz-hint">Правильные ответы появятся после теста — сначала ответьте на все вопросы.</p>
    </div>
  );
}

function ResultStep(p: {
  questions: Question[];
  wrong: Question[];
  score: number;
  mode: 'lesson' | 'exam';
  passPct: number;
  studied: Set<string>;
  onStudy(cardId: string): void;
  onReview(): void;
  onFix(): void;
  onFinish(): void;
}) {
  const { questions, wrong } = p;
  // В уроке проходного балла нет — ошибки просто исправляются.
  const passed = p.mode === 'exam' ? p.score >= p.passPct : true;
  return (
    <div className="qz">
      <div className={`qz-score ${wrong.length ? (passed ? 'is-mid' : 'is-bad') : 'is-good'}`}>
        <b className="num">{p.score}%</b>
        <span>
          Верно {questions.length - wrong.length} из {questions.length}
          {p.mode === 'exam' && ` · проходной ${p.passPct}%`}
        </span>
      </div>
      {wrong.length === 0 ? (
        <>
          <p className="qz-lead">Без единой ошибки. Отличная работа!</p>
          <button className="btn btn-block" onClick={p.onReview}>
            Посмотреть ответы с объяснениями
          </button>
          <button className="btn btn-accent btn-block" onClick={p.onFinish}>
            Продолжить
          </button>
        </>
      ) : (
        <>
          <h3 className="qz-sub">Путь к ошибкам</h3>
          <p className="qz-lead">Правильные ответы пока скрыты. Изучите материал по каждой ошибке, затем исправьте ответы.</p>
          <ol className="qz-path">
            {wrong.map((q) => (
              <MistakePathItem key={q.id} q={q} studied={p.studied.has(q.cardId)} onStudy={() => p.onStudy(q.cardId)} />
            ))}
          </ol>
          <button className="btn btn-accent btn-block" onClick={p.onFix}>
            Исправить ошибки
          </button>
        </>
      )}
    </div>
  );
}

function MistakePathItem({ q, studied, onStudy }: { q: Question; studied: boolean; onStudy(): void }) {
  const f = findCard(q.cardId);
  return (
    <li>
      <div>
        <span className="qz-path-q">{q.text}</span>
        <span className="qz-path-topic">Тема: {f ? f.card.title : 'материал урока'}</span>
      </div>
      <button className={`pt-action ${studied ? 'is-done' : ''}`} onClick={onStudy}>
        {studied ? 'Изучено ✓' : 'Изучить'}
      </button>
    </li>
  );
}

// Итог: все ошибки разом — мой первый ответ, правильный и почему.
function ReviewStep({ questions, answers, wrong, onFinish }: { questions: Question[]; answers: number[]; wrong: Question[]; onFinish(): void }) {
  // Сначала ошибки, потом верные — в исходном порядке внутри каждой группы.
  const ordered = [...wrong, ...questions.filter((q) => !wrong.includes(q))];
  return (
    <div className="qz">
      <h3 className="qz-sub">Разбор ответов</h3>
      <p className="qz-lead">
        {wrong.length ? 'Сначала ошибки: мой первый ответ, правильный и почему. Ниже — верные ответы с объяснениями.' : 'Все ответы верные — вот почему.'}{' '}
        {wrong.length > 0 && 'Разбор ошибок сохранится — его можно открыть позже на вкладке «Обучение».'}
      </p>
      <MistakeList items={ordered.map((q) => ({ q, picked: q.options[answers[questions.indexOf(q)]] ?? null }))} />
      <button className="btn btn-accent btn-block" onClick={onFinish}>
        Продолжить
      </button>
    </div>
  );
}

function FixStep(p: {
  q: Question;
  fixI: number;
  total: number;
  state: FixState;
  tries: number;
  keyToggle: ReactNode;
  showKey: boolean;
  options: OptionsFn;
  canCheck: boolean;
  onCheck(): void;
  onNext(): void;
  onStudy(cardId: string): void;
}) {
  const { q, state } = p;
  const settled = state === 'right' || state === 'reveal';
  return (
    <div className="qz">
      {p.keyToggle}
      <Progress label={`Исправление ${p.fixI + 1} из ${p.total}`} done={p.fixI} total={p.total} />
      <h3 className="qz-q">{q.text}</h3>
      {p.options(q, { reveal: state === 'reveal', disabled: settled })}
      {state === 'right' && <div className="qz-explain is-good">Верно! {q.explain}</div>}
      {state === 'wrong' && (
        <div className="qz-explain is-bad">
          Пока неверно. Осталось попыток: {MAX_TRIES - p.tries}.{' '}
          <button className="qz-link" onClick={() => p.onStudy(q.cardId)}>
            Изучить тему ещё раз
          </button>
        </div>
      )}
      {state === 'reveal' && <div className="qz-explain">Правильный ответ отмечен. {q.explain}</div>}
      {(state === 'wrong' || settled) && <VideoButton id={q.id} label="Видео-разбор" />}
      {p.showKey && state === 'ask' && <div className="qz-explain">{q.explain}</div>}
      {settled ? (
        <button className="btn btn-accent btn-block" onClick={p.onNext}>
          {p.fixI + 1 < p.total ? 'Следующая ошибка' : 'Готово'}
        </button>
      ) : (
        <button className="btn btn-accent btn-block" disabled={!p.canCheck} onClick={p.onCheck}>
          Проверить
        </button>
      )}
    </div>
  );
}
