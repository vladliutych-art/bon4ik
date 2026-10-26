import bonchik from '../assets/bonchik.webp';
import { isOwner, useFullAccess } from '../access';
import { Icon, type IconName } from '../components/Icon';
import { ALL_LESSONS, COURSE, requiredLessons } from '../learn/content';
import { plural } from '../format';
import { levelOf, reviewDue, useLearn } from '../learn/LearnProvider';
import { DAILY_XP, dailyDay, dailyTask, dayStart } from '../learn/daily';
import { practiceProgress } from '../learn/practice';
import type { Lesson, Module, PracticeGo } from '../learn/types';
import './learn.css';

interface Props {
  tourDone: boolean;
  onTour(): void;
  onLesson(id: string): void;
  onExam(moduleId: string, extern: boolean): void;
  onCalculator(): void;
  onWhatNext(): void;
  onFindLevel(): void;
  onReadMoney(): void;
  onCrashes(): void;
  onRefGuide(): void;
  onJournal(): void;
  onMistakes(): void;
  onGo(go: PracticeGo): void;
  onReplay(): void;
  onRating(): void;
  onMyMistakes(sourceId: string): void;
  onGlossary(): void;
  onDuels(): void;
  onGames(): void;
  onTournament(): void;
}

type Next =
  | { kind: 'tour' }
  | { kind: 'lesson'; module: Module; lesson: Lesson }
  | { kind: 'exam'; module: Module; wait: number }
  | { kind: 'done' };

// «Путь трейдера»: одна цепочка шагов по порядку и кнопка «Продолжить».
export function Learn(p: Props) {
  const { state, lessonOpen, retakeIn, setAcademy, moduleOpen } = useLearn();
  const full = useFullAccess();
  const done = ALL_LESSONS.filter((l) => state.lessons[l.id]).length;
  const lvl = levelOf(state.xp);

  const next: Next = (() => {
    if (!p.tourDone) return { kind: 'tour' };
    for (const m of COURSE) {
      if (!moduleOpen(m.id)) continue;
      const l = m.lessons.find((x) => !state.lessons[x.id] && (!x.bonus || full));
      if (l) return { kind: 'lesson', module: m, lesson: l };
      if (!state.exams[m.id]?.passed) return { kind: 'exam', module: m, wait: retakeIn(m.id) };
    }
    return { kind: 'done' };
  })();

  const go = () => {
    if (next.kind === 'tour') p.onTour();
    else if (next.kind === 'lesson') p.onLesson(next.lesson.id);
    else if (next.kind === 'exam' && next.wait === 0) p.onExam(next.module.id, false);
  };

  const nextTitle =
    next.kind === 'tour'
      ? 'Знакомство с приложением'
      : next.kind === 'lesson'
        ? next.lesson.title
        : next.kind === 'exam'
          ? `Экзамен главы «${next.module.title}»`
          : 'Путь пройден!';
  const nextSub =
    next.kind === 'tour'
      ? 'Бончик покажет, где что находится — 5 минут'
      : next.kind === 'lesson'
        ? `Глава ${next.module.n} · ${next.lesson.minutes} мин`
        : next.kind === 'exam'
          ? next.wait > 0
            ? `Пересдача через ${Math.ceil(next.wait / 60000)} мин — повторите ошибки`
            : `${next.module.exam.take} вопросов · проходной 80%`
          : 'Тренируйтесь на демо и в тренажёрах';

  const tools: { icon: IconName; title: string; sub: string; tone: string; on(): void }[] = [
    { icon: 'star', title: 'Турнир недели', sub: 'Тройке — XP и значок', tone: 'ln-tool--money', on: p.onTournament },
    { icon: 'star', title: 'Дуэль', sub: 'Вызови друга', tone: 'ln-tool--crash', on: p.onDuels },
    { icon: 'star', title: 'Игры с наградами', sub: 'Боты Telegram', tone: 'ln-tool--money', on: p.onGames },
    { icon: 'search', title: 'Словарь трейдера', sub: 'Термины простым языком', tone: '', on: p.onGlossary },
    { icon: 'star', title: 'Рейтинг недели', sub: 'Опыт и доходность', tone: 'ln-tool--money', on: p.onRating },
    { icon: 'markets', title: 'Реплей рынка', sub: 'Торговля на прошлом', tone: 'ln-tool--next', on: p.onReplay },
    { icon: 'markets', title: 'Калькулятор позиции', sub: 'Объём под риск', tone: '', on: p.onCalculator },
    { icon: 'markets', title: 'Что было дальше?', sub: 'Решение на истории', tone: 'ln-tool--next', on: p.onWhatNext },
    { icon: 'info', title: 'Прочитай деньги', sub: 'ОИ, фандинг, лонги', tone: 'ln-tool--money', on: p.onReadMoney },
    { icon: 'search', title: 'Найди уровень', sub: 'Поддержка и сопротивление', tone: 'ln-tool--level', on: p.onFindLevel },
    { icon: 'info', title: 'Разборы обвалов', sub: state.crashes.length ? `Изучено: ${state.crashes.length}` : 'Реальные свечи Bybit', tone: 'ln-tool--crash', on: p.onCrashes },
    { icon: 'news', title: 'Журнал и статистика', sub: 'Заметки, комиссии, винрейт', tone: '', on: p.onJournal },
  ];

  return (
    <div className="screen">
      <header style={{ padding: '16px 16px 6px' }}>
        <h1 className="h1">Путь трейдера</h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          Шаг за шагом: от первой покупки до фьючерсов. Просто жмите «Продолжить».
        </p>
      </header>

      <div className="scroll" style={{ padding: '8px 16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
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

        <section className="pa-next" aria-label="Следующий шаг">
          <img src={bonchik} alt="" width={64} height={64} />
          <div className="pa-next-text">
            <small>{next.kind === 'done' ? 'Поздравляю!' : 'Следующий шаг'}</small>
            <b>{nextTitle}</b>
            <span>{nextSub}</span>
          </div>
          {next.kind !== 'done' && (
            <button className="btn btn-accent btn-block" disabled={next.kind === 'exam' && next.wait > 0} onClick={go}>
              Продолжить
            </button>
          )}
        </section>

        <DailyCard onGo={p.onGo} />

        <MistakesCard review={state.review} onOpen={p.onMistakes} />

        <div className="pa-path">
          <PathNode
            state={p.tourDone ? 'done' : 'current'}
            title="Знакомство с приложением"
            sub={p.tourDone ? 'Пройдено · можно пройти заново' : 'Бончик проведёт по экранам'}
            onClick={p.onTour}
          />
          {COURSE.map((m) => {
            const open = moduleOpen(m.id);
            const exam = state.exams[m.id];
            const lessonsDone = m.lessons.filter((l) => state.lessons[l.id]).length;
            return (
              <section key={m.id} className={`pa-chapter ${open ? '' : 'is-locked'}`}>
                <div className="pa-chapter-head">
                  <span className={`ln-badge ${exam?.passed ? 'is-done' : open ? 'is-on' : ''}`}>{exam?.passed ? <Icon name="check" size={16} stroke={3} /> : m.n}</span>
                  <div>
                    <b>
                      Глава {m.n}. {m.title}
                    </b>
                    <small>
                      {m.bonus ? '⭐ бонус · ' : ''}
                      {lessonsDone} из {m.lessons.length} уроков{exam?.passed ? ` · экзамен ${exam.best}%` : ''}
                      {m.unlocks === 'futures' && !exam?.passed ? ' · открывает фьючерсы' : ''}
                    </small>
                  </div>
                </div>
                {!open ? (
                  <div className="ln-exam" style={{ borderColor: 'var(--accent)' }}>
                    <div>
                      <b>⭐ Бонусная глава</b>
                      <small>Откроется после подтверждения регистрации на Bybit по ссылке BON4IK. Путь можно продолжать и без неё.</small>
                    </div>
                    <button className="pt-action" onClick={p.onRefGuide}>
                      Как открыть
                    </button>
                  </div>
                ) : (
                  <>
                    {m.lessons.map((l, i) => {
                      const isDone = !!state.lessons[l.id];
                      const isNext = next.kind === 'lesson' && next.lesson.id === l.id;
                      const can = lessonOpen(l.id);
                      const bonusLocked = l.bonus && !full;
                      return (
                        <PathNode
                          key={l.id}
                          state={isDone ? 'done' : isNext ? 'current' : can ? 'open' : 'locked'}
                          title={`${i + 1}. ${l.title}${l.bonus ? ' ⭐' : ''}`}
                          sub={
                            isDone
                              ? `Пройден · ${state.lessons[l.id].score}% с первой попытки`
                              : bonusLocked
                                ? 'Бонусный урок — откроется после подтверждения UID'
                                : state.practice[l.id]
                                  ? 'Осталась практика'
                                  : `${l.minutes} мин · ${l.summary}`
                          }
                          onClick={() => p.onLesson(l.id)}
                          extra={
                            state.mistakes[l.id] ? (
                              <button className="pa-extern" onClick={() => p.onMyMistakes(l.id)}>
                                Мои ошибки · {state.mistakes[l.id][1].length}
                              </button>
                            ) : null
                          }
                        />
                      );
                    })}
                    <PathNode
                      state={exam?.passed ? 'done' : next.kind === 'exam' && next.module.id === m.id ? 'current' : requiredLessons(m).every((l) => state.lessons[l.id]) ? 'open' : 'locked'}
                      exam
                      title="Экзамен главы"
                      sub={exam?.passed ? `Сдан: ${exam.best}%` : `${m.exam.take} вопросов · проходной 80%`}
                      onClick={() => p.onExam(m.id, false)}
                      extra={
                        <>
                          {!exam?.passed && !requiredLessons(m).every((l) => state.lessons[l.id]) && (
                            <button className="pa-extern" onClick={() => p.onExam(m.id, true)}>
                              Уже знаю — экстерном
                            </button>
                          )}
                          {state.mistakes[`exam:${m.id}`] && (
                            <button className="pa-extern" onClick={() => p.onMyMistakes(`exam:${m.id}`)}>
                              Мои ошибки на экзамене · {state.mistakes[`exam:${m.id}`][1].length}
                            </button>
                          )}
                        </>
                      }
                    />
                  </>
                )}
              </section>
            );
          })}
        </div>

        <h2 className="pa-h2">Инструменты</h2>
        <div className="ln-tools">
          {tools.map((t) => (
            <button key={t.title} className={`ln-tool ${t.tone}`} onClick={t.on}>
              <Icon name={t.icon} size={20} />
              <b>{t.title}</b>
              <small>{t.sub}</small>
            </button>
          ))}
        </div>

        <div className="ln-mode">
          <div>
            <b>Уроки строго по порядку: {state.academy ? 'да' : 'нет'}</b>
            <small>
              {isOwner
                ? 'Вам как владельцу открыто всё.'
                : state.academy
                  ? 'Следующий урок открывается после предыдущего, фьючерсы — после главы «Риск».'
                  : 'Все уроки открыты, порядок — рекомендация.'}
            </small>
          </div>
          <button className="pt-action" onClick={() => setAcademy(!state.academy)}>
            {state.academy ? 'Выключить' : 'Включить'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Задание дня: одно на всех, засчитывается само.
function DailyCard({ onGo }: { onGo(go: PracticeGo): void }) {
  const { state } = useLearn();
  const day = dailyDay();
  const task = dailyTask(day);
  const done = state.daily === day;
  const progress = done ? null : practiceProgress(task.check, dayStart(day), state.events);
  return (
    <section className={`ln-daily ${done ? 'is-done' : ''}`} aria-label="Задание дня">
      <div className="ln-daily-head">
        <small>Задание дня · +{DAILY_XP} XP</small>
        {done && <span className="ln-daily-ok">✓ Выполнено</span>}
      </div>
      <b>{task.title}</b>
      <p>{task.text}</p>
      {progress && <small className="muted">{progress}</small>}
      {done ? (
        <small className="muted">Серия: {state.streak.n} дн. Новое задание — завтра в полночь.</small>
      ) : (
        <button className="btn btn-accent" style={{ height: 40, fontSize: 14 }} onClick={() => onGo(task.go)}>
          Выполнить
        </button>
      )}
    </section>
  );
}

const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

// Карточка тренировки ошибок: сколько вопросов ждут сегодня.
function MistakesCard({ review, onOpen }: { review: Record<string, [number, number]>; onOpen(): void }) {
  const total = Object.keys(review).length;
  if (!total) return null;
  const due = reviewDue(review).length;
  return (
    <button className={`ln-mistakes ${due ? 'is-due' : ''}`} onClick={onOpen} disabled={!due}>
      <span className="ln-mistakes-n num">{due || '✓'}</span>
      <span>
        <b>Тренировка ошибок</b>
        <small>
          {due
            ? `${Math.min(due, 10)} ${plural(Math.min(due, 10), Q)} на сегодня · +5 XP за верный ответ`
            : `Сегодня всё повторено · в тренировке ${total} ${plural(total, Q)}`}
        </small>
      </span>
      {due > 0 && <Icon name="next" size={18} />}
    </button>
  );
}

type NodeState = 'done' | 'current' | 'open' | 'locked';

function PathNode({ state, title, sub, onClick, exam, extra }: { state: NodeState; title: string; sub: string; onClick(): void; exam?: boolean; extra?: React.ReactNode }) {
  const icon: IconName = state === 'done' ? 'check' : state === 'locked' ? 'lock' : exam ? 'learn' : 'next';
  return (
    <div className={`pa-node is-${state} ${exam ? 'is-exam' : ''}`}>
      <span className="pa-dot" aria-hidden="true">
        <Icon name={icon} size={14} stroke={3} />
      </span>
      <div className="pa-node-body">
        <button className="pa-node-btn" disabled={state === 'locked'} onClick={onClick}>
          <b>{title}</b>
          <small>{state === 'current' ? `▶ Вы здесь · ${sub}` : sub}</small>
        </button>
        {extra}
      </div>
    </div>
  );
}
