import type { ReactNode } from 'react';
import { inTelegram } from '../telegram';
import { Icon } from './Icon';

// Шапка экрана. Внутри Telegram своя кнопка «Назад» не нужна — работает системная (BackButton).
export function TopBar({ title, subtitle, onBack, backLabel = 'Назад', right }: {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack(): void;
  backLabel?: string;
  right?: ReactNode;
}) {
  return (
    <header className="topbar" style={inTelegram ? { paddingLeft: 16 } : undefined}>
      {!inTelegram && (
        <button className="icon-btn" onClick={onBack} aria-label={backLabel}>
          <Icon name="back" />
        </button>
      )}
      <div className="topbar-title">
        <b>{title}</b>
        {subtitle && <small>{subtitle}</small>}
      </div>
      {right}
    </header>
  );
}
