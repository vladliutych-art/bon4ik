import { getUserName } from '../telegram';

export function Profile({ onOpenGuide }: { onOpenGuide(): void }) {
  const name = getUserName();
  return (
    <div className="screen">
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            aria-hidden="true"
            style={{
              width: 48, height: 48, borderRadius: '50%', background: 'var(--line)', color: 'var(--accent)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18,
            }}
          >
            {(name || 'Г').slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{name || 'Гость'}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {name ? 'Аккаунт Telegram' : 'Откройте приложение в Telegram, чтобы сохранять прогресс'}
            </div>
          </div>
        </div>

        <section className="card" aria-label="Демо-счёт">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Демо-счёт
            </span>
            <span className="pill-demo">ДЕМО</span>
          </div>
          <div className="num" style={{ fontSize: 26, fontWeight: 600, marginTop: 6 }}>
            10 000.00 <span className="muted" style={{ fontSize: 14 }}>USDT</span>
          </div>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            Торговля на демо-счёте появится в следующем обновлении.
          </div>
        </section>

        <section aria-label="Реальная торговля" style={{ padding: 16, borderRadius: 18, background: 'var(--accent)', color: 'var(--bg)' }}>
          <div style={{ fontFamily: 'var(--display)', fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>Готовы к реальной торговле?</div>
          <div style={{ fontSize: 13, lineHeight: 1.45, marginTop: 6 }}>
            Зарегистрируйтесь на Bybit по ссылке BON4IK — после подтверждения откроются бонусы приложения: продвинутые модули, больше AI-разборов и демо-баланс 50 000.
          </div>
          <button className="btn btn-block" style={{ marginTop: 12, height: 44, background: 'var(--bg)', borderColor: 'var(--bg)', color: 'var(--accent)' }} onClick={onOpenGuide}>
            Инструкция: регистрация по ссылке
          </button>
          <button className="btn btn-block" style={{ marginTop: 8, height: 40, fontSize: 13, background: 'transparent', borderColor: 'var(--bg)', color: 'var(--bg)' }} disabled>
            Ввести UID — скоро
          </button>
        </section>
      </div>
    </div>
  );
}
