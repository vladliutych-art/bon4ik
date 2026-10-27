// Поведение App снаружи: навигация, избранное, ссылки ?duel / ?share, экскурсии.
// Экраны заменены заглушками, которые запоминают свои props, — проверяем, что App им передаёт и как реагирует.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => {
  const props: Record<string, Props> = {};
  const store = new Map<string, string>();
  const state = {
    back: null as null | (() => void),
    listener: null as null | ((e: { k: string }) => void),
    errorScreen: '',
    review: { popup: null as unknown, close: () => {} },
    lessonOpen: true,
  };
  return { props, store, state };
});

vi.mock('./telegram', () => ({
  storageGet: (k: string) => Promise.resolve(h.store.get(k) ?? null),
  storageSet: (k: string, v: string) => {
    h.store.set(k, v);
  },
  setBackButton: (cb: (() => void) | null) => {
    h.state.back = cb;
  },
}));
vi.mock('./errors', () => ({
  // Ничего не возвращает, как и настоящая: App вызывает её прямо из useEffect.
  setErrorScreen: (s: string) => {
    h.state.errorScreen = s;
  },
}));
vi.mock('./learn/LearnProvider', () => ({ useLearn: () => ({ lessonOpen: () => h.state.lessonOpen }) }));
vi.mock('./review/ReviewProvider', () => ({ useReview: () => h.state.review }));
vi.mock('./learn/track', () => ({
  onTrack: (l: (e: { k: string }) => void) => {
    h.state.listener = l;
    return () => {
      if (h.state.listener === l) h.state.listener = null;
    };
  },
}));
vi.mock('./tour/steps', () => ({
  TOUR: [{ id: 'a', cta: 'ok' }, { id: 'b', wait: (e: { k: string }) => e.k === 'open-asset' }, { id: 'c', waitRoute: 'order' }],
  TOOLS_TOUR: [{ id: 't1' }, { id: 't2' }],
}));

// Заглушка экрана: показывает своё имя и запоминает последние props.
function stub(name: string) {
  return (p: Props) => {
    h.props[name] = p;
    return <div data-testid="screen">{name}</div>;
  };
}
vi.mock('./screens/Splash', () => ({
  Splash: (p: Props) => {
    h.props.Splash = p;
    return <div data-testid="splash" />;
  },
}));
vi.mock('./tour/Tour', () => ({
  Tour: (p: Props) => {
    h.props.Tour = p;
    return <div data-testid="tour">{`${p.step.id}:${p.index}/${p.total}`}</div>;
  },
}));
vi.mock('./components/BottomNav', () => ({ BottomNav: stubFor('BottomNav') }));
vi.mock('./components/AcademyAsk', () => ({ AcademyAsk: () => null }));
vi.mock('./components/BadgeWatcher', () => ({ BadgeWatcher: (p: Props) => ((h.props.BadgeWatcher = p), null) }));
vi.mock('./components/ReviewSheet', () => ({ ReviewSheet: stubFor('ReviewSheet') }));
vi.mock('./screens/Learn', () => ({ Learn: stubFor('Learn') }));
vi.mock('./screens/News', () => ({ News: stubFor('News') }));
vi.mock('./screens/Markets', () => ({ Markets: stubFor('Markets') }));
vi.mock('./screens/Onboarding', () => ({ Onboarding: stubFor('Onboarding') }));
vi.mock('./screens/Profile', () => ({ Profile: stubFor('Profile') }));
vi.mock('./screens/Calculator', () => ({ Calculator: stubFor('Calculator') }));
vi.mock('./screens/FindLevel', () => ({ FindLevel: stubFor('FindLevel') }));
vi.mock('./screens/WhatNext', () => ({ WhatNext: stubFor('WhatNext') }));
vi.mock('./screens/ExamScreen', () => ({ ExamScreen: stubFor('ExamScreen') }));
vi.mock('./screens/Journal', () => ({ Journal: stubFor('Journal') }));
vi.mock('./screens/ReadMoney', () => ({ ReadMoney: stubFor('ReadMoney') }));
vi.mock('./screens/LessonScreen', () => ({ LessonScreen: stubFor('LessonScreen') }));
vi.mock('./screens/Asset', () => ({ Asset: stubFor('Asset') }));
vi.mock('./screens/RefGuide', () => ({ RefGuide: stubFor('RefGuide') }));
vi.mock('./screens/Admin', () => ({ Admin: stubFor('Admin') }));
vi.mock('./screens/UidScreen', () => ({ UidScreen: stubFor('UidScreen') }));
vi.mock('./screens/Mistakes', () => ({ Mistakes: stubFor('Mistakes') }));
vi.mock('./screens/Crashes', () => ({ Crashes: stubFor('Crashes'), CrashScreen: stubFor('CrashScreen') }));
vi.mock('./screens/Duel', () => ({ Duels: stubFor('Duels'), Duel: stubFor('Duel') }));
vi.mock('./screens/Tournament', () => ({ Tournament: stubFor('Tournament') }));
vi.mock('./screens/WeekShare', () => ({ WeekShare: stubFor('WeekShare') }));
vi.mock('./screens/Games', () => ({ Games: stubFor('Games') }));
vi.mock('./screens/Glossary', () => ({ Glossary: stubFor('Glossary') }));
vi.mock('./screens/MyMistakes', () => ({ MyMistakes: stubFor('MyMistakes') }));
vi.mock('./screens/RealAccount', () => ({ RealAccount: stubFor('RealAccount') }));
vi.mock('./screens/Rating', () => ({ Rating: stubFor('Rating') }));
vi.mock('./screens/Replay', () => ({ Replay: stubFor('Replay') }));
vi.mock('./screens/Order', () => ({ Order: stubFor('Order') }));

// vi.mock поднимается выше объявлений, поэтому фабрика заглушек — функция-объявление (тоже поднимается).
function stubFor(name: string) {
  return stub(name);
}

import { App } from './App';

const p = (name: string) => h.props[name];
const shown = () => screen.queryAllByTestId('screen').map((e) => e.textContent);

async function start(search = '') {
  window.history.replaceState(null, '', `/${search}`);
  render(<App />);
  await act(async () => {}); // чтение хранилища
  act(() => p('Splash').onDone());
  await act(async () => {}); // ленивые экраны
}

const call = async (fn: () => unknown) => {
  await act(async () => {
    fn();
  });
};

beforeEach(() => {
  for (const k of Object.keys(h.props)) delete h.props[k];
  h.store.clear();
  h.state.back = null;
  h.state.listener = null;
  h.state.lessonOpen = true;
  h.state.review = { popup: null, close: () => {} };
});
afterEach(cleanup);

describe('старт', () => {
  it('без отметки onboarded показывает знакомство', async () => {
    await start();
    expect(shown()).toContain('Onboarding');
  });

  it('после знакомства открывает нужную вкладку и запоминает отметку', async () => {
    await start();
    await call(() => p('Onboarding').onDone(null, 'learn'));
    expect(h.store.get('onboarded')).toBe('1');
    expect(shown()).toContain('Learn');
  });

  it('знакомство может сразу открыть экран поверх вкладок', async () => {
    await start();
    await call(() => p('Onboarding').onDone({ name: 'uid' }));
    expect(shown()).toContain('UidScreen');
    await call(() => p('UidScreen').onBack());
    expect(shown()).toContain('Markets');
  });

  it('повреждённое избранное не ломает запуск', async () => {
    h.store.set('onboarded', '1');
    h.store.set('favorites', '{не json');
    await start();
    expect(shown()).toContain('Markets');
    expect([...p('Markets').favorites]).toEqual([]);
  });

  it('пока заставка — экранов нет', async () => {
    h.store.set('onboarded', '1');
    render(<App />);
    await act(async () => {});
    expect(screen.getByTestId('splash')).toBeTruthy();
    expect(shown()).toEqual([]);
  });
});

describe('навигация', () => {
  beforeEach(() => h.store.set('onboarded', '1'));

  it('вперёд и назад; «назад» на корне ничего не делает', async () => {
    await start();
    expect(h.state.back).toBeNull();
    await call(() => p('Markets').onOpen('spot', 'BTCUSDT'));
    expect(shown()).toContain('Asset');
    expect(typeof h.state.back).toBe('function');
    await call(() => h.state.back!());
    expect(shown()).toContain('Markets');
    expect(h.state.back).toBeNull();
    await call(() => p('Markets').onOpenLearn());
    expect(shown()).toContain('Learn');
  });

  it('урок заменяет текущий урок, а не копится в стеке', async () => {
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onLesson('l1'));
    await call(() => p('LessonScreen').onOpenLesson('l2'));
    expect(p('LessonScreen').lessonId).toBe('l2');
    await call(() => p('LessonScreen').onExam('m1'));
    expect(p('ExamScreen').moduleId).toBe('m1');
    expect(p('ExamScreen').extern).toBe(false);
    await call(() => p('ExamScreen').onBack());
    expect(shown()).toContain('Learn');
  });

  it('«Выполнить задание»: рынки сбрасывают стек и выбирают рынок', async () => {
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onLesson('l1'));
    await call(() => p('LessonScreen').onGo({ to: 'markets', market: 'fut' }));
    expect(shown()).toContain('Markets');
    expect(p('Markets').initialMarket).toBe('fut');
    expect(h.state.back).toBeNull();
  });

  it('«Выполнить задание»: монета и прочие экраны открываются поверх', async () => {
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onGo({ to: 'asset', market: 'spot', symbol: 'ETHUSDT' }));
    expect(p('Asset').symbol).toBe('ETHUSDT');
    await call(() => p('Asset').onBack());
    await call(() => p('Learn').onGo({ to: 'calculator' }));
    expect(shown()).toContain('Calculator');
  });

  it('новость с закрытым уроком ведёт на вкладку обучения', async () => {
    h.state.lessonOpen = false;
    await start();
    await call(() => p('BottomNav').onChange('news'));
    await call(() => p('News').onLesson('l9'));
    expect(shown()).toContain('Learn');
  });

  it('экран для отчёта об ошибке — имя вкладки или экрана', async () => {
    await start();
    expect(h.state.errorScreen).toBe('markets');
    await call(() => p('Markets').onOpen('fut', 'SOLUSDT'));
    expect(h.state.errorScreen).toBe('asset');
  });

  it('разбор сделки из журнала не предлагает открыть журнал ещё раз', async () => {
    h.state.review = { popup: { id: 'x' }, close: vi.fn() };
    await start();
    expect(typeof p('ReviewSheet').onJournal).toBe('function');
    await call(() => p('ReviewSheet').onJournal());
    expect(h.state.review.close).toHaveBeenCalled();
    expect(p('ReviewSheet').onJournal).toBeUndefined();
  });
});

describe('избранное', () => {
  beforeEach(() => h.store.set('onboarded', '1'));

  it('переключается и сохраняется', async () => {
    await start();
    await call(() => p('Markets').onOpen('spot', 'BTCUSDT'));
    expect(p('Asset').favorite).toBe(false);
    await call(() => p('Asset').onToggleFavorite());
    expect(p('Asset').favorite).toBe(true);
    expect(JSON.parse(h.store.get('favorites')!)).toEqual(['spot:BTCUSDT']);
    await call(() => p('Asset').onToggleFavorite());
    expect(JSON.parse(h.store.get('favorites')!)).toEqual([]);
  });

  it('владелец может сбросить избранное и знакомство', async () => {
    h.store.set('favorites', '["spot:BTCUSDT"]');
    await start();
    await call(() => p('BottomNav').onChange('profile'));
    await call(() => p('Profile').owner.resetFavorites());
    expect(h.store.get('favorites')).toBe('[]');
    await call(() => p('Profile').owner.showOnboarding());
    expect(h.store.get('onboarded')).toBe('0');
    expect(shown()).toContain('Onboarding');
  });
});

describe('ссылки ?duel и ?share', () => {
  beforeEach(() => h.store.set('onboarded', '1'));

  it('?duel с верным id открывает дуэль один раз', async () => {
    await start('?duel=abcde12345');
    expect(p('Duel').id).toBe('abcde12345');
    await call(() => p('Duel').onBack());
    expect(shown()).toContain('Markets');
  });

  it('?duel с неверным id игнорируется', async () => {
    await start('?duel=../../x');
    expect(shown()).toContain('Markets');
    expect(p('Duel')).toBeUndefined();
  });

  it('?share=week открывает «Мою неделю», другие значения — нет', async () => {
    await start('?share=week');
    expect(shown()).toContain('WeekShare');
    cleanup();
    await start('?share=month');
    expect(shown()).toContain('Markets');
  });

  it('ссылка не срабатывает, пока идёт знакомство', async () => {
    h.store.delete('onboarded');
    await start('?duel=abcde12345');
    expect(shown()).toContain('Onboarding');
    expect(p('Duel')).toBeUndefined();
  });
});

describe('экскурсия по приложению', () => {
  beforeEach(() => {
    h.store.set('onboarded', '1');
    h.store.set('tools_tour', '1');
  });

  it('кнопка, действие и экран проводят по шагам; в конце — вкладка обучения', async () => {
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onTour());
    expect(screen.getByTestId('tour').textContent).toBe('a:0/3');
    expect(shown()).toContain('Markets');
    // Двойное нажатие не пролистывает два шага: второе приходит уже на шаг, который ждёт действия.
    await call(() => p('Tour').onNext());
    expect(screen.getByTestId('tour').textContent).toBe('b:1/3');
    await call(() => h.state.listener!({ k: 'other' }));
    await new Promise((r) => setTimeout(r, 700));
    expect(screen.getByTestId('tour').textContent).toBe('b:1/3');
    await call(() => h.state.listener!({ k: 'open-asset' }));
    await waitFor(() => expect(screen.getByTestId('tour').textContent).toBe('c:2/3'));
    await call(() => p('Markets').onOpen('spot', 'BTCUSDT'));
    await call(() => p('Asset').onTrade('buy'));
    await waitFor(() => expect(screen.queryByTestId('tour')).toBeNull());
    expect(h.store.get('tour_done')).toBe('1');
    expect(shown()).toContain('Learn');
  });

  it('«Пропустить» завершает без перехода на обучение', async () => {
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onTour());
    await call(() => p('Tour').onSkip());
    expect(screen.queryByTestId('tour')).toBeNull();
    expect(h.store.get('tour_done')).toBe('1');
    expect(shown()).toContain('Markets');
  });

  it('экскурсия по инструментам: сама на первой монете и заканчивается при уходе с неё', async () => {
    h.store.set('tour_done', '1');
    h.store.delete('tools_tour');
    await start();
    await call(() => p('Markets').onOpen('spot', 'BTCUSDT'));
    await waitFor(() => expect(screen.getByTestId('tour').textContent).toBe('t1:0/2'), { timeout: 3000 });
    expect(p('Tour').label).toBe('Инструменты');
    await call(() => p('Asset').onBack());
    expect(screen.queryByTestId('tour')).toBeNull();
    expect(h.store.get('tools_tour')).toBe('1');
    expect(h.store.get('tour_done')).toBe('1');
  });

  it('пока знакомство не пройдено, экскурсия по инструментам не стартует', async () => {
    h.store.delete('tools_tour');
    await start();
    await call(() => p('Markets').onOpen('spot', 'BTCUSDT'));
    await new Promise((r) => setTimeout(r, 1700));
    expect(screen.queryByTestId('tour')).toBeNull();
  });

  it('пока идёт экскурсия, значки и разбор не всплывают', async () => {
    h.state.review = { popup: { id: 'x' }, close: () => {} };
    await start();
    await call(() => p('Markets').onOpenLearn());
    await call(() => p('Learn').onTour());
    expect(p('BadgeWatcher').paused).toBe(true);
    expect(shown()).not.toContain('ReviewSheet');
  });
});
