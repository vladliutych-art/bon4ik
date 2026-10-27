import { BADGES } from '../learn/achievements';
import { useLearn } from '../learn/LearnProvider';
import '../screens/learn.css';
import { useState } from 'react';
import { isOwner, useFullAccess } from '../access';
import { useAccount } from '../account/AccountProvider';
import { Icon } from '../components/Icon';
import { Portfolio, type PortfolioView } from '../components/Portfolio';
import { useDemo } from '../demo/DemoProvider';
import { equity } from '../demo/model';
import { fmtNum, fmtPct } from '../format';
import { confirmDialog, getPlatform, getUserId, getUserName, hapticNotify, openExternal } from '../telegram';
import { GamesStrip } from './Games';
import { ReadyCard } from '../components/ReadyCard';
import { PARTNER_PERKS } from './UidScreen';
import '../analysis/analysis.css';
import './profile.css';

export interface OwnerActions {
  showOnboarding(): void;
  showSplash(): void;
  resetFavorites(): void;
}

interface Props {
  onOpenGuide(): void;
  onOpenUid(): void;
  onOpenAdmin(): void;
  onOpenRating(): void;
  onOpenReal(): void;
  onOpenGames(): void;
  owner: OwnerActions;
}

export function Profile({ onOpenGuide, onOpenUid, onOpenAdmin, onOpenRating, onOpenReal, onOpenGames, owner }: Props) {
  const name = getUserName();
  const full = useFullAccess();
  const { me, partner } = useAccount();
  const approved = partner || me?.uidStatus === 'approved';
  return (
    <div className="screen">
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="pf-avatar" aria-hidden="true">
            {(name || 'Г').slice(0, 1).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              {name || 'Гость'}
              {isOwner && <span className="pf-owner">ВЛАДЕЛЕЦ</span>}
              {!isOwner && approved && <span className="pf-owner">ПАРТНЁР</span>}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {isOwner
                ? 'Полный доступ ко всем разделам'
                : approved
                  ? 'Партнёр BON4IK · бонусы открыты'
                  : name
                    ? 'Аккаунт Telegram'
                    : 'Откройте приложение в Telegram, чтобы сохранять прогресс'}
            </div>
          </div>
        </div>

        <GamesStrip onAll={onOpenGames} />

        <DemoAccount />

        <ReadyCard compact onOpen={onOpenReal} />

        <Achievements />

        {isOwner && <OwnerPanel actions={owner} onOpenAdmin={onOpenAdmin} />}

        {!isOwner && approved && (
          <section className="card pf-section pf-partner" aria-label="Партнёр BON4IK">
            <div className="pf-badge">
              <Icon name="star" size={18} fill /> Партнёр BON4IK
            </div>
            <ul className="pf-perks">
              {PARTNER_PERKS.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        )}

        {!full && (
          <section aria-label="Реальная торговля" className="pf-ref">
            <div style={{ fontFamily: 'var(--display)', fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>Готовы к реальной торговле?</div>
            <div style={{ fontSize: 13, lineHeight: 1.45, marginTop: 6 }}>
              Зарегистрируйтесь на Bybit по ссылке BON4IK и пришлите UID — откроются бонусы: +40 000 USDT к демо-счёту, +500 XP и бонусные главы обучения.
            </div>
            {me?.uidStatus === 'pending' && <div className="pf-status">UID {me.uid} на проверке — бонусы появятся сами</div>}
            <button className="btn btn-block pf-ref-main" onClick={onOpenGuide}>
              Инструкция: регистрация по ссылке
            </button>
            <button className="btn btn-block pf-ref-second" onClick={onOpenUid}>
              {me?.uidStatus === 'pending' ? 'Статус заявки' : 'Уже зарегистрирован — ввести UID'}
            </button>
          </section>
        )}

        <section className="card pf-section pf-real" aria-label="Реальный счёт">
          <h2 className="pf-h">💰 Реальный счёт Bybit</h2>
          <p className="pf-p">Подключите API-ключ Bybit, чтобы видеть настоящий баланс и торговать реальными деньгами с защитными лимитами.</p>
          <button className="btn btn-block" style={{ height: 44 }} onClick={onOpenReal}>
            Открыть реальный счёт
          </button>
        </section>

        <Invite />

        <BotSettings onOpenRating={onOpenRating} />
      </div>
    </div>
  );
}

function DemoAccount() {
  const { acc, prices, reset } = useDemo();
  const [view, setView] = useState<PortfolioView>('open');
  if (!acc) return <section className="card">Загружаем демо-счёт…</section>;
  const eq = equity(acc, prices);
  const pnl = eq - acc.start;
  const counts = { open: acc.positions.length + acc.holdings.length, orders: acc.orders.length };

  const onReset = async () => {
    if (await confirmDialog(`Сбросить демо-счёт? Позиции, ордера и история удалятся, баланс станет ${fmtNum(acc.start, 0)} USDT.`)) reset();
  };

  return (
    <>
      <section className="card" aria-label="Демо-счёт">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12 }}>
            Демо-счёт · стоимость
          </span>
          <span className="pill-demo">ДЕМО</span>
        </div>
        <div className="num" style={{ fontSize: 26, fontWeight: 600, marginTop: 6 }}>
          {fmtNum(eq, 2)} <span className="muted" style={{ fontSize: 14 }}>USDT</span>
        </div>
        <div className={`num ${pnl >= 0 ? 'up' : 'down'}`} style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
          {pnl >= 0 ? '▲ +' : '▼ −'}
          {fmtNum(Math.abs(pnl), 2)} ({fmtPct((pnl / acc.start) * 100)}) за всё время
        </div>
        <div className="muted num" style={{ fontSize: 12, marginTop: 6 }}>
          Свободно: {fmtNum(acc.balance, 2)} USDT
        </div>
        <button className="btn btn-block pf-reset" onClick={onReset}>
          Сбросить счёт
        </button>
      </section>

      <section aria-label="Портфель" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="underline-tabs" role="tablist">
          <button role="tab" aria-selected={view === 'open'} onClick={() => setView('open')}>
            Позиции{counts.open ? ` · ${counts.open}` : ''}
          </button>
          <button role="tab" aria-selected={view === 'orders'} onClick={() => setView('orders')}>
            Ордера{counts.orders ? ` · ${counts.orders}` : ''}
          </button>
          <button role="tab" aria-selected={view === 'history'} onClick={() => setView('history')}>
            История
          </button>
        </div>
        <Portfolio view={view} />
      </section>
    </>
  );
}

// Витрина достижений: полученные с датой, остальные — серые с подсказкой, как получить.
function Achievements() {
  const { state } = useLearn();
  const [open, setOpen] = useState<string | null>(null);
  const have = state.badges ?? {};
  const got = BADGES.filter((b) => have[b.id]).length;
  const sel = open ? BADGES.find((b) => b.id === open) : null;
  return (
    <section className="card pf-section" aria-label="Достижения">
      <h2 className="pf-h">
        🏅 Достижения · {got} из {BADGES.length}
      </h2>
      <div className="badge-grid">
        {[...BADGES].sort((a, b) => Number(!!have[b.id]) - Number(!!have[a.id])).map((b) => (
          <button key={b.id} className={`badge-cell ${have[b.id] ? '' : 'is-locked'}`} onClick={() => setOpen(open === b.id ? null : b.id)} aria-label={b.title}>
            <span aria-hidden="true">{b.icon}</span>
            {b.title}
          </button>
        ))}
      </div>
      {sel && (
        <div className="note" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
          <span>
            <b>{sel.title}</b> — {have[sel.id] ? `получено ${new Date(have[sel.id]).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}` : `как получить: ${sel.how.toLowerCase()}`}
          </span>
        </div>
      )}
    </section>
  );
}

// «Пригласи друга»: ссылка на бота, бонус обоим после первого урока друга.
function Invite() {
  const { me } = useAccount();
  const [copied, setCopied] = useState(false);
  if (!me) return null;
  const { link, invited, learning, xp } = me.invite;
  const share = () => openExternal(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Учусь торговать на реальном рынке без риска — BON4IK. Присоединяйся!')}`);
  return (
    <section className="card pf-section" aria-label="Пригласи друга">
      <h2 className="pf-h">🤝 Пригласи друга</h2>
      <p className="pf-p">Когда друг придёт по твоей ссылке и пройдёт первый урок, вы оба получите +{xp} XP.</p>
      <div className="ad-row">
        <span className="num ad-clip" style={{ fontSize: 12 }}>
          {link.replace('https://', '')}
        </span>
        <span />
        <button
          className="pt-action"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            } catch {
              share();
            }
          }}
        >
          {copied ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
      <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={share}>
        Поделиться в Telegram
      </button>
      {invited > 0 && (
        <small className="muted">
          Пришло по ссылке: {invited} · начали учиться: {learning}
        </small>
      )}
    </section>
  );
}

function BotSettings({ onOpenRating }: { onOpenRating(): void }) {
  const { me, offline, setDigest, setDemoAlerts, setRating, delAlert } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (offline) return null;
  const toggle = async (set: (on: boolean) => Promise<string | null>, on: boolean) => {
    setBusy(true);
    setError(null);
    const err = await set(on);
    setBusy(false);
    if (err) {
      hapticNotify('error');
      setError(err);
    }
  };
  return (
    <section className="card pf-section" aria-label="Уведомления в боте">
      <h2 className="pf-h">Уведомления в боте</h2>
      <label className="pf-switch">
        <span>
          Утреннее сообщение
          <small>В 9:00 по Минску — задание дня и важные события сегодня.</small>
        </span>
        <input type="checkbox" role="switch" checked={!!me?.digest && !!me.canWrite} disabled={!me || busy} onChange={(e) => toggle(setDigest, e.target.checked)} />
      </label>
      <label className="pf-switch">
        <span>
          Участвовать в рейтинге
          <small>
            Имя из Telegram в недельной таблице по опыту и доходности.{' '}
            <button className="pt-action" style={{ padding: 0 }} onClick={(e) => (e.preventDefault(), onOpenRating())}>
              Открыть рейтинг
            </button>
          </small>
        </span>
        <input type="checkbox" role="switch" checked={!!me?.rating} disabled={!me} onChange={(e) => setRating(e.target.checked)} />
      </label>
      <label className="pf-switch">
        <span>
          Сделки на демо-счёте
          <small>Стоп, тейк, лимитка, ликвидация и опасная близость к ней — даже когда приложение закрыто. Ночью без звука.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={!!me?.demoAlerts && !!me.canWrite}
          disabled={!me || busy}
          onChange={(e) => toggle(setDemoAlerts, e.target.checked)}
        />
      </label>
      {error && <div className="pf-error">{error}</div>}
      <div className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>
        Напоминание за 15 минут до события — колокольчик в «Новости → Календарь событий». Ценовое оповещение — кнопка 🔔 на экране монеты.
      </div>
      {!!me?.alerts.length && (
        <div>
          <b style={{ fontSize: 13 }}>Ценовые оповещения · {me.alerts.length} из 10</b>
          {me.alerts.map((a) => (
            <div key={a.id} className="ad-row">
              <span>
                {a.base}
                {a.category === 'linear' ? ' · фьючерс' : ''}
              </span>
              <span className="num">
                {a.dir === 'above' ? '▲' : '▼'} {fmtNum(a.price, a.dp)}
              </span>
              <button className="an-q" aria-label={`Удалить оповещение ${a.base} ${fmtNum(a.price, a.dp)}`} onClick={() => delAlert(a.id)}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function OwnerPanel({ actions, onOpenAdmin }: { actions: OwnerActions; onOpenAdmin(): void }) {
  const [done, setDone] = useState<string | null>(null);
  const { reset } = useDemo();
  const run = (label: string, fn: () => void) => () => {
    fn();
    setDone(label);
    window.setTimeout(() => setDone(null), 1800);
  };

  return (
    <>
      <section className="card pf-section" aria-label="Режим владельца">
        <h2 className="pf-h">
          <Icon name="check" size={16} stroke={3} /> Полный доступ
        </h2>
        <ul className="pf-perks">
          <li>Все бонусы открыты без рефки и UID</li>
          <li>Все уроки доступны сразу, без прохождения по порядку</li>
          <li>Демо-баланс 50 000 USDT</li>
        </ul>
      </section>

      <section className="card pf-section" aria-label="Инструменты теста">
        <h2 className="pf-h">Инструменты теста</h2>
        <div className="pf-tools">
          <button className="btn" onClick={actions.showSplash}>
            Показать заставку
          </button>
          <button className="btn" onClick={actions.showOnboarding}>
            Первый запуск заново
          </button>
          <button className="btn" onClick={run('Избранное очищено', actions.resetFavorites)}>
            Сбросить избранное
          </button>
          <button className="btn" onClick={run('Демо-счёт сброшен', reset)}>
            Сбросить демо-счёт
          </button>
        </div>
        {done && (
          <div className="pf-done" role="status">
            {done}
          </div>
        )}
        <dl className="pf-info num">
          <dt>Telegram ID</dt>
          <dd>{getUserId() ?? '— (браузер)'}</dd>
          <dt>Версия</dt>
          <dd>{__APP_VERSION__}</dd>
          <dt>Платформа</dt>
          <dd>{getPlatform()}</dd>
        </dl>
      </section>

      <section className="card pf-section" aria-label="Админ-панель">
        <h2 className="pf-h">Админ-панель</h2>
        <ul className="pf-perks muted">
          <li>Пользователи и их прогресс</li>
          <li>Заявки UID — подтвердить или отклонить</li>
          <li>Рассылки через бота</li>
        </ul>
        <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={onOpenAdmin}>
          Открыть админ-панель
        </button>
      </section>
    </>
  );
}
