import type { Route } from '../App';
import bonchik from '../assets/bonchik.webp';
import type { Tab } from '../components/BottomNav';
import { Icon, type IconName } from '../components/Icon';
import { LogoCoin, Wordmark } from '../components/LogoCoin';
import './onboarding.css';

const FEATURES: { icon: IconName; title: string; text: string; tone: string }[] = [
  { icon: 'markets', title: 'Живой рынок', text: 'График, стакан и сделки Bybit', tone: 'lime' },
  { icon: 'learn', title: 'Уроки по шагам', text: 'Спот, фьючерсы, анализ', tone: 'sky' },
  { icon: 'ai', title: 'AI‑помощник', text: 'Разбор графиков и новостей', tone: 'violet' },
];

export function Onboarding({ onDone }: { onDone(then: Route | null, openTab?: Tab): void }) {
  return (
    <div className="screen ob-screen">
      <div className="ob-hero" aria-hidden="true">
        <div className="ob-glow" />
        <svg className="ob-chart" viewBox="0 0 400 200" preserveAspectRatio="none">
          <path d="M0 170 L50 150 L90 160 L140 120 L180 130 L230 90 L270 100 L320 55 L360 65 L400 25" />
        </svg>
        <img className="ob-bull" src={bonchik} alt="" width={640} height={640} />
        <div className="ob-badge ob-badge--up num">▲ BTC +2.1%</div>
        <div className="ob-badge ob-badge--demo">
          <span className="pill-demo">ДЕМО</span>
          <span className="num">10 000 USDT</span>
        </div>
      </div>

      <div className="ob-content">
        <div className="ob-brand">
          <LogoCoin size={36} />
          <Wordmark size={24} />
        </div>
        <h1 className="ob-title">
          Учись торговать на <span>реальном</span> рынке
        </h1>
        <p className="ob-lead">Крипта и акции Bybit в реальном времени. Тренируемся на демо-деньгах — без риска. Бончик подскажет.</p>

        <ul className="ob-features">
          {FEATURES.map((f) => (
            <li key={f.title} className={`ob-feature ob-feature--${f.tone}`}>
              <span className="ob-feature-icon">
                <Icon name={f.icon} size={20} />
              </span>
              <b>{f.title}</b>
              <small>{f.text}</small>
            </li>
          ))}
        </ul>

        <h2 className="ob-q">У вас есть аккаунт на Bybit?</h2>
        <div className="ob-options">
          <button className="ob-opt is-main" onClick={() => onDone({ name: 'refguide' })}>
            <span>
              <b>Нет — зарегистрироваться</b>
              <small>По ссылке BON4IK + бонусы в приложении</small>
            </span>
            <Icon name="next" size={20} />
          </button>
          <button className="ob-opt" onClick={() => onDone(null, 'profile')}>
            <span>
              <b>Да, по ссылке BON4IK</b>
              <small>Подтверждение UID и бонусы — скоро</small>
            </span>
            <Icon name="next" size={20} />
          </button>
          <button className="ob-opt is-ghost" onClick={() => onDone(null)}>
            <span>
              <b>Есть другой аккаунт / позже</b>
              <small>Рынки и обучение доступны без бонусов</small>
            </span>
            <Icon name="next" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
