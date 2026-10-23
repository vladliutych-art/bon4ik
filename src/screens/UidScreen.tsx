import { useState } from 'react';
import { useAccount } from '../account/AccountProvider';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/TopBar';
import { haptic, hapticNotify } from '../telegram';
import './profile.css';

export const PARTNER_PERKS = [
  '+40 000 USDT к демо-счёту — сделки и история сохраняются',
  '+500 XP и значок «Партнёр BON4IK»',
  'Бонусные главы: «Читаем график», «Новости и события», «Акции и мир AI»',
];

export function UidScreen({ onBack, onGuide }: { onBack(): void; onGuide(): void }) {
  const { me, offline, partner, submitUid, allowBot } = useAccount();
  const [uid, setUid] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const clean = uid.replace(/\D/g, '');

  const send = async () => {
    setBusy(true);
    setError(null);
    const err = await submitUid(clean);
    setBusy(false);
    if (err) {
      hapticNotify('error');
      setError(err);
    } else hapticNotify('success');
  };

  const askBot = async () => {
    haptic();
    const err = await allowBot();
    setNotice(err ?? 'Готово: бот напишет, как только заявку проверят');
  };

  const status = partner ? 'approved' : me?.uidStatus;

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Бонусы партнёра" subtitle="Подтверждение UID Bybit" />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {status === 'approved' ? (
          <section className="card pf-section pf-partner" aria-label="Партнёр BON4IK">
            <div className="pf-badge">
              <Icon name="star" size={18} fill /> Партнёр BON4IK
            </div>
            <h2 className="pf-h" style={{ color: 'var(--text)' }}>
              Бонусы открыты{me?.uid ? ` · UID ${me.uid}` : ''}
            </h2>
            <ul className="pf-perks">
              {PARTNER_PERKS.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        ) : status === 'pending' ? (
          <section className="card pf-section" aria-label="Заявка на проверке">
            <h2 className="pf-h">
              <Icon name="check" size={16} stroke={3} /> Заявка отправлена
            </h2>
            <p className="pf-p">
              UID <b className="num">{me?.uid}</b> на проверке. Обычно это занимает до суток. Когда бонусы откроются, они появятся здесь сами.
            </p>
            {me && !me.canWrite && (
              <button className="btn btn-block" style={{ height: 44 }} onClick={askBot}>
                Сообщить мне в боте
              </button>
            )}
            {notice && <div className="pf-done">{notice}</div>}
          </section>
        ) : offline || !me ? (
          <div className="state">{offline ? 'Ввод UID работает в приложении BON4IK внутри Telegram.' : 'Загружаем…'}</div>
        ) : (
          <>
            {status === 'rejected' && (
              <div className="note">
                <Icon name="info" size={18} />
                <span>
                  UID {me.uid} не подтвердился: этот аккаунт не привязан к ссылке BON4IK. Если это ошибка — проверьте номер и отправьте ещё раз.
                </span>
              </div>
            )}
            <section className="card pf-section" aria-label="Что дают бонусы">
              <h2 className="pf-h">Что откроется</h2>
              <ul className="pf-perks">
                {PARTNER_PERKS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>

            <section className="card pf-section" aria-label="Ввод UID">
              <h2 className="pf-h">Где найти UID</h2>
              <p className="pf-p">
                В приложении Bybit нажмите на иконку профиля слева вверху — UID указан под никнеймом. Нажмите на него, чтобы скопировать.
              </p>
              <label className="pf-field">
                <span>UID аккаунта Bybit</span>
                <input
                  value={uid}
                  onChange={(e) => {
                    setUid(e.target.value);
                    setError(null);
                  }}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Например, 123456789"
                  aria-invalid={!!error}
                />
              </label>
              {error && (
                <div className="pf-error" role="alert">
                  {error}
                </div>
              )}
              <button className="btn btn-accent btn-block" style={{ height: 48 }} disabled={busy || clean.length < 6} onClick={send}>
                {busy ? 'Отправляем…' : 'Отправить на проверку'}
              </button>
              <p className="muted" style={{ fontSize: 12, margin: 0, lineHeight: 1.45 }}>
                Бонусы дают только за аккаунт, созданный по ссылке BON4IK. Владелец проверит UID в списке приглашённых.
              </p>
            </section>

            <button className="btn btn-block" style={{ height: 44 }} onClick={onGuide}>
              Ещё нет аккаунта? Инструкция по регистрации
            </button>
          </>
        )}
      </div>
    </div>
  );
}
