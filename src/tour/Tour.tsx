import { useEffect, useState } from 'react';
import bonchik from '../assets/bonchik.webp';
import type { TourStep } from './steps';
import './tour.css';

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;

// Слой знакомства: затемняет всё, кроме нужного элемента, и показывает реплику Бончика.
export function Tour({ step, index, total, onNext, onSkip }: { step: TourStep; index: number; total: number; onNext(): void; onSkip(): void }) {
  const [rect, setRect] = useState<Rect | null>(null);

  // Следим за положением цели: экран может прокручиваться и перестраиваться.
  useEffect(() => {
    if (!step.target) {
      setRect(null);
      return;
    }
    let scrolled = false;
    const find = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) return setRect(null);
      if (!scrolled) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        scrolled = true;
      }
      const r = el.getBoundingClientRect();
      setRect((prev) =>
        prev && Math.abs(prev.top - r.top) < 1 && Math.abs(prev.left - r.left) < 1 && prev.width === r.width && prev.height === r.height
          ? prev
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    find();
    const t = window.setInterval(find, 250);
    return () => window.clearInterval(t);
  }, [step.target]);

  const vh = window.innerHeight;
  const hole = rect && { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
  // Реплику ставим туда, где больше места: под целью или над ней.
  const below = !hole || hole.top + hole.height < vh * 0.55;
  const bubbleStyle = hole ? (below ? { top: hole.top + hole.height + 12 } : { bottom: vh - hole.top + 12 }) : { top: '50%', transform: 'translateY(-50%)' };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Знакомство с приложением">
      {hole ? (
        <>
          {/* Четыре заслонки вокруг цели: нажать можно только на подсвеченный элемент */}
          <div className="tour-block" style={{ top: 0, left: 0, right: 0, height: Math.max(0, hole.top) }} />
          <div className="tour-block" style={{ top: hole.top + hole.height, left: 0, right: 0, bottom: 0 }} />
          <div className="tour-block" style={{ top: hole.top, left: 0, width: Math.max(0, hole.left), height: hole.height }} />
          <div className="tour-block" style={{ top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height }} />
          <div className="tour-hole" style={hole} />
        </>
      ) : (
        <div className="tour-block" style={{ inset: 0 }} />
      )}

      <div className="tour-bubble" style={bubbleStyle}>
        <img src={bonchik} alt="" width={52} height={52} />
        <div className="tour-text">
          <small>
            Знакомство · {index + 1} из {total}
          </small>
          <p>{step.text}</p>
          <div className="tour-actions">
            {step.cta && (
              <button className="btn btn-accent" onClick={onNext}>
                {step.cta}
              </button>
            )}
            {!step.cta && !hole && (
              <button className="btn" onClick={onNext}>
                Дальше
              </button>
            )}
            <button className="tour-skip" onClick={onSkip}>
              Пропустить знакомство
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
