import { haptic } from '../telegram';
import { Icon, type IconName } from './Icon';

export type Tab = 'markets' | 'news' | 'learn' | 'profile';

const ITEMS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'markets', label: 'Рынки', icon: 'markets' },
  { id: 'news', label: 'Новости', icon: 'news' },
  { id: 'learn', label: 'Обучение', icon: 'learn' },
  { id: 'profile', label: 'Профиль', icon: 'profile' },
];

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="nav" aria-label="Разделы">
      {ITEMS.map((it) => (
        <button
          key={it.id}
          aria-current={tab === it.id ? 'page' : undefined}
          onClick={() => {
            haptic();
            onChange(it.id);
          }}
        >
          <Icon name={it.icon} />
          {it.label}
        </button>
      ))}
    </nav>
  );
}
