// Тест урока и экзамена: ответы без подсказок → итог → изучение и исправление ошибок → разбор.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../learn/types';

const h = vi.hoisted(() => ({ owner: false, notify: [] as string[] }));
vi.mock('../access', () => ({
  get isOwner() {
    return h.owner;
  },
}));
vi.mock('../telegram', () => ({ haptic: () => {}, hapticNotify: (t: string) => h.notify.push(t) }));
vi.mock('../learn/content', () => ({
  findCard: (id: string) => (id === 'missing' ? undefined : { card: { title: `Карточка ${id}` }, lesson: { title: `Урок ${id}` } }),
}));
vi.mock('./VideoSheet', () => ({ VideoButton: (p: { id: string; label: string }) => <i>{`${p.label}:${p.id}`}</i> }));
vi.mock('./CardView', () => ({ CardView: (p: { card: { title: string } }) => <div data-testid="card">{p.card.title}</div> }));
vi.mock('./MistakeList', () => ({
  MistakeList: (p: { items: { q: Question; picked: string | null }[] }) => (
    <ul data-testid="review">
      {p.items.map((i) => (
        <li key={i.q.id}>{`${i.q.id}=${i.picked ?? '∅'}`}</li>
      ))}
    </ul>
  ),
}));

import { Quiz } from './Quiz';

const q = (id: string, correct: number, cardId = `c-${id}`): Question => ({ id, text: `Вопрос ${id}`, options: ['А0', 'Б1', 'В2'], correct, explain: `Почему ${id}`, cardId });
const QS = [q('q1', 0), q('q2', 1), q('q3', 2)];

function setup(props: Partial<{ questions: Question[]; mode: 'lesson' | 'exam'; passPct: number }> = {}) {
  const onScored = vi.fn();
  const onComplete = vi.fn();
  const onAnswered = vi.fn();
  render(<Quiz questions={props.questions ?? QS} mode={props.mode ?? 'lesson'} passPct={props.passPct} onScored={onScored} onComplete={onComplete} onAnswered={onAnswered} />);
  return { onScored, onComplete, onAnswered };
}

const pick = (k: number) => fireEvent.click(screen.getAllByRole('radio')[k]);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
// Ответить на все вопросы по порядку: picks[k] — номер варианта.
function answerAll(picks: number[]) {
  for (const p of picks) {
    pick(p);
    click(/Ответить|Завершить тест/);
  }
}

beforeEach(() => {
  h.owner = false;
  h.notify = [];
});
afterEach(cleanup);

describe('ответы', () => {
  it('без выбора дальше не пройти; подсказок нет', () => {
    setup();
    expect((screen.getByRole('button', { name: 'Ответить' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('Почему q1')).toBeNull();
    expect(screen.getByText('Вопрос 1 из 3')).toBeTruthy();
  });

  it('последний вопрос — «Завершить тест»; итог и ответы уходят наверх один раз', () => {
    const { onScored, onAnswered } = setup();
    answerAll([0, 0, 2]);
    expect(onScored).toHaveBeenCalledTimes(1);
    expect(onScored).toHaveBeenCalledWith(67);
    expect(onAnswered).toHaveBeenCalledWith([
      { id: 'q1', ok: true, picked: 'А0' },
      { id: 'q2', ok: false, picked: 'А0' },
      { id: 'q3', ok: true, picked: 'В2' },
    ]);
    expect(screen.getByText('67%')).toBeTruthy();
  });

  it('один вопрос — граница: сразу «Завершить тест»', () => {
    const { onScored } = setup({ questions: [q('only', 1)] });
    expect(screen.getByRole('button', { name: 'Завершить тест' })).toBeTruthy();
    pick(1);
    click('Завершить тест');
    expect(onScored).toHaveBeenCalledWith(100);
  });

  it('владелец видит ключ ответов по галочке', () => {
    h.owner = true;
    setup();
    expect(screen.queryByText('Почему q1')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Почему q1')).toBeTruthy();
  });

  it('пустой список вопросов падает (известное поведение, не исправлено намеренно)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => setup({ questions: [] })).toThrow();
  });
});

describe('итог', () => {
  it('урок без ошибок: «Продолжить» завершает', () => {
    const { onComplete } = setup();
    answerAll([0, 1, 2]);
    expect(screen.getByText('Без единой ошибки. Отличная работа!')).toBeTruthy();
    expect(h.notify.at(-1)).toBe('success');
    click('Продолжить');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('экзамен: ровно проходной балл — успех, ниже — ошибка', () => {
    const four = [q('a', 0), q('b', 0), q('c', 0), q('d', 0), q('e', 0)];
    setup({ questions: four, mode: 'exam', passPct: 80 });
    answerAll([0, 0, 0, 0, 1]);
    expect(h.notify.at(-1)).toBe('success');
    expect(screen.getByText(/проходной 80%/)).toBeTruthy();
    cleanup();
    setup({ questions: four, mode: 'exam', passPct: 80 });
    answerAll([0, 0, 0, 1, 1]);
    expect(h.notify.at(-1)).toBe('error');
  });

  it('урок с ошибками — предупреждение и путь к ошибкам без правильных ответов', () => {
    setup();
    answerAll([1, 1, 0]);
    expect(h.notify.at(-1)).toBe('warning');
    expect(screen.getByText('Путь к ошибкам')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Изучить' })).toHaveLength(2);
    expect(screen.queryByText('Почему q1')).toBeNull();
  });

  it('изучить карточку и вернуться: отмечена «Изучено»', () => {
    setup();
    answerAll([1, 1, 2]);
    click('Изучить');
    expect(screen.getByTestId('card').textContent).toBe('Карточка c-q1');
    expect(screen.getByText('Урок «Урок c-q1»')).toBeTruthy();
    click('Изучил, вернуться к тесту');
    expect(screen.getByRole('button', { name: 'Изучено ✓' })).toBeTruthy();
  });

  it('карточка не найдена — понятное сообщение, а не падение', () => {
    setup({ questions: [q('x', 0, 'missing')] });
    answerAll([1]);
    expect(screen.getByText('Тема: материал урока')).toBeTruthy();
    click('Изучить');
    expect(screen.getByText('Карточка не найдена')).toBeTruthy();
  });
});

describe('исправление ошибок', () => {
  it('верно с первого раза → объяснение → дальше → разбор → завершение', () => {
    const { onComplete, onScored } = setup();
    answerAll([1, 0, 2]); // ошибки в q1 и q2
    click('Исправить ошибки');
    expect(screen.getByText('Исправление 1 из 2')).toBeTruthy();
    pick(0);
    click('Проверить');
    expect(screen.getByText(/Верно! Почему q1/)).toBeTruthy();
    expect(screen.getAllByRole('radio').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    click('Следующая ошибка');
    expect(screen.getByText('Исправление 2 из 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Проверить' }) as HTMLButtonElement).disabled).toBe(true);
    pick(1);
    click('Проверить');
    click('Готово');
    // Разбор: сначала ошибки с первым ответом, потом верные.
    expect(screen.getByTestId('review').textContent).toBe('q1=Б1q2=А0q3=В2');
    click('Продолжить');
    expect(onComplete).toHaveBeenCalledTimes(1);
    // Итог — по первой попытке: исправления его не меняют.
    expect(onScored).toHaveBeenCalledTimes(1);
    expect(onScored).toHaveBeenCalledWith(33);
  });

  it('три неверные попытки — правильный ответ открывается', () => {
    setup({ questions: [q('z', 2)] });
    answerAll([0]);
    click('Исправить ошибки');
    pick(0);
    click('Проверить');
    expect(screen.getByText(/Осталось попыток: 2/)).toBeTruthy();
    pick(1);
    click('Проверить');
    expect(screen.getByText(/Осталось попыток: 1/)).toBeTruthy();
    expect(screen.getByText('Видео-разбор:z')).toBeTruthy();
    pick(0);
    click('Проверить');
    expect(screen.getByText(/Правильный ответ отмечен. Почему z/)).toBeTruthy();
    expect(screen.getAllByRole('radio')[2].className).toContain('is-key');
    click('Готово');
    expect(screen.getByText('Разбор ответов')).toBeTruthy();
  });

  it('видео-разбор — только после ответа при исправлении, не во время теста', () => {
    setup({ questions: [q('z', 2)] });
    expect(screen.queryByText(/Видео-разбор/)).toBeNull();
    answerAll([0]);
    click('Исправить ошибки');
    expect(screen.queryByText(/Видео-разбор/)).toBeNull();
    pick(2);
    click('Проверить');
    expect(screen.getByText('Видео-разбор:z')).toBeTruthy();
  });

  it('счётчик попыток сбрасывается на следующей ошибке', () => {
    setup({ questions: [q('a', 0), q('b', 0)] });
    answerAll([1, 1]);
    click('Исправить ошибки');
    pick(2);
    click('Проверить');
    pick(0);
    click('Проверить');
    click('Следующая ошибка');
    pick(2);
    click('Проверить');
    expect(screen.getByText(/Осталось попыток: 2/)).toBeTruthy();
  });

  it('после неверной попытки можно снова изучить тему и вернуться к тому же вопросу', () => {
    setup({ questions: [q('a', 0), q('b', 0)] });
    answerAll([1, 1]);
    click('Исправить ошибки');
    pick(2);
    click('Проверить');
    click('Изучить тему ещё раз');
    click('Изучил, вернуться к тесту');
    expect(screen.getByText('Исправление 1 из 2')).toBeTruthy();
    expect(screen.getByText(/Осталось попыток: 2/)).toBeTruthy();
  });

  it('без ошибок можно посмотреть разбор и продолжить', () => {
    const { onComplete } = setup();
    answerAll([0, 1, 2]);
    click('Посмотреть ответы с объяснениями');
    expect(screen.getByText('Все ответы верные — вот почему.')).toBeTruthy();
    click('Продолжить');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
