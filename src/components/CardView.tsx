import bonchik from '../assets/bonchik.webp';
import type { Card } from '../learn/types';
import { Icon } from './Icon';
import { LearnDiagram } from './LearnDiagram';

export function CardView({ card }: { card: Card }) {
  return (
    <article className="cv">
      <h2 className="cv-title">{card.title}</h2>
      {card.blocks.map((b, i) => {
        switch (b.kind) {
          case 'text':
            return (
              <p key={i} className="cv-text">
                {b.text}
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
                <p>{b.text}</p>
              </div>
            );
          case 'tip':
            return (
              <div key={i} className="cv-tip">
                <img src={bonchik} alt="" width={44} height={44} />
                <p>{b.text}</p>
              </div>
            );
          case 'warn':
            return (
              <div key={i} className="note">
                <Icon name="info" size={18} />
                <span>{b.text}</span>
              </div>
            );
          case 'diagram':
            return <LearnDiagram key={i} name={b.name} caption={b.caption} />;
        }
      })}
    </article>
  );
}
