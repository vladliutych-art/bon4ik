import { useState } from 'react';
import { track } from '../learn/track';
import { haptic } from '../telegram';
import { HintSheet } from './HintSheet';
import { IND_COLORS, type IndicatorId } from './PriceChart';
import '../analysis/analysis.css';

export type ToolId = IndicatorId | 'levels';

const TOOLS: { id: ToolId; label: string; color: string }[] = [
  { id: 'levels', label: 'Уровни', color: '#2DBE8C' },
  { id: 'ema20', label: 'EMA 20', color: IND_COLORS.ema20 },
  { id: 'ema50', label: 'EMA 50', color: IND_COLORS.ema50 },
  { id: 'ema200', label: 'EMA 200', color: IND_COLORS.ema200 },
  { id: 'bb', label: 'Боллинджер', color: IND_COLORS.bb },
  { id: 'rsi', label: 'RSI', color: IND_COLORS.rsi },
];

// Кнопки инструментов над графиком. Выбор запоминает экран монеты.
export function ChartTools({ on, onChange }: { on: ToolId[]; onChange(next: ToolId[]): void }) {
  const [help, setHelp] = useState(false);
  return (
    <>
      <div className="an-tools" role="group" aria-label="Инструменты анализа" data-tour="chart-tools">
        {TOOLS.map((t) => {
          const pressed = on.includes(t.id);
          return (
            <button
              key={t.id}
              className="an-chip"
              aria-pressed={pressed}
              data-tour={`tool-${t.id}`}
              style={pressed ? { color: t.color } : undefined}
              onClick={() => {
                haptic();
                if (!pressed) track({ k: 'ind', id: t.id });
                onChange(pressed ? on.filter((x) => x !== t.id) : [...on, t.id]);
              }}
            >
              <i aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
        <button className="an-help" aria-label="Что означают инструменты" onClick={() => setHelp(true)} data-tour="tool-help">
          ?
        </button>
      </div>
      {help && <HintSheet ids={['levels', 'ema', 'bb', 'rsi']} onClose={() => setHelp(false)} />}
    </>
  );
}
