import { useState } from 'react';
import { REF_CODE, REF_URL } from '../catalog';
import { Icon } from '../components/Icon';
import { openExternal } from '../telegram';
import './refguide.css';

interface Step {
  title: string;
  points: string[];
  action?: { label: string; run(): void };
}

const STEPS: Step[] = [
  {
    title: 'Регистрация по ссылке',
    points: [
      'Откройте ссылку кнопкой ниже или скопируйте её выше.',
      'Зарегистрируйтесь по e-mail или номеру телефона.',
      `Проверьте, что в поле «Реферальный код» стоит ${REF_CODE}. Если поле пустое — вставьте код вручную.`,
    ],
    action: { label: 'Открыть Bybit', run: () => openExternal(REF_URL) },
  },
  {
    title: 'Подтверждение личности (KYC)',
    points: [
      'Профиль → «Верификация». Понадобятся паспорт и фото лица.',
      'Без верификации нельзя пополнять счёт и выводить деньги.',
      'Проверка обычно занимает от нескольких минут до суток.',
    ],
  },
  {
    title: 'Защита аккаунта',
    points: [
      'Включите двухфакторную защиту (Google Authenticator).',
      'Задайте антифишинговый код — он будет в каждом письме от Bybit.',
      'Никому не сообщайте пароль и коды, даже «поддержке» в Telegram.',
    ],
  },
  {
    title: 'Найдите свой UID',
    points: [
      'UID — это номер вашего аккаунта, он указан в профиле Bybit под никнеймом.',
      'Скопируйте его — по нему BON4IK подтвердит регистрацию по ссылке.',
    ],
  },
  {
    title: 'Введите UID в BON4IK',
    points: [
      'Ввод UID и бонусы появятся в одном из следующих обновлений — мы напишем в боте.',
      'Пополнять счёт сразу не нужно: сначала потренируйтесь на демо.',
    ],
  },
];

export function RefGuide({ onBack }: { onBack(): void }) {
  const [open, setOpen] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(REF_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      openExternal(REF_URL);
    }
  };

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Назад">
          <Icon name="back" />
        </button>
        <div className="topbar-title">
          <b>Регистрация на Bybit</b>
          <small>
            {done.size} из {STEPS.length} шагов · около 15 минут
          </small>
        </div>
      </header>

      <div className="scroll rg-body">
        <section className="card" aria-label="Ссылка BON4IK">
          <div className="muted" style={{ fontSize: 12 }}>
            Ваша ссылка для регистрации
          </div>
          <div className="rg-link">
            <div className="num">{REF_URL.replace('https://www.', '')}</div>
            <button className="btn btn-accent" style={{ height: 44 }} onClick={copy}>
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Реферальный код: <span className="num" style={{ color: 'var(--text)', fontWeight: 600 }}>{REF_CODE}</span>
          </div>
        </section>

        <div className="note">
          <Icon name="info" size={18} />
          <span>Уже есть аккаунт Bybit? Не создавайте второй — правила Bybit разрешают один аккаунт на человека. Пользуйтесь BON4IK без бонусов.</span>
        </div>

        {STEPS.map((s, i) => {
          const isOpen = open === i;
          const isDone = done.has(i);
          return (
            <section key={s.title} className={`rg-step ${isOpen ? 'is-open' : ''}`}>
              <button className="rg-step-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}>
                <span className={`num rg-mark ${isDone ? 'is-done' : ''}`}>{isDone ? <Icon name="check" size={14} stroke={3} /> : i + 1}</span>
                <span className="rg-step-title">{s.title}</span>
                <Icon name={isOpen ? 'chevUp' : 'chevDown'} size={18} />
              </button>
              {isOpen && (
                <div className="rg-step-body">
                  <ul>
                    {s.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    {s.action && (
                      <button className="btn btn-outline" style={{ height: 40, fontSize: 13 }} onClick={s.action.run}>
                        {s.action.label}
                      </button>
                    )}
                    <button
                      className="btn btn-accent"
                      style={{ height: 40, fontSize: 13 }}
                      onClick={() => {
                        setDone((d) => new Set(d).add(i));
                        setOpen(i + 1 < STEPS.length ? i + 1 : -1);
                      }}
                    >
                      Готово
                    </button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
