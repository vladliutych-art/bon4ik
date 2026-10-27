import { TopBar } from '../components/TopBar';
import { ShareButton } from '../components/ShareCard';
import { useDemo } from '../demo/DemoProvider';
import { weekStats } from '../demo/weekStats';
import './profile.css';

// «Поделиться неделей» из воскресного сообщения бота: процент удачных и оценки, без сумм в долларах.
export function WeekShare({ onBack }: { onBack(): void }) {
  const { acc } = useDemo();
  const w = acc ? weekStats(acc.history) : null;
  const win = w && w.trades ? Math.round((w.wins / w.trades) * 100) : 0;
  return (
    <div className="screen">
      <TopBar onBack={onBack} title="Моя неделя" subtitle="Карточка для истории или друга" />
      <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!w && <div className="state">Загружаем…</div>}
        {w && !w.trades && <div className="state">На этой неделе сделок пока нет — делиться нечем.</div>}
        {w && w.trades > 0 && (
          <section className="card pf-section">
            <b>
              {w.trades} сделок · {win}% удачных
            </b>
            <small className="muted">
              Оценки: A {w.grades.A} · B {w.grades.B} · C {w.grades.C} · D {w.grades.D}. Суммы в долларах на карточку не попадают.
            </small>
            <ShareButton card={{ kind: 'week', trades: w.trades, win, a: w.grades.A, b: w.grades.B, c: w.grades.C, d: w.grades.D }} label="📤 Поделиться неделей" className="btn btn-accent btn-block" />
          </section>
        )}
      </div>
    </div>
  );
}
