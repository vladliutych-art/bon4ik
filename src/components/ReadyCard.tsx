import { useDemo } from '../demo/DemoProvider';
import { equity } from '../demo/model';
import { useLearn } from '../learn/LearnProvider';
import { readiness, REAL_PLAN } from '../learn/readiness';
import { ShareButton } from './ShareCard';
import '../screens/profile.css';

export function useReadiness() {
  const { acc, prices } = useDemo();
  const { state } = useLearn();
  if (!acc) return null;
  return readiness(acc, equity(acc, prices), !!state.exams.m3?.passed);
}

// Чек-лист «Готов к реальному счёту». compact — свёрнутый вид для профиля.
export function ReadyCard({ compact, onOpen }: { compact?: boolean; onOpen?(): void }) {
  const r = useReadiness();
  if (!r) return null;
  return (
    <section className="card pf-section" aria-label="Готов к реальному счёту">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <h2 className="pf-h" style={{ margin: 0 }}>
          {r.ready ? '✅ Готов к реальному счёту' : '🎯 Путь к реальному счёту'}
        </h2>
        <b className="num" style={{ fontSize: 13 }}>
          {r.done} из {r.items.length}
        </b>
      </div>
      <div className="rd-bar" aria-hidden="true">
        <span style={{ width: `${(r.done / r.items.length) * 100}%` }} />
      </div>
      {(!compact || !r.ready) && (
        <ul className="rd-list">
          {r.items.map((i) => (
            <li key={i.id} className={i.done ? 'rd-done' : ''}>
              <span aria-hidden="true">{i.done ? '✓' : '○'}</span>
              <div>
                {i.text}
                <small>{i.progress}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
      {r.ready && !compact && (
        <>
          <p className="pf-p" style={{ margin: 0 }}>
            Демо пройдено. Дальше — реальный счёт по плану, чтобы эмоции не сломали то, чему вы научились:
          </p>
          <ol className="rd-plan">
            {REAL_PLAN.map((w) => (
              <li key={w.title}>
                <b>{w.title}</b>
                <span>{w.text}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {r.ready && !compact && <ShareButton card={{ kind: 'ready' }} label="📤 Поделиться" />}
      {!r.ready && <small className="muted">Это не запрет: реальный счёт можно подключить и сейчас. Но так вы проверите, что демо-навыки не случайность.</small>}
      {onOpen && (
        <button className="btn btn-block" style={{ height: 42 }} onClick={onOpen}>
          {r.ready ? 'План и реальный счёт' : 'Подробнее'}
        </button>
      )}
    </section>
  );
}
