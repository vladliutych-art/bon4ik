import { useState } from 'react';
import { isOwner } from '../access';
import { Icon } from '../components/Icon';
import { ALL_LESSONS, COURSE, UPCOMING } from '../learn/content';
import { levelOf, useLearn } from '../learn/LearnProvider';
import './learn.css';

interface Props {
  onLesson(id: string): void;
  onExam(moduleId: string, extern: boolean): void;
  onCalculator(): void;
  onWhatNext(): void;
  onFindLevel(): void;
  onCrashes(): void;
  onRefGuide(): void;
  onJournal(): void;
}

export function Learn({ onLesson, onExam, onCalculator, onWhatNext, onFindLevel, onCrashes, onRefGuide, onJournal }: Props) {
  const { state, lessonOpen, examOpen, retakeIn, setAcademy, moduleOpen } = useLearn();
  const done = ALL_LESSONS.filter((l) => state.lessons[l.id]).length;
  const lvl = levelOf(state.xp);
  // Раскрыт первый модуль, где ещё есть что делать.
  const current = COURSE.find((m) => !state.exams[m.id]?.passed) ?? COURSE[0];
  const [open, setOpen] = useState<Set<string>>(new Set([current.id]));
  const toggle = (id: string) => setOpen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set(s).add(id)));

  return (
    <div className="screen">
      <header style={{ padding: '16px 16px 6px' }}>
        <h1 className="h1">Академия BON4IK</h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          Курс трейдинга: от устройства биржи до риск-менеджмента и фьючерсов
        </p>
      </header>

      <div className="scroll" style={{ padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ln-stats">
          <div>
            <small>Уровень</small>
            <b>
              {lvl.n} · {lvl.title}
            </b>
            <div className="qz-bar" style={{ marginTop: 6 }}>
              <i style={{ width: `${(lvl.into / lvl.need) * 100}%` }} />
            </div>
          </div>
          <div>
            <small>Опыт</small>
            <b className="num" style={{ color: 'var(--accent)' }}>
              {state.xp} XP
            </b>
          </div>
          <div>
            <small>Уроков</small>
            <b className="num">
              {done}/{ALL_LESSONS.length}
            </b>
          </div>
          <div>
            <small>Серия</small>
            <b className="num">{state.streak.n} дн.</b>
          </div>
        </div>

        <div className="ln-mode">
          <div>
            <b>Режим академии {state.academy ? 'включён' : 'выключен'}</b>
            <small>
              {isOwner
                ? 'Вам как владельцу открыто всё.'
                : state.academy
                  ? 'Уроки по порядку; фьючерсы — после экзамена по риск-менеджменту.'
                  : 'Всё открыто, обучение — по желанию.'}
            </small>
          </div>
          <button className="pt-action" onClick={() => setAcademy(!state.academy)}>
            {state.academy ? 'Выключить' : 'Включить'}
          </button>
        </div>

        <div className="ln-tools">
          <button className="ln-tool" onClick={onCalculator}>
            <Icon name="markets" size={20} />
            <b>Калькулятор позиции</b>
            <small>Тренажёр: объём под риск</small>
          </button>
          <button className="ln-tool ln-tool--next" onClick={onWhatNext}>
            <Icon name="markets" size={20} />
            <b>Что было дальше?</b>
            <small>Решение на реальной истории</small>
          </button>
          <button className="ln-tool ln-tool--level" onClick={onFindLevel}>
            <Icon name="search" size={20} />
            <b>Найди уровень</b>
            <small>Поддержка и сопротивление</small>
          </button>
          <button className="ln-tool ln-tool--crash" onClick={onCrashes}>
            <Icon name="info" size={20} />
            <b>Разборы обвалов</b>
            <small>{state.crashes.length ? `Изучено: ${state.crashes.length}` : 'Реальные свечи Bybit'}</small>
          </button>
          <button className="ln-tool" onClick={onJournal}>
            <Icon name="news" size={20} />
            <b>Журнал и статистика</b>
            <small>Заметки к сделкам, винрейт</small>
          </button>
        </div>

        {COURSE.map((m) => {
          const lessonsDone = m.lessons.filter((l) => state.lessons[l.id]).length;
          const exam = state.exams[m.id];
          const isOpen = open.has(m.id);
          const firstOpen = lessonOpen(m.lessons[0].id);
          const wait = retakeIn(m.id);
          const bonusLocked = !moduleOpen(m.id);
          return (
            <section key={m.id} className="ln-module">
              <button className="ln-module-head" aria-expanded={isOpen} onClick={() => toggle(m.id)}>
                <span className={`ln-badge ${exam?.passed ? 'is-done' : firstOpen ? 'is-on' : ''}`}>{exam?.passed ? <Icon name="check" size={16} stroke={3} /> : m.n}</span>
                <span className="ln-module-title">
                  <b>{m.title}</b>
                  <small>
                    {m.bonus ? '⭐ бонус · ' : ''}
                    {lessonsDone} из {m.lessons.length} уроков{exam?.passed ? ` · экзамен ${exam.best}%` : ''}
                  </small>
                </span>
                <Icon name={isOpen ? 'chevUp' : 'chevDown'} size={18} />
              </button>
              {isOpen && (
                <div className="ln-module-body">
                  <p className="ln-module-summary">{m.summary}</p>
                  {bonusLocked && (
                    <div className="ln-exam" style={{ borderColor: 'var(--accent)' }}>
                      <div>
                        <b>⭐ Бонусный модуль</b>
                        <small>Откроется после подтверждения регистрации на Bybit по ссылке BON4IK.</small>
                      </div>
                      <button className="pt-action" onClick={onRefGuide}>
                        Как открыть
                      </button>
                    </div>
                  )}
                  {m.lessons.map((l, k) => {
                    const isDone = !!state.lessons[l.id];
                    const can = lessonOpen(l.id);
                    const inPractice = !!state.practice[l.id] && !isDone;
                    return (
                      <button key={l.id} className={`ln-lesson ${can ? '' : 'is-locked'}`} disabled={!can} onClick={() => onLesson(l.id)}>
                        <span className={`ln-dot ${isDone ? 'is-done' : can ? 'is-on' : ''}`}>
                          <Icon name={isDone ? 'check' : can ? 'next' : 'lock'} size={13} stroke={3} />
                        </span>
                        <span className="ln-lesson-text">
                          <b>
                            {k + 1}. {l.title}
                          </b>
                          <small>{isDone ? `Пройден · ${state.lessons[l.id].score}% с первой попытки` : inPractice ? 'Осталась практика' : `${l.minutes} мин · ${l.summary}`}</small>
                        </span>
                      </button>
                    );
                  })}
                  <div className="ln-exam">
                    <div>
                      <b>Экзамен модуля</b>
                      <small>
                        {exam?.passed
                          ? `Сдан: ${exam.best}%${exam.extern ? ' (экстерн)' : ''}`
                          : wait > 0
                            ? `Пересдача через ${Math.ceil(wait / 60000)} мин`
                            : `${m.exam.take} вопросов · проходной 80%${m.unlocks === 'futures' ? ' · открывает фьючерсы' : ''}`}
                      </small>
                    </div>
                    {examOpen(m.id) ? (
                      <button className="pt-action" disabled={wait > 0} onClick={() => onExam(m.id, false)}>
                        {exam?.passed ? 'Пересдать' : 'Сдать'}
                      </button>
                    ) : (
                      !exam?.passed && (
                        <button className="pt-action" disabled={wait > 0} onClick={() => onExam(m.id, true)}>
                          Экстерном
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </section>
          );
        })}

        {UPCOMING.map((u) => (
          <section key={u.n} className="ln-module is-soon">
            <div className="ln-module-head">
              <span className="ln-badge">{u.n}</span>
              <span className="ln-module-title">
                <b>{u.title}</b>
                <small>
                  {u.lessons} уроков · готовится{u.bonus ? ' · бонусный модуль' : ''}
                </small>
              </span>
              <Icon name="lock" size={16} />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
