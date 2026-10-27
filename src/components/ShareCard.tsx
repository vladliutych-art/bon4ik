import { useState } from 'react';
import { api } from '../account/api';
import { canShareMessage, canShareStory, haptic, hapticNotify, openTelegram, sharePrepared, shareStory } from '../telegram';
import '../analysis/analysis.css';
import './share.css';

export type CardRequest =
  | { kind: 'tourney' }
  | { kind: 'grade'; sym: string; side: string; g: string }
  | { kind: 'badge'; icon: string; title: string }
  | { kind: 'ready' }
  | { kind: 'week'; trades: number; win: number; a: number; b: number; c: number; d: number };

interface Made {
  image: string;
  link: string;
  caption: string;
  prepared: string | null;
}

// Кнопка «Поделиться»: сервер рисует карточку, дальше — в историю или в чат со ссылкой-приглашением.
export function ShareButton({ card, label = '📤 Поделиться', className = 'btn btn-block' }: { card: CardRequest; label?: string; className?: string }) {
  const [made, setMade] = useState<Made | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    haptic();
    setBusy(true);
    setError(null);
    try {
      setMade(await api<Made>('card', card));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const toChat = async () => {
    if (!made) return;
    if (made.prepared && canShareMessage()) {
      if (await sharePrepared(made.prepared)) hapticNotify('success');
      return;
    }
    // Старый Telegram: обычная ссылка «поделиться» с текстом.
    openTelegram(`https://t.me/share/url?url=${encodeURIComponent(made.link)}&text=${encodeURIComponent(made.caption)}`);
  };

  return (
    <>
      <button className={className} style={{ height: 44 }} disabled={busy} onClick={open}>
        {busy ? 'Рисуем карточку…' : label}
      </button>
      {error && <small className="pf-error">{error}</small>}
      {made && (
        <div className="hint-backdrop" onClick={() => setMade(null)}>
          <div className="hint-sheet sh-sheet" role="dialog" aria-modal="true" aria-label="Поделиться" onClick={(e) => e.stopPropagation()}>
            <img className="sh-img" src={made.image} alt="Карточка результата" />
            {canShareStory() && (
              <button className="btn btn-accent btn-block" style={{ height: 46 }} onClick={() => shareStory(made.image, made.caption, made.link)}>
                В историю
              </button>
            )}
            <button className={`btn btn-block${canShareStory() ? '' : ' btn-accent'}`} style={{ height: 46 }} onClick={toChat}>
              Отправить другу
            </button>
            <small className="muted" style={{ textAlign: 'center' }}>
              Кто придёт по ссылке — засчитается как ваш приглашённый.
            </small>
          </div>
        </div>
      )}
    </>
  );
}
