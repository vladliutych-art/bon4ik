import { useState } from 'react';
import { hasFullAccess, isOwner } from '../access';
import { Icon } from '../components/Icon';
import { Portfolio, type PortfolioView } from '../components/Portfolio';
import { useDemo } from '../demo/DemoProvider';
import { equity } from '../demo/model';
import { fmtNum, fmtPct } from '../format';
import { confirmDialog, getPlatform, getUserId, getUserName } from '../telegram';
import './profile.css';

export interface OwnerActions {
  showOnboarding(): void;
  showSplash(): void;
  resetFavorites(): void;
}

interface Props {
  onOpenGuide(): void;
  owner: OwnerActions;
}

export function Profile({ onOpenGuide, owner }: Props) {
  const name = getUserName();
  const full = hasFullAccess();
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
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {isOwner ? 'Полный доступ ко всем разделам' : name ? 'Аккаунт Telegram' : 'Откройте приложение в Telegram, чтобы сохранять прогресс'}
            </div>
          </div>
        </div>

        <DemoAccount />

        {isOwner && <OwnerPanel actions={owner} />}

        {!full && (
          <section aria-label="Реальная торговля" className="pf-ref">
            <div style={{ fontFamily: 'var(--display)', fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>Готовы к реальной торговле?</div>
            <div style={{ fontSize: 13, lineHeight: 1.45, marginTop: 6 }}>
              Зарегистрируйтесь на Bybit по ссылке BON4IK — после подтверждения откроются бонусы приложения: продвинутые модули, больше AI-разборов и демо-баланс 50 000.
            </div>
            <button className="btn btn-block pf-ref-main" onClick={onOpenGuide}>
              Инструкция: регистрация по ссылке
            </button>
            <button className="btn btn-block pf-ref-second" disabled>
              Ввести UID — скоро
            </button>
          </section>
        )}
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

function OwnerPanel({ actions }: { actions: OwnerActions }) {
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
        <div className="pf-soon">Появится вместе с сервером бота (этап 4)</div>
      </section>
    </>
  );
}
