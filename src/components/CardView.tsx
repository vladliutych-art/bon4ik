import { useState, type ReactNode } from 'react';
import bonchik from '../assets/bonchik.webp';
import { splitTerms } from '../learn/glossary';
import type { Card } from '../learn/types';
import { TermSheet } from './TermSheet';
import { Icon } from './Icon';
import { LearnDiagram } from './LearnDiagram';

export function CardView({ card }: { card: Card }) {
  const [term, setTerm] = useState<string | null>(null);
  // Термины словаря подчёркнуты: нажатие открывает объяснение. Каждый термин — один раз на карточку.
  const used = new Set<string>(); // заново на каждую отрисовку, иначе после перерисовки подсветка пропадёт
  const T = (text: string): ReactNode =>
    splitTerms(text, used).map((p, k) =>
      p.termId ? (
        <button key={k} type="button" className="cv-term" onClick={() => setTerm(p.termId!)}>
          {p.text}
        </button>
      ) : (
        p.text
      ),
    );
  return (
    <article className="cv">
      {term && <TermSheet id={term} onClose={() => setTerm(null)} />}
      <h2 className="cv-title">{card.title}</h2>
      {card.blocks.map((b, i) => {
        switch (b.kind) {
          case 'text':
            return (
              <p key={i} className="cv-text">
                {T(b.text)}
              </p>
            );
          case 'terms':
            return (
              <dl key={i} className="cv-terms">
                {b.items.map((t) => (
                  <div key={t.term}>
                    <dt>{t.term}</dt>
                    <dd>{t.def}</dd>
                  </div>
                ))}
              </dl>
            );
          case 'formula':
            return (
              <div key={i} className="cv-formula">
                <code>{b.text}</code>
                {b.note && <small>{b.note}</small>}
              </div>
            );
          case 'example':
            return (
              <div key={i} className="cv-example">
                <b>{b.title || 'Пример'}</b>
                <p>{T(b.text)}</p>
              </div>
            );
          case 'tip':
            return (
              <div key={i} className="cv-tip">
                <img src={bonchik} alt="" width={44} height={44} />
                <p>{T(b.text)}</p>
              </div>
            );
          case 'warn':
            return (
              <div key={i} className="note">
                <Icon name="info" size={18} />
                <span>{T(b.text)}</span>
              </div>
            );
          case 'diagram':
            return <LearnDiagram key={i} name={b.name} caption={b.caption} />;
        }
      })}
    </article>
  );
}
