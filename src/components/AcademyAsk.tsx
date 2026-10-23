import bonchik from '../assets/bonchik.webp';
import { ALL_LESSONS } from '../learn/content';
import { useLearn } from '../learn/LearnProvider';

// Один раз спрашиваем, включать ли режим академии. Потом его можно поменять на вкладке «Обучение».
export function AcademyAsk({ onLearn }: { onLearn(): void }) {
  const { state, ready, setAcademy } = useLearn();
  if (!ready || state.academy !== null) return null;
  return (
    <div className="ask-backdrop" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      <div className="ask-sheet">
        <img src={bonchik} alt="" width={110} height={110} />
        <h2 id="ask-title">Пройти обучение?</h2>
        <p>
          Я покажу приложение за пару минут, а потом поведу по «Пути трейдера»: {ALL_LESSONS.length} коротких уроков по порядку, простым языком и с практикой на демо-счёте. Фьючерсы откроются после главы про риск (её можно сдать экстерном).
        </p>
        <button
          className="btn btn-accent btn-block"
          onClick={() => {
            setAcademy(true);
            onLearn();
          }}
        >
          Да, хочу учиться
        </button>
        <button className="btn btn-block" onClick={() => setAcademy(false)}>
          Я уже умею — открыть всё
        </button>
        <p style={{ fontSize: 12 }} className="muted">
          Передумать можно в любой момент на вкладке «Обучение».
        </p>
      </div>
    </div>
  );
}
