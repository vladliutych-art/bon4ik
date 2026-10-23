import { ReviewSheet } from '../components/ReviewSheet';
import { gradeTrade, reviewable } from '../review/grade';
import { useReview } from '../review/ReviewProvider';
import { useState } from 'react';
import { TopBar } from '../components/TopBar';
import { useDemo } from '../demo/DemoProvider';
import type { HistoryItem } from '../demo/model';
import { feeStats, tradeStats } from '../demo/stats';
import { fmtNum, fmtQty } from '../format';
import { useLearn, type JournalNote } from '../learn/LearnProvider';
import '../components/portfolio.css';
import './learn.css';

const MOODS = ['Спокойно', 'Уверенно', 'Страх', 'Жадность', 'FOMO', 'Скука'];

const KIND: Record<HistoryItem['kind'], string> = {
  buy: 'Покупка',
  sell: 'Продажа',
  open: 'Открытие',
  close: 'Закрытие',
  tp: 'Тейк-профит',
  sl: 'Стоп-лосс',
  liq: 'Ликвидация',
};

// Журнал сделок: заметка к каждой сделке + статистика торговли.
export function Journal({ onBack }: { onBack(): void }) {
  const { acc } = useDemo();
  const { state, setNote } = useLearn();
  if (!acc) return <div className="state">Загружаем…</div>;
  const st = tradeStats(acc);
  const fees = feeStats(acc);
  const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), 2)}`;

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Журнал и статистика" subtitle="Демо-счёт" />
      <div className="scroll ls-body">
        <div className="jr-stats num">
          <div>
            <small>Закрыто сделок</small>
            <b>{st.closed}</b>
          </div>
          <div>
            <small>Прибыльных</small>
            <b>{st.closed ? `${st.winRate.toFixed(0)}%` : '—'}</b>
          </div>
          <div>
            <small>Итог</small>
            <b className={st.total >= 0 ? 'up' : 'down'}>{st.closed ? signed(st.total) : '—'}</b>
          </div>
          <div>
            <small>Средняя прибыль</small>
            <b className="up">{st.avgWin ? signed(st.avgWin) : '—'}</b>
          </div>
          <div>
            <small>Средний убыток</small>
            <b className="down">{st.avgLoss ? signed(st.avgLoss) : '—'}</b>
          </div>
          <div>
            <small>Профит-фактор</small>
            <b>{st.profitFactor !== null ? st.profitFactor.toFixed(2) : '—'}</b>
          </div>
          <div>
            <small>Макс. просадка</small>
            <b className={st.maxDrawdown > 10 ? 'down' : ''}>{st.closed ? `${st.maxDrawdown.toFixed(1)}%` : '—'}</b>
          </div>
          <div>
            <small>Убытков подряд</small>
            <b className={st.lossStreak >= 3 ? 'down' : ''}>{st.lossStreak}</b>
          </div>
          <div>
            <small>В журнале</small>
            <b>{Object.keys(state.notes).length} зап.</b>
          </div>
        </div>

        <div className="card jr-fees">
          <div className="ls-practice-label">Комиссии</div>
          <p>
            Всего ушло на комиссии: <b className="num">{fmtNum(fees.total, 2)} USDT</b>
          </p>
          {fees.takerTrades > 0 && (
            <p>
              {fees.takerTrades} фьючерсных сделок прошли по рынку. Лимитными ордерами вы сэкономили бы ≈ <b className="num up">{fmtNum(fees.saving, 2)} USDT</b>.
            </p>
          )}
          <p className="muted">Фандинг в демо не начисляется. На реальной бирже его тоже стоит считать.</p>
        </div>

        {st.lossStreak >= 3 && (
          <div className="note">
            <span>Три убытка подряд. Сделайте паузу, перечитайте торговый план и проверьте риск на сделку.</span>
          </div>
        )}

        <h2 style={{ margin: '4px 0 0', fontSize: 15 }}>Сделки</h2>
        <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.45 }}>
          К каждой сделке запишите причину входа, план (стоп, цель) и эмоцию. Через месяц это лучший учебник — ваш собственный.
        </p>
        {acc.history.length === 0 && <div className="state">Сделок пока нет. Совершите первую сделку на вкладке «Рынки».</div>}
        <div className="pt-list">
          {acc.history.map((h) => (
            <Entry key={h.id} item={h} note={state.notes[h.id]} onSave={(n) => setNote(h.id, n)} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Entry({ item: h, note, onSave }: { item: HistoryItem; note?: JournalNote; onSave(n: JournalNote | null): void }) {
  const { ctxOf } = useReview();
  const [open, setOpen] = useState(false);
  const grade = reviewable(h) ? gradeTrade(h, ctxOf(h.id)).grade : null;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note?.text ?? '');
  const [mood, setMood] = useState(note?.mood);
  const [saved, setSaved] = useState(false);

  return (
    <div className="pt-card jr-note">
      <div className="pt-row">
        <b>
          {h.base}
          {h.side && <span className={`pt-badge ${h.side === 'long' ? 'is-up' : 'is-down'}`}>{h.side === 'long' ? 'ЛОНГ' : 'ШОРТ'}</span>}
        </b>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className={`pt-kind pt-kind--${h.kind}`}>{KIND[h.kind]}</span>
          {grade && (
            <button className={`rv-badge rv-badge--${grade}`} aria-label={`Разбор сделки: оценка ${grade}`} onClick={() => setOpen(true)}>
              {grade}
            </button>
          )}
        </span>
      </div>
      {open && <ReviewSheet item={h} onClose={() => setOpen(false)} />}
      <div className="pt-row pt-sub num">
        <span>
          {fmtQty(h.qty)} по {fmtNum(h.price, h.dp)}
        </span>
        {h.pnl !== undefined && <span className={h.pnl >= 0 ? 'up' : 'down'}>{(h.pnl >= 0 ? '+' : '−') + fmtNum(Math.abs(h.pnl), 2)} USDT</span>}
      </div>
      <div className="pt-time">{new Date(h.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>

      {h.note && (
        <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.45, color: '#c9ced6' }}>
          <span className="pt-badge" style={{ marginRight: 6 }}>План</span>
          {h.note}
        </p>
      )}
      {!editing && note && (
        <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.45, color: '#c9ced6' }}>
          {note.mood && <span className="pt-badge" style={{ marginRight: 6 }}>{note.mood}</span>}
          {note.text}
        </p>
      )}
      {editing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          <div className="jr-moods">
            {MOODS.map((m) => (
              <button key={m} className="chip" aria-pressed={mood === m} onClick={() => setMood(mood === m ? undefined : m)}>
                {m}
              </button>
            ))}
          </div>
          <textarea
            aria-label="Заметка к сделке"
            maxLength={140}
            placeholder="Причина входа, стоп, цель, что чувствовал…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-accent"
              style={{ height: 38, fontSize: 13, flex: 1 }}
              onClick={() => {
                onSave(text.trim() ? { text, mood } : null);
                setEditing(false);
                setSaved(true);
              }}
            >
              Сохранить
            </button>
            <button className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setEditing(false)}>
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <button className="pt-action" onClick={() => setEditing(true)}>
            {note ? 'Изменить заметку' : 'Добавить заметку'}
          </button>
          {saved && <span className="jr-saved">Сохранено</span>}
        </div>
      )}
    </div>
  );
}
