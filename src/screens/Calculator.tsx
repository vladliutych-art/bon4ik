import { useState } from 'react';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { track } from '../learn/track';
import { haptic, hapticNotify } from '../telegram';
import './learn.css';

interface Task {
  equity: number;
  riskPct: number;
  asset: string;
  entry: number;
  stop: number;
  dp: number;
}

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

function newTask(): Task {
  const [asset, base, dp] = pick<[string, number, number]>([
    ['BTC', 80000, 0],
    ['ETH', 2400, 1],
    ['SOL', 100, 2],
  ]);
  const entry = Number((base * (0.9 + Math.random() * 0.2)).toFixed(dp));
  const dist = pick([1, 1.5, 2, 2.5, 3, 4, 5]) / 100;
  return { equity: pick([5000, 10000, 20000, 50000]), riskPct: pick([0.5, 1, 1.5, 2]), asset, entry, stop: Number((entry * (1 - dist)).toFixed(dp)), dp };
}

function solve(t: Task) {
  const risk = (t.equity * t.riskPct) / 100;
  const dist = (t.entry - t.stop) / t.entry;
  const size = risk / dist;
  return { risk, dist, size, qty: size / t.entry };
}

// Тренажёр: размер позиции под заданный риск.
export function Calculator({ onBack }: { onBack(): void }) {
  const [task, setTask] = useState(newTask);
  const [answer, setAnswer] = useState('');
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<'ask' | 'right' | 'wrong' | 'reveal'>('ask');
  const [solved, setSolved] = useState(0);
  const s = solve(task);

  const check = () => {
    const v = parseFloat(answer.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(v)) return;
    if (Math.abs(v - s.size) / s.size <= 0.02) {
      hapticNotify('success');
      setState('right');
      setSolved((n) => n + 1);
      track({ k: 'calc' });
    } else {
      hapticNotify('error');
      const t = tries + 1;
      setTries(t);
      setState(t >= 2 ? 'reveal' : 'wrong');
    }
  };

  const next = () => {
    haptic();
    setTask(newTask());
    setAnswer('');
    setTries(0);
    setState('ask');
  };

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Калькулятор позиции" subtitle={`Тренажёр · решено задач: ${solved}`} />
      <div className="scroll ls-body">
        <div className="card calc-task">
          <div className="ls-practice-label">Задача</div>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>
            Вы покупаете {task.asset}. Каким должен быть объём позиции, чтобы при срабатывании стопа потерять ровно заданный риск?
          </p>
          <dl>
            <dt>Счёт</dt>
            <dd>{fmtNum(task.equity, 0)} USDT</dd>
            <dt>Риск на сделку</dt>
            <dd>{task.riskPct}%</dd>
            <dt>Вход</dt>
            <dd>{fmtNum(task.entry, task.dp)}</dd>
            <dt>Стоп-лосс</dt>
            <dd>{fmtNum(task.stop, task.dp)}</dd>
          </dl>
        </div>

        <label className="or-field">
          <span>Объём позиции, USDT</span>
          <input
            className="num"
            inputMode="decimal"
            placeholder="ваш ответ"
            value={answer}
            disabled={state === 'right' || state === 'reveal'}
            onChange={(e) => setAnswer(e.target.value)}
          />
        </label>

        {state === 'wrong' && <div className="qz-explain is-bad">Пока неверно — осталась 1 попытка. Подсказка: сначала найдите риск в USDT, потом расстояние до стопа в процентах.</div>}
        {(state === 'right' || state === 'reveal') && (
          <>
            <div className={`qz-explain ${state === 'right' ? 'is-good' : ''}`}>{state === 'right' ? 'Верно! Допуск ±2%.' : 'Разберём решение:'}</div>
            <div className="calc-solution">
              {`Риск = ${fmtNum(task.equity, 0)} × ${task.riskPct}% = ${fmtNum(s.risk, 2)} USDT
До стопа = (${fmtNum(task.entry, task.dp)} − ${fmtNum(task.stop, task.dp)}) ÷ ${fmtNum(task.entry, task.dp)} = ${fmtNum(s.dist * 100, 2)}%
Объём = ${fmtNum(s.risk, 2)} ÷ ${fmtNum(s.dist * 100, 2)}% = ${fmtNum(s.size, 2)} USDT
Это ≈ ${s.qty.toPrecision(4)} ${task.asset}`}
            </div>
          </>
        )}
      </div>
      <div className="bottombar">
        {state === 'right' || state === 'reveal' ? (
          <button className="btn btn-accent btn-block" onClick={next}>
            Следующая задача
          </button>
        ) : (
          <button className="btn btn-accent btn-block" disabled={!answer.trim()} onClick={check}>
            Проверить
          </button>
        )}
      </div>
    </div>
  );
}
