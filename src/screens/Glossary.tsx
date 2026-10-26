import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { TermSheet } from '../components/TermSheet';
import { TopBar } from '../components/TopBar';
import { GLOSSARY, SECTIONS, type GlossSection } from '../learn/glossary';
import './learn.css';
import './markets.css';

// Словарь трейдера: поиск и разделы, нажатие — объяснение и ссылка на урок.
export function Glossary({ onBack, onLesson }: { onBack(): void; onLesson(id: string): void }) {
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<GlossSection | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY.filter((t) => (section === 'all' || t.section === section) && (!q || t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q))).sort((a, b) =>
      a.term.localeCompare(b.term, 'ru'),
    );
  }, [query, section]);

  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Словарь трейдера" subtitle={`${GLOSSARY.length} терминов простым языком`} />
      <div style={{ padding: '0 16px 8px' }}>
        <label className="mk-search">
          <Icon name="search" size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Например: плечо, фандинг, RSI" aria-label="Поиск по словарю" />
        </label>
      </div>
      <div className="chips" style={{ padding: '0 16px 8px' }}>
        <button className="chip" aria-pressed={section === 'all'} onClick={() => setSection('all')}>
          Все
        </button>
        {SECTIONS.map((s) => (
          <button key={s.id} className="chip" aria-pressed={section === s.id} onClick={() => setSection(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="scroll" style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.length === 0 && <div className="state">Ничего не нашли. Попробуйте другое слово.</div>}
        {list.map((t) => (
          <button key={t.id} className="gl-row" onClick={() => setOpen(t.id)}>
            <b>{t.term}</b>
            <span>{t.def}</span>
          </button>
        ))}
      </div>
      {open && (
        <TermSheet
          id={open}
          onClose={() => setOpen(null)}
          onLesson={(id) => {
            setOpen(null);
            onLesson(id);
          }}
        />
      )}
    </div>
  );
}
