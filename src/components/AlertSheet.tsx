import { useState } from 'react';
import { useAccount } from '../account/AccountProvider';
import type { Category } from '../bybit/rest';
import { fmtNum } from '../format';
import { haptic, hapticNotify } from '../telegram';
import '../analysis/analysis.css';
import '../screens/profile.css';

const STEPS = [-10, -5, -3, -1, 1, 3, 5, 10];
const MAX = 10;

interface Props {
  category: Category;
  symbol: string;
  base: string;
  dp: number;
  price: number; // текущая цена
  onClose(): void;
}

// Ценовое оповещение: бот напишет, когда цена дойдёт до выбранной. Разовое.
export function AlertSheet({ category, symbol, base, dp, price, onClose }: Props) {
  const { me, offline, addAlert, delAlert } = useAccount();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const target = Number(value.replace(/\s/g, '').replace(',', '.'));
  const valid = target > 0 && Number.isFinite(target) && price > 0 && Math.abs(target / price - 1) > 0.0001;
  const change = valid ? (target / price - 1) * 100 : 0;
  const mine = me?.alerts.filter((a) => a.symbol === symbol && a.category === category) ?? [];
  const total = me?.alerts.length ?? 0;

  const add = async () => {
    setBusy(true);
    setMsg(null);
    const err = await addAlert({ category, symbol, base, dp, price: Number(target.toFixed(dp)), dir: target > price ? 'above' : 'below' });
    setBusy(false);
    hapticNotify(err ? 'error' : 'success');
    if (err) setMsg({ ok: false, text: err });
    else {
      setMsg({ ok: true, text: `Готово: напишу в боте, когда ${base} дойдёт до ${fmtNum(target, dp)}` });
      setValue('');
    }
  };

  return (
    <div className="hint-backdrop" onClick={onClose}>
      <div className="hint-sheet" role="dialog" aria-modal="true" aria-labelledby="al-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="al-title">🔔 Оповещение по {base}</h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Сейчас <b className="num" style={{ color: 'var(--text)' }}>{fmtNum(price, dp)}</b>. Бот напишет один раз, когда цена дойдёт до вашей.
        </p>
        {offline ? (
          <div className="state">Оповещения работают в приложении BON4IK внутри Telegram.</div>
        ) : (
          <>
            <label className="pf-field">
              <span>Цена оповещения</span>
              <input
                inputMode="decimal"
                autoComplete="off"
                placeholder={fmtNum(price, dp)}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setMsg(null);
                }}
              />
            </label>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              {STEPS.map((s) => (
                <button
                  key={s}
                  className="chip"
                  onClick={() => {
                    haptic();
                    setValue((price * (1 + s / 100)).toFixed(dp));
                    setMsg(null);
                  }}
                >
                  {s > 0 ? '+' : '−'}
                  {Math.abs(s)}%
                </button>
              ))}
            </div>
            {valid && (
              <p className="muted" style={{ fontSize: 13 }}>
                Сработает, когда цена {target > price ? 'поднимется' : 'опустится'} до {fmtNum(target, dp)} ({change > 0 ? '+' : '−'}
                {fmtNum(Math.abs(change), 2)}%).
              </p>
            )}
            <button className="btn btn-accent btn-block" style={{ height: 46 }} disabled={!valid || busy || !me || total >= MAX} onClick={add}>
              {total >= MAX ? `Уже ${MAX} оповещений — удалите лишние` : busy ? 'Ставим…' : 'Поставить оповещение'}
            </button>
            {msg && <div className={msg.ok ? 'pf-done' : 'pf-error'}>{msg.text}</div>}
            {mine.length > 0 && (
              <>
                <h3>Активные по {base}</h3>
                {mine.map((a) => (
                  <div key={a.id} className="ad-row">
                    <span className="num">
                      {a.dir === 'above' ? '▲' : '▼'} {fmtNum(a.price, a.dp)}
                    </span>
                    <span className="muted">{a.dir === 'above' ? 'при росте' : 'при падении'}</span>
                    <button className="an-q" aria-label={`Удалить оповещение ${fmtNum(a.price, a.dp)}`} onClick={() => delAlert(a.id)}>
                      ✕
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
        <button className="btn btn-block" style={{ height: 42 }} onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
