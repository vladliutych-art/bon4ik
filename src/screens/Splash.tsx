import { useEffect, useMemo, useRef, useState } from 'react';
import bonchik from '../assets/bonchik.webp';
import { prefetchMarkets } from '../bybit/hooks';
import { LogoCoin, Wordmark } from '../components/LogoCoin';
import { getUserName } from '../telegram';
import './splash.css';

const TIPS = [
  'Стоп-лосс — твой ремень безопасности.',
  'Не рискуй в одной сделке больше 1–2% депозита.',
  'Чем выше плечо, тем ближе ликвидация.',
  'Лимитный ордер — ты сам выбираешь цену входа.',
  'Перед важными новостями рынок часто штормит.',
  'Торговый план пишется до входа в сделку, а не после.',
  'Не гонись за ракетой: вход после +30% — это риск.',
  'Фиксируй часть прибыли по пути к цели.',
  'Сначала учимся на демо, потом — реальные деньги.',
  'Тренд — твой друг, пока он не развернулся.',
];

// Заставка держится ~4 с, чтобы успеть прочитать совет; тап — пропустить.
const MIN_MS = 4000;
const MAX_MS = 4000;
const EXIT_MS = 300;

// Приветственная заставка при каждом запуске: держится, пока грузятся данные рынка.
export function Splash({ onDone }: { onDone(): void }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);
  const name = getUserName()?.split(' ')[0];
  const tip = useMemo(() => TIPS[Math.floor(Math.random() * TIPS.length)], []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    window.setTimeout(onDone, EXIT_MS);
  };

  useEffect(() => {
    const started = Date.now();
    const cap = window.setTimeout(finish, MAX_MS);
    prefetchMarkets().finally(() => {
      window.setTimeout(finish, Math.max(0, MIN_MS - (Date.now() - started)));
    });
    return () => window.clearTimeout(cap);
  }, []);

  return (
    <button className={`splash ${leaving ? 'is-leaving' : ''}`} onClick={finish} aria-label="Пропустить заставку">
      <span className="splash-glow" aria-hidden="true" />
      <span className="splash-stage" aria-hidden="true">
        <span className="splash-coin">
          <LogoCoin size={56} />
        </span>
        <img className="splash-bull" src={bonchik} alt="" width={640} height={640} />
      </span>
      <span className="splash-text">
        <span className="splash-brand">
          <LogoCoin size={28} />
          <Wordmark size={22} />
        </span>
        <span className="splash-hello">{name ? `Привет, ${name}!` : 'Привет!'}</span>
        <span className="splash-tip">
          <b>Совет дня</b>
          {tip}
        </span>
      </span>
      <span className="splash-skip">Нажмите, чтобы продолжить</span>
      <span className="splash-bar" aria-hidden="true">
        <i style={{ animationDuration: `${MAX_MS}ms` }} />
      </span>
    </button>
  );
}
