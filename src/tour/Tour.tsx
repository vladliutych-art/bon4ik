import { useEffect, useRef, useState } from 'react';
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

// Цель видна целиком по высоте, и в её центре сверху лежит она сама, а не другой элемент (кроме слоя знакомства).
function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= window.innerWidth) return false;
  const y = Math.min(Math.max(r.top + Math.min(r.height, vh) / 2, 1), vh - 1);
  const x = Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1);
  const top = document.elementsFromPoint(x, y).find((e) => !e.closest('.tour'));
  return !!top && (el.contains(top) || top.contains(el));
}

// Слой знакомства: затемняет всё, кроме нужного элемента, и показывает реплику Бончика.
export function Tour({
  step,
  index,
  total,
  onNext,
  onSkip,
  label = 'Знакомство',
  skipText = 'Пропустить знакомство',
}: {
  step: TourStep;
  index: number;
  total: number;
  onNext(): void;
  onSkip(): void;
  label?: string;
  skipText?: string;
}) {
  const [rect, setRect] = useState<Rect | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [bubbleH, setBubbleH] = useState(200);

  // Следим за положением цели: экран может прокручиваться и перестраиваться.
  useEffect(() => {
    if (!step.target) {
      setRect(null);
      return;
    }
    let scrolledAt = 0;
    let raised = false;
    const find = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) return setRect(null);
      // Плавная прокрутка обрывается, пока график и цены перерисовываются, поэтому крутим сразу
      // и перепроверяем: цель должна быть на экране и не под нижними кнопками.
      if (!visible(el) && Date.now() - scrolledAt > 500) {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        scrolledAt = Date.now();
      }
      const r = el.getBoundingClientRect();
      // Высокая цель по центру: реплике не хватает места ни сверху, ни снизу — поднимаем цель к верху экрана.
      const need = (bubbleRef.current?.offsetHeight ?? 200) + 24;
      if (!raised && visible(el) && r.top - PAD < need && window.innerHeight - r.bottom - PAD < need) {
        el.scrollIntoView({ block: 'start', inline: 'center' });
        raised = true;
        scrolledAt = Date.now();
        return;
      }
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
  // Реплику ставим туда, где она помещается: под целью или над ней. Не помещается нигде — прижимаем к краю экрана.
  useEffect(() => {
    if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight);
  });
  let bubbleStyle: React.CSSProperties = { top: '50%', transform: 'translateY(-50%)' };
  if (hole) {
    const below = vh - (hole.top + hole.height) - 12;
    const above = hole.top - 12;
    if (below >= bubbleH) bubbleStyle = { top: hole.top + hole.height + 12 };
    else if (above >= bubbleH) bubbleStyle = { bottom: vh - hole.top + 12 };
    else bubbleStyle = below >= above ? { bottom: 12 } : { top: 12 };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={label}>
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

      <div className="tour-bubble" style={bubbleStyle} ref={bubbleRef}>
        <img src={bonchik} alt="" width={52} height={52} />
        <div className="tour-text">
          <small>
            {label} · {index + 1} из {total}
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
              {skipText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
