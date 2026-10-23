import { useCallback, useEffect, useState } from 'react';
import { api } from '../account/api';
import { TopBar } from '../components/TopBar';
import { fmtNum } from '../format';
import { confirmDialog, hapticNotify } from '../telegram';
import './profile.css';

interface User {
  tg_id: number;
  username: string | null;
  first_name: string | null;
  last_seen: string;
  created_at: string;
  can_write: boolean;
  digest: boolean;
  xp: number;
  lessons: number;
  equity: number | null;
  academy: boolean | null;
  uid: string | null;
  uid_status: string;
  referred_by: number | null;
}

interface Request {
  id: number;
  tg_id: number;
  uid: string;
  status: string;
  created_at: string;
  decided_at: string | null;
}

interface Data {
  stats: { total: number; active7d: number; partners: number; reachable: number };
  users: User[];
  pending: Request[];
  decided: Request[];
  broadcasts: { id: number; kind: string; text: string; created_at: string; sent: number; failed: number }[];
  funnel: { id: string; label: string; n: number }[];
  real: { on: boolean; keys: number };
  errors: { msg: string; count: number; users: number; last: string; screen: string | null; platform: string | null; stack: string | null }[];
}

type Tab = 'requests' | 'users' | 'broadcast' | 'errors';

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
  if (m < 2) return 'сейчас';
  if (m < 60) return `${m} мин назад`;
  if (m < 48 * 60) return `${Math.round(m / 60)} ч назад`;
  return `${Math.round(m / 1440)} дн назад`;
};

const who = (u?: Pick<User, 'first_name' | 'username' | 'tg_id'>, id?: number) =>
  u ? `${u.first_name || 'Без имени'}${u.username ? ` @${u.username}` : ''}` : `id ${id}`;

export function Admin({ onBack }: { onBack(): void }) {
  const [tab, setTab] = useState<Tab>('requests');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<Data>('admin')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const byId = new Map(data?.users.map((u) => [u.tg_id, u]));

  return (
    <div className="screen">
      <TopBar
        onBack={onBack}
        title="Админ-панель"
        subtitle={data ? `${data.stats.total} польз. · ${data.stats.active7d} за неделю · ${data.stats.partners} партнёров` : 'Загрузка…'}
        right={
          <button className="btn" style={{ height: 36, fontSize: 13 }} onClick={load}>
            Обновить
          </button>
        }
      />
      <div className="seg" role="tablist" style={{ margin: '0 16px 8px' }}>
        <button role="tab" aria-selected={tab === 'requests'} onClick={() => setTab('requests')}>
          Заявки{data?.pending.length ? ` · ${data.pending.length}` : ''}
        </button>
        <button role="tab" aria-selected={tab === 'users'} onClick={() => setTab('users')}>
          Люди
        </button>
        <button role="tab" aria-selected={tab === 'broadcast'} onClick={() => setTab('broadcast')}>
          Рассылка
        </button>
        <button role="tab" aria-selected={tab === 'errors'} onClick={() => setTab('errors')}>
          Ошибки{data?.errors.length ? ` · ${data.errors.length}` : ''}
        </button>
      </div>
      <div className="scroll" style={{ padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {error && <div className="state">{error}</div>}
        {!data && !error && <div className="state">Загружаем…</div>}
        {data && tab === 'requests' && <Requests data={data} byId={byId} onChanged={load} />}
        {data && tab === 'users' && (
          <>
            <RealSwitch real={data.real} onChanged={load} />
            <Funnel steps={data.funnel} />
            <Users users={data.users} />
          </>
        )}
        {data && tab === 'errors' && <Errors list={data.errors} />}
        {data && tab === 'broadcast' && <Broadcast data={data} onSent={load} />}
      </div>
    </div>
  );
}

function Requests({ data, byId, onChanged }: { data: Data; byId: Map<number, User>; onChanged(): void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const decide = async (r: Request, ok: boolean) => {
    const u = byId.get(r.tg_id);
    if (!(await confirmDialog(`${ok ? 'Подтвердить' : 'Отклонить'} UID ${r.uid} (${who(u, r.tg_id)})?`))) return;
    setBusy(r.id);
    try {
      await api('admin', { action: 'decide', id: r.id, ok });
      hapticNotify('success');
    } catch {
      hapticNotify('error');
    }
    setBusy(null);
    onChanged();
  };
  // Подсказка: этот UID уже подтверждён у другого пользователя.
  const twin = (r: Request) => data.users.find((u) => u.uid === r.uid && u.uid_status === 'approved' && u.tg_id !== r.tg_id);

  return (
    <>
      {data.pending.length === 0 && <div className="state">Новых заявок нет. Когда кто-то пришлёт UID, бот напишет вам с кнопками.</div>}
      {data.pending.map((r) => {
        const t = twin(r);
        return (
          <section key={r.id} className="card pf-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>{who(byId.get(r.tg_id), r.tg_id)}</b>
              <span className="muted" style={{ fontSize: 12 }}>
                {ago(r.created_at)}
              </span>
            </div>
            <div className="num" style={{ fontSize: 18 }}>
              UID {r.uid}
            </div>
            {t && <div className="pf-error">Этот UID уже подтверждён у {who(t)}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-accent" style={{ flex: 1, height: 44 }} disabled={busy === r.id} onClick={() => decide(r, true)}>
                Подтвердить
              </button>
              <button className="btn" style={{ flex: 1, height: 44 }} disabled={busy === r.id} onClick={() => decide(r, false)}>
                Отклонить
              </button>
            </div>
          </section>
        );
      })}
      {data.decided.length > 0 && <h2 className="pf-h" style={{ marginTop: 8 }}>Недавние решения</h2>}
      {data.decided.map((r) => (
        <div key={r.id} className="ad-row">
          <span>{who(byId.get(r.tg_id), r.tg_id)}</span>
          <span className="num muted">{r.uid}</span>
          <span className={r.status === 'approved' ? 'up' : 'down'}>{r.status === 'approved' ? '✓' : '✕'}</span>
        </div>
      ))}
    </>
  );
}

// Общий выключатель реальной торговли: на случай сбоя у нас или на бирже.
function RealSwitch({ real, onChanged }: { real: Data['real']; onChanged(): void }) {
  const toggle = async () => {
    const on = !real.on;
    if (!(await confirmDialog(on ? 'Включить реальную торговлю для всех?' : 'Выключить реальную торговлю для всех? Новые ордера, закрытие и перенос стопов в BON4IK станут недоступны — только в приложении Bybit.'))) return;
    await api('admin', { action: 'real', on }).catch(() => {});
    onChanged();
  };
  return (
    <section className="card pf-section" aria-label="Реальная торговля">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b>💰 Реальная торговля: {real.on ? 'включена' : 'выключена'}</b>
        <button className={`btn ${real.on ? '' : 'btn-accent'}`} style={{ height: 36, fontSize: 13 }} onClick={toggle}>
          {real.on ? 'Выключить' : 'Включить'}
        </button>
      </div>
      <small className="muted">Подключено ключей: {real.keys}. Суммы на счетах пользователей здесь не видны.</small>
    </section>
  );
}

// Воронка: сколько людей дошло до каждого шага и где теряются.
function Funnel({ steps }: { steps: Data['funnel'] }) {
  const top = steps[0]?.n || 1;
  return (
    <section className="card pf-section" aria-label="Воронка">
      <h2 className="pf-h">Воронка</h2>
      {steps.map((s, i) => (
        <div key={s.id} className="ad-funnel">
          <span>{s.label}</span>
          <span className="num">
            {s.n}
            {i > 0 && <small className="muted"> · {Math.round((s.n / top) * 100)}%</small>}
          </span>
          <i style={{ width: `${(s.n / top) * 100}%` }} />
        </div>
      ))}
    </section>
  );
}

function Errors({ list }: { list: Data['errors'] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!list.length) return <div className="state">За 30 дней ошибок не было 🎉</div>;
  return (
    <>
      {list.map((e) => (
        <section key={e.msg} className="card ad-user" onClick={() => setOpen(open === e.msg ? null : e.msg)}>
          <b style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{e.msg}</b>
          <div className="muted ad-meta">
            <span>{e.count} раз</span>
            <span>{e.users} польз.</span>
            <span>{ago(e.last)}</span>
            {e.screen && <span>экран: {e.screen}</span>}
            {e.platform && <span>{e.platform}</span>}
          </div>
          {open === e.msg && e.stack && <pre className="ad-stack">{e.stack}</pre>}
        </section>
      ))}
    </>
  );
}

const STATUS: Record<string, string> = { approved: 'партнёр', pending: 'UID на проверке', rejected: 'UID отклонён', none: '' };

function Users({ users }: { users: User[] }) {
  const byId = new Map(users.map((u) => [u.tg_id, u]));
  return (
    <>
      {users.map((u) => (
        <section key={u.tg_id} className="card ad-user">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <b>{who(u)}</b>
            <span className="muted" style={{ fontSize: 12, flex: 'none' }}>
              {ago(u.last_seen)}
            </span>
          </div>
          <div className="muted ad-meta">
            <span>{u.xp} XP</span>
            <span>{u.lessons} уроков</span>
            {u.equity !== null && <span className="num">{fmtNum(u.equity, 0)} USDT</span>}
            {u.academy && <span>академия</span>}
            {STATUS[u.uid_status] && <span className={u.uid_status === 'approved' ? 'up' : undefined}>{STATUS[u.uid_status]}</span>}
            {!u.can_write && <span>бот не может писать</span>}
            {u.referred_by && <span>пригласил: {who(byId.get(u.referred_by), u.referred_by)}</span>}
          </div>
        </section>
      ))}
    </>
  );
}

function Broadcast({ data, onSent }: { data: Data; onSent(): void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const clean = text.trim();

  const send = async (test: boolean) => {
    if (!test && !(await confirmDialog(`Отправить это сообщение ${data.stats.reachable} пользователям? Отменить рассылку будет нельзя.`))) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await api<{ sent: number; failed: number }>('admin', { action: 'broadcast', text: clean, test });
      hapticNotify('success');
      setResult(test ? 'Пробное сообщение отправлено вам в бот' : `Отправлено: ${r.sent}, не доставлено: ${r.failed}`);
      if (!test) {
        setText('');
        onSent();
      }
    } catch (e) {
      hapticNotify('error');
      setResult((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <>
      <label className="pf-field">
        <span>Текст сообщения · получат {data.stats.reachable} из {data.stats.total}</span>
        <textarea value={text} maxLength={3500} onChange={(e) => setText(e.target.value)} placeholder="Например: вышла новая глава обучения…" />
      </label>
      {clean && (
        <section aria-label="Предпросмотр" className="ad-preview">
          <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
            Так увидят пользователи
          </div>
          <div className="ad-bubble">{clean}</div>
          <div className="ad-bubble-btn">Открыть BON4IK</div>
        </section>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" style={{ flex: 1, height: 44 }} disabled={!clean || busy} onClick={() => send(true)}>
          Отправить себе
        </button>
        <button className="btn btn-accent" style={{ flex: 1, height: 44 }} disabled={!clean || busy} onClick={() => send(false)}>
          Отправить всем
        </button>
      </div>
      {result && <div className="pf-done">{result}</div>}
      {data.broadcasts.length > 0 && <h2 className="pf-h" style={{ marginTop: 8 }}>Последние рассылки</h2>}
      {data.broadcasts.map((b) => (
        <div key={b.id} className="ad-row">
          <span className="ad-clip">{b.kind === 'digest' ? '☀️ Утреннее сообщение' : b.text}</span>
          <span className="muted">{ago(b.created_at)}</span>
          <span className="num">
            {b.sent}/{b.sent + b.failed}
          </span>
        </div>
      ))}
    </>
  );
}
