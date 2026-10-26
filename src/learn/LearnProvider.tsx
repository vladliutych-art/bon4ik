import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isOwner, useFullAccess } from '../access';
import { fitCount, storageGet, storageSet } from '../telegram';
import { COURSE, findLesson, findQuestion, loadCourse, requiredLessons } from './content';
import { DAILY_XP, dailyDay, dailyTask, dayStart } from './daily';
import { practiceDone } from './practice';
import { onTrack, track, type StampedEvent } from './track';

export const PASS_PCT = 80;
export const RETAKE_MS = 60 * 60 * 1000;
const XP = { lesson: 100, perfectQuiz: 50, exam: 200 };

interface LessonRec {
  at: number;
  score: number; // % правильных с первой попытки в контрольных вопросах
}

interface ExamRec {
  best: number;
  lastAt: number;
  passed: boolean;
  extern?: boolean;
}

export interface JournalNote {
  text: string;
  mood?: string;
}

interface State {
  academy: boolean | null; // null — ещё не спрашивали
  xp: number;
  streak: { day: string; n: number };
  lessons: Record<string, LessonRec>;
  practice: Record<string, { at: number; score: number }>; // урок → когда начато задание и итог контрольных
  exams: Record<string, ExamRec>;
  events: StampedEvent[];
  notes: Record<string, JournalNote>; // id сделки в истории → заметка
  crashes: string[]; // изученные разборы обвалов
  review: Record<string, [box: number, dueDay: number]>; // тренировка ошибок: вопрос → ступень и день повтора
  daily: number; // день (по Минску), когда последнее задание дня выполнено
  // Разбор ошибок последней попытки: урок или экзамен → [когда, [вопрос, мой вариант в исходном порядке][]]
  mistakes: Record<string, [at: number, items: [qid: string, picked: number][]]>;
  dailyCount: number; // сколько заданий дня выполнено всего
  badges: Record<string, number>; // достижение → когда получено
}

const EMPTY: State = { academy: null, xp: 0, streak: { day: '', n: 0 }, lessons: {}, practice: {}, exams: {}, events: [], notes: {}, crashes: [], review: {}, daily: 0, mistakes: {}, dailyCount: 0, badges: {} };

const KEYS = { main: 'learn_main', lessons: 'learn_lessons', events: 'learn_events', notes: 'journal', review: 'learn_review', mistakes: 'learn_mistakes' };

// Тренировка ошибок: ошибка → повтор через 1 день; верно → через 3, потом через 7; ещё раз верно — выучено.
const REVIEW_DAYS = [1, 3, 7];
const MAX_REVIEW = 150;
const MAX_MISTAKES_JSON = 3800;
// Дни считаем по Минску — как задание дня: новый день начинается в полночь, а не в 03:00 (UTC).
const dayNo = (t = Date.now()) => dailyDay(t);
export const reviewDue = (r: State['review']) => Object.keys(r).filter((id) => r[id][1] <= dayNo());
const MAX_EVENTS = 40;
const MAX_NOTES = 25;

const minskDate = (t: number) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const today = () => minskDate(Date.now());

function bumpStreak(s: State['streak']): State['streak'] {
  const d = today();
  if (s.day === d) return s;
  const yesterday = minskDate(Date.now() - 86400e3);
  return { day: d, n: s.day === yesterday ? s.n + 1 : 1 };
}

export const LEVELS = ['Новичок', 'Ученик', 'Стажёр', 'Трейдер', 'Профи', 'Мастер'];
export function levelOf(xp: number) {
  const i = Math.min(LEVELS.length - 1, Math.floor(xp / 600));
  return { n: i + 1, title: LEVELS[i], into: xp - i * 600, need: 600 };
}

interface LearnContext {
  state: State;
  ready: boolean;
  setAcademy(on: boolean): void;
  startPractice(lessonId: string, score: number): void;
  completeLesson(lessonId: string, score: number): void;
  recordExam(moduleId: string, score: number, extern: boolean): void;
  setNote(historyId: string, note: JournalNote | null): void;
  markCrash(id: string): void;
  addXp(n: number): void;
  // Ответы с первой попытки: из уроков и экзаменов ('learn') или из самой тренировки ('review').
  recordAnswers(results: { id: string; ok: boolean }[], source: 'learn' | 'review'): void;
  // Сохранить разбор ошибок попытки (урок 'm1-l1' или экзамен 'exam:m1'). Без ошибок — разбор удаляется.
  saveMistakes(sourceId: string, results: { id: string; ok: boolean; picked: string }[]): void;
  unlockBadges(ids: string[]): void;
  moduleOpen(moduleId: string): boolean; // бонусные модули — только с полным доступом
  // Доступы (с учётом режима академии и владельца)
  lessonOpen(lessonId: string): boolean;
  examOpen(moduleId: string): boolean;
  retakeIn(moduleId: string): number; // мс до пересдачи, 0 — можно
  futuresOpen: boolean;
  academyOn: boolean; // режим академии включён (у владельца всегда выключен)
}

const Ctx = createContext<LearnContext | null>(null);

export function useLearn() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLearn вне LearnProvider');
  return v;
}

export function LearnProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    Promise.all([loadCourse(), storageGet(KEYS.main), storageGet(KEYS.lessons), storageGet(KEYS.events), storageGet(KEYS.notes), storageGet(KEYS.review), storageGet(KEYS.mistakes)]).then(([, main, lessons, events, notes, review, mistakes]) => {
      const parse = <T,>(s: string | null, fallback: T): T => {
        try {
          return s ? (JSON.parse(s) as T) : fallback;
        } catch {
          return fallback;
        }
      };
      setState((cur) => ({
        ...EMPTY,
        ...parse(main, {}),
        lessons: parse(lessons, {}),
        // события, пришедшие до загрузки, не теряем
        events: [...parse<StampedEvent[]>(events, []), ...cur.events].slice(-MAX_EVENTS),
        notes: parse(notes, {}),
        review: parse(review, {}),
        mistakes: parse(mistakes, {}),
      }));
      setReady(true);
    });
  }, []);

  // Сохраняем по частям: лимит CloudStorage — 4 КБ на ключ.
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const { academy, xp, streak, practice, exams, crashes, daily, dailyCount, badges } = state;
      storageSet(KEYS.main, JSON.stringify({ academy, xp, streak, practice, exams, crashes, daily, dailyCount, badges }));
      storageSet(KEYS.lessons, JSON.stringify(state.lessons));
      // События и заметки обрезаем по размеру: сверх лимита хранилища запись молча не проходит.
      const ev = state.events.slice(-fitCount([...state.events].reverse()));
      storageSet(KEYS.events, JSON.stringify(ev));
      const noteIds = Object.keys(state.notes).reverse(); // свежие — в конце
      const keep = noteIds.slice(0, fitCount(noteIds.map((id) => [id, state.notes[id]])));
      storageSet(KEYS.notes, JSON.stringify(Object.fromEntries(keep.reverse().map((id) => [id, state.notes[id]]))));
      storageSet(KEYS.review, JSON.stringify(state.review));
      storageSet(KEYS.mistakes, JSON.stringify(state.mistakes));
    }, 400);
  }, [state, ready]);

  useEffect(() => onTrack((e) => setState((s) => ({ ...s, events: [...s.events, e].slice(-MAX_EVENTS) }))), []);

  // Задание дня засчитывается само, как практика урока: +50 XP и продление серии.
  useEffect(() => {
    if (!ready) return;
    const day = dailyDay();
    if (state.daily === day || !practiceDone(dailyTask(day).check, dayStart(day), state.events)) return;
    setState((s) => (s.daily === day ? s : { ...s, daily: day, dailyCount: (s.dailyCount ?? 0) + 1, xp: s.xp + DAILY_XP, streak: bumpStreak(s.streak) }));
  }, [ready, state.events, state.daily]);

  const setAcademy = useCallback((on: boolean) => setState((s) => ({ ...s, academy: on })), []);

  const startPractice = useCallback((lessonId: string, score: number) => {
    setState((s) => (s.practice[lessonId] ? s : { ...s, practice: { ...s.practice, [lessonId]: { at: Date.now(), score } } }));
  }, []);

  const completeLesson = useCallback((lessonId: string, score: number) => {
    setState((s) => {
      if (s.lessons[lessonId]) return s;
      const practice = { ...s.practice };
      delete practice[lessonId];
      const xp = s.xp + XP.lesson + (score === 100 ? XP.perfectQuiz : 0);
      return { ...s, xp, practice, streak: bumpStreak(s.streak), lessons: { ...s.lessons, [lessonId]: { at: Date.now(), score } } };
    });
  }, []);

  const recordExam = useCallback((moduleId: string, score: number, extern: boolean) => {
    setState((s) => {
      const prev = s.exams[moduleId];
      const passed = score >= PASS_PCT;
      const firstPass = passed && !prev?.passed;
      return {
        ...s,
        xp: s.xp + (firstPass ? XP.exam : 0),
        streak: bumpStreak(s.streak),
        exams: {
          ...s.exams,
          [moduleId]: { best: Math.max(score, prev?.best ?? 0), lastAt: Date.now(), passed: passed || !!prev?.passed, extern: prev?.passed ? prev.extern : extern && passed },
        },
      };
    });
  }, []);

  const setNote = useCallback((historyId: string, note: JournalNote | null) => {
    setState((s) => {
      const notes = { ...s.notes };
      if (note && note.text.trim()) notes[historyId] = { text: note.text.trim().slice(0, 140), mood: note.mood };
      else delete notes[historyId];
      const keys = Object.keys(notes);
      for (const k of keys.slice(0, Math.max(0, keys.length - MAX_NOTES))) delete notes[k];
      return { ...s, notes };
    });
    if (note && note.text.trim()) track({ k: 'note' });
  }, []);

  const markCrash = useCallback((id: string) => {
    setState((s) => (s.crashes.includes(id) ? s : { ...s, xp: s.xp + 50, crashes: [...s.crashes, id] }));
    track({ k: 'crash', id });
  }, []);

  const addXp = useCallback((n: number) => setState((s) => ({ ...s, xp: s.xp + n })), []);

  const unlockBadges = useCallback((ids: string[]) => {
    setState((s) => {
      const fresh = ids.filter((id) => !s.badges?.[id]);
      if (!fresh.length) return s;
      const badges = { ...(s.badges ?? {}) };
      for (const id of fresh) badges[id] = Date.now();
      return { ...s, badges };
    });
  }, []);

  const saveMistakes = useCallback((sourceId: string, results: { id: string; ok: boolean; picked: string }[]) => {
    const items: [string, number][] = results
      .filter((r) => !r.ok)
      .map((r) => [r.id, findQuestion(r.id)?.options.indexOf(r.picked) ?? -1]);
    setState((s) => {
      const mistakes = { ...s.mistakes };
      if (items.length) mistakes[sourceId] = [Date.now(), items];
      else delete mistakes[sourceId];
      // Лимит хранилища Telegram — 4 КБ на ключ: старые разборы уходят первыми.
      const ids = Object.keys(mistakes).sort((a, b) => mistakes[b][0] - mistakes[a][0]);
      while (ids.length && JSON.stringify(mistakes).length > MAX_MISTAKES_JSON) delete mistakes[ids.pop()!];
      return { ...s, mistakes };
    });
  }, []);

  const recordAnswers = useCallback((results: { id: string; ok: boolean }[], source: 'learn' | 'review') => {
    setState((s) => {
      const review = { ...s.review };
      let xp = s.xp;
      const today = dayNo();
      for (const r of results) {
        if (!r.ok) review[r.id] = [0, today + REVIEW_DAYS[0]];
        else if (source === 'review' && review[r.id]) {
          xp += 5;
          const box = review[r.id][0] + 1;
          if (box >= REVIEW_DAYS.length) delete review[r.id];
          else review[r.id] = [box, today + REVIEW_DAYS[box]];
        }
      }
      // Не больше MAX_REVIEW вопросов: лишние — самые дальние по сроку.
      const ids = Object.keys(review).sort((a, b) => review[a][1] - review[b][1]);
      for (const id of ids.slice(MAX_REVIEW)) delete review[id];
      return { ...s, xp, review, streak: source === 'review' ? bumpStreak(s.streak) : s.streak };
    });
  }, []);

  const academyOn = state.academy === true && !isOwner;
  const fullAccess = useFullAccess();

  const value = useMemo<LearnContext>(() => {
    // Бонусные модули не блокируют следующие: их проходят только те, у кого есть доступ.
    // Новая глава, добавленная в середину пути, не закрывает главы тем, кто уже прошёл дальше.
    const progressedAfter = (i: number) => COURSE.slice(i + 1).some((m) => state.exams[m.id]?.passed || m.lessons.some((l) => state.lessons[l.id]));
    const modulePassedBefore = (moduleIndex: number) =>
      COURSE.slice(0, moduleIndex).every((m, i) => m.bonus || state.exams[m.id]?.passed || progressedAfter(i));
    const moduleOpen = (moduleId: string) => {
      const m = COURSE.find((x) => x.id === moduleId);
      return !!m && (!m.bonus || fullAccess);
    };
    const lessonOpen = (lessonId: string) => {
      const f = findLesson(lessonId);
      if (!f || !moduleOpen(f.module.id)) return false;
      if (f.lesson.bonus && !fullAccess) return false;
      if (!academyOn) return true;
      const mi = COURSE.indexOf(f.module);
      if (!modulePassedBefore(mi)) return false;
      return f.index === 0 || !!state.lessons[f.module.lessons[f.index - 1].id];
    };
    const examOpen = (moduleId: string) => {
      if (!moduleOpen(moduleId)) return false;
      if (!academyOn) return true;
      const m = COURSE.find((x) => x.id === moduleId);
      return !!m && requiredLessons(m).every((l) => state.lessons[l.id]);
    };
    const retakeIn = (moduleId: string) => {
      if (isOwner) return 0;
      const e = state.exams[moduleId];
      if (!e || e.passed) return 0;
      return Math.max(0, e.lastAt + RETAKE_MS - Date.now());
    };
    const riskModule = COURSE.find((m) => m.unlocks === 'futures');
    const futuresOpen = !academyOn || !riskModule || !!state.exams[riskModule.id]?.passed;
    return { academyOn, state, ready, setAcademy, startPractice, completeLesson, recordExam, setNote, markCrash, addXp, recordAnswers, saveMistakes, unlockBadges, moduleOpen, lessonOpen, examOpen, retakeIn, futuresOpen };
  }, [state, ready, academyOn, fullAccess, setAcademy, startPractice, completeLesson, recordExam, setNote, markCrash, addXp, recordAnswers, saveMistakes, unlockBadges]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
